/**
 * CI/CD pipeline sync — GitLab → Jira
 *
 * Pushes pipeline build status to the native Jira "Builds" panel (Builds API).
 * Falls back to a label + comment if the Builds API is unavailable.
 */

import * as storage from '../utils/storage.js';
import * as jira    from '../utils/jira.js';
import { now } from '../utils/loopGuard.js';
import { PIPELINE_LABEL_PREFIX, PIPELINE_STATUS_LABEL } from '../utils/statusMap.js';

const PROJECT_ID = process.env.GITLAB_PROJECT_ID || '';

// GitLab pipeline status → Jira Builds API state
const BUILD_STATE_MAP = {
  pending:  'pending',
  running:  'in_progress',
  success:  'successful',
  failed:   'failed',
  canceled: 'cancelled',
  skipped:  'unknown',
};

export async function syncPipelineToJira(pipeline, glIssueId = null) {
  const pipelineId = pipeline.id;
  const status     = pipeline.status;

  // Resolve the linked GL issue
  const resolvedGlId = glIssueId || (await storage.getPipelineIssue(pipelineId));
  if (!resolvedGlId) {
    console.log(`[pipeline] Pipeline ${pipelineId} — no linked GL issue found`);
    return;
  }

  const jiraKey = await storage.getJiraKey(resolvedGlId);
  if (!jiraKey) {
    console.log(`[pipeline] No Jira mapping for GL issue ${resolvedGlId}`);
    return;
  }

  const buildState = BUILD_STATE_MAP[status] || 'unknown';
  const repoUrl    = `https://gitlab.com`;

  // Push to Jira native Builds panel
  const pushed = await jira.pushBuilds([{
    schemaVersion:       '1.0',
    pipelineId:          `gitlab-pipeline-${pipelineId}`,
    buildNumber:         pipelineId,
    updateSequenceNumber: Date.now(),
    displayName:         `GitLab Pipeline #${pipelineId}`,
    description:         `Branch: ${pipeline.ref || '—'} · Commit: ${(pipeline.sha || '').slice(0, 8)}`,
    label:               pipeline.ref || '',
    url:                 pipeline.web_url || `${repoUrl}/-/pipelines/${pipelineId}`,
    state:               buildState,
    lastUpdated:         pipeline.updated_at || new Date().toISOString(),
    issueKeys:           [jiraKey],
    references: pipeline.sha ? [{
      commit: {
        id:            pipeline.sha,
        repositoryUri: `${repoUrl}/projects/${PROJECT_ID}`,
      },
    }] : [],
  }]);

  await storage.setPipelineIssue(pipelineId, resolvedGlId);

  if (pushed) {
    console.log(`[pipeline] Pipeline ${pipelineId} "${status}" → Jira Builds panel for ${jiraKey}`);
    return;
  }

  // Fallback: label + comment
  try {
    const label = PIPELINE_STATUS_LABEL[status];
    await storage.setLastJiraWrite(jiraKey, now());
    if (label) await jira.replaceLabelsWithPrefix(jiraKey, PIPELINE_LABEL_PREFIX, label);

    const emoji   = statusEmoji(status);
    const refInfo = pipeline.ref ? ` on \`${pipeline.ref}\`` : '';
    const shaInfo = pipeline.sha ? ` (${pipeline.sha.slice(0, 8)})` : '';
    const url     = pipeline.web_url ? `\n${pipeline.web_url}` : '';
    await jira.addComment(jiraKey, `${emoji} CI/CD pipeline #${pipelineId}${refInfo}${shaInfo}: **${status.toUpperCase()}**${url}`);

    console.log(`[pipeline] Pipeline ${pipelineId} "${status}" → Jira comment on ${jiraKey}`);
  } catch (e) {
    console.error(`[pipeline] fallback failed for ${pipelineId}:`, e);
  }
}

export function extractGlIssueIdFromRef(ref, commitMessage = '') {
  const msgMatch = (commitMessage || '').match(/#(\d+)/);
  if (msgMatch) return msgMatch[1];

  const branchName  = (ref || '').replace(/^refs\/heads\//, '');
  const branchMatch = branchName.match(/^(\d+)[-_]/);
  if (branchMatch) return branchMatch[1];

  return null;
}

function statusEmoji(status) {
  return { pending: '⏳', running: '🔄', success: '✅', failed: '❌', canceled: '🚫', skipped: '⏭️' }[status] || '🔧';
}
