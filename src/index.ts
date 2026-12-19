import { createPanelResolverHandler } from './resolver/panelResolver';
import { webTriggerHandler } from './intake/webtrigger';
import { issueCreatedTriggerHandler } from './triggers/issueCreated';
import { analysisConsumerHandler } from './triggers/analysisConsumer';

export const handler = createPanelResolverHandler();
export const feedbackIntake = webTriggerHandler;
export const onIssueCreated = issueCreatedTriggerHandler;
export const runAnalysisConsumer = analysisConsumerHandler;
