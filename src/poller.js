/**
 * Scheduled poller — runs every minute via the Forge scheduledTrigger.
 *
 * Polls GitLab for changes since the last successful poll and syncs them to
 * Jira. This catches anything that webhooks might have missed (race conditions,
 * missed deliveries) and also handles data types that GitLab doesn't push via
 * webhooks in all configurations (pipeline updates, branch list changes).
 *
 * The poller only processes items whose updated_at > last poll timestamp, so
 * it is safe to run frequently without re-processing stale data.
 */

import { fetch } from '@forge/api';
import * as storage from './utils/storage.js';
import * as gl      from './utils/gitlab.js';
import { syncGlIssueToJira } from './sync/issues.js';
import { syncPipelineToJira, extractGlIssueIdFromRef } from './sync/pipeline.js';
import { syncCommitsToJira } from './sync/commits.js';

const ISSUE_CONCURRENCY = 5;
const JIRA_KEY_RE = /\b[A-Z][A-Z0-9_]+-\d+\b/;

// Only poll pipelines in terminal states — running/pending are covered by hooks
const TERMINAL_PIPELINE_STATUSES = ['success', 'failed', 'canceled', 'skipped'];

// ── Entry point ───────────────────────────────────────────────────────────────

export async function handler() {
  const lastPoll = await storage.getLastPoll();
  // First run: go back 30 days so existing commits/issues are picked up immediately
  const pollFrom = lastPoll || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const pollStart = new Date().toISOString();

  console.log(`[poller] Polling changes since ${pollFrom}`);

  await Promise.allSettled([
    pollIssues(pollFrom),
    pollPipelines(pollFrom),
    pollCommitsToDevPanel(pollFrom),
  ]);

  await storage.setLastPoll(pollStart);
  console.log(`[poller] Done — next poll from ${pollStart}`);
}

// ── Issues ────────────────────────────────────────────────────────────────────

async function pollIssues(since) {
  // Load filters once — passed to every syncGlIssueToJira call to avoid N reads
  const syncFilters = await storage.getSyncFilters();

  let page = 1;
  let processed = 0;

  while (true) {
    let issues;
    try {
      issues = await gl.getIssues({
        updated_after: since,
        order_by:      'updated_at',
        sort:          'asc',
        per_page:      50,
        page,
      });
    } catch (e) {
      console.error('[poller] Failed to fetch issues:', e);
      break;
    }

    if (!Array.isArray(issues) || issues.length === 0) break;

    // Process in parallel batches (capped to avoid Jira rate limits)
    for (let i = 0; i < issues.length; i += ISSUE_CONCURRENCY) {
      const batch = issues.slice(i, i + ISSUE_CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map((issue) => syncGlIssueToJira(issue, syncFilters)),
      );
      for (let j = 0; j < results.length; j++) {
        if (results[j].status === 'fulfilled') {
          processed++;
        } else {
          console.error(`[poller] Issue #${batch[j].iid} sync failed:`, results[j].reason);
        }
      }
    }

    if (issues.length < 50) break;
    page++;
  }

  if (processed > 0) {
    console.log(`[poller] Synced ${processed} issues`);
  }
}

// ── Pipelines ─────────────────────────────────────────────────────────────────

async function pollPipelines(since) {
  let page = 1;
  let processed = 0;

  while (true) {
    let pipelines;
    try {
      pipelines = await gl.getPipelines({
        updated_after: since,
        order_by:      'updated_at',
        sort:          'asc',
        per_page:      50,
        page,
      });
    } catch (e) {
      console.error('[poller] Failed to fetch pipelines:', e);
      break;
    }

    if (!Array.isArray(pipelines) || pipelines.length === 0) break;

    for (const pipeline of pipelines) {
      // Only handle terminal statuses via poller — active ones come via hook
      if (!TERMINAL_PIPELINE_STATUSES.includes(pipeline.status)) continue;

      try {
        // Fetch full pipeline details to get ref/sha
        const full = await gl.getPipeline(pipeline.id).catch(() => pipeline);
        const glIssueId = extractGlIssueIdFromRef(full.ref || pipeline.ref, '');
        await syncPipelineToJira(full || pipeline, glIssueId);
        processed++;
      } catch (e) {
        console.error(`[poller] Pipeline ${pipeline.id} sync failed:`, e);
      }
    }

    if (pipelines.length < 50) break;
    page++;
  }

  if (processed > 0) {
    console.log(`[poller] Synced ${processed} pipelines`);
  }
}

// ── Commits → Jira Development panel ─────────────────────────────────────────

async function pollCommitsToDevPanel(since) {
  const mappings = (await storage.getConfig('project-repo-mappings')) || {};
  const repoIds  = [...new Set(Object.values(mappings).flat())];
  if (repoIds.length === 0) return;

  const [pat, baseUrl] = await Promise.all([storage.getEffectivePat(), storage.getEffectiveBaseUrl()]);
  if (!pat) return;

  const headers = { 'PRIVATE-TOKEN': pat };

  await Promise.allSettled(repoIds.slice(0, 10).map(async (pid) => {
    try {
      const qs = new URLSearchParams({ since, per_page: '50', order_by: 'default' }).toString();
      const res = await fetch(`${baseUrl}/api/v4/projects/${encodeURIComponent(pid)}/repository/commits?${qs}`, { headers });
      if (!res.ok) return;
      const commits = await res.json();
      if (!Array.isArray(commits) || commits.length === 0) return;

      // Only process commits that mention a Jira key
      const relevant = commits.filter((c) => JIRA_KEY_RE.test(`${c.title || ''} ${c.message || ''}`));
      if (relevant.length === 0) return;

      const projRes = await fetch(`${baseUrl}/api/v4/projects/${encodeURIComponent(pid)}`, { headers });
      const proj = projRes.ok ? await projRes.json() : { name: String(pid), web_url: '' };

      // Normalize REST API fields to match webhook payload shape expected by syncCommitsToJira
      const normalized = relevant.map((c) => ({
        ...c,
        url:       c.url       || c.web_url        || '',
        timestamp: c.timestamp || c.committed_date || c.authored_date || new Date().toISOString(),
      }));

      await syncCommitsToJira(normalized, '', { id: pid, name: proj.name, homepage: proj.web_url });
      console.log(`[poller] Pushed ${relevant.length} commit(s) from "${proj.name}" to Jira Dev panel`);
    } catch (e) {
      console.error(`[poller] Commit DevInfo sync failed for repo ${pid}:`, e.message);
    }
  }));
}
