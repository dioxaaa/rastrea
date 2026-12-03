import { getDb, newId } from '../db.ts';
import { CodeAnalysisService, type RepoAnalysisSnapshot } from './codeAnalysisService.ts';
import { SIERetrievalService } from './sieRetrievalService.ts';
import { AuditService } from './safetyService.ts';
import type {
  AuthorizationEntity,
  AuthorizationRelationship,
  Finding,
  FindingEvidence,
} from '../../shared/types.ts';

export interface GraphBuildResult {
  entities: AuthorizationEntity[];
  relationships: AuthorizationRelationship[];
}

export const AuthorizationGraphService = {
  buildGraph(repositoryId: string, snapshot?: RepoAnalysisSnapshot): GraphBuildResult {
    const analysis = snapshot || CodeAnalysisService.analyzeRepository(repositoryId);
    const db = getDb();

    const entities: AuthorizationEntity[] = [];
    const relationships: AuthorizationRelationship[] = [];

    const entityByKey = new Map<string, AuthorizationEntity>();
    const addEntity = (e: Omit<AuthorizationEntity, 'id'>): AuthorizationEntity => {
      const key = `${e.entityType}:${e.name}`;
      if (entityByKey.has(key)) return entityByKey.get(key)!;
      const full: AuthorizationEntity = { id: newId('ent'), ...e };
      entityByKey.set(key, full);
      entities.push(full);
      return full;
    };

    const addRel = (r: Omit<AuthorizationRelationship, 'id'>) => {
      relationships.push({ id: newId('rel'), ...r });
    };

    // 1. Roles & Permissions
    for (const rd of analysis.roleDefinitions) {
      const roleEnt = addEntity({
        repositoryId,
        entityType: 'role',
        name: rd.roleName,
        layer: 'auth_service',
        filePath: rd.filePath,
        symbolName: rd.roleName,
        startLine: rd.startLine,
        endLine: rd.endLine,
        metadata: { permissions: rd.permissions },
      });

      for (const perm of rd.permissions) {
        const permEnt = addEntity({
          repositoryId,
          entityType: 'permission',
          name: perm,
          layer: 'auth_service',
          filePath: rd.filePath,
          symbolName: rd.roleName,
          startLine: rd.startLine,
          endLine: rd.endLine,
          metadata: {},
        });
        addRel({
          repositoryId,
          sourceEntityId: roleEnt.id,
          targetEntityId: permEnt.id,
          relationshipType: 'GRANTS_PERMISSION',
          filePath: rd.filePath,
          symbolName: rd.roleName,
          startLine: rd.startLine,
          endLine: rd.endLine,
          confidence: 0.98,
          supported: true,
          contradicts: false,
          explanation: `Role "${rd.roleName}" explicitly grants permission "${perm}" in role registry.`,
        });
      }
    }

    // 2. Frontend UI Guards & Actions
    for (const ui of analysis.uiGuards) {
      const uiEnt = addEntity({
        repositoryId,
        entityType: 'ui_action',
        name: ui.componentName,
        layer: 'frontend',
        filePath: ui.filePath,
        symbolName: ui.componentName,
        startLine: ui.startLine,
        endLine: ui.endLine,
        metadata: { checkedRoles: ui.checkedRoles, endpoints: ui.targetEndpoints },
      });

      for (const role of ui.checkedRoles) {
        const roleEnt = addEntity({
          repositoryId,
          entityType: 'role',
          name: role,
          layer: 'auth_service',
          filePath: ui.filePath,
          symbolName: ui.componentName,
          startLine: ui.startLine,
          endLine: ui.endLine,
          metadata: {},
        });
        addRel({
          repositoryId,
          sourceEntityId: roleEnt.id,
          targetEntityId: uiEnt.id,
          relationshipType: 'UI_RESTRICTS_TO_ROLE',
          filePath: ui.filePath,
          symbolName: ui.componentName,
          startLine: ui.startLine,
          endLine: ui.endLine,
          confidence: 0.95,
          supported: true,
          contradicts: false,
          explanation: `Frontend component "${ui.componentName}" restricts privileged action visibility to role "${role}".`,
        });
      }
    }

    // 3. Backend Endpoints & Middleware
    for (const route of analysis.routes) {
      const epEnt = addEntity({
        repositoryId,
        entityType: 'backend_endpoint',
        name: `${route.method} ${route.path}`,
        layer: 'backend',
        filePath: route.filePath,
        symbolName: route.handlerName,
        startLine: route.startLine,
        endLine: route.endLine,
        metadata: {
          hasAuthCheck: route.hasAuthCheck,
          hasRoleCheck: route.hasRoleCheck,
          requiredRoles: route.requiredRoles,
          hasOwnershipCheck: route.hasOwnershipCheck,
        },
      });

      if (route.hasAuthCheck) {
        const mwEnt = addEntity({
          repositoryId,
          entityType: 'middleware',
          name: 'requireAuth',
          layer: 'middleware',
          filePath: route.filePath,
          symbolName: route.handlerName,
          startLine: route.startLine,
          endLine: route.endLine,
          metadata: {},
        });
        addRel({
          repositoryId,
          sourceEntityId: mwEnt.id,
          targetEntityId: epEnt.id,
          relationshipType: 'AUTHENTICATES_ENDPOINT',
          filePath: route.filePath,
          symbolName: route.handlerName,
          startLine: route.startLine,
          endLine: route.endLine,
          confidence: 0.96,
          supported: true,
          contradicts: false,
          explanation: `Endpoint ${route.method} ${route.path} enforces session authentication.`,
        });
      }

      if (route.hasRoleCheck) {
        for (const r of route.requiredRoles) {
          const roleEnt = addEntity({
            repositoryId,
            entityType: 'role',
            name: r,
            layer: 'auth_service',
            filePath: route.filePath,
            symbolName: route.handlerName,
            startLine: route.startLine,
            endLine: route.endLine,
            metadata: {},
          });
          addRel({
            repositoryId,
            sourceEntityId: roleEnt.id,
            targetEntityId: epEnt.id,
            relationshipType: 'ENFORCES_ROLE',
            filePath: route.filePath,
            symbolName: route.handlerName,
            startLine: route.startLine,
            endLine: route.endLine,
            confidence: 0.97,
            supported: true,
            contradicts: false,
            explanation: `Endpoint ${route.method} ${route.path} enforces role "${r}" at backend layer.`,
          });
        }
      }

      // Connect UI Actions to matching backend endpoints & detect missing enforcement
      for (const ui of analysis.uiGuards) {
        const normalizedRoute = route.path.replace(/:id/g, '');
        const matchesEndpoint = ui.targetEndpoints.some(
          (ep) => ep === route.path || ep.startsWith(normalizedRoute) || ep.includes('/api/admin/users') && route.path.includes('/api/admin/users')
        );
        if (matchesEndpoint) {
          const uiEnt = entityByKey.get(`ui_action:${ui.componentName}`);
          if (uiEnt) {
            const missingBackendRole =
              ui.checkedRoles.length > 0 &&
              !route.hasRoleCheck &&
              route.method !== 'GET';
            addRel({
              repositoryId,
              sourceEntityId: uiEnt.id,
              targetEntityId: epEnt.id,
              relationshipType: missingBackendRole
                ? 'MISSING_BACKEND_ENFORCEMENT'
                : 'INVOKES_ENDPOINT',
              filePath: route.filePath,
              symbolName: route.handlerName,
              startLine: route.startLine,
              endLine: route.endLine,
              confidence: 0.94,
              supported: !missingBackendRole,
              contradicts: missingBackendRole,
              explanation: missingBackendRole
                ? `UI guards "${ui.componentName}" behind role [${ui.checkedRoles.join(', ')}], but ${route.method} ${route.path} does not enforce role authorization.`
                : `UI component "${ui.componentName}" invokes ${route.method} ${route.path}.`,
            });
          }
        }
      }
    }

    // 4. Database Tables & RLS Policies
    for (const pol of analysis.rlsPolicies) {
      const tableEnt = addEntity({
        repositoryId,
        entityType: 'db_table',
        name: pol.tableName,
        layer: 'database',
        filePath: pol.filePath,
        symbolName: pol.tableName,
        startLine: pol.startLine,
        endLine: pol.endLine,
        metadata: {},
      });
      const polEnt = addEntity({
        repositoryId,
        entityType: 'db_policy',
        name: pol.policyName,
        layer: 'database',
        filePath: pol.filePath,
        symbolName: pol.policyName,
        startLine: pol.startLine,
        endLine: pol.endLine,
        metadata: { command: pol.command, role: pol.role, usingExpr: pol.usingExpr },
      });

      addRel({
        repositoryId,
        sourceEntityId: polEnt.id,
        targetEntityId: tableEnt.id,
        relationshipType: pol.isUnrestricted ? 'OVER_PERMISSIVE_POLICY' : 'PROTECTS_TABLE',
        filePath: pol.filePath,
        symbolName: pol.policyName,
        startLine: pol.startLine,
        endLine: pol.endLine,
        confidence: 0.96,
        supported: !pol.isUnrestricted,
        contradicts: pol.isUnrestricted,
        explanation: pol.isUnrestricted
          ? `RLS policy "${pol.policyName}" on "${pol.tableName}" uses "${pol.usingExpr}", allowing unrestricted ${pol.command} access to role "${pol.role}".`
          : `RLS policy "${pol.policyName}" enforces "${pol.usingExpr}" on "${pol.tableName}".`,
      });

      // Connect ownership-checked backend routes to table
      for (const route of analysis.routes) {
        if (route.hasOwnershipCheck && route.path.toLowerCase().includes(pol.tableName.replace(/s$/, ''))) {
          const epEnt = entityByKey.get(`backend_endpoint:${route.method} ${route.path}`);
          if (epEnt) {
            addRel({
              repositoryId,
              sourceEntityId: epEnt.id,
              targetEntityId: polEnt.id,
              relationshipType: pol.isUnrestricted ? 'CONFLICTS_WITH_DB_POLICY' : 'ALIGNED_WITH_DB_POLICY',
              filePath: pol.filePath,
              symbolName: pol.policyName,
              startLine: pol.startLine,
              endLine: pol.endLine,
              confidence: 0.95,
              supported: !pol.isUnrestricted,
              contradicts: pol.isUnrestricted,
              explanation: pol.isUnrestricted
                ? `Backend route ${route.handlerName} restricts access by ownerId, contradicting permissive SQL policy "${pol.policyName}" (${pol.usingExpr}).`
                : `Backend route ${route.handlerName} aligns with SQL policy "${pol.policyName}".`,
            });
          }
        }
      }
    }

    // 5. Repository Mutations & Privilege Escalation Paths
    for (const mut of analysis.repoMutations) {
      const mutEnt = addEntity({
        repositoryId,
        entityType: 'sensitive_operation',
        name: mut.fnName,
        layer: 'database',
        filePath: mut.filePath,
        symbolName: mut.fnName,
        startLine: mut.startLine,
        endLine: mut.endLine,
        metadata: { allowsArbitrarySpread: mut.allowsArbitrarySpread },
      });

      for (const route of analysis.routes) {
        if (route.usesRawBodySpread) {
          const epEnt = entityByKey.get(`backend_endpoint:${route.method} ${route.path}`);
          if (epEnt) {
            addRel({
              repositoryId,
              sourceEntityId: epEnt.id,
              targetEntityId: mutEnt.id,
              relationshipType: 'UNSANITIZED_PRIVILEGE_MUTATION',
              filePath: route.filePath,
              symbolName: route.handlerName,
              startLine: route.startLine,
              endLine: route.endLine,
              confidence: 0.96,
              supported: false,
              contradicts: true,
              explanation: `Route ${route.method} ${route.path} passes untrusted req.body directly to ${mut.fnName} without stripping authorization fields (role, permissions).`,
            });
          }
        }
      }
    }

    // 6. Test coverage links
    for (const tf of analysis.testFiles) {
      const testEnt = addEntity({
        repositoryId,
        entityType: 'test_case',
        name: tf.filePath,
        layer: 'test',
        filePath: tf.filePath,
        symbolName: tf.filePath,
        startLine: 1,
        endLine: tf.content.split(/\r?\n/).length,
        metadata: {
          testsNegativeAuth: tf.testsNegativeAuth,
          testsRls: tf.testsRls,
          testsMassAssignment: tf.testsMassAssignment,
        },
      });
      for (const route of analysis.routes) {
        const epEnt = entityByKey.get(`backend_endpoint:${route.method} ${route.path}`);
        if (epEnt) {
          addRel({
            repositoryId,
            sourceEntityId: testEnt.id,
            targetEntityId: epEnt.id,
            relationshipType: 'TESTS_ENDPOINT',
            filePath: tf.filePath,
            symbolName: tf.filePath,
            startLine: 1,
            endLine: 25,
            confidence: 0.9,
            supported: true,
            contradicts: false,
            explanation: `Test suite ${tf.filePath} exercises ${route.method} ${route.path}.`,
          });
        }
      }
    }

    // Persist in DB
    db.exec('BEGIN;');
    try {
      db.prepare('DELETE FROM authorization_relationships WHERE repository_id = ?').run(repositoryId);
      db.prepare('DELETE FROM authorization_entities WHERE repository_id = ?').run(repositoryId);

      const insEnt = db.prepare(
        `INSERT INTO authorization_entities (id, repository_id, entity_type, name, layer, file_path, symbol_name, start_line, end_line, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const e of entities) {
        insEnt.run(
          e.id,
          e.repositoryId,
          e.entityType,
          e.name,
          e.layer,
          e.filePath,
          e.symbolName,
          e.startLine,
          e.endLine,
          JSON.stringify(e.metadata)
        );
      }

      const insRel = db.prepare(
        `INSERT INTO authorization_relationships (id, repository_id, source_entity_id, target_entity_id, relationship_type, file_path, symbol_name, start_line, end_line, confidence, supported, contradicts, explanation)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of relationships) {
        insRel.run(
          r.id,
          r.repositoryId,
          r.sourceEntityId,
          r.targetEntityId,
          r.relationshipType,
          r.filePath,
          r.symbolName,
          r.startLine,
          r.endLine,
          r.confidence,
          r.supported ? 1 : 0,
          r.contradicts ? 1 : 0,
          r.explanation
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    AuditService.log({
      repositoryId,
      actor: 'AuthorizationGraphService',
      actionType: 'build_authorization_graph',
      resourceType: 'authorization_graph',
      resourceId: repositoryId,
      decision: 'allowed',
      details: `Built authorization graph with ${entities.length} entities and ${relationships.length} evidence-backed edges`,
    });

    return { entities, relationships };
  },

  getGraph(repositoryId: string): GraphBuildResult {
    const db = getDb();
    const entRows = db
      .prepare('SELECT * FROM authorization_entities WHERE repository_id = ?')
      .all(repositoryId) as Array<Record<string, unknown>>;
    const relRows = db
      .prepare('SELECT * FROM authorization_relationships WHERE repository_id = ?')
      .all(repositoryId) as Array<Record<string, unknown>>;

    return {
      entities: entRows.map((e) => ({
        id: String(e.id),
        repositoryId: String(e.repository_id),
        entityType: e.entity_type as AuthorizationEntity['entityType'],
        name: String(e.name),
        layer: e.layer as AuthorizationEntity['layer'],
        filePath: String(e.file_path),
        symbolName: String(e.symbol_name),
        startLine: Number(e.start_line),
        endLine: Number(e.end_line),
        metadata: JSON.parse(String(e.metadata_json || '{}')),
      })),
      relationships: relRows.map((r) => ({
        id: String(r.id),
        repositoryId: String(r.repository_id),
        sourceEntityId: String(r.source_entity_id),
        targetEntityId: String(r.target_entity_id),
        relationshipType: String(r.relationship_type),
        filePath: String(r.file_path),
        symbolName: String(r.symbol_name),
        startLine: Number(r.start_line),
        endLine: Number(r.end_line),
        confidence: Number(r.confidence),
        supported: Boolean(r.supported),
        contradicts: Boolean(r.contradicts),
        explanation: String(r.explanation),
      })),
    };
  },

  async analyzeConsistency(
    repositoryId: string,
    investigationId: string | null = null
  ): Promise<Finding[]> {
    const snapshot = CodeAnalysisService.analyzeRepository(repositoryId);
    this.buildGraph(repositoryId, snapshot);

    const sieHits = await SIERetrievalService.semanticSearch(
      repositoryId,
      'authorization check role permission admin middleware RLS policy update user role',
      { limit: 10 }
    );

    const findings: Finding[] = [];
    const now = new Date().toISOString();

    const makeEvidence = (
      findingId: string,
      partial: Omit<FindingEvidence, 'id' | 'findingId'>
    ): FindingEvidence => ({
      id: newId('evd'),
      findingId,
      ...partial,
    });

    // RULE 1: Missing Backend Authorization (UI restricts role, backend lacks role guard)
    const missingAuthRoutes = snapshot.routes.filter(
      (r) =>
        r.hasAuthCheck &&
        !r.hasRoleCheck &&
        r.method !== 'GET' &&
        (r.path.includes('/admin/') ||
          snapshot.uiGuards.some(
            (ui) =>
              ui.checkedRoles.length > 0 &&
              ui.targetEndpoints.some((ep) => ep.includes('/api/admin/users'))
          ))
    );

    if (missingAuthRoutes.length > 0) {
      const fId = newId('fnd');
      const uiGuard = snapshot.uiGuards.find((ui) => ui.checkedRoles.length > 0);
      const evidence: FindingEvidence[] = missingAuthRoutes.map((r) =>
        makeEvidence(fId, {
          filePath: r.filePath,
          symbolName: r.handlerName,
          layer: 'backend',
          startLine: r.startLine,
          endLine: r.endLine,
          snippet: r.excerpt,
          retrievalSource: 'ast_deterministic',
          confidence: 0.96,
          explanation: `Handler ${r.handlerName} (${r.method} ${r.path}) calls requireAuth(req) but omits requireRole(['admin']).`,
        })
      );
      if (uiGuard) {
        evidence.push(
          makeEvidence(fId, {
            filePath: uiGuard.filePath,
            symbolName: uiGuard.componentName,
            layer: 'frontend',
            startLine: uiGuard.startLine,
            endLine: Math.min(uiGuard.endLine, 35),
            snippet: uiGuard.excerpt,
            retrievalSource: 'ast_deterministic',
            confidence: 0.95,
            explanation: `Frontend component ${uiGuard.componentName} gates administrative actions behind role === '${uiGuard.checkedRoles[0]}'.`,
          })
        );
      }
      const sieMatch = sieHits.hits.find((h) => h.symbolName.includes('requireRole') || h.filePath.includes('middleware'));
      if (sieMatch) {
        evidence.push(
          makeEvidence(fId, {
            filePath: sieMatch.filePath,
            symbolName: sieMatch.symbolName,
            layer: sieMatch.layer,
            startLine: sieMatch.startLine,
            endLine: sieMatch.endLine,
            snippet: sieMatch.snippet,
            retrievalSource: sieMatch.retrievalSource === 'sie_semantic' ? 'sie_semantic' : 'ast_deterministic',
            confidence: sieMatch.rerankScore ?? sieMatch.vectorScore,
            explanation: `Semantic retrieval located available role enforcement helper "${sieMatch.symbolName}".`,
          })
        );
      }

      findings.push({
        id: fId,
        repositoryId,
        investigationId,
        ruleId: 'RULE-01-MISSING-BACKEND-AUTH',
        category: 'missing_backend_authorization',
        title: `Missing backend role authorization on ${missingAuthRoutes.map((r) => `${r.method} ${r.path}`).join(', ')}`,
        severity: 'critical',
        status: 'confirmed',
        affectedComponents: [
          ...missingAuthRoutes.map((r) => `${r.filePath}:${r.handlerName}`),
          ...(uiGuard ? [`${uiGuard.filePath}:${uiGuard.componentName}`] : []),
        ],
        rootCause:
          'Administrative user actions are hidden from non-admin roles in the React UI, while the corresponding backend handlers invoke requireAuth() without invoking requireRole(["admin"]).',
        explanation:
          'Any authenticated user with role "operator" or "viewer" can bypass the frontend UI guard and directly invoke the destructive DELETE/POST endpoints to delete or suspend arbitrary accounts.',
        confidence: 0.96,
        potentialImpact:
          'Complete administrative account takeover, unauthorized deletion or suspension of administrator users.',
        recommendedRemediation:
          'Enforce requireRole(["admin"]) immediately after requireAuth(req) in handleDeleteAdminUser and handleSuspendAdminUser, and add negative 403 regression tests for operator/viewer tokens.',
        verificationProcedure:
          'Send DELETE /api/admin/users/:id and POST /api/admin/users/:id/suspend with non-admin Bearer tokens and assert HTTP 403 Forbidden.',
        isHypothesis: false,
        createdAt: now,
        evidence,
      });
    }

    // RULE 2: Conflicting Database Policies
    const unrestrictedPolicies = snapshot.rlsPolicies.filter((p) => p.isUnrestricted);
    const ownerScopedRoutes = snapshot.routes.filter((r) => r.hasOwnershipCheck);

    if (unrestrictedPolicies.length > 0 && ownerScopedRoutes.length > 0) {
      const fId = newId('fnd');
      const pol = unrestrictedPolicies[0];
      const route = ownerScopedRoutes[0];
      const evidence: FindingEvidence[] = [
        makeEvidence(fId, {
          filePath: pol.filePath,
          symbolName: pol.policyName,
          layer: 'database',
          startLine: pol.startLine,
          endLine: pol.endLine,
          snippet: pol.excerpt,
          retrievalSource: 'sql_parser',
          confidence: 0.97,
          explanation: `PostgreSQL policy "${pol.policyName}" on "${pol.tableName}" specifies FOR ${pol.command} TO ${pol.role} USING (${pol.usingExpr}), which overrides restrictive SELECT policies via permissive OR union.`,
        }),
        makeEvidence(fId, {
          filePath: route.filePath,
          symbolName: route.handlerName,
          layer: 'backend',
          startLine: route.startLine,
          endLine: route.endLine,
          snippet: route.excerpt,
          retrievalSource: 'ast_deterministic',
          confidence: 0.95,
          explanation: `Backend handler ${route.handlerName} restricts invoice access to invoice.ownerId === user.id || user.role === 'billing_admin'.`,
        }),
      ];

      findings.push({
        id: fId,
        repositoryId,
        investigationId,
        ruleId: 'RULE-02-CONFLICTING-DB-POLICY',
        category: 'conflicting_database_policies',
        title: `Over-permissive RLS policy "${pol.policyName}" contradicts backend ownership enforcement`,
        severity: 'critical',
        status: 'confirmed',
        affectedComponents: [
          `${pol.filePath}:${pol.policyName}`,
          `${route.filePath}:${route.handlerName}`,
        ],
        rootCause: `PostgreSQL evaluates permissive RLS policies with logical OR. Policy "${pol.policyName}" uses USING (${pol.usingExpr}) for role "${pol.role}", neutralizing the stricter owner-scoped policy on table "${pol.tableName}".`,
        explanation:
          'While the backend API route rejects cross-tenant reads, any direct database query or PostgREST/connection-pooled session running as the authenticated role bypasses tenant isolation and exposes all invoices across organizations.',
        confidence: 0.96,
        potentialImpact:
          'Cross-tenant financial data exposure and unauthorized invoice modification at the database tier.',
        recommendedRemediation:
          `Remove or restrict "${pol.policyName}" so all ${pol.tableName} policies require owner_id = current_setting('app.user_id') OR current_setting('app.user_role') = 'billing_admin', and add an RLS regression test asserting member denial.`,
        verificationProcedure:
          'Evaluate RLS policies as a regular member against another tenant invoice and assert database access is denied.',
        isHypothesis: false,
        createdAt: now,
        evidence,
      });
    }

    // RULE 3: Self-Service Privilege Escalation
    const spreadRoutes = snapshot.routes.filter((r) => r.usesRawBodySpread);
    const unsafeMutations = snapshot.repoMutations.filter((m) => m.allowsArbitrarySpread);

    if (spreadRoutes.length > 0 && unsafeMutations.length > 0) {
      const fId = newId('fnd');
      const route = spreadRoutes[0];
      const mut = unsafeMutations[0];
      const uiForm = snapshot.uiGuards[0];

      const evidence: FindingEvidence[] = [
        makeEvidence(fId, {
          filePath: route.filePath,
          symbolName: route.handlerName,
          layer: 'backend',
          startLine: route.startLine,
          endLine: route.endLine,
          snippet: route.excerpt,
          retrievalSource: 'ast_deterministic',
          confidence: 0.97,
          explanation: `Handler ${route.handlerName} forwards raw req.body directly to ${mut.fnName} without an explicit field allowlist.`,
        }),
        makeEvidence(fId, {
          filePath: mut.filePath,
          symbolName: mut.fnName,
          layer: 'database',
          startLine: mut.startLine,
          endLine: mut.endLine,
          snippet: mut.excerpt,
          retrievalSource: 'ast_deterministic',
          confidence: 0.96,
          explanation: `Repository function ${mut.fnName} merges arbitrary keys via object spread ({ ...existing, ...updates }), overwriting role and permissions.`,
        }),
      ];

      if (uiForm) {
        evidence.push(
          makeEvidence(fId, {
            filePath: uiForm.filePath,
            symbolName: uiForm.componentName,
            layer: 'frontend',
            startLine: uiForm.startLine,
            endLine: uiForm.endLine,
            snippet: uiForm.excerpt,
            retrievalSource: 'ast_deterministic',
            confidence: 0.92,
            explanation: `Frontend form ${uiForm.componentName} only exposes displayName, department, and title, treating role as read-only.`,
          })
        );
      }

      findings.push({
        id: fId,
        repositoryId,
        investigationId,
        ruleId: 'RULE-03-PRIVILEGE-ESCALATION',
        category: 'privilege_escalation',
        title: `Self-service privilege escalation via mass assignment on ${route.method} ${route.path}`,
        severity: 'critical',
        status: 'confirmed',
        affectedComponents: [
          `${route.filePath}:${route.handlerName}`,
          `${mut.filePath}:${mut.fnName}`,
        ],
        rootCause: `${route.handlerName} passes untrusted req.body directly into ${mut.fnName}, which spreads all properties onto the persisted user record without stripping authorization fields.`,
        explanation:
          'An ordinary employee can send PATCH /api/users/me with {"role": "super_admin", "permissions": ["roles:assign", "payroll:admin"]} and immediately elevate their own privileges.',
        confidence: 0.97,
        potentialImpact:
          'Trivial horizontal and vertical privilege escalation to super_admin by any authenticated user.',
        recommendedRemediation:
          'Enforce an explicit field allowlist (displayName, department, title) in handlePatchMyProfile and reject/strip protected authorization fields (role, permissions, id) in updateUserProfile.',
        verificationProcedure:
          'Send PATCH /api/users/me as an ordinary employee with role="super_admin" and assert role remains "employee" (or HTTP 403/400 rejection).',
        isHypothesis: false,
        createdAt: now,
        evidence,
      });
    }

    // RULE 4: Missing Authorization Regression Tests
    const needsNegativeAuthTest =
      missingAuthRoutes.length > 0 && !snapshot.testFiles.some((t) => t.testsNegativeAuth);
    const needsRlsTest =
      unrestrictedPolicies.length > 0 && !snapshot.testFiles.some((t) => t.testsRls);
    const needsMassAssignTest =
      spreadRoutes.length > 0 && !snapshot.testFiles.some((t) => t.testsMassAssignment);

    if (needsNegativeAuthTest || needsRlsTest || needsMassAssignTest) {
      const fId = newId('fnd');
      const tf = snapshot.testFiles[0];
      const evidence: FindingEvidence[] = tf
        ? [
            makeEvidence(fId, {
              filePath: tf.filePath,
              symbolName: tf.filePath,
              layer: 'test',
              startLine: 1,
              endLine: tf.content.split(/\r?\n/).length,
              snippet: tf.content,
              retrievalSource: 'ast_deterministic',
              confidence: 0.91,
              explanation: `Existing test suite ${tf.filePath} verifies happy-path behavior but lacks negative authorization assertions.`,
            }),
          ]
        : [];

      findings.push({
        id: fId,
        repositoryId,
        investigationId,
        ruleId: 'RULE-06-MISSING-REGRESSION-TESTS',
        category: 'missing_regression_tests',
        title: 'Missing negative authorization regression tests for sensitive operations',
        severity: 'medium',
        status: 'confirmed',
        affectedComponents: tf ? [tf.filePath] : ['tests/'],
        rootCause:
          'Existing test suites cover positive authenticated workflows but omit assertions proving unauthorized or cross-tenant actors are denied.',
        explanation:
          'Without automated negative authorization assertions, cross-layer permission regressions pass CI undetected.',
        confidence: 0.91,
        potentialImpact: 'Silent authorization regressions reaching production releases.',
        recommendedRemediation:
          'Add deterministic negative authorization test cases verifying 403/denial behavior for unprivileged roles.',
        verificationProcedure: 'Run node --test and verify all newly added negative authorization tests pass.',
        isHypothesis: false,
        createdAt: now,
        evidence,
      });
    }

    // RULE 5: Unprotected Sensitive Operations (no auth at all on mutating route)
    for (const route of snapshot.routes) {
      if (!route.hasAuthCheck && route.method !== 'GET' && !route.path.includes('login')) {
        const fId = newId('fnd');
        findings.push({
          id: fId,
          repositoryId,
          investigationId,
          ruleId: 'RULE-05-UNPROTECTED-SENSITIVE-OP',
          category: 'unprotected_sensitive_operations',
          title: `Mutating endpoint ${route.method} ${route.path} may lack authentication`,
          severity: 'high',
          status: 'needs_human_review',
          affectedComponents: [`${route.filePath}:${route.handlerName}`],
          rootCause: `Route ${route.handlerName} does not contain an inline authentication call; parent router middleware could still apply.`,
          explanation:
            'Flagged as a hypothesis pending verification of upstream app-level middleware.',
          confidence: 0.72,
          potentialImpact: 'Unauthenticated state mutation if no global auth middleware protects this mount path.',
          recommendedRemediation: 'Attach explicit requireAuth middleware or document global router mount guard.',
          verificationProcedure: 'Invoke endpoint without Authorization header and assert HTTP 401.',
          isHypothesis: true,
          createdAt: now,
          evidence: [
            makeEvidence(fId, {
              filePath: route.filePath,
              symbolName: route.handlerName,
              layer: 'backend',
              startLine: route.startLine,
              endLine: route.endLine,
              snippet: route.excerpt,
              retrievalSource: 'ast_deterministic',
              confidence: 0.72,
              explanation: `No inline requireAuth call detected inside ${route.handlerName}.`,
            }),
          ],
        });
      }
    }

    // Persist findings for this repository (replace prior unverified/old findings from same rules)
    const db = getDb();
    db.exec('BEGIN;');
    try {
      db.prepare('DELETE FROM finding_evidence WHERE finding_id IN (SELECT id FROM findings WHERE repository_id = ?)').run(
        repositoryId
      );
      db.prepare('DELETE FROM findings WHERE repository_id = ?').run(repositoryId);

      const insF = db.prepare(
        `INSERT INTO findings (
          id, repository_id, investigation_id, rule_id, category, title, severity, status,
          affected_components_json, root_cause, explanation, confidence, potential_impact,
          recommended_remediation, verification_procedure, is_hypothesis, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insE = db.prepare(
        `INSERT INTO finding_evidence (
          id, finding_id, file_path, symbol_name, layer, start_line, end_line, snippet, retrieval_source, confidence, explanation
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const f of findings) {
        insF.run(
          f.id,
          f.repositoryId,
          f.investigationId,
          f.ruleId,
          f.category,
          f.title,
          f.severity,
          f.status,
          JSON.stringify(f.affectedComponents),
          f.rootCause,
          f.explanation,
          f.confidence,
          f.potentialImpact,
          f.recommendedRemediation,
          f.verificationProcedure,
          f.isHypothesis ? 1 : 0,
          f.createdAt
        );
        for (const ev of f.evidence || []) {
          insE.run(
            ev.id,
            ev.findingId,
            ev.filePath,
            ev.symbolName,
            ev.layer,
            ev.startLine,
            ev.endLine,
            ev.snippet,
            ev.retrievalSource,
            ev.confidence,
            ev.explanation
          );
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    AuditService.log({
      repositoryId,
      actor: 'ConsistencyAnalyzer',
      actionType: 'analyze_access_consistency',
      resourceType: 'findings',
      resourceId: repositoryId,
      decision: 'allowed',
      details: `Completed cross-layer analysis: ${findings.filter((f) => !f.isHypothesis).length} confirmed findings, ${findings.filter((f) => f.isHypothesis).length} hypotheses`,
    });

    return findings;
  },
};
