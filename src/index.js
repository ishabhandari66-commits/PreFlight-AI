import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

import { adfToText } from './adfToText.js';
import { searchRelatedJiraIssues } from './jiraContext.js';

import { timingSafeEqual } from 'node:crypto';

import {
  intakeExternalFeedback,
  intakeJiraIssue,
  intakeJsmRequest,
  intakeJpdIdea
} from './intakeService.js';
import {
  searchConfluencePages,
  fetchConfluencePage
} from './integrations/confluenceSource.js';
import { getFeedback } from './feedbackRepository.js';

const resolver = new Resolver();


// =====================================================
// 1. FETCH CURRENT JIRA ISSUE CONTEXT
// =====================================================

resolver.define('fetchIssueContext', async (req) => {
  try {
    const issueKey = req.context.extension.issue.key;

    if (!issueKey) {
      throw new Error('Jira issue key not found in context.');
    }

    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,issuetype,priority,labels,assignee,reporter,created,updated,components,fixVersions,versions`
    );

    if (!response.ok) {
      throw new Error(`Jira API error: ${response.status}`);
    }

    const data = await response.json();
    const fields = data.fields;

    let comments = [];

    try {
      const commentsResponse = await api.asUser().requestJira(
        route`/rest/api/3/issue/${issueKey}/comment?startAt=0&maxResults=100`
      );

      if (commentsResponse.ok) {
        const commentsData = await commentsResponse.json();

        comments = (commentsData.comments || []).map(comment => ({
          id: comment.id,
          author: comment.author?.displayName || 'Unknown',
          created: comment.created,
          updated: comment.updated,
          body: adfToText(comment.body).trim()
        }));

      } else {
        console.warn(
          'Could not fetch Jira comments:',
          commentsResponse.status
        );
      }

    } catch (error) {
      console.warn('Failed to retrieve Jira comments:', error);
    }

    return {
      issueKey: data.key,
      id: data.id,
      summary: fields.summary || '',
      description: adfToText(fields.description).trim(),

      status: fields.status?.name || 'Unknown',
      issueType: fields.issuetype?.name || 'Unknown',
      priority: fields.priority?.name || 'Unknown',

      labels: fields.labels || [],

      components: (fields.components || []).map(component => ({
        id: component.id,
        name: component.name,
        description: component.description || ''
      })),

      fixVersions: (fields.fixVersions || []).map(version => ({
        id: version.id,
        name: version.name,
        released: version.released,
        releaseDate: version.releaseDate || null
      })),

      affectsVersions: (fields.versions || []).map(version => ({
        id: version.id,
        name: version.name,
        released: version.released,
        releaseDate: version.releaseDate || null
      })),

      assignee: fields.assignee?.displayName || 'Unassigned',
      reporter: fields.reporter?.displayName || 'Unknown',

      created: fields.created,
      updated: fields.updated,

      comments
    };

  } catch (error) {
    console.error('Failed to fetch Jira issue context:', error);
    throw error;
  }
});


// =====================================================
// 2. FETCH RELATED JIRA ISSUES
// =====================================================

resolver.define('fetchRelatedIssues', async (req) => {
  try {
    const issueKey = req.context.extension.issue.key;

    if (!issueKey) {
      throw new Error('Jira issue key not found in context.');
    }

    const issueResponse = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,description,labels`
    );

    if (!issueResponse.ok) {
      throw new Error(`Jira API error: ${issueResponse.status}`);
    }

    const issueData = await issueResponse.json();
    const fields = issueData.fields;

    const issueContext = {
      issueKey: issueData.key,
      summary: fields.summary || '',
      description: adfToText(fields.description).trim(),
      labels: fields.labels || []
    };

    return await searchRelatedJiraIssues(issueContext);

  } catch (error) {
    console.error('Failed to fetch related Jira issues:', error);
    throw error;
  }
});


// =====================================================
// 3. JIRA FEEDBACK INTAKE
// =====================================================

resolver.define('intakeCurrentJiraIssue', async (req) => {
  try {
    const issueKey = req.context.extension.issue.key;

    if (!issueKey) {
      return {
        success: false,
        status: 'invalid',
        error: 'Jira issue key not found.'
      };
    }

    return await intakeJiraIssue(issueKey);

  } catch (error) {
    console.error('Jira feedback intake failed:', error);

    return {
      success: false,
      status: 'intake_failed',
      error: 'Could not process Jira feedback.'
    };
  }
});


// =====================================================
// 4. JIRA SERVICE MANAGEMENT FEEDBACK INTAKE
// =====================================================

resolver.define('intakeCurrentJsmRequest', async (req) => {
  try {
    const issueKey = req.context.extension.issue.key;

    if (!issueKey) {
      return {
        success: false,
        status: 'invalid',
        error: 'JSM request key not found.'
      };
    }

    return await intakeJsmRequest(issueKey);

  } catch (error) {
    console.error('JSM feedback intake failed:', error);

    return {
      success: false,
      status: 'intake_failed',
      error: 'Could not process JSM feedback.'
    };
  }
});
// =====================================================
// 5. JIRA PRODUCT DISCOVERY FEEDBACK INTAKE
// =====================================================

