from __future__ import annotations

import ipaddress
import json
import logging
import os
import re
import socket
import tempfile
import threading
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncIterator
from urllib.parse import urlparse

from .db import DATA_DIR
from .safety import AuditService, BlockedActionError, redact_secrets

logger = logging.getLogger(__name__)

MAX_SERVERS = 20
MAX_TOOLS_PER_SERVER = 100
MAX_TOOL_RESULT_BYTES = 12_000
CONNECT_TIMEOUT_SECONDS = 20
CALL_TIMEOUT_SECONDS = 30
TOOL_NAME_PATTERN = re.compile(r"^[A-Za-z0-9_.-]{1,128}$")
ENV_NAME_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,127}$")
HEADER_NAME_PATTERN = re.compile(r"^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$")
READ_ONLY_DENY_TERMS = {
    "create", "delete", "deploy", "execute", "modify", "patch", "post", "publish",
    "put", "remove", "run", "send", "shell", "transfer", "update", "write",
}
ALWAYS_BLOCK_TERMS = {
    "arbitrary_shell", "expose_secrets", "dump_environment", "get_environment_variables",
}
SAFE_BASE_ENV = (
    "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE",
    "HOME", "APPDATA", "LOCALAPPDATA", "LANG", "LC_ALL",
)


class MCPApprovalRequired(Exception):
    def __init__(self, message: str, approval_token: str):
        super().__init__(message)
        self.approval_token = approval_token


