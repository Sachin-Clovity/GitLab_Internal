import { getConfig, setConfig } from '../utils/storage.js';
import { setupWebhookHandler } from './webhook.js';

const KEY = 'project-repo-mappings';

export async function getProjectMappingsHandler() {
  return { mappings: (await getConfig(KEY)) || {} };
}

export async function saveProjectMappingHandler({ payload, context }) {
  const { jiraProjectKey, gitlabRepoIds } = payload || {};
  if (!jiraProjectKey) return { success: false, error: 'jiraProjectKey required' };
  const existing = (await getConfig(KEY)) || {};
  if (!gitlabRepoIds || gitlabRepoIds.length === 0) {
    delete existing[jiraProjectKey];
  } else {
    existing[jiraProjectKey] = gitlabRepoIds;
  }
  await setConfig(KEY, existing);

  // Auto-register webhook in any newly mapped repos (fire-and-forget, don't block save)
  setupWebhookHandler({ context }).catch((e) =>
    console.warn('[projectMappings] auto-webhook registration failed:', e.message),
  );

  return { success: true };
}
