import { fetch } from '@forge/api';
import {
  getConfig, setConfig, deleteConfig,
  getGitlabBaseUrl, computeEffectiveBaseUrl,
} from '../utils/storage.js';

// Called from frontend after requestScope() succeeds
export async function markOAuthConnectedHandler({ context }) {
  const accountId = context?.accountId;
  if (!accountId) return { success: false, error: 'No account context.' };

  const baseUrl = computeEffectiveBaseUrl(await getGitlabBaseUrl());
  try {
    // Forge auto-injects Bearer token for requests to gitlab-api remote
    const res = await fetch(`${baseUrl}/api/v4/user`);
    if (!res.ok) return { success: false, error: `GitLab returned ${res.status}. Ensure OAuth app has correct scopes.` };
    const user = await res.json();
    await setConfig(`auth-method-${accountId}`, 'oauth');
    return { success: true, user: { name: user.name, username: user.username, avatarUrl: user.avatar_url } };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

export async function revokeOAuthHandler({ context }) {
  const accountId = context?.accountId;
  if (accountId) await deleteConfig(`auth-method-${accountId}`);
  return { success: true };
}

export async function getAuthMethodHandler({ context }) {
  const accountId = context?.accountId;
  if (!accountId) return { method: null };
  const method = await getConfig(`auth-method-${accountId}`);
  return { method: method || null };
}
