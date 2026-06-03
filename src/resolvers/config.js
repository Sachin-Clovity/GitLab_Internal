import {
  getConfig, setConfig, getLastPoll, deleteConfig, deleteLastPoll,
  getGitlabPat, getUserPat, getGitlabBaseUrl, getSyncFilters, getWebhookSecret,
  computeEffectiveBaseUrl, getGitlabProjectId,
} from '../utils/storage.js';
import { resolveGitlabUser } from './utils.js';

export async function getConfigHandler({ context }) {
  const accountId = context?.accountId;
  const [projectKey, issueType, lastPoll, userPat, appPat, baseUrl, syncFilters, webhookSecret, gitlabProjectId] = await Promise.all([
    getConfig('jira-project-key'),
    getConfig('jira-issue-type'),
    getLastPoll(),
    accountId ? getUserPat(accountId) : null,
    getGitlabPat(),
    getGitlabBaseUrl(),
    getSyncFilters(),
    getWebhookSecret(),
    getGitlabProjectId(),
  ]);

  const effectiveBase = computeEffectiveBaseUrl(baseUrl);
  const { gitlabUser, patSource } = await resolveGitlabUser(effectiveBase, [
    { token: userPat,                source: 'user'   },
    { token: appPat,                 source: 'stored' },
    { token: process.env.GITLAB_PAT, source: 'env'    },
  ]);

  return {
    projectKey:      projectKey      || '',
    issueType:       issueType       || 'Task',
    lastPoll:        lastPoll        || null,
    gitlabBaseUrl:   baseUrl         || '',
    syncFilters:     syncFilters     || null,
    webhookSecret:   webhookSecret   || null,
    gitlabProjectId: gitlabProjectId || '',
    patSource,
    gitlabUser,
  };
}

export async function saveConfigHandler({ payload }) {
  const { projectKey, issueType } = payload || {};
  if (!projectKey || typeof projectKey !== 'string') {
    return { success: false, error: 'projectKey is required' };
  }
  const key = projectKey.trim().toUpperCase();

  await Promise.all([
    setConfig('jira-project-key', key),
    setConfig('jira-issue-type', (issueType || 'Task').trim()),
  ]);
  return { success: true };
}

export async function clearConfigHandler() {
  await Promise.all([
    deleteConfig('jira-project-key'),
    deleteConfig('jira-issue-type'),
    deleteLastPoll(),
  ]);
  return { success: true };
}

export async function getSyncStatsHandler() {
  const lastPoll = await getLastPoll();
  return { lastPoll: lastPoll || null, status: lastPoll ? 'active' : 'not_started' };
}
