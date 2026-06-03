/**
 * Status/state mappings between GitLab and Jira.
 *
 * GitLab issue states: "opened" | "closed"
 * GitLab uses labels (e.g. "In Progress") to represent sub-states.
 *
 * Jira status categories: "To Do" | "In Progress" | "Done"
 * Jira status names vary per project (e.g. "Open", "In Review", "Resolved").
 */

// GitLab label used to represent the Jira "In Progress" category in GitLab
export const GL_IN_PROGRESS_LABEL = 'In Progress';

// Jira status names considered "In Progress" (case-insensitive match)
export const JIRA_IN_PROGRESS_NAMES = new Set([
  'in progress',
  'in review',
  'development',
  'testing',
  'code review',
  'blocked',
  'in development',
]);

// Jira status category names that map to GitLab "closed"
export const JIRA_DONE_CATEGORIES = new Set(['done', 'complete', 'finished']);

// Pipeline status → Jira scoped label  (prefix "pipeline::")
export const PIPELINE_LABEL_PREFIX = 'pipeline::';
export const PIPELINE_STATUS_LABEL = {
  pending:  'pipeline::pending',
  running:  'pipeline::running',
  success:  'pipeline::success',
  failed:   'pipeline::failed',
  canceled: 'pipeline::canceled',
  skipped:  'pipeline::skipped',
};

// ── Conversion helpers ────────────────────────────────────────────────────────

/**
 * Given a GitLab issue, return the target Jira status name to transition to.
 * - closed                          → "Done"
 * - opened + "In Progress" label    → "In Progress"
 * - opened (no in-progress label)   → "To Do"
 */
export function glStateToJiraStatusName(glState, glLabels = []) {
  if (glState === 'closed') return 'Done';
  const hasInProgress = glLabels
    .map((l) => l.toLowerCase())
    .includes(GL_IN_PROGRESS_LABEL.toLowerCase());
  return hasInProgress ? 'In Progress' : 'To Do';
}

/**
 * Given a Jira issue status object, return:
 *   { glState: 'opened'|'closed', addLabel: string|null, removeLabel: string|null }
 */
export function jiraStatusToGlState(jiraStatus) {
  const name     = (jiraStatus?.name || '').toLowerCase();
  const category = (jiraStatus?.statusCategory?.name || '').toLowerCase();

  if (JIRA_DONE_CATEGORIES.has(category) || name === 'done' || name === 'closed') {
    return { glState: 'closed', addLabel: null, removeLabel: GL_IN_PROGRESS_LABEL };
  }
  if (JIRA_IN_PROGRESS_NAMES.has(name)) {
    return { glState: 'opened', addLabel: GL_IN_PROGRESS_LABEL, removeLabel: null };
  }
  // Default: "To Do" / any other open state
  return { glState: 'opened', addLabel: null, removeLabel: GL_IN_PROGRESS_LABEL };
}
