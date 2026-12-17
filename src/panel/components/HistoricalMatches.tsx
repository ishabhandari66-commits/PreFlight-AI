import React from 'react';
import {
  Box,
  Heading,
  Inline,
  Link,
  Lozenge,
  Stack,
  Text,
} from '@forge/react';
import type { HistoricalMatch } from '../types';

interface HistoricalMatchesProps {
  matches: HistoricalMatch[];
}

function getOutcomeAppearance(
  outcome: HistoricalMatch['outcome']
): 'success' | 'moved' | 'removed' | 'default' {
  switch (outcome) {
    case 'Successful':
      return 'success';
    case 'Partially successful':
      return 'moved';
    case 'Failed':
    case 'Reverted':
      return 'removed';
    default:
      return 'default';
  }
}

export const HistoricalMatches: React.FC<HistoricalMatchesProps> = ({ matches }) => {
  return (
    <Box padding="space.150">
      <Stack space="space.150">
        <Heading as="h4">Historical Matches & Prior Outcomes</Heading>

        {matches.length === 0 ? (
          <Text>No similar prior issues or recorded attempts found for this item.</Text>
        ) : (
          matches.map((match) => (
            <Box key={match.issueKey} padding="space.150">
              <Stack space="space.050">
                <Inline spread="space-between" alignBlock="center">
                  <Text>
                    {match.issueKey}: {match.title}
                  </Text>
                  <Lozenge appearance={getOutcomeAppearance(match.outcome)}>
                    {match.outcome}
                  </Lozenge>
                </Inline>

                <Text>{match.summary}</Text>

                <Inline space="space.100" alignBlock="center">
                  <Lozenge
                    appearance={
                      match.provenanceType === 'human-confirmed' ? 'success' : 'default'
                    }
                  >
                    {match.provenanceType === 'human-confirmed'
                      ? 'Human-confirmed'
                      : 'AI-inferred'}
                  </Lozenge>
                  <Text>Recorded: {match.recordedAt}</Text>
                </Inline>

                {match.prUrl && (
                  <Link href={match.prUrl}>View related PR / commit</Link>
                )}
              </Stack>
            </Box>
          ))
        )}
      </Stack>
    </Box>
  );
};
