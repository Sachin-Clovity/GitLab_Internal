/**
 * Status / transition sync — bidirectional
 *
 * This module is called from issues.js during full issue syncs.
 * It is also called stand-alone when only a state change is detected in
 * the webhook payload (action: "close" / "reopen") or a Jira transition event.
 */

import * as storage from '../utils/storage.js';
import * as gl      from '../utils/gitlab.js';
import * as jira    from '../utils/jira.js';
import { isOwnWriteEcho, now } from '../utils/loopGuard.js';
import { glStateToJiraStatusName, jiraStatusToGlState, GL_IN_PROGRESS_LABEL } from '../utils/statusMap.js';

// ── GitLab state → Jira transition ───────────────────────────────────────────

/**
 * Sync a GitLab issue's state change to Jira.
 *
 * @param {string}   glState    "opened" | "closed"
 * @param {string[]} glLabels   Current GitLab issue labels
 * @param {number}   glIssueId  GitLab issue id
 * @param {string}   updatedAt  GitLab issue updated_at ISO string
 */
export async function syncGlStateToJira(glState, glLabels, glIssueId, updatedAt) {
  const jiraKey = await storage.getJiraKey(glIssueId);
  if (!jiraKey) return;

  const lastJiraWrite = await storage.getLastJiraWrite(jiraKey);
  if (isOwnWriteEcho(updatedAt, lastJiraWrite)) {
    console.log(`[status] GL state echo for issue ${glIssueId} — skipping`);
    return;
  }

  const targetStatus = glStateToJiraStatusName(glState, glLabels);
  try {
    await storage.setLastJiraWrite(jiraKey, now());
    await jira.transitionToStatus(jiraKey, targetStatus);
    console.log(`[status] Transitioned Jira ${jiraKey} to "${targetStatus}"`);
  } catch (e) {
    console.error(`[status] GL→Jira transition failed for ${jiraKey}:`, e);
  }
}

// ── Jira status → GitLab state ────────────────────────────────────────────────

/**
 * Sync a Jira issue's status change back to GitLab.
 *
 * @param {object} jiraStatus   Jira status object { name, statusCategory: { name } }
 * @param {string} jiraKey      Jira issue key
 * @param {string} updatedAt    Jira issue updated ISO string
 */
export async function syncJiraStatusToGl(jiraStatus, jiraKey, updatedAt) {
  const glId = await storage.getGlId(jiraKey);
  if (!glId) return;

  const lastJiraWrite = await storage.getLastJiraWrite(jiraKey);
  if (isOwnWriteEcho(updatedAt, lastJiraWrite)) {
    console.log(`[status] Jira status echo for ${jiraKey} — skipping`);
    return;
  }

  const { glState, addLabel, removeLabel } = jiraStatusToGlState(jiraStatus);

  try {
    // Fetch current GL issue to get iid and current labels
    const glList = await gl.getIssues({ id: glId });
    const glIssue = glList?.[0];
    if (!glIssue) {
      console.error(`[status] GL issue ${glId} not found`);
      return;
    }

    const currentLabels = glIssue.labels || [];
    let labels = currentLabels.filter((l) => l !== removeLabel);
    if (addLabel && !labels.includes(addLabel)) labels.push(addLabel);

    await storage.setLastGlWrite(glId, now());

    await gl.updateIssue(glIssue.iid, {
      state_event: glState === 'closed' ? 'close' : 'reopen',
      labels:      labels.join(','),
    });

    console.log(`[status] GL#${glIssue.iid} set to "${glState}" from Jira ${jiraKey} status "${jiraStatus?.name}"`);
  } catch (e) {
    console.error(`[status] Jira→GL state sync failed for ${jiraKey}:`, e);
  }
}
