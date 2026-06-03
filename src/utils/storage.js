import { storage } from '@forge/api';

// ── Key builders ──────────────────────────────────────────────────────────────
export const keys = {
  // Issue ID mapping
  glToJira:       (glId)       => `gl-issue-${glId}`,
  jiraToGl:       (jiraKey)    => `jira-${jiraKey}`,
  // Sync idempotency timestamp (last gl updated_at we processed)
  lastSync:       (glId)       => `last-sync-${glId}`,
  // Write-lock timestamps to break GL↔Jira ping-pong
  lastGlWrite:    (glId)       => `last-gl-write-${glId}`,
  lastJiraWrite:  (jiraKey)    => `last-jira-write-${jiraKey}`,
  // Comment ID mapping
  glCommentToJira: (glNoteId)    => `gl-comment-${glNoteId}`,
  jiraCommentToGl: (jiraCommentId) => `jira-comment-${jiraCommentId}`,
  // Pipeline → Jira label tracking
  glPipelineIssue: (pipelineId) => `gl-pipeline-issue-${pipelineId}`,
  // Poller state
  lastPoll:        ()           => 'last-poll-timestamp',
  // App config
  config:          (key)        => `config-${key}`,
};

// ── Low-level helpers ─────────────────────────────────────────────────────────
export async function get(key) {
  try {
    return await storage.get(key);
  } catch (e) {
    console.error(`[storage] get(${key}) failed:`, e);
    return null;
  }
}

export async function set(key, value) {
  try {
    await storage.set(key, value);
  } catch (e) {
    console.error(`[storage] set(${key}) failed:`, e);
  }
}

export async function del(key) {
  try {
    await storage.delete(key);
  } catch (e) {
    console.error(`[storage] delete(${key}) failed:`, e);
  }
}

// ── Issue mapping ─────────────────────────────────────────────────────────────
export const getJiraKey    = (glId)    => get(keys.glToJira(glId));
export const getGlId       = (jiraKey) => get(keys.jiraToGl(jiraKey));

export async function setIssueMapping(glId, jiraKey) {
  await Promise.all([
    set(keys.glToJira(glId), jiraKey),
    set(keys.jiraToGl(jiraKey), String(glId)),
  ]);
}

// ── Sync timestamps ───────────────────────────────────────────────────────────
export const getLastSync       = (glId)    => get(keys.lastSync(glId));
export const setLastSync       = (glId, ts) => set(keys.lastSync(glId), ts);

export const getLastGlWrite    = (glId)    => get(keys.lastGlWrite(glId));
export const setLastGlWrite    = (glId, ts) => set(keys.lastGlWrite(glId), ts);

export const getLastJiraWrite  = (jiraKey) => get(keys.lastJiraWrite(jiraKey));
export const setLastJiraWrite  = (jiraKey, ts) => set(keys.lastJiraWrite(jiraKey), ts);

// ── Comment mapping ───────────────────────────────────────────────────────────
export const getJiraCommentId  = (glNoteId)       => get(keys.glCommentToJira(glNoteId));
export const getGlNoteId       = (jiraCommentId)  => get(keys.jiraCommentToGl(jiraCommentId));

export async function setCommentMapping(glNoteId, jiraCommentId) {
  await Promise.all([
    set(keys.glCommentToJira(glNoteId), String(jiraCommentId)),
    set(keys.jiraCommentToGl(jiraCommentId), String(glNoteId)),
  ]);
}

// ── Pipeline tracking ─────────────────────────────────────────────────────────
export const getPipelineIssue  = (pipelineId) => get(keys.glPipelineIssue(pipelineId));
export const setPipelineIssue  = (pipelineId, glIssueIid) => set(keys.glPipelineIssue(pipelineId), glIssueIid);

// ── Poller state ──────────────────────────────────────────────────────────────
export const getLastPoll   = ()   => get(keys.lastPoll());
export const setLastPoll   = (ts) => set(keys.lastPoll(), ts);

// ── App config ────────────────────────────────────────────────────────────────
export const getConfig     = (key)         => get(keys.config(key));
export const setConfig     = (key, value)  => set(keys.config(key), value);
export const deleteConfig  = (key)         => del(keys.config(key));
export const deleteLastPoll = ()           => del(keys.lastPoll());

// ── Sync filters ──────────────────────────────────────────────────────────────
export const getSyncFilters    = ()        => get(keys.config('sync-filters'));
export const setSyncFilters    = (filters) => set(keys.config('sync-filters'), filters);
export const deleteSyncFilters = ()        => del(keys.config('sync-filters'));

// ── Webhook secret ────────────────────────────────────────────────────────────
export const getWebhookSecret    = ()       => get(keys.config('webhook-secret'));
export const setWebhookSecret    = (secret) => set(keys.config('webhook-secret'), secret);
export const deleteWebhookSecret = ()       => del(keys.config('webhook-secret'));

// Generates a cryptographically random 32-byte hex string (64 chars)
export function generateWebhookSecret() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ── GitLab Project ID (UI-configurable, overrides GITLAB_PROJECT_ID env var) ──
export const getGitlabProjectId    = ()     => get(keys.config('gitlab-project-id'));
export const setGitlabProjectId    = (id)   => set(keys.config('gitlab-project-id'), String(id));
export const deleteGitlabProjectId = ()     => del(keys.config('gitlab-project-id'));

export async function getEffectiveProjectId() {
  const stored = await getGitlabProjectId();
  return stored || process.env.GITLAB_PROJECT_ID || '';
}

// ── GitLab instance base URL (self-managed GitLab support) ───────────────────
export const getGitlabBaseUrl    = ()    => get(keys.config('gitlab-base-url'));
export const setGitlabBaseUrl    = (url) => set(keys.config('gitlab-base-url'), url);
export const deleteGitlabBaseUrl = ()    => del(keys.config('gitlab-base-url'));

// Resolves the effective base URL from a stored value (no extra storage read).
export function computeEffectiveBaseUrl(stored) {
  return (stored || process.env.GITLAB_BASE_URL || 'https://gitlab.com').replace(/\/$/, '');
}

// Reads stored URL and computes effective base URL.
export async function getEffectiveBaseUrl() {
  return computeEffectiveBaseUrl(await getGitlabBaseUrl());
}

// ── App-level GitLab PAT (legacy / env-var fallback) ─────────────────────────
export const getGitlabPat    = ()    => get('config-gitlab-pat');
export const setGitlabPat    = (pat) => set('config-gitlab-pat', pat);
export const deleteGitlabPat = ()    => del('config-gitlab-pat');

// ── Per-user GitLab PAT (keyed by Jira accountId, encrypted at rest) ─────────
// Each Jira user who visits the connector page can connect their own GitLab account.
export const getUserPat    = (accountId) => get(`user-pat-${accountId}`);
export const setUserPat    = (accountId, pat) => set(`user-pat-${accountId}`, pat);
export const deleteUserPat = (accountId) => del(`user-pat-${accountId}`);

// Returns the best available PAT:
//   1. Per-user PAT (from UI, for this specific Jira user)
//   2. App-level stored PAT (legacy single-admin stored PAT)
//   3. GITLAB_PAT env var (set by admin via CLI — used by background functions)
export async function getEffectivePat(accountId) {
  if (accountId) {
    const userPat = await getUserPat(accountId);
    if (userPat) return userPat;
  }
  const stored = await getGitlabPat();
  return stored || process.env.GITLAB_PAT || '';
}
