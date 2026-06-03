import { fetch } from '@forge/api';
import {
  getGitlabBaseUrl, computeEffectiveBaseUrl,
  getUserPat, setUserPat, deleteUserPat,
  setGitlabPat, deleteGitlabPat,
} from '../utils/storage.js';

export async function saveGitlabPatHandler({ payload, context }) {
  const pat       = (payload?.pat || '').trim();
  const accountId = context?.accountId;
  if (!pat) return { success: false, error: 'PAT is required.' };

  const baseUrl = computeEffectiveBaseUrl(await getGitlabBaseUrl());
  const res = await fetch(`${baseUrl}/api/v4/user`, { headers: { 'PRIVATE-TOKEN': pat } });
  if (!res.ok) {
    return { success: false, error: `GitLab rejected the token (${res.status}). Check the PAT and its scopes.` };
  }

  const user = await res.json();
  if (accountId) {
    await setUserPat(accountId, pat);
  } else {
    await setGitlabPat(pat);
  }
  return { success: true, user: { name: user.name, username: user.username, avatar_url: user.avatar_url } };
}

export async function clearGitlabPatHandler({ context }) {
  const accountId = context?.accountId;
  if (accountId) {
    await deleteUserPat(accountId);
  } else {
    await deleteGitlabPat();
  }
  return { success: true };
}