resolver.define('intakeCurrentJpdIdea', async (req) => {
  try {
    const issueKey = req.context.extension.issue.key;

    if (!issueKey) {
      return {
        success: false,
        status: 'invalid',
        error: 'JPD idea key not found.'
      };
    }

    return await intakeJpdIdea(issueKey);

  } catch (error) {
    console.error('JPD feedback intake failed:', error);

    return {
      success: false,
      status: 'intake_failed',
      error: 'Could not process JPD feedback.'
    };
  }
});

// =====================================================
// 6. EXTERNAL FEEDBACK WEBHOOK
// =====================================================

export async function externalFeedbackTrigger(request) {
  try {

    // Only allow POST requests
    if (request.method !== 'POST') {
      return {
        statusCode: 405,
        headers: {
          'Content-Type': ['application/json']
        },
        body: JSON.stringify({
          success: false,
          error: 'Method not allowed.'
        })
      };
    }

    // Retrieve Forge environment secret
    const expectedSecret = process.env.PREFLIGHT_WEBHOOK_SECRET;

    if (!expectedSecret) {
      console.error('Webhook secret is not configured.');

      return {
        statusCode: 503,
        headers: {
          'Content-Type': ['application/json']
        },
        body: JSON.stringify({
          success: false,
          error: 'Webhook is not configured.'
        })
      };
    }

    // Read authorization header
    const headers = request.headers || {};

    const authHeader = Object.entries(headers).find(
      ([key]) => key.toLowerCase() === 'authorization'
    )?.[1];

    const providedHeader = Array.isArray(authHeader)
      ? authHeader[0]
      : authHeader;

    const token =
      typeof providedHeader === 'string' &&
      providedHeader.startsWith('Bearer ')
        ? providedHeader.slice(7)
        : '';

    // Safely validate bearer token
    const expectedBuffer = Buffer.from(expectedSecret);
    const providedBuffer = Buffer.from(token);

    const authorized =
      providedBuffer.length === expectedBuffer.length &&
      timingSafeEqual(providedBuffer, expectedBuffer);

    if (!authorized) {
      return {
        statusCode: 401,
        headers: {
          'Content-Type': ['application/json']
        },
        body: JSON.stringify({
          success: false,
          error: 'Unauthorized.'
        })
      };
    }

    // Parse incoming JSON
    const payload = JSON.parse(request.body || '{}');

    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload)
    ) {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': ['application/json']
        },
        body: JSON.stringify({
          success: false,
          error: 'Invalid feedback payload.'
        })
      };
    }
    // Temporary Confluence integration test
if (payload.action === 'test-confluence') {
  const issueContext = payload.issueContext;

  const searchResult = await searchConfluencePages(issueContext);

  const pages = await Promise.all(
    searchResult.pages.map(async (page) => {
      if (!page.pageId) return page;

      const fullPage = await fetchConfluencePage(page.pageId);

      return {
        ...page,
        content: fullPage.content
      };
    })
  );

  return {
    statusCode: 200,
    headers: {
      'Content-Type': ['application/json']
    },
    body: JSON.stringify({
      success: true,
      pages
    })
  };
}

    // Process feedback through central intake pipeline
    const result = await intakeExternalFeedback(payload);

    // Determine HTTP status
    let statusCode = 201;

    if (!result.success) {
      if (result.status === 'duplicate') {
        statusCode = 409;
      } else if (result.status === 'invalid') {
        statusCode = 422;
      }
    }

    return {
      statusCode,
      headers: {
        'Content-Type': ['application/json']
      },
      body: JSON.stringify(result)
    };

  } catch (error) {

    console.error('External feedback webhook failed:', error);

    const validationErrors = [
      'External feedback must contain a title or description.',
      'Feedback must contain a title or description.',
      'Feedback ID is required.',
      'Unsupported feedback source.'
    ];

    const isValidationError =
      validationErrors.includes(error.message);

    return {
      statusCode: isValidationError ? 422 : 400,
      headers: {
        'Content-Type': ['application/json']
      },
      body: JSON.stringify({
        success: false,
        error: isValidationError
          ? error.message
          : 'Invalid feedback request.'
      })
    };
  }
}


// =====================================================
// 7. TEMPORARY: VERIFY FEEDBACK STORAGE
// =====================================================

resolver.define('verifyStoredFeedback', async (req) => {
  try {
    const feedbackId = req.payload?.feedbackId;

    if (!feedbackId) {
      return {
        success: false,
        error: 'Feedback ID is required.'
      };
    }

    const feedback = await getFeedback(feedbackId);

    return {
      success: true,
      found: Boolean(feedback),
      feedback: feedback || null
    };

  } catch (error) {
    console.error('Storage verification failed:', error);

    return {
      success: false,
      error: 'Could not retrieve stored feedback.'
    };
  }
});

resolver.define('searchConfluenceDocumentation', async (req) => {
  try {
    const issueContext = req.payload?.issueContext;

    const searchResult = await searchConfluencePages(issueContext);

    const pages = await Promise.all(
      searchResult.pages.map(async (page) => {
        if (!page.pageId) return page;

        const fullPage = await fetchConfluencePage(page.pageId);

        return {
          ...page,
          content: fullPage.content,
          version: fullPage.version
        };
      })
    );

    return {
      success: true,
      available: true,
      pages
    };
  } catch (error) {
    console.error('Confluence integration error:', error);

    return {
      success: false,
      available: false,
      pages: [],
      error: 'Unable to retrieve Confluence documentation.'
    };
  }
});
// =====================================================
// 8. FORGE RESOLVER EXPORT
// =====================================================

export const handler = resolver.getDefinitions();