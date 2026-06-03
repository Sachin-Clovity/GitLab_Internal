/**
 * Issue sync — bidirectional
 *
 * GL → Jira : called from webhook.js when a GitLab issue event arrives
 * Jira → GL : called from jiraEvents.js when a Jira issue event arrives
 */

import * as storage from '../utils/storage.js';
import * as gl      from '../utils/gitlab.js';
import * as jira    from '../utils/jira.js';
import { isAlreadySynced, isOwnWriteEcho, now } from '../utils/loopGuard.js';
import { glStateToJiraStatusName, jiraStatusToGlState, GL_IN_PROGRESS_LABEL } from '../utils/statusMap.js';
import { shouldSyncIssue } from '../utils/filters.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

async function getJiraProjectKey() {
  const key = await storage.getConfig('jira-project-key');
  if (!key) throw new Error('Jira project key not configured. Set it from the GitLab Connector admin page.');
  return key;
}

async function getJiraIssueType() {
  return (await storage.getConfig('jira-issue-type')) || 'Task';
}

function extractAdfText(body) {
  // Flatten Atlassian Document Format to plain text for GitLab
  if (!body || typeof body === 'string') return body || '';
  const texts = [];
  function walk(node) {
    if (node.type === 'text') texts.push(node.text || '');
    if (Array.isArray(node.content)) node.content.forEach(walk);
  }
  walk(body);
  return texts.join('');
}

// ── GitLab → Jira ─────────────────────────────────────────────────────────────

/**
 * Sync a single GitLab issue to Jira.
 * Creates the Jira issue if it doesn't exist; updates it if it does.
 *
 * @param {object} glIssue  Full GitLab issue object from the API / webhook
 */
// syncFilters is optional: pass the value from the caller (poller reads once)
// or leave undefined to load from storage (webhook path — single call, fine).
export async function syncGlIssueToJira(glIssue, syncFilters = undefined) {
  const glId  = glIssue.id;
  const glIid = glIssue.iid;

  // Fan out all independent storage reads in parallel
  const [lastSync, lastGlWrite, jiraKey] = await Promise.all([
    storage.getLastSync(glId),
    storage.getLastGlWrite(glId),
    storage.getJiraKey(glId),
  ]);

  if (isAlreadySynced(glIssue.updated_at, lastSync)) {
    console.log(`[issues] GL#${glIid} unchanged since last sync — skipping`);
    return;
  }

  if (isOwnWriteEcho(glIssue.updated_at, lastGlWrite)) {
    console.log(`[issues] GL#${glIid} echo of own write — skipping`);
    return;
  }

  // Sync filters — only gate NEW issues; already-mapped issues always sync
  if (!jiraKey) {
    const filters = syncFilters !== undefined ? syncFilters : await storage.getSyncFilters();
    const { pass, reason } = shouldSyncIssue(glIssue, filters);
    if (!pass) {
      console.log(`[issues] GL#${glIid} filtered out — ${reason}`);
      return;
    }
  }

  try {
    if (!jiraKey) {
      await createJiraFromGl(glIssue);
    } else {
      await updateJiraFromGl(glIssue, jiraKey);
    }
    await storage.setLastSync(glId, glIssue.updated_at);
  } catch (e) {
    console.error(`[issues] GL#${glIid} → Jira failed:`, e);
  }
}

async function createJiraFromGl(glIssue) {
  const projectKey = await getJiraProjectKey();
  const issueType  = await getJiraIssueType();

  const assigneeId = glIssue.assignee?.name
    ? (await jira.findUserByDisplayName(glIssue.assignee.name))?.accountId
    : undefined;

  const fields = {
    project:   { key: projectKey },
    issuetype: { name: issueType },
    summary:   glIssue.title || '(no title)',
    description: {
      type: 'doc', version: 1,
      content: [{
        type: 'paragraph',
        content: [{ type: 'text', text: glIssue.description || '' }],
      }],
    },
    labels: (glIssue.labels || []),
    ...(assigneeId ? { assignee: { id: assigneeId } } : {}),
  };

  // Mark write lock before touching Jira to suppress the echo
  await storage.setLastJiraWrite(null, now()); // temp; updated after we know the key

  const created = await jira.createIssue({ fields });
  const jiraKey = created.key;

  await storage.setLastJiraWrite(jiraKey, now());
  await storage.setIssueMapping(glIssue.id, jiraKey);

  // Apply initial status transition
  const targetStatus = glStateToJiraStatusName(glIssue.state, glIssue.labels);
  await jira.transitionToStatus(jiraKey, targetStatus).catch((e) =>
    console.error(`[issues] initial transition failed for ${jiraKey}:`, e),
  );

  console.log(`[issues] Created Jira ${jiraKey} from GL#${glIssue.iid}`);
}

