/**
 * Deployment sync — GitLab → Jira
 *
 * Pushes deployment events to the native Jira "Deployments" panel.
 * Falls back to a comment if the Deployments API is unavailable.
 */

import * as jira    from '../utils/jira.js';
import * as storage from '../utils/storage.js';
import { now }      from '../utils/loopGuard.js';
import { extractJiraKeys } from './commits.js';
import { extractGlIssueIdFromRef } from './pipeline.js';

// GitLab deployment status → Jira Deployments API state
const DEPLOY_STATE_MAP = {
  running:  'in_progress',
  success:  'successful',
  failed:   'failed',
  canceled: 'cancelled',
  blocked:  'pending',
};

// Environment name → Jira environment type
function envType(name = '') {
  const n = name.toLowerCase();
  if (/prod/i.test(n))    return 'production';
  if (/stag/i.test(n))    return 'staging';
  if (/test|qa/i.test(n)) return 'testing';
  return 'development';
}

export async function syncDeploymentToJira(payload) {
  const status      = payload.status       || 'unknown';
  const environment = payload.environment  || 'unknown';
  const commitTitle = payload.commit_title || '';
  const ref         = payload.ref          || '';
  const sha         = payload.short_sha    || '';
  const user        = payload.user?.name   || 'Unknown';
  const deployUrl   = payload.deployable_url || '';
  const deployId    = payload.deployment_id  || Date.now();

  // Only process terminal states
  if (status === 'running') return;

  const jiraState = DEPLOY_STATE_MAP[status] || 'unknown';

  // Collect Jira issue keys from commit title + branch ref
  const jiraKeys = extractJiraKeys(commitTitle, ref);

  // Also check GL issue → Jira mapping
  const glIssueId = extractGlIssueIdFromRef(ref, commitTitle);
  if (glIssueId) {
    const mapped = await storage.getJiraKey(glIssueId);
    if (mapped) jiraKeys.push(mapped);
  }

  const unique = [...new Set(jiraKeys)];
  if (!unique.length) {
    console.log(`[deploy] Deployment on "${environment}" — no Jira keys found`);
    return;
  }

  // Push to Jira native Deployments panel
  const pushed = await jira.pushDeployments([{
    schemaVersion:        '1.0',
    deploymentSequenceNumber: deployId,
    updateSequenceNumber: Date.now(),
    displayName:          `Deploy to ${environment}`,
    url:                  deployUrl,
    description:          `${commitTitle} · by ${user}`,
    lastUpdated:          new Date().toISOString(),
    label:                sha,
    state:                jiraState,
    pipeline: {
      id:          `gitlab-deployment-${deployId}`,
      displayName: 'GitLab Deployment',
      url:         deployUrl,
    },
    environment: {
      id:          environment.toLowerCase().replace(/\s+/g, '-'),
      displayName: environment,
      type:        envType(environment),
    },
    associations: [{
      associationType: 'issueIdOrKeys',
      values:          unique,
    }],
  }]);

  if (pushed) {
    console.log(`[deploy] Deployment ${status} on "${environment}" → Jira Deployments panel for: ${unique.join(', ')}`);
    return;
  }

  // Fallback comment
  const icon = { successful: '✅', failed: '❌', cancelled: '⊘', in_progress: '🚀' }[jiraState] || '📦';
  const comment = [
    `${icon} **Deployed to ${environment}** — ${status}`,
    `Commit: \`${sha}\` ${commitTitle}`,
    `By: ${user}`,
    deployUrl,
  ].filter(Boolean).join('\n');

  for (const jiraKey of unique) {
    try {
      await storage.setLastJiraWrite(jiraKey, now());
      await jira.addComment(jiraKey, comment);
      console.log(`[deploy] Deployment comment → Jira ${jiraKey}`);
    } catch (e) {
      console.error(`[deploy] Comment failed on ${jiraKey}:`, e);
    }
  }
}
