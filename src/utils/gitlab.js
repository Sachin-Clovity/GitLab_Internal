import { fetch } from '@forge/api';
import { getEffectivePat, getEffectiveBaseUrl, getEffectiveProjectId } from './storage.js';

// Cache credentials for 30s so repeated calls within a poll cycle don't hit storage each time
let _cache = { pat: null, baseUrl: null, projectId: null, cachedAt: 0 };

async function getCredentials() {
  if (Date.now() - _cache.cachedAt < 30_000) return _cache;
  const [pat, baseUrl, projectId] = await Promise.all([
    getEffectivePat(),
    getEffectiveBaseUrl(),
    getEffectiveProjectId(),
  ]);
  _cache = { pat, baseUrl, projectId, cachedAt: Date.now() };
  return _cache;
}

async function gl(path, opts = {}) {
  const { pat, baseUrl } = await getCredentials();
  const url = `${baseUrl}/api/v4${path}`;
  let res;
  try {
    res = await fetch(url, {
      ...opts,
      headers: { 'PRIVATE-TOKEN': pat, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
  } catch (e) {
    throw new Error(`[gitlab] network error ${path}: ${e.message}`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`[gitlab] ${res.status} ${path}: ${body}`);
  }
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json') ? res.json() : res.text();
}

async function pid() {
  const { projectId } = await getCredentials();
  if (!projectId) throw new Error('GitLab Project ID not set. Go to Settings tab → GitLab Project ID.');
  return projectId;
}

// ── Issues ────────────────────────────────────────────────────────────────────
export const getIssue     = async (iid)          => gl(`/projects/${await pid()}/issues/${iid}`);
export const getIssues    = async (params = {})  => {
  const qs = new URLSearchParams(params).toString();
  return gl(`/projects/${await pid()}/issues${qs ? `?${qs}` : ''}`);
};
export const createIssue  = async (data)         => gl(`/projects/${await pid()}/issues`, { method: 'POST', body: JSON.stringify(data) });
export const updateIssue  = async (iid, data)    => gl(`/projects/${await pid()}/issues/${iid}`, { method: 'PUT', body: JSON.stringify(data) });
export const closeIssue   = async (iid)          => updateIssue(iid, { state_event: 'close' });
export const reopenIssue  = async (iid)          => updateIssue(iid, { state_event: 'reopen' });

// ── Notes (comments) ──────────────────────────────────────────────────────────
export const getIssueNotes   = async (iid)           => gl(`/projects/${await pid()}/issues/${iid}/notes?sort=asc`);
export const createIssueNote = async (iid, body)     => gl(`/projects/${await pid()}/issues/${iid}/notes`, { method: 'POST', body: JSON.stringify({ body }) });
export const updateIssueNote = async (iid, noteId, body) => gl(`/projects/${await pid()}/issues/${iid}/notes/${noteId}`, { method: 'PUT', body: JSON.stringify({ body }) });

// ── Labels ────────────────────────────────────────────────────────────────────
export const getLabels = async () => gl(`/projects/${await pid()}/labels`);
export async function ensureLabel(name, color = '#428BCA') {
  try {
    return await gl(`/projects/${await pid()}/labels`, { method: 'POST', body: JSON.stringify({ name, color }) });
  } catch (e) {
    if (!e.message.includes('409') && !e.message.includes('already exists')) throw e;
  }
}

// ── Pipelines ─────────────────────────────────────────────────────────────────
export const getPipeline  = async (id)           => gl(`/projects/${await pid()}/pipelines/${id}`);
export const getPipelines = async (params = {})  => {
  const qs = new URLSearchParams(params).toString();
  return gl(`/projects/${await pid()}/pipelines${qs ? `?${qs}` : ''}`);
};

// ── Commits ───────────────────────────────────────────────────────────────────
export const getCommits = async (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return gl(`/projects/${await pid()}/repository/commits${qs ? `?${qs}` : ''}`);
};

// ── Branches ──────────────────────────────────────────────────────────────────
export const getBranches = async (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  return gl(`/projects/${await pid()}/repository/branches${qs ? `?${qs}` : ''}`);
};
