import { fetch } from '@forge/api';
import { getEffectivePat, getGitlabBaseUrl, computeEffectiveBaseUrl } from '../utils/storage.js';

export async function glFetch(path, accountId, opts = {}) {
  const pat     = await getEffectivePat(accountId);
  const baseUrl = computeEffectiveBaseUrl(await getGitlabBaseUrl());
  const { headers: extraHeaders, ...restOpts } = opts;
  return fetch(`${baseUrl}/api/v4${path}`, {
    ...restOpts,
    headers: { 'PRIVATE-TOKEN': pat, 'Content-Type': 'application/json', ...extraHeaders },
  });
}

export async function resolveGitlabUser(baseUrl, candidates) {
  for (const { token, source } of candidates) {
    if (!token) continue;
    try {
      const res = await fetch(`${baseUrl}/api/v4/user`, { headers: { 'PRIVATE-TOKEN': token } });
      if (res.ok) return { gitlabUser: await res.json(), patSource: source };
    } catch (e) { console.error(`[resolver] ${source} PAT check failed:`, e.message); }
  }
  return { gitlabUser: null, patSource: null };
}

export function accessLevelName(level) {
  return { 10: 'Guest', 20: 'Reporter', 30: 'Developer', 40: 'Maintainer', 50: 'Owner' }[level] || String(level);
}
