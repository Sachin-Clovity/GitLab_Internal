import { fetch } from '@forge/api';
import {
  getWebhookSecret, setWebhookSecret, generateWebhookSecret,
  getConfig, setConfig, deleteConfig,
  getEffectivePat, getEffectiveBaseUrl,
} from '../utils/storage.js';

const APP_ID = 'b45e6388-7351-4eb2-b15f-4b2b673e90b5';

// ── Webtrigger URL helpers ────────────────────────────────────────────────────

function buildWebtriggerUrl(cloudId, siteUrl) {
  // For AGC (Government Cloud), webtrigger lives on atlassian-dev-us-gov-mod.net
  // For standard cloud, it lives on atlassian-dev.net
  const isGov = siteUrl && siteUrl.includes('gov-mod');
  const base  = isGov
    ? 'https://forge.cdn.prod.atlassian-dev-us-gov-mod.net'
    : 'https://forge.cdn.prod.atlassian-dev.net';
  return `${base}/webtrigger/${cloudId}/${APP_ID}/production/gitlab-webhook`;
}

export async function getWebtriggerUrlHandler({ context }) {
  const stored = await getConfig('webtrigger-url');
  if (stored) return { url: stored };
  const cloudId = context?.cloudId;
  const siteUrl = context?.siteUrl || '';
  if (!cloudId) return { url: null, error: 'cloudId unavailable — deploy and retry' };
  const url = buildWebtriggerUrl(cloudId, siteUrl);
  await setConfig('webtrigger-url', url);
  return { url };
}

// ── Existing secret handlers ──────────────────────────────────────────────────

export async function getWebhookSecretHandler() {
  const secret = await getWebhookSecret();
  return { secret: secret || null, hasEnvFallback: !!process.env.GITLAB_WEBHOOK_SECRET };
}

export async function regenerateWebhookSecretHandler() {
  const secret = generateWebhookSecret();
  await setWebhookSecret(secret);
  return { success: true, secret };
}

// ── Auto-register webhook in every mapped repo ───────────────────────────────

export async function setupWebhookHandler({ context }) {
  const [pat, baseUrl] = await Promise.all([getEffectivePat(), getEffectiveBaseUrl()]);
  if (!pat) return { success: false, error: 'No GitLab PAT configured. Go to Settings and save your PAT first.' };

  // Collect all repo IDs from mappings
  const mappings = (await getConfig('project-repo-mappings')) || {};
  const repoIds  = [...new Set(Object.values(mappings).flat())];
  if (repoIds.length === 0) {
    return { success: false, error: 'No repositories mapped. Go to the Repositories tab and link at least one GitLab repo first.' };
  }

  // Ensure secret exists
  let secret = await getWebhookSecret();
  if (!secret) {
    secret = generateWebhookSecret();
    await setWebhookSecret(secret);
  }

  // Get or build webtrigger URL
  let webhookUrl = await getConfig('webtrigger-url');
  if (!webhookUrl) {
    const cloudId = context?.cloudId;
    const siteUrl = context?.siteUrl || '';
    if (!cloudId) return { success: false, error: 'Cannot determine webhook URL. Run forge deploy and retry.' };
    webhookUrl = buildWebtriggerUrl(cloudId, siteUrl);
    await setConfig('webtrigger-url', webhookUrl);
  }

  // Register webhook in each repo
  const results = await Promise.all(repoIds.map((repoId) => registerInRepo(repoId, pat, baseUrl, webhookUrl, secret)));
  const errors  = results.filter((r) => !r.success);
  const ok      = results.filter((r) => r.success);

  return {
    success:    ok.length > 0,
    registered: ok.length,
    failed:     errors.length,
    webhookUrl,
    errors:     errors.map((e) => e.error),
  };
}

async function registerInRepo(repoId, pat, baseUrl, webhookUrl, secret) {
  const headers = { 'PRIVATE-TOKEN': pat, 'Content-Type': 'application/json' };
  const pid     = encodeURIComponent(repoId);
  const hookKey = `gitlab-hook-${repoId}`;

  // Check stored hook ID first
  const storedId = await getConfig(hookKey);
  if (storedId) {
    const check = await fetch(`${baseUrl}/api/v4/projects/${pid}/hooks/${storedId}`, { headers });
    if (check.ok) {
      const upd = await fetch(`${baseUrl}/api/v4/projects/${pid}/hooks/${storedId}`, {
        method: 'PUT', headers, body: JSON.stringify(hookBody(webhookUrl, secret)),
      });
      if (upd.ok) return { success: true, action: 'updated', repoId };
    }
    await deleteConfig(hookKey);
  }

  // Avoid duplicate — scan existing hooks
  const list = await fetch(`${baseUrl}/api/v4/projects/${pid}/hooks?per_page=100`, { headers });
  if (!list.ok) {
    const body = await list.text().catch(() => '');
    return { success: false, error: `Repo ${repoId}: GitLab ${list.status} — ${body}` };
  }
  const existing = await list.json();
  const dup = existing.find((h) => h.url === webhookUrl);
  if (dup) {
    await setConfig(hookKey, String(dup.id));
    return { success: true, action: 'already_registered', repoId };
  }

  // Create
  const create = await fetch(`${baseUrl}/api/v4/projects/${pid}/hooks`, {
    method: 'POST', headers, body: JSON.stringify(hookBody(webhookUrl, secret)),
  });
  if (!create.ok) {
    const body = await create.text().catch(() => '');
    return { success: false, error: `Repo ${repoId}: GitLab ${create.status} — ${body}` };
  }
  const hook = await create.json();
  await setConfig(hookKey, String(hook.id));
  return { success: true, action: 'created', repoId };
}

export async function deleteWebhookHandler() {
  const [pat, baseUrl] = await Promise.all([getEffectivePat(), getEffectiveBaseUrl()]);
  const mappings = (await getConfig('project-repo-mappings')) || {};
  const repoIds  = [...new Set(Object.values(mappings).flat())];

  await Promise.all(repoIds.map(async (repoId) => {
    const hookKey = `gitlab-hook-${repoId}`;
    const hookId  = await getConfig(hookKey);
    if (!hookId) return;
    const headers = { 'PRIVATE-TOKEN': pat };
    await fetch(`${baseUrl}/api/v4/projects/${encodeURIComponent(repoId)}/hooks/${hookId}`, { method: 'DELETE', headers });
    await deleteConfig(hookKey);
  }));

  return { success: true };
}

export async function getWebhookStatusHandler() {
  const [mappings, webhookUrl, secret] = await Promise.all([
    getConfig('project-repo-mappings'),
    getConfig('webtrigger-url'),
    getWebhookSecret(),
  ]);
  const repoIds = [...new Set(Object.values(mappings || {}).flat())];
  const hookIds = await Promise.all(repoIds.map((id) => getConfig(`gitlab-hook-${id}`)));
  const registered = hookIds.filter(Boolean).length;
  return {
    registered:   registered > 0,
    repoCount:    repoIds.length,
    hookedCount:  registered,
    webhookUrl:   webhookUrl || null,
    hasSecret:    !!secret,
  };
}

// ── Hook payload ──────────────────────────────────────────────────────────────

function hookBody(url, token) {
  return {
    url,
    token,
    push_events:             true,
    issues_events:           true,
    merge_requests_events:   true,
    note_events:             true,
    pipeline_events:         true,
    deployment_events:       true,
    releases_events:         false,
    enable_ssl_verification: true,
  };
}
