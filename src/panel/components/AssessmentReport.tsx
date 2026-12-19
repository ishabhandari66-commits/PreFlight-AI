import React, { useState } from 'react';
import {
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Stack,
  Strong,
  Text,
  xcss,
} from '@forge/react';
import type {
  AssessmentReportData,
  ConfidenceLevel,
  FeasibilityStatus,
  SolutionOption,
} from '../types';

interface AssessmentReportProps {
  assessment: AssessmentReportData;
  section?: 'overview' | 'solutions' | 'all';
}

const sectionCardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.200',
});

const nestedCardStyle = xcss({
  backgroundColor: 'color.background.neutral',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.150',
});

function getConfidenceAppearance(
  confidence: ConfidenceLevel
): 'success' | 'moved' | 'default' {
  switch (confidence) {
    case 'Confirmed':
      return 'success';
    case 'Likely':
      return 'moved';
    default:
      return 'default';
  }
}

function getFeasibilityAppearance(
  status: FeasibilityStatus
): 'success' | 'moved' | 'removed' | 'default' {
  switch (status) {
    case 'solvable':
      return 'success';
    case 'possibly_solvable':
      return 'moved';
    case 'not_currently_feasible':
      return 'removed';
    default:
      return 'default';
  }
}

function formatEnum(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const SolutionCard: React.FC<{
  option: SolutionOption;
  isRecommended: boolean;
}> = ({ option, isRecommended }) => {
  const [expanded, setExpanded] = useState<boolean>(isRecommended);

  return (
    <Box xcss={nestedCardStyle}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center">
          <Inline space="space.100" alignBlock="center">
            <Heading as="h5">
              {option.id.toUpperCase()}: {option.title || option.description.slice(0, 60)}
            </Heading>
            {isRecommended && (
              <Lozenge appearance="success">Recommended</Lozenge>
            )}
          </Inline>
          <Inline space="space.075" alignBlock="center">
            <Lozenge appearance="default">Effort: {option.effort}</Lozenge>
            <Lozenge
              appearance={
                option.regressionRisk === 'low'
                  ? 'success'
                  : option.regressionRisk === 'high'
                  ? 'removed'
                  : 'moved'
              }
            >
              Risk: {option.regressionRisk ?? 'medium'}
            </Lozenge>
            <Button
              appearance="subtle"
              onClick={() => setExpanded((prev) => !prev)}
            >
              {expanded ? 'Hide Details' : 'Expand Details'}
            </Button>
          </Inline>
        </Inline>

        <Text>{option.description}</Text>

        {expanded && (
          <Stack space="space.100">
            {option.howItWorks && (
              <Text>
                <Strong>How it works:</Strong> {option.howItWorks}
              </Text>
            )}

            <Text>
              <Strong>Benefits:</Strong>{' '}
              {option.benefits.length > 0 ? option.benefits.join('; ') : 'None listed'}
            </Text>

            {option.prerequisites && option.prerequisites.length > 0 && (
              <Text>
                <Strong>Prerequisites:</Strong> {option.prerequisites.join('; ')}
              </Text>
            )}

            {option.tradeOffs && option.tradeOffs.length > 0 && (
              <Text>
                <Strong>Trade-offs:</Strong> {option.tradeOffs.join('; ')}
              </Text>
            )}

            {option.requiredChanges && option.requiredChanges.length > 0 && (
              <Stack space="space.050">
                <Text>
                  <Strong>Required Changes:</Strong>
                </Text>
                {option.requiredChanges.map((change, i) => (
                  <Text key={`${option.id}-chg-${i}`}>• {change}</Text>
                ))}
              </Stack>
            )}

            {/* E. Code Impact */}
            <Stack space="space.050">
              <Text>
                <Strong>Code Impact (Verified Repository Paths):</Strong>
              </Text>
              {option.codeImpactDetails && option.codeImpactDetails.length > 0 ? (
                option.codeImpactDetails.map((ref, idx) => (
                  <Inline
                    key={`${option.id}-file-${idx}`}
                    space="space.075"
                    alignBlock="center"
                  >
                    <Lozenge appearance={getConfidenceAppearance(ref.confidence)}>
                      {ref.confidence}
                    </Lozenge>
                    {ref.sourceUrl ? (
                      <Text>
                        <Link href={ref.sourceUrl}>
                          {ref.path}
                          {ref.branch ? ` (${ref.branch})` : ''}
                        </Link>
                      </Text>
                    ) : (
                      <Text>
                        {ref.path}
                        {ref.branch ? ` (${ref.branch})` : ''}
                      </Text>
                    )}
                    <Text>— {ref.reason}</Text>
                  </Inline>
                ))
              ) : option.affectedFiles.length > 0 ? (
                <Text>{option.affectedFiles.join(', ')}</Text>
              ) : (
                <Inline space="space.075" alignBlock="center">
                  <Lozenge appearance="default">Unknown</Lozenge>
                  <Text>
                    No verified repository file paths retrieved (repository context unavailable or unverified).
                  </Text>
                </Inline>
              )}
            </Stack>

            <Text>
              <Strong>Dependencies:</Strong>{' '}
              {option.dependencies.length > 0
                ? option.dependencies.join(', ')
                : 'None verified'}
            </Text>

            {/* F. Risk & Side Effects */}
            <Stack space="space.050">
              <Text>
                <Strong>Risks & Side Effects:</Strong>
              </Text>
              {option.detailedRisks && option.detailedRisks.length > 0 ? (
                option.detailedRisks.map((risk, idx) => (
                  <Text key={`${option.id}-drisk-${idx}`}>
                    • [{risk.category.toUpperCase()} / {risk.severity}] {risk.description}
                    {risk.mitigation ? ` (Mitigation: ${risk.mitigation})` : ''}
                  </Text>
                ))
              ) : (
                <Text>{option.risks.join('; ') || 'None listed'}</Text>
              )}
            </Stack>

            {/* H. Validation Plan */}
            <Stack space="space.050">
              <Text>
                <Strong>Recommended Validation Plan:</Strong>
              </Text>
              {option.validationPlan && option.validationPlan.length > 0 ? (
                option.validationPlan.map((t, idx) => (
                  <Text key={`${option.id}-vtest-${idx}`}>
                    • [{t.type.toUpperCase()}] {t.description}
                  </Text>
                ))
              ) : (
                option.tests.map((t, idx) => (
                  <Text key={`${option.id}-test-${idx}`}>• {t}</Text>
                ))
              )}
            </Stack>

            {/* Evidence Links */}
            {option.evidence.length > 0 && (
              <Stack space="space.050">
                <Text>
                  <Strong>Supporting Evidence:</Strong>
                </Text>
                {option.evidence.map((ev, i) => (
                  <Inline
                    key={`${option.id}-ev-${i}`}
                    space="space.075"
                    alignBlock="center"
                  >
                    <Lozenge appearance={getConfidenceAppearance(ev.confidence)}>
                      {ev.confidence}
                    </Lozenge>
                    {ev.url ? (
                      <Text>
                        <Link href={ev.url}>{ev.label}</Link>
                      </Text>
                    ) : (
                      <Text>{ev.label}</Text>
                    )}
                  </Inline>
                ))}
              </Stack>
            )}
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

export const AssessmentReport: React.FC<AssessmentReportProps> = ({
  assessment,
  section = 'all',
}) => {
  const { problem, solutions, recommendation } = assessment;
  const feasibility = assessment.feasibility ?? problem.feasibility;
  const affectedComponents =
    assessment.affectedComponents?.length
      ? assessment.affectedComponents
      : problem.affectedComponents;
  const openQuestions =
    assessment.openQuestions?.length
      ? assessment.openQuestions
      : problem.unknowns;

  const showOverview = section === 'all' || section === 'overview';
  const showSolutions = section === 'all' || section === 'solutions';

  const comparisonHead = {
    cells: [
      { key: 'opt', content: 'Option' },
      { key: 'fit', content: 'Problem Fit' },
      { key: 'ev', content: 'Evidence' },
      { key: 'effort', content: 'Effort' },
      { key: 'blast', content: 'Blast Radius' },
      { key: 'risk', content: 'Regression Risk' },
      { key: 'rev', content: 'Reversibility' },
    ],
  };

  const comparisonRows = (recommendation.comparisonMatrix ?? []).map((row) => ({
    key: row.optionId,
    cells: [
      { key: 'opt', content: row.optionId.toUpperCase() },
      { key: 'fit', content: formatEnum(row.problemFit) },
      { key: 'ev', content: row.evidenceStrength },
      { key: 'effort', content: formatEnum(row.effort) },
      { key: 'blast', content: formatEnum(row.blastRadius) },
      { key: 'risk', content: formatEnum(row.regressionRisk) },
      { key: 'rev', content: formatEnum(row.reversibility) },
    ],
  }));

  return (
    <Stack space="space.200">
      {showOverview && (
        <>
          {/* A. Problem Summary & B. Feasibility */}
          <Box xcss={sectionCardStyle}>
            <Stack space="space.150">
              <Heading as="h4">A. Problem Summary ({assessment.issueKey})</Heading>
              <Text>{problem.summary}</Text>
              <Inline space="space.100">
                <Lozenge appearance="default">
                  Category: {problem.category}
                </Lozenge>
                <Lozenge appearance="moved">
                  Severity: {problem.severity}
                </Lozenge>
                {assessment.providerUsed && (
                  <Lozenge appearance="default">
                    Engine: {assessment.providerUsed}
                  </Lozenge>
                )}
              </Inline>
              {problem.affectedUserJourney && (
                <Text>
                  <Strong>Affected User Journey:</Strong>{' '}
                  {problem.affectedUserJourney}
                </Text>
              )}

              <Heading as="h4">B. Feasibility Assessment</Heading>
              <Inline space="space.100" alignBlock="center">
                <Lozenge appearance={getFeasibilityAppearance(feasibility.status)}>
                  {formatEnum(feasibility.status)}
                </Lozenge>
              </Inline>
              <Text>{feasibility.reason}</Text>

              {feasibility.assumptions.length > 0 && (
                <Stack space="space.050">
                  <Text>
                    <Strong>Assumptions:</Strong>
                  </Text>
                  {feasibility.assumptions.map((item, idx) => (
                    <Text key={`assumption-${idx}`}>• {item}</Text>
                  ))}
                </Stack>
              )}

              {feasibility.missingEvidence &&
                feasibility.missingEvidence.length > 0 && (
                  <Stack space="space.050">
                    <Text>
                      <Strong>Missing Evidence / Coverage Gaps:</Strong>
                    </Text>
                    {feasibility.missingEvidence.map((item, idx) => (
                      <Text key={`missing-${idx}`}>• {item}</Text>
                    ))}
                  </Stack>
                )}
            </Stack>
          </Box>

          {/* C. Affected Architecture */}
          <Box xcss={sectionCardStyle}>
            <Stack space="space.100">
              <Heading as="h4">C. Affected Architecture & Boundaries</Heading>
              {affectedComponents.length > 0 ? (
                affectedComponents.map((comp, idx) => (
                  <Box key={`comp-${idx}`} xcss={nestedCardStyle}>
                    <Stack space="space.050">
                      <Inline space="space.075" alignBlock="center">
                        <Text>
                          <Strong>{comp.name}</Strong>
                        </Text>
                        <Lozenge appearance={getConfidenceAppearance(comp.confidence)}>
                          {comp.confidence}
                        </Lozenge>
                        <Lozenge appearance={comp.verified ? 'success' : 'default'}>
                          {comp.verified ? 'Verified Reference' : 'Hypothesis'}
                        </Lozenge>
                      </Inline>
                      <Text>{comp.evidence}</Text>
                      {comp.sourceUrl && (
                        <Text>
                          <Link href={comp.sourceUrl}>Open source reference</Link>
                        </Text>
                      )}
                    </Stack>
                  </Box>
                ))
              ) : (
                <Text>No affected architecture components verified yet.</Text>
              )}
            </Stack>
          </Box>

          {/* Evidence & J. Open Questions */}
          <Box xcss={sectionCardStyle}>
            <Stack space="space.150">
              <Heading as="h4">J. Open Questions (Verify Before Coding)</Heading>
              {openQuestions.length > 0 ? (
                openQuestions.map((q, idx) => (
                  <Text key={`unknown-${idx}`}>• {q}</Text>
                ))
              ) : (
                <Text>No open questions recorded.</Text>
              )}

              {assessment.evidence && assessment.evidence.length > 0 && (
                <Stack space="space.050">
                  <Heading as="h5">Consolidated Evidence References</Heading>
                  {assessment.evidence.map((ev, idx) => (
                    <Inline
                      key={`top-ev-${idx}`}
                      space="space.075"
                      alignBlock="center"
                    >
                      <Lozenge appearance={getConfidenceAppearance(ev.confidence)}>
                        {ev.confidence}
                      </Lozenge>
                      {ev.url ? (
                        <Link href={ev.url}>{ev.label}</Link>
                      ) : (
                        <Text>{ev.label}</Text>
                      )}
                    </Inline>
                  ))}
                </Stack>
              )}

              <Text>Generated at: {assessment.generatedAt}</Text>
            </Stack>
          </Box>
        </>
      )}

      {showSolutions && (
        <>
          {/* G. Comparative Recommendation */}
          <Box xcss={sectionCardStyle}>
            <Stack space="space.150">
              <Heading as="h4">G. Comparative Recommendation</Heading>
              <SectionMessage
                appearance="information"
                title={`Recommended Option: ${recommendation.optionId.toUpperCase()}`}
              >
                <Stack space="space.075">
                  <Text>{recommendation.rationale}</Text>
                  <Text>
                    <Strong>Decision-Support Caveat:</Strong>{' '}
                    {recommendation.caveat ??
                      'Recommendation reflects available evidence and estimated risk, not mathematical certainty.'}
                  </Text>
                </Stack>
              </SectionMessage>

              {comparisonRows.length > 0 && (
                <DynamicTable
                  head={comparisonHead}
                  rows={comparisonRows}
                />
              )}
            </Stack>
          </Box>

          {/* D, E, F, H: Candidate Solutions */}
          <Box xcss={sectionCardStyle}>
            <Stack space="space.150">
              <Heading as="h4">
                D–H. Candidate Solutions, Code Impact, Risks & Validation Plans
              </Heading>
              {solutions.map((option) => (
                <SolutionCard
                  key={option.id}
                  option={option}
                  isRecommended={option.id === recommendation.optionId}
                />
              ))}
            </Stack>
          </Box>
        </>
      )}
    </Stack>
  );
};
