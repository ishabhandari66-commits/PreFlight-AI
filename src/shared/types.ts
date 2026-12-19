import { z } from 'zod';

// ============================================================================
// 1. Workflow Statuses, Evidence Confidence & Feasibility Enums
// ============================================================================

export const WorkflowStatusSchema = z.enum([
  'feedback_received',
  'analysis_pending',
  'analysing',
  'assessment_ready',
  'human_review',
  'investigation_required',
  'solution_selected',
  'in_progress',
  'outcome_recorded',
  'analysis_failed',
]);
export type WorkflowStatus = z.infer<typeof WorkflowStatusSchema>;
export type PanelWorkflowStatus = WorkflowStatus;

export const ConfidenceLevelSchema = z.enum(['Confirmed', 'Likely', 'Unknown']);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const FeasibilityStatusSchema = z.enum([
  'solvable',
  'possibly_solvable',
  'insufficient_information',
  'not_currently_feasible',
]);
export type FeasibilityStatus = z.infer<typeof FeasibilityStatusSchema>;

export const SeveritySchema = z.enum([
  'low',
  'medium',
  'high',
  'critical',
  'unknown',
]);
export type SeverityLevel = z.infer<typeof SeveritySchema>;

export const SourceAvailabilitySchema = z.enum([
  'available',
  'unavailable',
  'checking',
]);
export type SourceAvailability = z.infer<typeof SourceAvailabilitySchema>;

export const HistoricalOutcomeStatusSchema = z.enum([
  'Successful',
  'Failed',
  'Partially successful',
  'Reverted',
  'Not attempted',
  'Unknown',
]);
export type HistoricalOutcomeStatus = z.infer<typeof HistoricalOutcomeStatusSchema>;

export const ProvenanceTypeSchema = z.enum(['human-confirmed', 'ai-inferred']);
export type ProvenanceType = z.infer<typeof ProvenanceTypeSchema>;

export const LevelSchema = z.enum(['low', 'medium', 'high']);
export type RelativeLevel = z.infer<typeof LevelSchema>;

// ============================================================================
// 2. Canonical Error Shape
// ============================================================================

export const ApiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  correlationId: z.string().optional(),
  retryable: z.boolean().default(false),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ============================================================================
// 3. Customer Feedback Intake Payload (Step 1 & 2)
// ============================================================================

export const CustomerFeedbackPayloadSchema = z.object({
  feedbackId: z.string().trim().min(3).max(120),
  source: z.string().trim().min(1).max(80).default('product-feedback-form'),
  productArea: z.string().trim().min(1).max(100),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(10000),
  stepsToReproduce: z.array(z.string().trim().min(1).max(500)).max(25).default([]),
  severity: SeveritySchema.default('unknown'),
  additionalContext: z.string().trim().max(4000).optional(),
  createdAt: z.string().datetime({ offset: true }).optional(),
});
export type CustomerFeedbackPayload = z.infer<typeof CustomerFeedbackPayloadSchema>;

// Relaxed intake schema where feedbackId & createdAt may be auto-generated server-side
export const FeedbackIntakeRequestSchema = CustomerFeedbackPayloadSchema.extend({
  feedbackId: z.string().trim().min(3).max(120).optional(),
  createdAt: z.string().datetime({ offset: true }).optional(),
});
export type FeedbackIntakeRequest = z.infer<typeof FeedbackIntakeRequestSchema>;

// ============================================================================
// 4. Context Retrieval Types (Jira, Confluence, Bitbucket Cloud)
// ============================================================================

export const SourceStatusDetailSchema = z.object({
  availability: SourceAvailabilitySchema,
  reason: z.string().optional(),
  itemCount: z.number().int().min(0).default(0),
  checkedAt: z.string(),
});
export type SourceStatusDetail = z.infer<typeof SourceStatusDetailSchema>;

