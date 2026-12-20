import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type {
  HistoricalCorrectionPayload,
  HumanDecisionPayload,
  OutcomeRecordPayload,
  PanelViewModel,
} from './types';
import { StatusHeader } from './components/StatusHeader';
import { AssessmentReport } from './components/AssessmentReport';
import { HistoricalMatches } from './components/HistoricalMatches';
import { HumanActionsAndOutcome } from './components/HumanActionsAndOutcome';

type ActiveSection = 'overview' | 'solutions' | 'history' | 'decision';

const navBarStyle = xcss({
  backgroundColor: 'color.background.neutral',
  borderRadius: 'border.radius',
  padding: 'space.100',
});

function unwrapInvoke<T>(res: unknown): T | null {
  if (!res) return null;
  if (typeof res === 'object' && 'body' in res && (res as { body?: unknown }).body !== undefined) {
    return (res as { body: T }).body;
  }
  return res as T;
}

const App: React.FC = () => {
  const [panelData, setPanelData] = useState<PanelViewModel | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [retrying, setRetrying] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<ActiveSection>('overview');

  const loadPanel = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const liveData = unwrapInvoke<PanelViewModel>(await invoke('getPanelAssessment'));
      if (liveData && liveData.originalFeedback && liveData.sourcesConsulted) {
        setPanelData(liveData);
      } else {
        setLoadError('PreFlight AI has not initialized an assessment record for this issue yet.');
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to reach PreFlight AI backend resolver.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPanel();
  }, [loadPanel]);

  const handleRetryAnalysis = async () => {
    setRetrying(true);
    setLoadError(null);
    try {
      const refreshed = unwrapInvoke<PanelViewModel>(await invoke('retryAnalysis'));
      if (refreshed) {
        setPanelData(refreshed);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Retry failed while starting PreFlight analysis.'
      );
    } finally {
      setRetrying(false);
    }
  };

  const handleDecisionSubmit = async (payload: HumanDecisionPayload) => {
    const updated = unwrapInvoke<PanelViewModel>(await invoke('submitHumanDecision', payload));
    if (updated) {
      setPanelData(updated);
    }
  };

  const handleOutcomeSubmit = async (payload: OutcomeRecordPayload) => {
    const updated = unwrapInvoke<PanelViewModel>(await invoke('recordAssessmentOutcome', payload));
    if (updated) {
      setPanelData(updated);
    }
  };

  const handleCorrectOutcome = async (payload: HistoricalCorrectionPayload) => {
    await invoke('correctHistoricalOutcome', payload);
    await loadPanel();
  };

  if (loading) {
    return (
      <Box padding="space.200">
        <Stack space="space.100">
          <Spinner size="medium" />
          <Text>Loading PreFlight AI engineering assessment...</Text>
        </Stack>
      </Box>
    );
  }

  if (loadError || !panelData) {
    return (
      <Box padding="space.200">
        <Stack space="space.150">
          <SectionMessage appearance="warning" title="PreFlight AI Assessment Not Ready">
            <Text>
              {loadError ??
                'No engineering assessment was found for this Jira issue yet.'}
            </Text>
          </SectionMessage>
          <Button
            appearance="primary"
            isDisabled={retrying}
            onClick={handleRetryAnalysis}
          >
            {retrying ? 'Running PreFlight Analysis...' : 'Run PreFlight Analysis'}
          </Button>
        </Stack>
      </Box>
    );
  }

  const isInProgress =
    panelData.status === 'feedback_received' ||
    panelData.status === 'analysis_pending' ||
    panelData.status === 'analysing';

  const solutionsCount = panelData.assessment?.solutions?.length ?? 0;
  const historyCount = panelData.assessment?.historicalMatches?.length ?? 0;

  return (
    <Box padding="space.100">
      <Stack space="space.150">
        <StatusHeader
          issueKey={panelData.issueKey ?? panelData.assessment?.issueKey}
          status={panelData.status}
          originalFeedback={panelData.originalFeedback}
          sourcesConsulted={panelData.sourcesConsulted}
          sourceDetails={panelData.sourceDetails}
          updatedAt={panelData.updatedAt}
          onRefresh={loadPanel}
          onRetry={handleRetryAnalysis}
          retrying={retrying}
        />

        {isInProgress && (
          <SectionMessage appearance="information" title="Automatic Analysis in Progress">
            <Stack space="space.100">
              <Lozenge appearance="inprogress">Async Forge Job</Lozenge>
              <Text>
                PreFlight AI was triggered automatically and is gathering Jira, Confluence,
                Bitbucket, and historical repository context. Forge events run asynchronously and
                may take a brief moment to finish.
              </Text>
              <Button appearance="default" onClick={loadPanel}>
                Refresh Status
              </Button>
            </Stack>
          </SectionMessage>
        )}

        {panelData.status === 'analysis_failed' && (
          <SectionMessage appearance="error" title="Analysis Failed (Recoverable)">
            <Stack space="space.100">
              <Text>
                {panelData.errorMessage ??
                  'An error occurred while generating the Engineering Assessment Report. Original customer feedback remains preserved.'}
              </Text>
              <Button
                appearance="primary"
                isDisabled={retrying}
                onClick={handleRetryAnalysis}
              >
                {retrying ? 'Retrying Analysis...' : 'Retry Analysis'}
              </Button>
            </Stack>
          </SectionMessage>
        )}

        {!isInProgress && panelData.status !== 'analysis_failed' && panelData.assessment && (
          <Stack space="space.150">
            {/* Always-visible wrapped navigation bar directly below the compact header */}
            <Box xcss={navBarStyle}>
              <Inline space="space.075" shouldWrap>
                <Button
                  appearance={activeSection === 'overview' ? 'primary' : 'subtle'}
                  onClick={() => setActiveSection('overview')}
                >
                  Problem & Feasibility
                </Button>
                <Button
                  appearance={activeSection === 'solutions' ? 'primary' : 'subtle'}
                  onClick={() => setActiveSection('solutions')}
                >
                  {`Solutions (${solutionsCount})`}
                </Button>
                <Button
                  appearance={activeSection === 'history' ? 'primary' : 'subtle'}
                  onClick={() => setActiveSection('history')}
                >
                  {`Historical Matches (${historyCount})`}
                </Button>
                <Button
                  appearance={activeSection === 'decision' ? 'primary' : 'subtle'}
                  onClick={() => setActiveSection('decision')}
                >
                  Decision & Outcome
                </Button>
              </Inline>
            </Box>

            {activeSection === 'overview' && (
              <AssessmentReport
                assessment={panelData.assessment}
                section="overview"
              />
            )}

            {activeSection === 'solutions' && (
              <AssessmentReport
                assessment={panelData.assessment}
                section="solutions"
              />
            )}

            {activeSection === 'history' && (
              <HistoricalMatches
                matches={panelData.assessment.historicalMatches}
                onCorrectOutcome={handleCorrectOutcome}
              />
            )}

            {activeSection === 'decision' && (
              <HumanActionsAndOutcome
                solutions={panelData.assessment.solutions}
                recommendedOptionId={panelData.assessment.recommendation.optionId}
                decisions={panelData.decisions}
                recordedOutcome={panelData.recordedOutcome}
                onDecisionSubmit={handleDecisionSubmit}
                onOutcomeSubmit={handleOutcomeSubmit}
              />
            )}
          </Stack>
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
