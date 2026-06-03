/**
 * GitLab webhook handler — receives ALL GitLab events via Forge webtrigger.
 *
 * Handled event types (X-Gitlab-Event header):
 *   Issue Hook         — issue created / updated / closed / reopened
 *   Note Hook          — comment on issue
 *   Pipeline Hook      — CI/CD pipeline build status
 *   Push Hook          — commits and branch changes
 *   Merge Request Hook — MR open / update / merge / close → Jira DevInfo panel
 *   Deployment Hook    — deployment events → Jira Deployments panel
 */

import { syncGlIssueToJira }  from './sync/issues.js';
import { syncGlNoteToJira }   from './sync/comments.js';
import { syncPipelineToJira, extractGlIssueIdFromRef } from './sync/pipeline.js';
import { syncCommitsToJira, syncBranchToJira, syncMergeRequestToJira } from './sync/commits.js';
import { syncDeploymentToJira } from './sync/deployments.js';
import * as storage            from './utils/storage.js';
import { getWebhookSecret, getConfig, setConfig } from './utils/storage.js';
import { addComment }          from './utils/jira.js';

// ── Entry point ───────────────────────────────────────────────────────────────

export async function handler(event) {
  // Persist our own URL from the live request so the Settings tab can read it
  saveOwnUrl(event);

  const token     = (event.headers?.['x-gitlab-token'] || '')[0] || '';
  const eventType = (event.headers?.['x-gitlab-event'] || '')[0] || '';

  if (!await verifyToken(token)) {
    console.error('[webhook] Invalid X-Gitlab-Token — rejecting request');
    return { statusCode: 401, body: JSON.stringify({ error: 'Unauthorized' }) };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (e) {
    console.error('[webhook] Failed to parse body:', e);
    return { statusCode: 400, body: JSON.stringify({ error: 'Bad request' }) };
  }

  try {
    await route(eventType, payload);
  } catch (e) {
    console.error(`[webhook] Unhandled error for event "${eventType}":`, e);
  }

  return { statusCode: 200, body: JSON.stringify({ ok: true }) };
}

// ── Self-URL persistence ──────────────────────────────────────────────────────

function saveOwnUrl(event) {
  try {
    const host = (event.headers?.host || event.headers?.Host || [])[0];
    const path = event.rawPath || event.path || '';
    if (host && path) {
      const url = `https://${host}${path}`;
      getConfig('webtrigger-url').then((stored) => {
        if (!stored) setConfig('webtrigger-url', url);
      }).catch(() => {});
    }
  } catch (e) { /* non-fatal */ }
}

// ── Token verification ────────────────────────────────────────────────────────

async function verifyToken(token) {
  // Priority: stored secret (managed via UI) → env var fallback
  const storedSecret = await getWebhookSecret();
  const secret = storedSecret || process.env.GITLAB_WEBHOOK_SECRET || '';
  if (!secret) {
    console.error('[webhook] No webhook secret configured — rejecting request');
    return false;
  }
  return token === secret;
}

// ── Event router ──────────────────────────────────────────────────────────────

async function route(eventType, payload) {
  switch (eventType) {
    case 'Issue Hook':         return handleIssueHook(payload);
    case 'Note Hook':          return handleNoteHook(payload);
    case 'Pipeline Hook':      return handlePipelineHook(payload);
    case 'Push Hook':          return handlePushHook(payload);
    case 'Merge Request Hook': return handleMergeRequestHook(payload);
    case 'Deployment Hook':    return handleDeploymentHook(payload);
    default: console.log(`[webhook] Unhandled event type: "${eventType}"`);
  }
}

// ── Issue Hook ────────────────────────────────────────────────────────────────

async function handleIssueHook(payload) {
  const obj    = payload.object_attributes || {};
  const action = obj.action;
  if (!['open', 'close', 'reopen', 'update'].includes(action)) return;

  const glIssue = {
    id:          obj.id,
    iid:         obj.iid,
    title:       obj.title,
    description: obj.description,
    state:       obj.state,
    labels:      (payload.labels || []).map((l) => l.title),
    assignee:    payload.assignees?.[0] || null,
    updated_at:  obj.updated_at,
    web_url:     obj.url,
  };

  await syncGlIssueToJira(glIssue);
}

// ── Note Hook ─────────────────────────────────────────────────────────────────

async function handleNoteHook(payload) {
  const obj          = payload.object_attributes || {};
  const noteableType = obj.noteable_type;
  if (noteableType !== 'Issue') return;

  const issue  = payload.issue || {};
  const glNote = {
    id:         obj.id,
    body:       obj.note,
    author:     payload.user,
    system:     obj.system || false,
    created_at: obj.created_at,
    updated_at: obj.updated_at,
  };

  if (!issue.id) { console.error('[webhook] Note Hook missing issue.id'); return; }
  await syncGlNoteToJira(glNote, issue.id, issue.iid);
}

// ── Pipeline Hook ─────────────────────────────────────────────────────────────

async function handlePipelineHook(payload) {
  const obj = payload.object_attributes || {};
  const pipeline = {
    id:         obj.id,
    status:     obj.status,
    ref:        obj.ref,
    sha:        obj.sha,
    web_url:    obj.web_url,
    created_at: obj.created_at,
    updated_at: obj.updated_at,
  };
  const glIssueId = extractGlIssueIdFromRef(obj.ref, payload.commit?.message || '');
  await syncPipelineToJira(pipeline, glIssueId);
}

// ── Push Hook ─────────────────────────────────────────────────────────────────

async function handlePushHook(payload) {
  const ref     = payload.ref || '';
  const commits = payload.commits || [];
  const author  = payload.user_name || '';
  const repo    = payload.repository || {};
  const repoInfo = { id: payload.project_id, name: repo.name, homepage: repo.homepage };

  const isBranchDelete = payload.after  === '0000000000000000000000000000000000000000';
  const isBranchCreate = payload.before === '0000000000000000000000000000000000000000';
  const action = isBranchDelete ? 'delete' : isBranchCreate ? 'create' : 'update';

  if (!isBranchDelete && commits.length > 0) {
    await syncCommitsToJira(commits, ref, repoInfo);
  }

  if (ref.startsWith('refs/heads/')) {
    const compareUrl = repo.homepage
      ? `${repo.homepage}/-/compare/${payload.before.slice(0, 8)}...${payload.after.slice(0, 8)}`
      : '';
    await syncBranchToJira(ref, action, author, compareUrl, repoInfo);
  }
}

// ── Merge Request Hook ────────────────────────────────────────────────────────

async function handleMergeRequestHook(payload) {
  const obj    = payload.object_attributes || {};
  const action = obj.action; // open | close | merge | update | reopen
  const repo   = payload.repository || payload.project || {};
  const repoInfo = { id: payload.project?.id, name: repo.name, homepage: repo.homepage || repo.web_url };

  // Push full MR to Jira DevInfo panel for all actions
  await syncMergeRequestToJira({
    iid:          obj.iid,
    title:        obj.title,
    description:  obj.description || '',
    state:        obj.state,       // opened | closed | merged
    sourceBranch: obj.source_branch,
    targetBranch: obj.target_branch,
    url:          obj.url,
    authorName:   payload.user?.name || '',
    authorUrl:    payload.user?.web_url || '',
    commentCount: obj.user_notes_count || 0,
    updatedAt:    obj.updated_at,
  }, repoInfo);

  // When merged: also post a comment for visibility
  if (action === 'merge') {
    const ref        = obj.source_branch ? `refs/heads/${obj.source_branch}` : '';
    const glIssueId  = extractGlIssueIdFromRef(ref, obj.last_commit?.message || obj.title || '');
    if (glIssueId) {
      const jiraKey = await storage.getJiraKey(glIssueId);
      if (jiraKey) {
        await addComment(
          jiraKey,
          `✅ Merge Request !${obj.iid} **merged** into \`${obj.target_branch}\`\n${obj.url || ''}`,
        ).catch((e) => console.error('[webhook] MR merge comment failed:', e));
      }
    }
  }
}

// ── Deployment Hook ───────────────────────────────────────────────────────────

async function handleDeploymentHook(payload) {
  await syncDeploymentToJira(payload);
}
