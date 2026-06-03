import { requestJira, route, fetch } from '@forge/api';
import {
  getEffectivePat, getGitlabBaseUrl, computeEffectiveBaseUrl,
  getConfig, getLastPoll,
} from '../utils/storage.js';

async function checkGitlab(accountId) {
  const baseUrl = computeEffectiveBaseUrl(await getGitlabBaseUrl());

  // 1. Check OAuth first (if user has connected via OAuth)
  if (accountId) {
    const method = await getConfig(`auth-method-${accountId}`);
    if (method === 'oauth') {
      try {
        const res = await fetch(`${baseUrl}/api/v4/user`); // Forge injects Bearer token automatically
        if (res.ok) {
          const u = await res.json();
          return {
            status: 'CONNECTED', baseUrl, authMethod: 'oauth',
            user: { name: u.name, username: u.username, avatarUrl: u.avatar_url },
          };
        }
      } catch (e) { /* fall through to PAT */ }
    }
  }

  // 2. Fall back to PAT
  const pat = await getEffectivePat(accountId);
  if (!pat) return { status: 'DISCONNECTED', user: null, baseUrl, authMethod: null };

  try {
    const res = await fetch(`${baseUrl}/api/v4/user`, { headers: { 'PRIVATE-TOKEN': pat } });
    if (!res.ok) return { status: 'ERROR', error: `HTTP ${res.status}`, baseUrl };
    const u = await res.json();
    const authMethod = pat === process.env.GITLAB_PAT ? 'env' : 'pat';
    return {
      status: 'CONNECTED', baseUrl, authMethod,
      user: { name: u.name, username: u.username, avatarUrl: u.avatar_url },
    };
  } catch (e) {
    return { status: 'ERROR', error: e.message, baseUrl };
  }
}

async function checkJira() {
  try {
    const res = await requestJira(route`/rest/api/3/myself`);
    if (!res.ok) return { status: 'ERROR', error: `HTTP ${res.status}` };
    const u = await res.json();
    return {
      status: 'ACTIVE',
      user: { name: u.displayName, email: u.emailAddress, avatarUrl: u.avatarUrls?.['48x48'] },
    };
  } catch (e) {
    return { status: 'ERROR', error: e.message };
  }
}

export async function getConnectionStatusHandler({ context }) {
  const accountId = context?.accountId;
  const [gitlabResult, jiraResult, projectKey, issueType, lastPoll] = await Promise.allSettled([
    checkGitlab(accountId),
    checkJira(),
    getConfig('jira-project-key'),
    getConfig('jira-issue-type'),
    getLastPoll(),
  ]);

  return {
    gitlab:     gitlabResult.status === 'fulfilled' ? gitlabResult.value : { status: 'ERROR', error: gitlabResult.reason?.message },
    jira:       jiraResult.status   === 'fulfilled' ? jiraResult.value   : { status: 'ERROR', error: jiraResult.reason?.message },
    projectKey: projectKey.status   === 'fulfilled' ? projectKey.value   : null,
    issueType:  issueType.status    === 'fulfilled' ? issueType.value    : null,
    lastSync:   lastPoll.status     === 'fulfilled' ? lastPoll.value     : null,
  };
}