export const JiraContextIssueSchema = z.object({
  key: z.string(),
  id: z.string(),
  summary: z.string(),
  status: z.string(),
  issueType: z.string().optional(),
  priority: z.string().optional(),
  labels: z.array(z.string()).default([]),
  components: z.array(z.string()).default([]),
  descriptionSnippet: z.string().optional(),
  resolution: z.string().optional(),
  updatedAt: z.string().optional(),
  url: z.string().optional(),
});
export type JiraContextIssue = z.infer<typeof JiraContextIssueSchema>;

export const ConfluenceContextPageSchema = z.object({
  id: z.string(),
  title: z.string(),
  spaceKey: z.string().optional(),
  excerpt: z.string(),
  lastUpdated: z.string().optional(),
  url: z.string().optional(),
});
export type ConfluenceContextPage = z.infer<typeof ConfluenceContextPageSchema>;

export const BitbucketContextFileSchema = z.object({
  path: z.string(),
  repository: z.string(),
  branch: z.string(),
  commitSha: z.string().optional(),
  snippet: z.string(),
  url: z.string().optional(),
});
export type BitbucketContextFile = z.infer<typeof BitbucketContextFileSchema>;

export const BitbucketContextPRSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  state: z.string(),
  summary: z.string().optional(),
  updatedAt: z.string().optional(),
  changedFiles: z.array(z.string()).default([]),
  url: z.string().optional(),
});
export type BitbucketContextPR = z.infer<typeof BitbucketContextPRSchema>;

export const BitbucketContextCommitSchema = z.object({
  hash: z.string(),
  message: z.string(),
  date: z.string().optional(),
  url: z.string().optional(),
});
export type BitbucketContextCommit = z.infer<typeof BitbucketContextCommitSchema>;

// ============================================================================
// 5. Historical Issue & Solution Repository Record (Core Feature)
// ============================================================================

export const HistoricalCorrectionSchema = z.object({
  updatedBy: z.string(),
  updatedAt: z.string(),
  previousOutcome: HistoricalOutcomeStatusSchema,
  newOutcome: HistoricalOutcomeStatusSchema,
  note: z.string(),
});
export type HistoricalCorrection = z.infer<typeof HistoricalCorrectionSchema>;

export const HistoricalIssueRecordSchema = z.object({
  // 1. Issue identity
  recordId: z.string(),
  issueKey: z.string(),
  issueId: z.string(),
  title: z.string(),
  productArea: z.string(),
  problemCategory: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  issueUrl: z.string().optional(),

  // 2. Problem fingerprint
  fingerprint: z.object({
    normalisedSummary: z.string(),
    symptoms: z.array(z.string()).default([]),
    affectedComponents: z.array(z.string()).default([]),
    errorText: z.string().default(''),
    tags: z.array(z.string()).default([]),
  }),

  // 3. Attempted solution
  attemptedSolution: z.object({
    selectedOptionId: z.string().optional(),
    approach: z.string(),
    implementationNotes: z.string().default(''),
    prUrl: z.string().optional(),
    commitSha: z.string().optional(),
    changedFiles: z.array(z.string()).default([]),
    responsibleParty: z.string().optional(),
  }),

  // 4. Outcome
  outcome: z.object({
    status: HistoricalOutcomeStatusSchema,
    summary: z.string(),
    evidence: z.string().default(''),
    recordedAt: z.string(),
  }),

  // 5. Side effects
  sideEffects: z.object({
    regressions: z.array(z.string()).default([]),
    incidents: z.array(z.string()).default([]),
    performanceChanges: z.string().default('None reported'),
    dataIssues: z.string().default('None reported'),
    dependentComponents: z.array(z.string()).default([]),
  }),

  // 6. Validation
  validation: z.object({
    testsExecuted: z.array(z.string()).default([]),
    results: z.string().default('Not specified'),
    environment: z.string().default('Not specified'),
    releaseRollbackNotes: z.string().default(''),
  }),

  // 7. Provenance
  provenance: z.object({
    recordedBy: z.string(),
    recordedAt: z.string(),
    sourceRefs: z.array(z.string()).default([]),
    provenanceType: ProvenanceTypeSchema,
    verified: z.boolean().default(true),
    corrections: z.array(HistoricalCorrectionSchema).default([]),
  }),
});
export type HistoricalIssueRecord = z.infer<typeof HistoricalIssueRecordSchema>;