async function updateJiraFromGl(glIssue, jiraKey) {
  await storage.setLastJiraWrite(jiraKey, now());

  const assigneeId = glIssue.assignee?.name
    ? (await jira.findUserByDisplayName(glIssue.assignee.name))?.accountId
    : undefined;

  await jira.updateIssue(jiraKey, {
    fields: {
      summary: glIssue.title || '(no title)',
      description: {
        type: 'doc', version: 1,
        content: [{
          type: 'paragraph',
          content: [{ type: 'text', text: glIssue.description || '' }],
        }],
      },
      labels: (glIssue.labels || []),
      ...(assigneeId !== undefined ? { assignee: assigneeId ? { id: assigneeId } : null } : {}),
    },
  });

  // Sync status
  const targetStatus = glStateToJiraStatusName(glIssue.state, glIssue.labels);
  await jira.transitionToStatus(jiraKey, targetStatus).catch((e) =>
    console.error(`[issues] transition failed for ${jiraKey}:`, e),
  );

  console.log(`[issues] Updated Jira ${jiraKey} from GL#${glIssue.iid}`);
}

// ── Jira → GitLab ─────────────────────────────────────────────────────────────

/**
 * Sync a Jira issue back to GitLab.
 * Creates the GitLab issue if no mapping exists; updates it if one does.
 *
 * @param {object} jiraIssue  Full Jira issue object (fields.summary, etc.)
 */
export async function syncJiraIssueToGl(jiraIssue) {
  const jiraKey     = jiraIssue.key;
  const jiraUpdated = jiraIssue.fields?.updated;

  // 1. Write-lock: skip if event is an echo of our own GL→Jira write
  const lastJiraWrite = await storage.getLastJiraWrite(jiraKey);
  if (isOwnWriteEcho(jiraUpdated, lastJiraWrite)) {
    console.log(`[issues] Jira ${jiraKey} echo of own write — skipping`);
    return;
  }

  const glId = await storage.getGlId(jiraKey);

  try {
    if (!glId) {
      await createGlFromJira(jiraIssue);
    } else {
      await updateGlFromJira(jiraIssue, glId);
    }
  } catch (e) {
    console.error(`[issues] Jira ${jiraKey} → GL failed:`, e);
  }
}

async function createGlFromJira(jiraIssue) {
  const fields   = jiraIssue.fields || {};
  const jiraKey  = jiraIssue.key;

  await storage.setLastGlWrite(null, now()); // temp; updated after we know the GL id

  const created = await gl.createIssue({
    title:       fields.summary || '(no title)',
    description: extractAdfText(fields.description),
    labels:      (fields.labels || []).join(','),
  });

  await storage.setLastGlWrite(created.id, now());
  await storage.setIssueMapping(created.id, jiraKey);
  await storage.setLastSync(created.id, created.updated_at);

  // Sync state
  const { glState, addLabel, removeLabel } = jiraStatusToGlState(fields.status);
  if (glState === 'closed') {
    await gl.closeIssue(created.iid);
  }
  if (addLabel) {
    await gl.updateIssue(created.iid, {
      add_labels: addLabel,
    });
  }

  console.log(`[issues] Created GL#${created.iid} from Jira ${jiraKey}`);
}

async function updateGlFromJira(jiraIssue, glId) {
  const fields   = jiraIssue.fields || {};
  const jiraKey  = jiraIssue.key;

  // Fetch the current GL issue to get its iid
  let glIssue;
  try {
    glIssue = await gl.getIssues({ id: glId }).then((list) => list[0]);
    if (!glIssue) throw new Error('not found');
  } catch {
    // Fallback: if we can't find by id query, skip
    console.error(`[issues] GL issue ${glId} not found`);
    return;
  }

  await storage.setLastGlWrite(glId, now());

  const { glState, addLabel, removeLabel } = jiraStatusToGlState(fields.status);

  const currentLabels = glIssue.labels || [];
  let labels = currentLabels.filter((l) => l !== removeLabel);
  if (addLabel && !labels.includes(addLabel)) labels.push(addLabel);

  await gl.updateIssue(glIssue.iid, {
    title:       fields.summary || '(no title)',
    description: extractAdfText(fields.description),
    labels:      labels.join(','),
    state_event: glState === 'closed' ? 'close' : 'reopen',
  });

  await storage.setLastSync(glId, new Date().toISOString());
  console.log(`[issues] Updated GL#${glIssue.iid} from Jira ${jiraKey}`);
}
