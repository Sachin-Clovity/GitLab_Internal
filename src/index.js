/**
 * Main Forge resolver — powers the GitLab Connector admin global page.
 *
 * This file is intentionally thin: it owns the define() wrapper and the
 * resolver registry. All handler logic lives in src/resolvers/*.js.
 */

import Resolver from '@forge/resolver';

import { getConfigHandler, saveConfigHandler, clearConfigHandler, getSyncStatsHandler } from './resolvers/config.js';
import { saveGitlabUrlHandler, clearGitlabUrlHandler } from './resolvers/gitlabUrl.js';
import { saveGitlabProjectIdHandler, clearGitlabProjectIdHandler } from './resolvers/gitlabProjectId.js';
import { getSyncFiltersHandler, saveSyncFiltersHandler } from './resolvers/syncFilters.js';
import { saveGitlabPatHandler, clearGitlabPatHandler } from './resolvers/pat.js';
import { getJiraIssueTypesHandler, getJiraProjectIssuesHandler, getAllJiraProjectsHandler } from './resolvers/jira.js';
import { getProjectMappingsHandler, saveProjectMappingHandler } from './resolvers/projectMappings.js';
import { getConnectionStatusHandler } from './resolvers/connections.js';
import { getGitlabProjectsHandler, getGitlabOverviewHandler, verifyGitlabConnectionHandler, getBranchesHandler, getBranchDetailsHandler, getBranchTreeHandler, getFileContentHandler, getRecentCommitsHandler, getIssueActivityHandler, createBranchHandler, getRepoBranchesHandler, createMrHandler } from './resolvers/gitlab.js';
import { getWebhookSecretHandler, regenerateWebhookSecretHandler, setupWebhookHandler, deleteWebhookHandler, getWebhookStatusHandler, getWebtriggerUrlHandler } from './resolvers/webhook.js';
import { syncDevPanelHandler } from './resolvers/sync.js';
import { markOAuthConnectedHandler, revokeOAuthHandler, getAuthMethodHandler } from './resolvers/oauth.js';

const resolver = new Resolver();

function define(name, fn) {
  resolver.define(name, async (req) => {
    try {
      return await fn(req);
    } catch (e) {
      console.error(`[resolver] ${name} failed:`, e);
      return { error: e.message };
    }
  });
}

define('getConfig',               getConfigHandler);
define('saveConfig',              saveConfigHandler);
define('saveGitlabUrl',           saveGitlabUrlHandler);
define('clearGitlabUrl',          clearGitlabUrlHandler);
define('saveGitlabProjectId',     saveGitlabProjectIdHandler);
define('clearGitlabProjectId',    clearGitlabProjectIdHandler);
define('getSyncFilters',          getSyncFiltersHandler);
define('saveSyncFilters',         saveSyncFiltersHandler);
define('saveGitlabPat',           saveGitlabPatHandler);
define('clearGitlabPat',          clearGitlabPatHandler);
define('clearConfig',             clearConfigHandler);
define('getSyncStats',            getSyncStatsHandler);
define('getJiraIssueTypes',       getJiraIssueTypesHandler);
define('getJiraProjectIssues',    getJiraProjectIssuesHandler);
define('getAllJiraProjects',       getAllJiraProjectsHandler);
define('getProjectMappings',      getProjectMappingsHandler);
define('saveProjectMapping',      saveProjectMappingHandler);
define('getConnectionStatus',     getConnectionStatusHandler);
define('getGitlabProjects',       getGitlabProjectsHandler);
define('getGitlabOverview',       getGitlabOverviewHandler);
define('getWebhookSecret',        getWebhookSecretHandler);
define('regenerateWebhookSecret', regenerateWebhookSecretHandler);
define('setupWebhook',            setupWebhookHandler);
define('deleteWebhook',           deleteWebhookHandler);
define('getWebhookStatus',        getWebhookStatusHandler);
define('getWebtriggerUrl',        getWebtriggerUrlHandler);
define('verifyGitlabConnection',  verifyGitlabConnectionHandler);
define('getBranches',             getBranchesHandler);
define('getBranchDetails',        getBranchDetailsHandler);
define('getBranchTree',           getBranchTreeHandler);
define('getFileContent',          getFileContentHandler);
define('getRecentCommits',        getRecentCommitsHandler);
define('getIssueActivity',        getIssueActivityHandler);
define('createBranch',            createBranchHandler);
define('getRepoBranches',         getRepoBranchesHandler);
define('createMr',                createMrHandler);
define('syncDevPanel',             syncDevPanelHandler);
define('markOAuthConnected',      markOAuthConnectedHandler);
define('revokeOAuth',             revokeOAuthHandler);
define('getAuthMethod',           getAuthMethodHandler);

export const handler = resolver.getDefinitions();