export const RetrievedContextSchema = z.object({
  correlationId: z.string(),
  issueKey: z.string(),
  issueId: z.string(),
  projectKey: z.string(),
  feedback: CustomerFeedbackPayloadSchema,
  jira: z.object({
    status: SourceStatusDetailSchema,
    relatedIssues: z.array(JiraContextIssueSchema).default([]),
    components: z.array(z.string()).default([]),
    labels: z.array(z.string()).default([]),
  }),
  confluence: z.object({
    status: SourceStatusDetailSchema,
    pages: z.array(ConfluenceContextPageSchema).default([]),
  }),
  bitbucket: z.object({
    status: SourceStatusDetailSchema,
    repository: z.string().optional(),
    branch: z.string().optional(),
    commitSha: z.string().optional(),
    files: z.array(BitbucketContextFileSchema).default([]),
    pullRequests: z.array(BitbucketContextPRSchema).default([]),
    commits: z.array(BitbucketContextCommitSchema).default([]),
  }),
  historicalRecords: z.array(HistoricalIssueRecordSchema).default([]),
  retrievedAt: z.string(),
});
export type RetrievedContext = z.infer<typeof RetrievedContextSchema>;

// ============================================================================
// 6. Structured Engineering Assessment Report (10 Sections)
// ============================================================================

export const EvidenceRefSchema = z.object({
  label: z.string(),
  confidence: ConfidenceLevelSchema,
  sourceType: z
    .enum(['jira', 'confluence', 'bitbucket', 'history', 'feedback', 'inference'])
    .default('inference'),
  url: z.string().optional(),
});
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;

export const AffectedComponentSchema = z.object({
  name: z.string(),
  layer: z
    .enum(['service', 'api', 'datastore', 'module', 'boundary', 'ui'])
    .default('module'),
  confidence: ConfidenceLevelSchema,
  verified: z.boolean().default(false),
  evidence: z.string(),
  sourceUrl: z.string().optional(),
});
export type AffectedComponent = z.infer<typeof AffectedComponentSchema>;

export const CodeImpactRefSchema = z.object({
  path: z.string(),
  functions: z.array(z.string()).default([]),
  branch: z.string().optional(),
  commitSha: z.string().optional(),
  sourceUrl: z.string().optional(),
  confidence: ConfidenceLevelSchema,
  reason: z.string(),
});
export type CodeImpactRef = z.infer<typeof CodeImpactRefSchema>;

export const RiskItemSchema = z.object({
  category: z.enum([
    'regression',
    'data_consistency',
    'api_contract',
    'security',
    'performance',
    'downstream',
  ]),
  description: z.string(),
  severity: LevelSchema,
  mitigation: z.string().optional(),
});
export type RiskItem = z.infer<typeof RiskItemSchema>;

export const ValidationTestSchema = z.object({
  type: z.enum(['unit', 'integration', 'regression', 'api', 'database', 'e2e']),
  description: z.string(),
});
export type ValidationTest = z.infer<typeof ValidationTestSchema>;

export const SolutionOptionSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  howItWorks: z.string(),
  benefits: z.array(z.string()).default([]),
  prerequisites: z.array(z.string()).default([]),
  tradeOffs: z.array(z.string()).default([]),
  requiredChanges: z.array(z.string()).default([]),
  affectedFiles: z.array(z.string()).default([]),
  codeImpactDetails: z.array(CodeImpactRefSchema).default([]),
  dependencies: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  detailedRisks: z.array(RiskItemSchema).default([]),
  effort: LevelSchema,
  blastRadius: LevelSchema.default('medium'),
  regressionRisk: LevelSchema.default('medium'),
  reversibility: LevelSchema.default('medium'),
  tests: z.array(z.string()).default([]),
  validationPlan: z.array(ValidationTestSchema).default([]),
  evidence: z.array(EvidenceRefSchema).default([]),
});
export type SolutionOption = z.infer<typeof SolutionOptionSchema>;

