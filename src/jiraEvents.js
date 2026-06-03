/**
 * Jira event handlers — Jira → GitLab direction.
 *
 * Forge calls these functions when Jira fires lifecycle events for issues and
 * comments. Each handler performs a targeted sync to GitLab, guarded by the
 * loop-prevention write-lock so we never echo our own GitLab-originated writes.
 *
 * Manifest wiring (trigger module):
 *   issueCreatedHandler  ← avi:jira:issue:created
 *   issueUpdatedHandler  ← avi:jira:issue:updated
 *   commentCreatedHandler← avi:jira:issue:commentCreated
 *   commentUpdatedHandler← avi:jira:issue:commentUpdated
 */

import { syncJiraIssueToGl }   from './sync/issues.js';
import { syncJiraStatusToGl }  from './sync/status.js';
import { syncJiraCommentToGl } from './sync/comments.js';
import * as jira               from './utils/jira.js';

// ── Issue created ─────────────────────────────────────────────────────────────

export async function issueCreatedHandler(event) {
  const jiraIssue = await resolveFullIssue(event);
  if (!jiraIssue) return;

  try {
    await syncJiraIssueToGl(jiraIssue);
  } catch (e) {
    console.error('[jiraEvents] issueCreated failed:', e);
  }
}

// ── Issue updated ─────────────────────────────────────────────────────────────

export async function issueUpdatedHandler(event) {
  const jiraIssue = await resolveFullIssue(event);
  if (!jiraIssue) return;

  try {
    // Check if this update is purely a status change — if so, call the
    // targeted status sync so we only do a minimal GL API call
    const changedFields = event.payload?.issue?.fields?.changelog?.items || [];
    const isStatusOnly  = changedFields.length === 1 && changedFields[0]?.field === 'status';

    if (isStatusOnly) {
      const status = jiraIssue.fields?.status;
      await syncJiraStatusToGl(status, jiraIssue.key, jiraIssue.fields?.updated);
    } else {
      await syncJiraIssueToGl(jiraIssue);
    }
  } catch (e) {
    console.error('[jiraEvents] issueUpdated failed:', e);
  }
}

// ── Comment created ───────────────────────────────────────────────────────────

export async function commentCreatedHandler(event) {
  const { comment, jiraKey } = extractCommentPayload(event);
  if (!comment || !jiraKey) return;

  try {
    await syncJiraCommentToGl(comment, jiraKey);
  } catch (e) {
    console.error('[jiraEvents] commentCreated failed:', e);
  }
}

// ── Comment updated ───────────────────────────────────────────────────────────

export async function commentUpdatedHandler(event) {
  const { comment, jiraKey } = extractCommentPayload(event);
  if (!comment || !jiraKey) return;

  try {
    await syncJiraCommentToGl(comment, jiraKey);
  } catch (e) {
    console.error('[jiraEvents] commentUpdated failed:', e);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Forge trigger events carry minimal payload; fetch the full issue from the
 * Jira API so we always have complete field data.
 */
async function resolveFullIssue(event) {
  // The issue key is in different locations depending on event version
  const key =
    event?.payload?.issue?.key ||
    event?.payload?.issueKey ||
    event?.issue?.key;

  if (!key) {
    console.error('[jiraEvents] Could not extract issue key from event:', JSON.stringify(event).slice(0, 200));
    return null;
  }

  try {
    return await jira.getIssue(key);
  } catch (e) {
    console.error(`[jiraEvents] Failed to fetch Jira issue ${key}:`, e);
    return null;
  }
}

function extractCommentPayload(event) {
  const comment = event?.payload?.comment || event?.comment;
  const jiraKey =
    event?.payload?.issue?.key ||
    event?.payload?.issueKey ||
    event?.issue?.key;

  if (!comment || !jiraKey) {
    console.error('[jiraEvents] Could not extract comment/key from event:', JSON.stringify(event).slice(0, 200));
    return {};
  }

  return { comment, jiraKey };
}
