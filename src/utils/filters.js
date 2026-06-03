/**
 * Sync filter engine — determines whether a GitLab issue should be synced.
 *
 * Filters only apply when CREATING a new Jira issue (no existing mapping).
 * Issues already mapped to Jira always continue to sync — prevents drift and
 * avoids confusing admins when they tighten filter rules mid-flight.
 */

export const DEFAULT_FILTERS = {
  requiredLabels: [],    // issue must have these labels
  excludedLabels: [],    // issue must NOT have these labels
  labelMatchMode: 'any', // 'any' | 'all'  — how requiredLabels are evaluated
  stateFilter:    'all', // 'all' | 'opened' | 'closed'
  syncUnassigned: true,  // whether unassigned issues are synced
};

/**
 * Evaluates whether a GitLab issue passes the configured sync filters.
 *
 * @param {object} glIssue   GitLab issue (labels[], state, assignee, assignees[])
 * @param {object|null} filters  Stored filter config — null means no filtering
 * @returns {{ pass: boolean, reason: string|null }}
 */
export function shouldSyncIssue(glIssue, filters) {
  if (!filters) return { pass: true, reason: null };

  const labels      = glIssue.labels || [];
  const state       = glIssue.state  || 'opened';
  const hasAssignee = !!(
    glIssue.assignee ||
    (Array.isArray(glIssue.assignees) && glIssue.assignees.length > 0)
  );

  const {
    requiredLabels = [],
    excludedLabels = [],
    labelMatchMode = 'any',
    stateFilter    = 'all',
    syncUnassigned = true,
  } = filters;

  // 1. State filter
  if (stateFilter !== 'all' && state !== stateFilter) {
    return { pass: false, reason: `state "${state}" excluded (filter: "${stateFilter}" only)` };
  }

  // 2. Assignee filter
  if (!syncUnassigned && !hasAssignee) {
    return { pass: false, reason: 'no assignee (syncUnassigned is disabled)' };
  }

  // 3. Excluded labels — any match = skip
  if (excludedLabels.length > 0) {
    const hit = excludedLabels.find((l) => labels.includes(l));
    if (hit) {
      return { pass: false, reason: `excluded label "${hit}" is present` };
    }
  }

  // 4. Required labels
  if (requiredLabels.length > 0) {
    if (labelMatchMode === 'all') {
      const missing = requiredLabels.find((l) => !labels.includes(l));
      if (missing) {
        return { pass: false, reason: `required label "${missing}" is missing (mode: ALL)` };
      }
    } else {
      // 'any' mode — at least one required label must be present
      const hasAny = requiredLabels.some((l) => labels.includes(l));
      if (!hasAny) {
        return {
          pass: false,
          reason: `none of [${requiredLabels.join(', ')}] present (mode: ANY)`,
        };
      }
    }
  }

  return { pass: true, reason: null };
}

/**
 * Returns a human-readable summary of active filters for display in the UI.
 *
 * @param {object|null} filters
 * @returns {string[]}  Array of plain-English rule strings, empty if no filters active
 */
export function describeFilters(filters) {
  if (!filters) return [];
  const rules = [];
  const {
    requiredLabels = [],
    excludedLabels = [],
    labelMatchMode = 'any',
    stateFilter    = 'all',
    syncUnassigned = true,
  } = filters;

  if (stateFilter !== 'all') {
    rules.push(`Only "${stateFilter}" issues sync`);
  }
  if (!syncUnassigned) {
    rules.push('Unassigned issues are skipped');
  }
  if (requiredLabels.length > 0) {
    const mode = labelMatchMode === 'all' ? 'ALL of' : 'at least one of';
    rules.push(`Issue must have ${mode}: ${requiredLabels.map((l) => `"${l}"`).join(', ')}`);
  }
  if (excludedLabels.length > 0) {
    rules.push(`Issues with ${excludedLabels.map((l) => `"${l}"`).join(', ')} are skipped`);
  }
  return rules;
}
