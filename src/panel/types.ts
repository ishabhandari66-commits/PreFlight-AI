export type PanelWorkflowStatus =
  | 'feedback_received'
  | 'analysis_pending'
  | 'analysing'
  | 'assessment_ready'
  | 'human_review'
  | 'investigation_required'
  | 'solution_selected'
  | 'in_progress'
  | 'outcome_recorded'
  | 'analysis_failed';

export type ConfidenceLevel = 'Confirmed' | 'Likely' | 'Unknown';

export type FeasibilityStatus =
  | 'solvable'
  | 'possibly_solvable'
  | 'insufficient_information'
  | 'not_currently_feasible';

export type SourceAvailability = 'available' | 'unavailable' | 'checking';

export interface EvidenceRef {
  label: string;
  confidence: ConfidenceLevel;
  url?: string;
}

export interface AffectedComponent {
  name: string;
  confidence: ConfidenceLevel;
  evidence: string;
}

export interface SolutionOption {
  id: string;
  description: string;
  benefits: string[];
  affectedFiles: string[];
  dependencies: string[];
  risks: string[];
  effort: 'low' | 'medium' | 'high';
  tests: string[];
  evidence: EvidenceRef[];
}

export interface HistoricalMatch {
  issueKey: string;
  title: string;
  outcome:
    | 'Successful'
    | 'Failed'
    | 'Partially successful'
    | 'Reverted'
    | 'Not attempted'
    | 'Unknown';
  summary: string;
  provenanceType: 'human-confirmed' | 'ai-inferred';
  prUrl?: string;
  recordedAt: string;
}

export interface AssessmentReportData {
  issueKey: string;
  status: PanelWorkflowStatus;
  problem: {
    summary: string;
    category: string;
    severity: string;
    feasibility: {
      status: FeasibilityStatus;
      reason: string;
      assumptions: string[];
      unknowns: string[];
    };
    affectedComponents: AffectedComponent[];
    unknowns: string[];
  };
  solutions: SolutionOption[];
  historicalMatches: HistoricalMatch[];
  recommendation: {
    optionId: string;
    rationale: string;
    evidence: EvidenceRef[];
  };
  generatedAt: string;
}

export interface PanelViewModel {
  status: PanelWorkflowStatus;
  originalFeedback: {
    feedbackId: string;
    source: string;
    productArea: string;
    title: string;
    description: string;
    stepsToReproduce: string[];
    severity: string;
    createdAt: string;
  };
  sourcesConsulted: {
    jira: SourceAvailability;
    confluence: SourceAvailability;
    bitbucket: SourceAvailability;
  };
  assessment?: AssessmentReportData;
  errorMessage?: string;
}
