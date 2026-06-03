import api, { route } from '@forge/api';

const HEADERS = { 'Accept': 'application/json', 'Content-Type': 'application/json' };

async function jira(routePath, opts = {}) {
  let res;
  try {
    res = await api.asApp().requestJira(routePath, { headers: HEADERS, ...opts });
  } catch (e) {
    throw new Error(`[jira] network error: ${e.message}`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`[jira] ${res.status}: ${body}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

// ── Issues ────────────────────────────────────────────────────────────────────
export const getIssue = (issueKey) =>
  jira(route`/rest/api/3/issue/${issueKey}`);

export const createIssue = (data) =>
  jira(route`/rest/api/3/issue`, { method: 'POST', body: JSON.stringify(data) });

export const updateIssue = (issueKey, data) =>
  jira(route`/rest/api/3/issue/${issueKey}`, { method: 'PUT', body: JSON.stringify(data) });

// ── Transitions ───────────────────────────────────────────────────────────────
export const getTransitions = (issueKey) =>
  jira(route`/rest/api/3/issue/${issueKey}/transitions`);

export const doTransition = (issueKey, transitionId) =>
  jira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    body: JSON.stringify({ transition: { id: String(transitionId) } }),
  });

export async function transitionToStatus(issueKey, targetStatusName) {
  const { transitions = [] } = await getTransitions(issueKey);
  const target = targetStatusName.toLowerCase();

  let found = transitions.find((t) => t.name.toLowerCase() === target);
  if (!found) {
    found = transitions.find(
      (t) => (t.to?.statusCategory?.name || '').toLowerCase() === target,
    );
  }
  if (!found) {
    console.error(`[jira] no transition to "${targetStatusName}" found for ${issueKey}`);
    return;
  }
  await doTransition(issueKey, found.id);
}

// ── Comments ──────────────────────────────────────────────────────────────────
export const getComments = (issueKey) =>
  jira(route`/rest/api/3/issue/${issueKey}/comment`);

function adfDoc(text) {
  return {
    type: 'doc', version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text: text || ' ' }] }],
  };
}

export const addComment = (issueKey, text) =>
  jira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    body: JSON.stringify({ body: adfDoc(text) }),
  });

export const updateComment = (issueKey, commentId, text) =>
  jira(route`/rest/api/3/issue/${issueKey}/comment/${commentId}`, {
    method: 'PUT',
    body: JSON.stringify({ body: adfDoc(text) }),
  });

// ── Users ─────────────────────────────────────────────────────────────────────
export async function findUserByDisplayName(name) {
  try {
    const users = await jira(route`/rest/api/3/user/search?query=${name}`);
    return Array.isArray(users) && users.length > 0 ? users[0] : null;
  } catch (e) {
    console.error('[jira] findUser failed:', e);
    return null;
  }
}

// ── Labels ────────────────────────────────────────────────────────────────────
export async function addLabels(issueKey, labelsToAdd) {
  if (!labelsToAdd.length) return;
  return updateIssue(issueKey, {
    update: { labels: labelsToAdd.map((l) => ({ add: l })) },
  });
}

export async function removeLabels(issueKey, labelsToRemove) {
  if (!labelsToRemove.length) return;
  return updateIssue(issueKey, {
    update: { labels: labelsToRemove.map((l) => ({ remove: l })) },
  });
}

export async function replaceLabelsWithPrefix(issueKey, prefix, newLabel) {
  const issue = await getIssue(issueKey);
  const existing = (issue.fields.labels || []).filter((l) => l.startsWith(prefix));
  const ops = [
    ...existing.map((l) => ({ remove: l })),
    ...(newLabel ? [{ add: newLabel }] : []),
  ];
  if (!ops.length) return;
  return updateIssue(issueKey, { update: { labels: ops } });
}

// ── Work log ──────────────────────────────────────────────────────────────────
export const logWork = (issueKey, timeSpent) =>
  jira(route`/rest/api/3/issue/${issueKey}/worklog`, {
    method: 'POST',
    body: JSON.stringify({ timeSpent }),
  });

// ── Jira Software — Development Information (DevInfo) API ─────────────────────
export async function pushDevInfo(payload) {
  try {
    const res = await api.asApp().requestJira(route`/rest/devinfo/0.10/bulk`, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[jira] DevInfo API ${res.status}: ${body}`);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[jira] pushDevInfo failed:', e.message);
    return false;
  }
}

// ── Jira Software — Builds API ────────────────────────────────────────────────
export async function pushBuilds(builds) {
  try {
    const res = await api.asApp().requestJira(route`/rest/builds/0.1/bulk`, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ builds }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[jira] Builds API ${res.status}: ${body}`);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[jira] pushBuilds failed:', e.message);
    return false;
  }
}

// ── Jira Software — Deployments API ──────────────────────────────────────────
export async function pushDeployments(deployments) {
  try {
    const res = await api.asApp().requestJira(route`/rest/deployments/0.1/bulk`, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ deployments }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[jira] Deployments API ${res.status}: ${body}`);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[jira] pushDeployments failed:', e.message);
    return false;
  }
}
