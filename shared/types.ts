export type RepoSourceType = 'git' | 'zip' | 'local_fixture';

export type IndexingStatus = 'pending' | 'indexing' | 'indexed' | 'failed';

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export type FindingStatus =
  | 'detected'
  | 'confirmed'
  | 'needs_human_review'
  | 'repaired'
  | 'verified'
  | 'verification_failed'
  | 'dismissed';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type VerificationStatus = 'pending' | 'running' | 'passed' | 'failed';

export type AuthLayer =
  | 'frontend'
  | 'backend'
  | 'middleware'
  | 'auth_service'
  | 'database'
  | 'config'
  | 'test';

export type EntityType =
  | 'user'
  | 'role'
  | 'permission'
  | 'frontend_route'
  | 'ui_action'
  | 'backend_endpoint'
  | 'middleware'
  | 'db_table'
  | 'db_policy'
  | 'sensitive_operation'
  | 'test_case';

export interface Repository {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  sourceType: RepoSourceType;
  sourceUrl: string | null;
  localPath: string;
  defaultBranch: string;
  isSyntheticFixture: boolean;
  indexingStatus: IndexingStatus;
  indexingProgress: number;
  totalFiles: number;
  relevantLines: number;
  languages: string[];
  frameworks: string[];
  sieIndexedCount: number;
  lastIndexedAt: string | null;
  createdAt: string;
}

export interface RepositoryVersion {
  id: string;
  repositoryId: string;
  commitHash: string;
  branchName: string;
  indexedAt: string;
}

export interface IndexedFile {
  id: string;
  repositoryId: string;
  versionId: string;
  filePath: string;
  language: string;
  layer: AuthLayer;
  lineCount: number;
  byteSize: number;
  sha256: string;
  isTest: boolean;
}

export interface CodeSymbol {
  id: string;
  repositoryId: string;
  fileId: string;
  filePath: string;
  symbolName: string;
  symbolKind: string;
  layer: AuthLayer;
  language: string;
  startLine: number;
  endLine: number;
  signature: string;
  excerpt: string;
  authRelevant: boolean;
}

export interface AuthorizationEntity {
  id: string;
  repositoryId: string;
  entityType: EntityType;
  name: string;
  layer: AuthLayer;
  filePath: string;
  symbolName: string;
  startLine: number;
  endLine: number;
  metadata: Record<string, unknown>;
}

export interface AuthorizationRelationship {
  id: string;
  repositoryId: string;
  sourceEntityId: string;
  targetEntityId: string;
  relationshipType: string;
  filePath: string;
  symbolName: string;
  startLine: number;
  endLine: number;
  confidence: number;
  supported: boolean;
  contradicts: boolean;
  explanation: string;
}

export interface Investigation {
  id: string;
  repositoryId: string;
  title: string;
  objective: string;
  status: 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed';
  agentModel: string;
  sieMode: 'live_sie' | 'local_fallback';
  planSummary: string;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  errorMessage: string | null;
}