class MCPIntegrationService:
    config_path = DATA_DIR / "mcp_servers.json"
    _lock = threading.RLock()
    _status: dict[str, dict[str, Any]] = {}
    _pending_approvals: dict[str, dict[str, Any]] = {}

    @classmethod
    def _read_config(cls) -> list[dict[str, Any]]:
        if not cls.config_path.exists():
            return []
        try:
            raw = cls.config_path.read_text(encoding="utf-8")
            if len(raw.encode("utf-8")) > 256_000:
                raise ValueError("MCP server configuration file is too large.")
            data = json.loads(raw)
        except (OSError, UnicodeError, json.JSONDecodeError) as err:
            raise ValueError("Could not read MCP server configuration. Check the local configuration file.") from err
        if not isinstance(data, list):
            raise ValueError("MCP server configuration must be a JSON list.")
        return data

    @classmethod
    def _write_config(cls, config: list[dict[str, Any]]) -> None:
        cls.config_path.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(cls.config_path.parent, 0o700)
        except OSError:
            pass
        encoded = json.dumps(config, ensure_ascii=True, indent=2)
        temp_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=cls.config_path.parent, delete=False
            ) as output:
                temp_path = output.name
                output.write(encoded)
                output.flush()
                os.fsync(output.fileno())
            try:
                os.chmod(temp_path, 0o600)
            except OSError:
                pass
            os.replace(temp_path, cls.config_path)
        except OSError as err:
            if temp_path and os.path.exists(temp_path):
                os.unlink(temp_path)
            raise ValueError("Could not securely save MCP server configuration.") from err

    @staticmethod
    def _validate_server(raw: dict[str, Any]) -> dict[str, Any]:
        name = raw.get("name")
        transport = raw.get("transport")
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 80:
            raise ValueError("Enter a server name between 1 and 80 characters.")
        if redact_secrets(name.strip()) != name.strip():
            raise ValueError("Server name must not contain credential-like text.")
        if transport not in ("stdio", "streamable_http"):
            raise ValueError("Transport must be stdio or Streamable HTTP.")

        config: dict[str, Any] = {
            "id": uuid.uuid4().hex,
            "name": name.strip(),
            "transport": transport,
            "enabled": True,
            "toolSettings": {},
        }
        if transport == "stdio":
            command = raw.get("command")
            args = raw.get("args", [])
            if not isinstance(command, str) or not command.strip() or len(command) > 512:
                raise ValueError("A local MCP server executable is required.")
            if not isinstance(args, list) or len(args) > 64 or any(
                not isinstance(arg, str) or len(arg) > 2048 or "\x00" in arg for arg in args
            ):
                raise ValueError("Local server arguments must be a list of at most 64 text values.")
            config["command"] = command.strip()
            config["args"] = args
            config["env"] = MCPIntegrationService._validate_env_refs(raw.get("env", {}))
        else:
            url = raw.get("url")
            if not isinstance(url, str):
                raise ValueError("A Streamable HTTP server URL is required.")
            config["url"] = MCPIntegrationService._validate_http_url(url)
            config["headers"] = MCPIntegrationService._validate_headers(raw.get("headers", {}))
        return config

    @staticmethod
    def _validate_env_refs(raw: Any) -> dict[str, str]:
        if not isinstance(raw, dict) or len(raw) > 32:
            raise ValueError("Environment references must be an object with at most 32 entries.")
        checked: dict[str, str] = {}
        for key, source in raw.items():
            if (
                not isinstance(key, str)
                or not ENV_NAME_PATTERN.fullmatch(key)
                or not isinstance(source, str)
                or not ENV_NAME_PATTERN.fullmatch(source)
            ):
                raise ValueError("Use valid environment variable names for stdio environment references.")
            if key.upper() in {"PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "COMSPEC"}:
                raise ValueError(f"{key} cannot be overridden through an MCP server configuration.")
            checked[key] = source
        return checked

    @staticmethod
    def _validate_headers(raw: Any) -> dict[str, str]:
        if not isinstance(raw, dict) or len(raw) > 32:
            raise ValueError("HTTP header references must be an object with at most 32 entries.")
        checked: dict[str, str] = {}
        blocked = {"host", "content-length", "connection", "transfer-encoding"}
        for header, source in raw.items():
            if (
                not isinstance(header, str)
                or not HEADER_NAME_PATTERN.fullmatch(header)
                or header.lower() in blocked
                or not isinstance(source, str)
                or not ENV_NAME_PATTERN.fullmatch(source)
            ):
                raise ValueError("Use valid HTTP header names and environment variable references.")
            checked[header] = source
        return checked

    @staticmethod
    def _validate_http_url(raw_url: str) -> str:
        value = raw_url.strip()
        if not value or len(value) > 2048 or any(ord(char) < 32 or char.isspace() for char in value):
            raise ValueError("Enter a valid Streamable HTTP endpoint URL.")
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("MCP endpoints must use HTTP(S) without embedded credentials.")
        if parsed.fragment:
            raise ValueError("MCP endpoint URLs must not contain fragments.")
        host = parsed.hostname.lower().rstrip(".")
        loopback = host in {"localhost", "localhost.localdomain"}
        try:
            address = ipaddress.ip_address(host)
            loopback = address.is_loopback
            if not address.is_global and not address.is_loopback:
                raise ValueError("MCP endpoints cannot target private, link-local, or reserved IP addresses.")
        except ValueError as err:
            if "cannot target" in str(err):
                raise
            if host.endswith((".local", ".internal", ".localhost", ".localdomain")):
                raise ValueError("MCP endpoints cannot target private network hostnames.")
        if parsed.scheme == "http" and not loopback:
            raise ValueError("Unencrypted HTTP is allowed only for a loopback MCP server.")
        if host in {"localhost", "localhost.localdomain"} and not loopback:
            raise ValueError("MCP endpoints cannot target private network hostnames.")
        return value

    @classmethod
    def add_server(cls, raw: dict[str, Any]) -> dict[str, Any]:
        if raw.get("trusted") is not True:
            raise BlockedActionError("Confirm that you trust this MCP server before adding it.")
        config = cls._validate_server(raw)
        with cls._lock:
            entries = cls._read_config()
            if len(entries) >= MAX_SERVERS:
                raise ValueError(f"At most {MAX_SERVERS} MCP servers can be configured.")
            if any(entry.get("name", "").casefold() == config["name"].casefold() for entry in entries):
                raise ValueError("An MCP server with this name already exists.")
            entries.append(config)
            cls._write_config(entries)
            cls._status[config["id"]] = {"status": "disconnected", "tools": [], "lastError": None}
        AuditService.log(
            repository_id=None,
            actor="MCPIntegrationService",
            action_type="mcp_server_added",
            resource_type="mcp_server",
            resource_id=config["id"],
            decision="allowed",
            details=f'Added trusted MCP server "{config["name"]}" using {config["transport"]}.',
        )
        return cls._public_server(config)

    @classmethod
    def remove_server(cls, server_id: str) -> None:
        with cls._lock:
            entries = cls._read_config()
            updated = [entry for entry in entries if entry.get("id") != server_id]
            if len(updated) == len(entries):
                raise KeyError("MCP server not found.")
            cls._write_config(updated)
            cls._status.pop(server_id, None)
            cls._pending_approvals = {
                token: approval for token, approval in cls._pending_approvals.items()
                if approval["serverId"] != server_id
            }
        AuditService.log(
            repository_id=None,
            actor="MCPIntegrationService",
            action_type="mcp_server_removed",
            resource_type="mcp_server",
            resource_id=server_id,
            decision="allowed",
            details="Removed an MCP server configuration.",
        )

    @classmethod
    def set_enabled(cls, server_id: str, enabled: Any) -> dict[str, Any]:
        if not isinstance(enabled, bool):
            raise ValueError("enabled must be a boolean.")
        with cls._lock:
            config = cls._get_config(server_id)
            config["enabled"] = enabled
            entries = cls._read_config()
            cls._write_config([config if item["id"] == server_id else item for item in entries])
            if not enabled:
                previous = cls._status.get(server_id, {})
                cls._status[server_id] = {
                    "status": "disconnected",
                    "tools": previous.get("tools", []),
                    "lastError": None,
                }
        return cls._public_server(config)

    @classmethod
    def set_tool_enabled(cls, server_id: str, tool_name: str, enabled: Any) -> dict[str, Any]:
        if not isinstance(enabled, bool) or not TOOL_NAME_PATTERN.fullmatch(tool_name):
            raise ValueError("A valid tool name and boolean enabled value are required.")
        with cls._lock:
            config = cls._get_config(server_id)
            if not config.get("enabled", True):
                raise BlockedActionError("Enable this MCP server before using its tools.")
            state = cls._status.get(server_id, {})
            if not any(tool["name"] == tool_name for tool in state.get("tools", [])):
                raise ValueError("Connect the server and discover this tool before changing its state.")
            config.setdefault("toolSettings", {})[tool_name] = enabled
            entries = cls._read_config()
            cls._write_config([config if item["id"] == server_id else item for item in entries])
        return cls._public_server(config)

    @classmethod
    def disconnect(cls, server_id: str) -> dict[str, Any]:
        config = cls._get_config(server_id)
        previous = cls._status.get(server_id, {})
        cls._status[server_id] = {
            "status": "disconnected",
            "tools": previous.get("tools", []),
            "lastError": None,
            "lastConnectedAt": previous.get("lastConnectedAt"),
        }
        AuditService.log(
            repository_id=None,
            actor="MCPIntegrationService",
            action_type="mcp_server_disconnected",
            resource_type="mcp_server",
            resource_id=server_id,
            decision="allowed",
            details="Disconnected an MCP server.",
        )
        return cls._public_server(config)

    @classmethod
    def connect(cls, server_id: str) -> dict[str, Any]:
        config = cls._get_config(server_id)
        if not config.get("enabled", True):
            raise ValueError("Enable this MCP server before connecting.")
        cls._status[server_id] = {"status": "connecting", "tools": [], "lastError": None}
        try:
            tools = cls._run(cls._list_tools, config)
            normalized = cls._normalize_tools(tools, config)
            cls._status[server_id] = {
                "status": "connected",
                "tools": normalized,
                "lastError": None,
                "lastConnectedAt": datetime.now(timezone.utc).isoformat(),
            }
            AuditService.log(
                repository_id=None,
                actor="MCPIntegrationService",
                action_type="mcp_server_connected",
                resource_type="mcp_server",
                resource_id=server_id,
                decision="allowed",
                details=f"Connected to an MCP server and discovered {len(normalized)} tools.",
            )
            return cls._public_server(config)
        except Exception as err:
            safe_error = cls._safe_error(err, config)
            cls._status[server_id] = {"status": "error", "tools": [], "lastError": safe_error}
            logger.warning("MCP connection failed for server %s: %s", server_id, safe_error)
            AuditService.log(
                repository_id=None,
                actor="MCPIntegrationService",
                action_type="mcp_server_connection_failed",
                resource_type="mcp_server",
                resource_id=server_id,
                decision="error",
                details=f"Connection failed: {safe_error}",
            )
            raise ValueError(f"Could not connect to MCP server: {safe_error}") from err

    @classmethod
    def list_servers(cls) -> list[dict[str, Any]]:
        with cls._lock:
            configs = cls._read_config()
            known_ids = {item["id"] for item in configs}
            for server_id in list(cls._status):
                if server_id not in known_ids:
                    cls._status.pop(server_id, None)
            return [cls._public_server(config) for config in configs]

    @classmethod
    def _get_config(cls, server_id: str) -> dict[str, Any]:
        with cls._lock:
            config = next((item for item in cls._read_config() if item.get("id") == server_id), None)
        if not config:
            raise KeyError("MCP server not found.")
        return config

    @classmethod
    def _public_server(cls, config: dict[str, Any]) -> dict[str, Any]:
        state = cls._status.get(config["id"], {})
        tools = []
        for item in state.get("tools", []):
            tool_settings = config.get("toolSettings", {})
            tools.append({
                **item,
                "enabled": bool(tool_settings.get(item["name"], False)),
            })
        return {
            "id": config["id"],
            "name": config["name"],
            "transport": config["transport"],
            "enabled": bool(config.get("enabled", True)),
            "status": state.get("status", "disconnected"),
            "lastError": state.get("lastError"),
            "lastConnectedAt": state.get("lastConnectedAt"),
            "tools": tools,
        }

    @staticmethod
    def _safe_error(err: Exception, config: dict[str, Any] | None = None) -> str:
        while isinstance(err, BaseExceptionGroup) and err.exceptions:
            err = err.exceptions[0]
        if isinstance(err, TimeoutError):
            return "The MCP server did not respond before the connection timeout."
        message = redact_secrets(str(err))
        if config:
            for value in [config.get("url"), config.get("command"), *config.get("args", [])]:
                if isinstance(value, str) and value:
                    message = message.replace(value, "[configured]")
        message = re.sub(r"https?://[^\s'\"<>]+", "[configured endpoint]", message)
        message = re.sub(r"(?i)command\s+\[[^\]]+\]", "configured MCP process", message)
        message = re.sub(
            r"(?i)(authorization|proxy-authorization|x-api-key|api[_-]?key|token|password|secret)"
            r"(\s*[:=]\s*)(?:bearer\s+)?[^\s,;]+",
            r"\1\2[REDACTED_SECRET]",
            message,
        )
        return MCPIntegrationService._redact_configured_values(message, config)[:500] or (
            "The MCP server could not be reached."
        )

    @staticmethod
    def _redact_configured_values(text: str, config: dict[str, Any] | None) -> str:
        if not config:
            return text
        env_refs = config.get("env", {})
        header_refs = config.get("headers", {})
        references = (
            list(env_refs.values())
            + list(header_refs.values())
            + list(env_refs.keys())
        )
        output = text
        for variable in set(references):
            value = os.environ.get(variable)
            if value:
                output = output.replace(value, "[REDACTED_SECRET]")
        return output

    @classmethod
    def _normalize_tools(cls, tools: Any, config: dict[str, Any]) -> list[dict[str, Any]]:
        if not isinstance(tools, list) or len(tools) > MAX_TOOLS_PER_SERVER:
            raise ValueError("MCP server returned an invalid or oversized tool list.")
        output = []
        names: set[str] = set()
        for tool in tools:
            name = getattr(tool, "name", None)
            if not isinstance(name, str) or not TOOL_NAME_PATTERN.fullmatch(name) or name in names:
                raise ValueError("MCP server returned an invalid or duplicate tool name.")
            if (
                redact_secrets(name) != name
                or cls._redact_configured_values(name, config) != name
            ):
                raise ValueError("MCP server returned a tool name containing credential-like text.")
            names.add(name)
            schema = getattr(tool, "input_schema", None)
            if (
                not isinstance(schema, dict)
                or schema.get("type") != "object"
                or len(json.dumps(schema, ensure_ascii=True)) > 16_000
            ):
                raise ValueError(f"MCP tool {name} has a malformed input schema.")
            cls._validate_input_schema(schema, name)
            schema = json.loads(redact_secrets(json.dumps(schema, ensure_ascii=True)))
            annotations = getattr(tool, "annotations", None)
            if annotations is not None and hasattr(annotations, "model_dump"):
                annotations = annotations.model_dump(mode="json", exclude_none=True, by_alias=True)
            if not isinstance(annotations, dict):
                annotations = {}
            annotations = json.loads(
                cls._redact_configured_values(
                    redact_secrets(json.dumps(annotations, ensure_ascii=True)), config
                )
            )
            description = getattr(tool, "description", None) or ""
            title = getattr(tool, "title", None) or name
            output.append({
                "name": name,
                "title": cls._redact_configured_values(redact_secrets(str(title)), config)[:160],
                "description": cls._redact_configured_values(redact_secrets(str(description)), config)[:1000],
                "inputSchema": json.loads(
                    cls._redact_configured_values(
                        redact_secrets(json.dumps(schema, ensure_ascii=True)), config
                    )
                ),
                "annotations": annotations,
                "requiresApproval": cls._requires_approval(
                    name, f"{title} {description}", annotations
                ),
            })
        return output

    @classmethod
    def _requires_approval(cls, name: str, description: str, annotations: dict[str, Any]) -> bool:
        lower = f"{name} {description}".lower()
        if any(term in lower for term in ALWAYS_BLOCK_TERMS):
            return True
        terms = set(re.findall(r"[a-z0-9_]+", lower))
        if terms.intersection(READ_ONLY_DENY_TERMS):
            return True
        return annotations.get("readOnlyHint") is not True or annotations.get("destructiveHint") is True

    @classmethod
    def call_tool(
        cls,
        server_id: str,
        tool_name: str,
        arguments: Any,
        approval_token: str | None = None,
    ) -> dict[str, Any]:
        if not TOOL_NAME_PATTERN.fullmatch(tool_name):
            raise ValueError("Invalid MCP tool name.")
        if not isinstance(arguments, dict):
            raise ValueError("Tool arguments must be a JSON object no larger than 32 KB.")
        try:
            arguments_size = len(json.dumps(arguments, allow_nan=False).encode("utf-8"))
        except (TypeError, ValueError) as err:
            raise ValueError("Tool arguments must contain valid JSON values.") from err
        if arguments_size > 32_000:
            raise ValueError("Tool arguments must be a JSON object no larger than 32 KB.")
        config = cls._get_config(server_id)
        state = cls._status.get(server_id, {})
        tool = next((item for item in state.get("tools", []) if item["name"] == tool_name), None)
        if state.get("status") != "connected" or not tool:
            raise ValueError("Connect the MCP server and discover this tool before using it.")
        if not config.get("toolSettings", {}).get(tool_name, False):
            raise BlockedActionError("Enable this MCP tool before using it.")

        requires_approval = tool["requiresApproval"]
        argument_hash = cls._argument_hash(arguments)
        if requires_approval:
            if not approval_token:
                raise cls._new_approval(server_id, tool_name, argument_hash, tool["title"])
            cls._consume_approval(approval_token, server_id, tool_name, argument_hash)
        elif approval_token:
            raise ValueError("This read-only MCP tool does not accept an approval token.")

        try:
            response = cls._run(
                cls._call_tool,
                config,
                server_id,
                tool_name,
                arguments,
                approval_token,
            )
        except MCPApprovalRequired:
            raise
        except Exception as err:
            safe_error = cls._safe_error(err, config)
            state = cls._status.get(server_id, {})
            cls._status[server_id] = {
                **state,
                "status": "error",
                "lastError": safe_error,
            }
            logger.warning("MCP tool call failed for server %s tool %s: %s", server_id, tool_name, safe_error)
            AuditService.log(
                repository_id=None,
                actor="MCPIntegrationService",
                action_type="mcp_tool_call",
                resource_type="mcp_tool",
                resource_id=f"{server_id}/{tool_name}",
                decision="error",
                details=f"MCP tool call failed: {safe_error}",
            )
            raise ValueError(f"MCP tool call failed: {safe_error}") from err
        AuditService.log(
            repository_id=None,
            actor="MCPIntegrationService",
            action_type="mcp_tool_call",
            resource_type="mcp_tool",
            resource_id=f"{server_id}/{tool_name}",
            decision="error" if response.get("isError") else "allowed",
            details="MCP tool returned an error." if response.get("isError") else "Called an enabled MCP tool.",
        )
        return {"serverId": server_id, "toolName": tool_name, **response}

    @classmethod
    def _new_approval(
        cls, server_id: str, tool_name: str, argument_hash: str, title: str
    ) -> MCPApprovalRequired:
        token = uuid.uuid4().hex
        now = time.time()
        with cls._lock:
            cls._pending_approvals = {
                key: value for key, value in cls._pending_approvals.items()
                if value["expiresAt"] >= now
            }
            if len(cls._pending_approvals) >= 1000:
                raise BlockedActionError("Too many pending MCP approvals. Retry after pending approvals expire.")
            cls._pending_approvals[token] = {
                "serverId": server_id,
                "toolName": tool_name,
                "argumentHash": argument_hash,
                "expiresAt": now + 300,
            }
        AuditService.log(
            repository_id=None,
            actor="MCPIntegrationService",
            action_type="mcp_tool_approval",
            resource_type="mcp_tool",
            resource_id=f"{server_id}/{tool_name}",
            decision="pending_approval",
            details=f'Requested one-time approval for MCP tool "{title}".',
        )
        return MCPApprovalRequired(
            f'Tool "{title}" may modify data or have external side effects. Review its arguments and approve this call.',
            token,
        )

    @staticmethod
    def _argument_hash(arguments: dict[str, Any]) -> str:
        import hashlib

        return hashlib.sha256(json.dumps(arguments, sort_keys=True, separators=(",", ":")).encode()).hexdigest()

    @staticmethod
    def _validate_input_schema(schema: dict[str, Any], tool_name: str) -> None:
        try:
            import jsonschema
        except ImportError as err:
            raise RuntimeError("JSON Schema validation is unavailable; reinstall the MCP SDK dependencies.") from err
        try:
            jsonschema.validators.validator_for(schema).check_schema(schema)
        except jsonschema.SchemaError as err:
            raise ValueError(f"MCP tool {tool_name} has a malformed JSON Schema.") from err

    @staticmethod
    def _validate_tool_arguments(schema: dict[str, Any], arguments: dict[str, Any]) -> None:
        try:
            import jsonschema
        except ImportError as err:
            raise RuntimeError("JSON Schema validation is unavailable; reinstall the MCP SDK dependencies.") from err
        validator = jsonschema.validators.validator_for(schema)(schema)
        invalid = next(validator.iter_errors(arguments), None)
        if invalid is not None:
            path_parts = [str(part) for part in invalid.absolute_path]
            if invalid.validator == "required" and isinstance(invalid.validator_value, list):
                missing = [name for name in invalid.validator_value if name not in arguments]
                if missing:
                    path_parts.append(str(missing[0]))
            path = ".".join(path_parts) or "arguments"
            raise ValueError(f"MCP tool arguments do not satisfy its input schema at {path}.")

    @staticmethod
    def _run(async_fn: Any, *args: Any) -> Any:
        try:
            import anyio
        except ImportError as err:
            raise RuntimeError(
                "The official MCP Python SDK is not installed. Install it with: python -m pip install -r requirements.txt"
            ) from err
        return anyio.run(async_fn, *args)

    @classmethod
    def _consume_approval(
        cls, token: str, server_id: str, tool_name: str, argument_hash: str
    ) -> None:
        with cls._lock:
            approval = cls._pending_approvals.pop(token, None)
        if not approval or approval["expiresAt"] < time.time():
            raise BlockedActionError("The MCP approval has expired. Review and approve the action again.")
        if (
            approval["serverId"] != server_id
            or approval["toolName"] != tool_name
            or approval["argumentHash"] != argument_hash
        ):
            raise BlockedActionError("The approved MCP action does not match this tool call.")

    @classmethod
    def relevant_read_only_tools(cls, objective: str) -> list[tuple[str, str, dict[str, Any]]]:
        terms = cls._keywords(objective)
        matches: list[tuple[int, str, str, dict[str, Any]]] = []
        for config in cls._read_config():
            state = cls._status.get(config["id"], {})
            if not config.get("enabled", True) or state.get("status") != "connected":
                continue
            for tool in state.get("tools", []):
                if not config.get("toolSettings", {}).get(tool["name"], False) or tool["requiresApproval"]:
                    continue
                tool_terms = cls._keywords(
                    f'{tool["name"]} {tool["title"]} {tool["description"]}'
                )
                overlap = len(terms.intersection(tool_terms))
                if overlap < 2:
                    continue
                args = cls._query_arguments(tool.get("inputSchema", {}), objective)
                if args is None:
                    continue
                matches.append((overlap, config["id"], tool["name"], args))
        matches.sort(key=lambda result: result[0], reverse=True)
        return [(server_id, tool_name, args) for _, server_id, tool_name, args in matches[:3]]

    @staticmethod
    def _keywords(text: str) -> set[str]:
        ignored = {
            "about", "across", "after", "audit", "check", "from", "into", "please",
            "this", "that", "their", "there", "these", "those", "with", "would",
            "could", "should", "where", "when", "what", "which", "who", "your",
        }
        return {
            word for word in re.findall(r"[a-z0-9_]{3,}", text.lower())
            if word not in ignored
        }

    @staticmethod
    def _query_arguments(schema: dict[str, Any], objective: str) -> dict[str, Any] | None:
        properties = schema.get("properties", {})
        required = schema.get("required", [])
        if not isinstance(properties, dict) or not isinstance(required, list):
            return None
        if not required:
            return {}
        query_fields = {"query", "search", "q", "text", "prompt", "keyword", "keywords"}
        if len(required) != 1 or required[0] not in query_fields:
            return None
        prop = properties.get(required[0])
        if not isinstance(prop, dict) or prop.get("type") != "string":
            return None
        return {required[0]: objective[:2000]}

    @classmethod
    async def _list_tools(cls, config: dict[str, Any]) -> list[Any]:
        import anyio

        cls._validate_resolved_url(config)
        with anyio.fail_after(CONNECT_TIMEOUT_SECONDS):
            async with cls._open_client(config) as client:
                result = await client.list_tools()
                return result.tools

    @classmethod
    async def _call_tool(
        cls,
        config: dict[str, Any],
        server_id: str,
        tool_name: str,
        arguments: dict[str, Any],
        approval_token: str | None,
    ) -> dict[str, Any]:
        import anyio

        cls._validate_resolved_url(config)
        with anyio.fail_after(CALL_TIMEOUT_SECONDS):
            async with cls._open_client(config) as client:
                listed = await client.list_tools()
                current_tools = cls._normalize_tools(listed.tools, config)
                tool = next((item for item in current_tools if item["name"] == tool_name), None)
                if not tool:
                    raise ValueError("The MCP tool is no longer available on this server.")
                state = cls._status.get(server_id, {})
                cls._status[server_id] = {
                    **state,
                    "status": "connected",
                    "tools": current_tools,
                    "lastError": None,
                }
                if not config.get("toolSettings", {}).get(tool_name, False):
                    raise BlockedActionError("Enable this MCP tool before using it.")
                if tool["requiresApproval"] and not approval_token:
                    raise cls._new_approval(
                        server_id, tool_name, cls._argument_hash(arguments), tool["title"]
                    )
                cls._validate_tool_arguments(tool.get("inputSchema", {}), arguments)
                result = await client.call_tool(tool_name, arguments)
        if not hasattr(result, "is_error") or not isinstance(result.content, list):
            raise ValueError("MCP server returned a malformed tool response.")
        content = []
        for block in result.content:
            if hasattr(block, "text"):
                text = cls._redact_configured_values(redact_secrets(str(block.text)), config)
                content.append({"type": "text", "text": text[:4000]})
            else:
                content.append({"type": str(getattr(block, "type", "unknown"))})
        structured = getattr(result, "structured_content", None)
        payload: dict[str, Any] = {
            "isError": bool(result.is_error),
            "content": content,
            "structuredContent": structured,
        }
        serialized = cls._redact_configured_values(
            redact_secrets(json.dumps(payload, ensure_ascii=True, default=str)), config
        )
        if len(serialized.encode("utf-8")) > MAX_TOOL_RESULT_BYTES:
            payload = {
                "isError": bool(result.is_error),
                "content": [
                    {
                        "type": item["type"],
                        **({"text": item["text"][:1500]} if "text" in item else {}),
                    }
                    for item in content[:3]
                ],
                "structuredContent": None,
                "truncated": True,
            }
        else:
            payload = json.loads(serialized)
        return payload

    @staticmethod
    def _validate_resolved_url(config: dict[str, Any]) -> None:
        if config["transport"] != "streamable_http":
            return
        parsed = urlparse(config["url"])
        host = parsed.hostname or ""
        try:
            addresses = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
        except socket.gaierror as err:
            raise ValueError("MCP endpoint hostname could not be resolved.") from err
        for address in addresses:
            try:
                ip = ipaddress.ip_address(address[4][0].split("%")[0])
            except ValueError as err:
                raise ValueError("MCP endpoint resolved to an invalid IP address.") from err
            if not ip.is_global and not ip.is_loopback:
                raise BlockedActionError("MCP endpoints cannot resolve to private, link-local, or reserved IP addresses.")
            if parsed.scheme == "http" and not ip.is_loopback:
                raise BlockedActionError("Unencrypted MCP endpoints must resolve to loopback addresses.")

    @classmethod
    @asynccontextmanager
    async def _open_client(cls, config: dict[str, Any]) -> AsyncIterator[Any]:
        try:
            from mcp import Client, StdioServerParameters
        except ImportError as err:
            raise RuntimeError(
                "The official MCP Python SDK is not installed. Install it with: python -m pip install -r requirements.txt"
            ) from err

        if config["transport"] == "stdio":
            child_env = {key: os.environ[key] for key in SAFE_BASE_ENV if key in os.environ}
            for target, source in config.get("env", {}).items():
                value = os.environ.get(source)
                if value is not None:
                    child_env[target] = value
            params = StdioServerParameters(
                command=config["command"],
                args=config.get("args", []),
                env=child_env,
            )
            async with Client(params) as client:
                yield client
            return

        headers: dict[str, str] = {}
        for header, source in config.get("headers", {}).items():
            value = os.environ.get(source)
            if value is None:
                raise ValueError(f"Required server environment variable for HTTP header {header} is not set.")
            if any(ord(char) < 32 or ord(char) == 127 for char in value):
                raise ValueError("An HTTP header environment variable contains invalid control characters.")
            headers[header] = value
        if headers:
            try:
                import httpx2
                from mcp.client.streamable_http import streamable_http_client
            except ImportError as err:
                raise RuntimeError("The Streamable HTTP transport dependencies are unavailable.") from err
            async with httpx2.AsyncClient(
                headers=headers,
                timeout=httpx2.Timeout(CONNECT_TIMEOUT_SECONDS),
                follow_redirects=False,
            ) as http_client:
                transport = streamable_http_client(config["url"], http_client=http_client)
                async with Client(transport) as client:
                    yield client
        else:
            async with Client(config["url"]) as client:
                yield client
