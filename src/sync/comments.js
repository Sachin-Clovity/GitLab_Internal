/**
 * Comment sync — bidirectional
 *
 * GL → Jira : GitLab note (on an issue) → Jira comment
 * Jira → GL : Jira comment → GitLab issue note
 */

import * as storage from '../utils/storage.js';
import * as gl      from '../utils/gitlab.js';
import * as jira    from '../utils/jira.js';
import { isOwnWriteEcho, now } from '../utils/loopGuard.js';

// ── GitLab → Jira ─────────────────────────────────────────────────────────────

/**
 * @param {object} glNote       GitLab note object from webhook payload
 * @param {number} glIssueId    GitLab issue id (not iid)
 * @param {number} glIssueIid   GitLab issue iid (used for API calls)
 */
export async function syncGlNoteToJira(glNote, glIssueId, glIssueIid) {
  // System notes (e.g. "closed", "assigned") should not be mirrored
  if (glNote.system) return;

  const jiraKey = await storage.getJiraKey(glIssueId);
  if (!jiraKey) {
    console.log(`[comments] No Jira mapping for GL issue ${glIssueId} — skipping note`);
    return;
  }

  // Write-lock guard: was this note caused by our own Jira→GL write?
  const lastGlWrite = await storage.getLastGlWrite(glIssueId);
  if (isOwnWriteEcho(glNote.updated_at || glNote.created_at, lastGlWrite)) {
    console.log(`[comments] GL note ${glNote.id} is echo of own write — skipping`);
    return;
  }

  const existingJiraCommentId = await storage.getJiraCommentId(glNote.id);
  const text = `[GitLab – ${glNote.author?.name || 'Unknown'}] ${glNote.body}`;

  try {
    if (!existingJiraCommentId) {
      await storage.setLastJiraWrite(jiraKey, now());
      const created = await jira.addComment(jiraKey, text);
      await storage.setCommentMapping(glNote.id, created.id);
      console.log(`[comments] Created Jira comment ${created.id} on ${jiraKey}`);
    } else {
      await storage.setLastJiraWrite(jiraKey, now());
      await jira.updateComment(jiraKey, existingJiraCommentId, text);
      console.log(`[comments] Updated Jira comment ${existingJiraCommentId} on ${jiraKey}`);
    }
  } catch (e) {
    console.error(`[comments] GL note ${glNote.id} → Jira failed:`, e);
  }
}

// ── Jira → GitLab ─────────────────────────────────────────────────────────────

/**
 * @param {object} jiraComment  Jira comment object { id, body, author, updated }
 * @param {string} jiraKey      Jira issue key (e.g. "PROJ-123")
 */
export async function syncJiraCommentToGl(jiraComment, jiraKey) {
  const glId = await storage.getGlId(jiraKey);
  if (!glId) {
    console.log(`[comments] No GL mapping for Jira ${jiraKey} — skipping comment`);
    return;
  }

  // Write-lock guard: was this Jira comment caused by our own GL→Jira write?
  const lastJiraWrite = await storage.getLastJiraWrite(jiraKey);
  if (isOwnWriteEcho(jiraComment.updated, lastJiraWrite)) {
    console.log(`[comments] Jira comment ${jiraComment.id} is echo of own write — skipping`);
    return;
  }

  // Extract plain text from ADF
  const text = extractAdfText(jiraComment.body);
  const author = jiraComment.author?.displayName || 'Unknown';
  const noteBody = `[Jira – ${author}] ${text}`;

  const existingGlNoteId = await storage.getGlNoteId(jiraComment.id);

  try {
    // We need the GL issue iid to post notes
    const glIssue = await findGlIssueByGlId(glId);
    if (!glIssue) {
      console.error(`[comments] GL issue ${glId} not found`);
      return;
    }

    if (!existingGlNoteId) {
      await storage.setLastGlWrite(glId, now());
      const created = await gl.createIssueNote(glIssue.iid, noteBody);
      await storage.setCommentMapping(created.id, jiraComment.id);
      console.log(`[comments] Created GL note ${created.id} on GL#${glIssue.iid}`);
    } else {
      await storage.setLastGlWrite(glId, now());
      await gl.updateIssueNote(glIssue.iid, existingGlNoteId, noteBody);
      console.log(`[comments] Updated GL note ${existingGlNoteId} on GL#${glIssue.iid}`);
    }
  } catch (e) {
    console.error(`[comments] Jira comment ${jiraComment.id} → GL failed:`, e);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function extractAdfText(body) {
  if (!body || typeof body === 'string') return body || '';
  const texts = [];
  function walk(node) {
    if (node.type === 'text') texts.push(node.text || '');
    if (Array.isArray(node.content)) node.content.forEach(walk);
  }
  walk(body);
  return texts.join('');
}

async function findGlIssueByGlId(glId) {
  try {
    const list = await gl.getIssues({ id: glId });
    return list?.[0] || null;
  } catch (e) {
    console.error(`[comments] getIssues failed for id=${glId}:`, e);
    return null;
  }
}