export const HistoricalMatchSchema = z.object({
  recordId: z.string().optional(),
  issueKey: z.string(),
  title: z.string(),
  outcome: HistoricalOutcomeStatusSchema,
  attemptedApproach: z.string().optional(),
  matchReason: z.string(),
  similarityScore: z.number().min(0).max(1).optional(),
  summary: z.string(),
  changedFiles: z.array(z.string()).default([]),
  sideEffects: z.array(z.string()).default([]),
  validationResults: z.string().optional(),
  provenanceType: ProvenanceTypeSchema,
  issueUrl: z.string().optional(),
  prUrl: z.string().optional(),
  recordedAt: z.string(),
});
export type HistoricalMatch = z.infer<typeof HistoricalMatchSchema>;

export const ComparisonScoreSchema = z.object({
  optionId: z.string(),
  problemFit: LevelSchema,
  evidenceStrength: ConfidenceLevelSchema,
  effort: LevelSchema,
  codeImpact: LevelSchema,
  blastRadius: LevelSchema,
  regressionRisk: LevelSchema,
  reversibility: LevelSchema,
});
export type ComparisonScore = z.infer<typeof ComparisonScoreSchema>;

export const FeasibilityAssessmentSchema = z.object({
  status: FeasibilityStatusSchema,
  reason: z.string(),
  assumptions: z.array(z.string()).default([]),
  unknowns: z.array(z.string()).default([]),
  missingEvidence: z.array(z.string()).default([]),
});
export type FeasibilityAssessment = z.infer<typeof FeasibilityAssessmentSchema>;

export const AssessmentReportDataSchema = z.object({
  issueKey: z.string(),
  status: WorkflowStatusSchema,
  correlationId: z.string().optional(),
  providerUsed: z.string().default('deterministic-grounded'),
  problem: z.object({
    summary: z.string(),
    affectedUserJourney: z.string().default('Unspecified user workflow'),
    category: z.string(),
    severity: SeveritySchema,
    reproductionDetails: z.array(z.string()).default([]),
    feasibility: FeasibilityAssessmentSchema,
    affectedComponents: z.array(AffectedComponentSchema).default([]),
    unknowns: z.array(z.string()).default([]),
  }),
  feasibility: FeasibilityAssessmentSchema,
  affectedComponents: z.array(AffectedComponentSchema).default([]),
  solutions: z.array(SolutionOptionSchema).min(1),
  historicalMatches: z.array(HistoricalMatchSchema).default([]),
  recommendation: z.object({
    optionId: z.string(),
    rationale: z.string(),
    comparisonMatrix: z.array(ComparisonScoreSchema).default([]),
    caveat: z
      .string()
      .default(
        'This recommendation reflects the strongest available evidence and lowest estimated risk, not mathematical certainty. Human engineering review and verification testing are required.'
      ),
    evidence: z.array(EvidenceRefSchema).default([]),
  }),
  evidence: z.array(EvidenceRefSchema).default([]),
  openQuestions: z.array(z.string()).default([]),
  generatedAt: z.string(),
});
export type AssessmentReportData = z.infer<typeof AssessmentReportDataSchema>;

// ============================================================================
// 7. Human Decision & Outcome Payloads (Step 8 & 9)
// ============================================================================

export const HumanDecisionPayloadSchema = z.object({
  action: z.enum(['select_solution', 'reject_solution', 'request_investigation']),
  optionId: z.string().optional(),
  reason: z.string().trim().min(3).max(2000),
  createSubtasks: z.boolean().optional().default(false),
  subtaskSummaries: z.array(z.string().trim().min(3).max(200)).max(5).optional(),
});
export type HumanDecisionPayload = z.infer<typeof HumanDecisionPayloadSchema>;

