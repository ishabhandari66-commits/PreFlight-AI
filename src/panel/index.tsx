import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import type { PanelViewModel } from './types';
import sampleAssessmentJson from './mocks/sampleAssessment.json';
import { StatusHeader } from './components/StatusHeader';
import { AssessmentReport } from './components/AssessmentReport';
import { HistoricalMatches } from './components/HistoricalMatches';
import { HumanActionsAndOutcome } from './components/HumanActionsAndOutcome';

const initialMockData = sampleAssessmentJson as PanelViewModel;

async function loadMockPanelState(
  overrideStatus?: PanelViewModel['status']
): Promise<PanelViewModel> {
  await new Promise((resolve) => setTimeout(resolve, 250));

  if (overrideStatus === 'analysis_failed') {
    return {
      ...initialMockData,
      status: 'analysis_failed',
      errorMessage:
        'Simulated analysis failure: context lookup timed out. Original feedback is preserved.',
    };
  }

  if (overrideStatus === 'analysing') {
    return {
      ...initialMockData,
      status: 'analysing',
      sourcesConsulted: {
        jira: 'available',
        confluence: 'checking',
        bitbucket: 'checking',
      },
    };
  }

  return initialMockData;
}

const App: React.FC = () => {
  const [panelData, setPanelData] = useState<PanelViewModel | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [simulatedStatus, setSimulatedStatus] = useState<
    PanelViewModel['status'] | undefined
  >(undefined);

  const loadPanel = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadMockPanelState(simulatedStatus);
      setPanelData(data);
    } catch (err) {
      setPanelData({
        ...initialMockData,
        status: 'analysis_failed',
        errorMessage:
          err instanceof Error ? err.message : 'Unable to load PreFlight AI assessment.',
      });
    } finally {
      setLoading(false);
    }
  }, [simulatedStatus]);

  useEffect(() => {
    loadPanel();
  }, [loadPanel]);

  if (loading || !panelData) {
    return (
      <Box padding="space.200">
        <Stack space="space.100">
          <Spinner size="medium" />
          <Text>Loading PreFlight AI panel...</Text>
        </Stack>
      </Box>
    );
  }

  const isInProgress =
    panelData.status === 'feedback_received' ||
    panelData.status === 'analysis_pending' ||
    panelData.status === 'analysing';

  return (
    <Box padding="space.200">
      <Stack space="space.200">
        {/* Quick local preview switcher for testing states while using mock data */}
        <Inline space="space.100" alignBlock="center">
          <Text>Preview state:</Text>
          <Button
            appearance={simulatedStatus === undefined ? 'primary' : 'subtle'}
            onClick={() => setSimulatedStatus(undefined)}
          >
            Ready
          </Button>
          <Button
            appearance={simulatedStatus === 'analysing' ? 'primary' : 'subtle'}
            onClick={() => setSimulatedStatus('analysing')}
          >
            Analysing
          </Button>
          <Button
            appearance={simulatedStatus === 'analysis_failed' ? 'primary' : 'subtle'}
            onClick={() => setSimulatedStatus('analysis_failed')}
          >
            Failed
          </Button>
        </Inline>

        <StatusHeader
          status={panelData.status}
          originalFeedback={panelData.originalFeedback}
          sourcesConsulted={panelData.sourcesConsulted}
        />

        {isInProgress && (
          <Box padding="space.150">
            <Stack space="space.100">
              <Heading as="h4">Analysis in Progress</Heading>
              <Lozenge appearance="inprogress">Async Forge Job</Lozenge>
              <Text>
                PreFlight AI is gathering context and preparing the assessment. Forge triggers run
                asynchronously, so results may take a moment to appear.
              </Text>
              <Button appearance="subtle" onClick={loadPanel}>
                Refresh status
              </Button>
            </Stack>
          </Box>
        )}

        {panelData.status === 'analysis_failed' && (
          <Box padding="space.150">
            <Stack space="space.100">
              <Heading as="h4">Could Not Complete Assessment</Heading>
              <Lozenge appearance="removed">Retry Available</Lozenge>
              <Text>
                {panelData.errorMessage ??
                  'An error occurred while generating the report. Retry to run again.'}
              </Text>
              <Button
                appearance="primary"
                onClick={() => {
                  setSimulatedStatus(undefined);
                  loadPanel();
                }}
              >
                Retry analysis
              </Button>
            </Stack>
          </Box>
        )}

        {!isInProgress && panelData.status !== 'analysis_failed' && panelData.assessment && (
          <>
            <AssessmentReport assessment={panelData.assessment} />
            <HistoricalMatches matches={panelData.assessment.historicalMatches} />
            <HumanActionsAndOutcome
              solutions={panelData.assessment.solutions}
              recommendedOptionId={panelData.assessment.recommendation.optionId}
            />
          </>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
