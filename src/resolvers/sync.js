import { fetch } from '@forge/api';
import { getConfig, getEffectivePat, getEffectiveBaseUrl } from '../utils/storage.js';
import { syncCommitsToJira } from '../sync/commits.js';

const JIRA_KEY_RE = /\b[A-Z][A-Z0-9_]+-\d+\b/;

// Pushes recent commits (last 90 days) from all mapped repos to the Jira Development panel.
// Call this once after setup, or whenever the Development panel needs a backfill.
export async function syncDevPanelHandler({ context }) {
  const mappings = (await getConfig('project-repo-mappings')) || {};
  const repoIds  = [...new Set(Object.values(mappings).flat())];

  if (repoIds.length === 0) {
    return { success: false, error: 'No repositories mapped. Link repos first in the Repositories tab.' };
  }

  const [pat, baseUrl] = await Promise.all([getEffectivePat(context?.accountId), getEffectiveBaseUrl()]);
  if (!pat) return { success: false, error: 'GitLab not connected. Connect via OAuth or PAT first.' };

  const headers = { 'PRIVATE-TOKEN': pat };
  const since   = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString(); // last 90 days

  let totalPushed = 0;
  const errors    = [];

  await Promise.allSettled(repoIds.slice(0, 10).map(async (pid) => {
    try {
      const qs = new URLSearchParams({ since, per_page: '100', order_by: 'default' }).toString();
      const res = await fetch(`${baseUrl}/api/v4/projects/${encodeURIComponent(pid)}/repository/commits?${qs}`, { headers });
      if (!res.ok) { errors.push(`Repo ${pid}: HTTP ${res.status}`); return; }

      const commits = await res.json();
      if (!Array.isArray(commits) || commits.length === 0) return;

      const relevant = commits.filter((c) => JIRA_KEY_RE.test(`${c.title || ''} ${c.message || ''}`));
      if (relevant.length === 0) return;

      const projRes = await fetch(`${baseUrl}/api/v4/projects/${encodeURIComponent(pid)}`, { headers });
      const proj    = projRes.ok ? await projRes.json() : { name: String(pid), web_url: '' };

      const normalized = relevant.map((c) => ({
        ...c,
        url:       c.url       || c.web_url        || '',
        timestamp: c.timestamp || c.committed_date || c.authored_date || new Date().toISOString(),
      }));

      await syncCommitsToJira(normalized, '', { id: pid, name: proj.name, homepage: proj.web_url });
      totalPushed += relevant.length;
    } catch (e) {
      errors.push(`Repo ${pid}: ${e.message}`);
    }
  }));

  return {
    success:     totalPushed > 0 || errors.length === 0,
    pushed:      totalPushed,
    repoCount:   repoIds.length,
    errors,
    message:     totalPushed > 0
      ? `Pushed ${totalPushed} commit(s) to the Jira Development panel.`
      : 'No commits with Jira issue keys found in the last 90 days.',
  };
}
