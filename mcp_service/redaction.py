from __future__ import annotations

import re

SECRET_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"sk-sie-[A-Za-z0-9_-]{8,}"),
    re.compile(r"sk-[A-Za-z0-9_-]{16,}"),
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"ghp_[0-9A-Za-z]{20,}"),
    re.compile(r"github_pat_[0-9A-Za-z_]{20,}"),
    re.compile(r"xox[baprs]-[0-9A-Za-z-]{10,}"),
    re.compile(r"\bBearer\s+(?:sk-[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+)"),
    re.compile(r"\bBearer\s+[A-Za-z0-9._~+/-]{12,}={0,2}", re.IGNORECASE),
    re.compile(
        r"(?i)(authorization|proxy-authorization|x-api-key|api[_-]?key|token|password|secret)"
        r"(\s*[:=]\s*)(?:bearer\s+)?[^\s,;]+"
    ),
    re.compile(r"-----BEGIN [A-Z ]+ PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+ PRIVATE KEY-----"),
    re.compile(r'(password|secret|api_key|apikey|token)\s*[:=]\s*["\']([^"\'\n]{8,})["\']', re.IGNORECASE),
]


def redact_secrets(text: str) -> str:
    output = text
    for pattern in SECRET_PATTERNS:
        def _repl(match: re.Match[str]) -> str:
            if match.lastindex and match.lastindex >= 1:
                return f'{match.group(1)}: "[REDACTED_SECRET]"'
            if match.group(0).lower().startswith("bearer "):
                return "Bearer [REDACTED_SECRET]"
            return "[REDACTED_SECRET]"

        output = pattern.sub(_repl, output)
    return output