export const HumanDecisionRecordSchema = z.object({
  action: z.enum(['select_solution', 'reject_solution', 'request_investigation']),
  optionId: z.string().optional(),
  reason: z.string(),
  decidedBy: z.string(),
  decidedAt: z.string(),
  createdSubtaskKeys: z.array(z.string()).default([]),
});
export type HumanDecisionRecord = z.infer<typeof HumanDecisionRecordSchema>;

export const OutcomeRecordPayloadSchema = z.object({
  outcome: HistoricalOutcomeStatusSchema,
  selectedApproach: z.string().trim().max(500).optional(),
  actualChanges: z.string().trim().max(2000).optional(),
  changedFiles: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
  prUrl: z.string().trim().url().optional().or(z.literal('')),
  testsExecuted: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
  testResults: z.string().trim().max(1000).optional(),
  regressions: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  sideEffects: z.string().trim().max(1000).optional(),
  environment: z.string().trim().max(200).optional(),
  rollbackNotes: z.string().trim().max(1000).optional(),
  summary: z.string().trim().min(5).max(4000),
});
export type OutcomeRecordPayload = z.infer<typeof OutcomeRecordPayloadSchema>;

export const HistoricalCorrectionPayloadSchema = z.object({
  recordId: z.string().min(1),
  outcome: HistoricalOutcomeStatusSchema,
  summary: z.string().trim().min(5).max(2000).optional(),
  markUnverified: z.boolean().optional().default(false),
  note: z.string().trim().min(3).max(1000),
});
export type HistoricalCorrectionPayload = z.infer<typeof HistoricalCorrectionPayloadSchema>;

// ============================================================================
// 8. Issue Run State & Jira Panel View Model
// ============================================================================

export const IssueRunStateSchema = z.object({
  issueKey: z.string(),
  issueId: z.string(),
  feedbackId: z.string(),
  correlationId: z.string(),
  status: WorkflowStatusSchema,
  originalFeedback: CustomerFeedbackPayloadSchema,
  sourcesConsulted: z.object({
    jira: SourceAvailabilitySchema,
    confluence: SourceAvailabilitySchema,
    bitbucket: SourceAvailabilitySchema,
  }),
  sourceDetails: z
    .object({
      jira: SourceStatusDetailSchema,
      confluence: SourceStatusDetailSchema,
      bitbucket: SourceStatusDetailSchema,
    })
    .optional(),
  assessment: AssessmentReportDataSchema.optional(),
  decisions: z.array(HumanDecisionRecordSchema).default([]),
  recordedOutcome: HistoricalIssueRecordSchema.optional(),
  retryCount: z.number().int().min(0).default(0),
  errorMessage: z.string().optional(),
  updatedAt: z.string(),
});
export type IssueRunState = z.infer<typeof IssueRunStateSchema>;

export interface PanelViewModel {
  issueKey?: string;
  status: WorkflowStatus;
  correlationId?: string;
  originalFeedback: {
    feedbackId: string;
    source: string;
    productArea: string;
    title: string;
    description: string;
    stepsToReproduce: string[];
    severity: string;
    additionalContext?: string;
    createdAt: string;
  };
  sourcesConsulted: {
    jira: SourceAvailability;
    confluence: SourceAvailability;
    bitbucket: SourceAvailability;
  };
  sourceDetails?: {
    jira: SourceStatusDetail;
    confluence: SourceStatusDetail;
    bitbucket: SourceStatusDetail;
  };
  assessment?: AssessmentReportData;
  decisions?: HumanDecisionRecord[];
  recordedOutcome?: HistoricalIssueRecord;
  errorMessage?: string;
  updatedAt?: string;
  isDemoFallback?: boolean;
}