export interface InvestigationStep {
  id: string;
  investigationId: string;
  stepOrder: number;
  title: string;
  description: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'skipped';
  reasoning: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ToolExecution {
  id: string;
  investigationId: string;
  stepId: string | null;
  toolName: string;
  argumentsJson: string;
  resultSummary: string;
  resultJson: string;
  status: 'success' | 'error' | 'blocked';
  durationMs: number;
  executedAt: string;
}

export interface FindingEvidence {
  id: string;
  findingId: string;
  filePath: string;
  symbolName: string;
  layer: AuthLayer;
  startLine: number;
  endLine: number;
  snippet: string;
  retrievalSource: 'sie_semantic' | 'ast_deterministic' | 'sql_parser' | 'graph_analysis';
  confidence: number;
  explanation: string;
}

export interface Finding {
  id: string;
  repositoryId: string;
  investigationId: string | null;
  ruleId: string;
  category:
    | 'missing_backend_authorization'
    | 'conflicting_database_policies'
    | 'privilege_escalation'
    | 'inconsistent_role_definitions'
    | 'unprotected_sensitive_operations'
    | 'missing_regression_tests';
  title: string;
  severity: Severity;
  status: FindingStatus;
  affectedComponents: string[];
  rootCause: string;
  explanation: string;
  confidence: number;
  potentialImpact: string;
  recommendedRemediation: string;
  verificationProcedure: string;
  isHypothesis: boolean;
  createdAt: string;
  evidence?: FindingEvidence[];
}

export interface Patch {
  id: string;
  repairPlanId: string;
  repositoryId: string;
  filePath: string;
  changeType: 'modify' | 'create';
  originalContent: string;
  proposedContent: string;
  unifiedDiff: string;
  rationale: string;
  isRegressionTest: boolean;
}

export interface RepairPlan {
  id: string;
  findingId: string;
  repositoryId: string;
  investigationId: string | null;
  title: string;
  summary: string;
  riskNotes: string;
  status: 'draft' | 'awaiting_approval' | 'approved' | 'rejected' | 'applied' | 'failed';
  isolatedBranch: string | null;
  isolatedWorkspacePath: string | null;
  createdAt: string;
  patches?: Patch[];
  approval?: Approval | null;
}

export interface Approval {
  id: string;
  repairPlanId: string;
  repositoryId: string;
  requestedAction: string;
  requestedBy: string;
  decidedBy: string | null;
  status: ApprovalStatus;
  comment: string | null;
  requestedAt: string;
  decidedAt: string | null;
}

export interface VerificationRun {
  id: string;
  repairPlanId: string;
  repositoryId: string;
  isolatedWorkspacePath: string;
  commands: string[];
  status: VerificationStatus;
  exitCode: number | null;
  testsPassed: number;
  testsFailed: number;
  buildPassed: boolean | null;
  durationMs: number;
  outputLog: string;
  executedAt: string;
}

export interface AuditLog {
  id: string;
  repositoryId: string | null;
  actor: string;
  actionType: string;
  resourceType: string;
  resourceId: string;
  decision: 'allowed' | 'approved' | 'rejected' | 'blocked';
  details: string;
  createdAt: string;
}

export interface SIEHealthStatus {
  configured: boolean;
  reachable: boolean;
  baseUrl: string;
  mode: 'live_sie' | 'local_fallback';
  encodeModel: string;
  scoreModel: string;
  lastError: string | null;
  checkedAt: string;
  vectorStats?: {
    liveSieVectors: number;
    fallbackVectors: number;
    repositoriesSynced: number;
    totalRepositories: number;
  };
}

export interface SemanticSearchHit {
  symbolId: string;
  repositoryId: string;
  filePath: string;
  symbolName: string;
  layer: AuthLayer;
  language: string;
  startLine: number;
  endLine: number;
  snippet: string;
  vectorScore: number;
  rerankScore: number | null;
  retrievalSource: 'sie_semantic' | 'local_fallback';
}

export interface BenchmarkMetrics {
  id: string;
  runAt: string;
  fixturesEvaluated: number;
  precision: number;
  recall: number;
  falsePositiveRate: number;
  evidenceAccuracy: number;
  repairSuccessRate: number;
  regressionTestPassRate: number;
  avgInvestigationMs: number;
  unsafeActionsBlocked: number;
  details: Array<{
    fixtureName: string;
    expectedCategory: string;
    detected: boolean;
    evidenceMatched: boolean;
    repaired: boolean;
    verified: boolean;
    durationMs: number;
  }>;
}

export interface OverviewStats {
  connectedRepositories: number;
  indexedSourceLines: number;
  activeInvestigations: number;
  confirmedFindings: number;
  unverifiedHypotheses: number;
  approvedRepairs: number;
  successfulVerificationRate: number;
  unsafeActionsBlocked: number;
}

export interface FindingsTrendPoint {
  date: string;
  label: string;
  openFindings: number;
  resolvedFindings: number;
  totalFindings: number;
}
