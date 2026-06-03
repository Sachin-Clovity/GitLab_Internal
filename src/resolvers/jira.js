import api, { requestJira, route } from '@forge/api';
import { getConfig } from '../utils/storage.js';

export async function getJiraIssueTypesHandler({ payload }) {
  const projectKey = payload?.projectKey || await getConfig('jira-project-key');
  if (!projectKey) return { issueTypes: [] };
  const res = await requestJira(route`/rest/api/3/project/${projectKey}`);
  if (!res.ok) return { issueTypes: [] };
  const project = await res.json();
  return {
    issueTypes: (project.issueTypes || []).map((t) => ({ id: t.id, name: t.name })),
  };
}

export async function getJiraProjectIssuesHandler({ payload }) {
  const projectKey = payload?.projectKey || await getConfig('jira-project-key');
  if (!projectKey) return { issues: [] };
  const jql = `project=${projectKey} ORDER BY updated DESC`;
  const res = await requestJira(route`/rest/api/3/search?jql=${jql}&maxResults=25&fields=summary,status,assignee,updated`);
  if (!res.ok) return { issues: [], error: `Jira ${res.status}` };
  const data = await res.json();
  return {
    issues: (data.issues || []).map((i) => ({
      key:      i.key,
      summary:  i.fields?.summary || '',
      status:   i.fields?.status?.name || '',
      assignee: i.fields?.assignee?.displayName || null,
      updated:  i.fields?.updated || null,
    })),
  };
}

export async function getAllJiraProjectsHandler() {
  const projects = [];
  let startAt = 0;

  while (true) {
    // Use asApp() so the global admin page sees ALL instance projects,
    // not just those visible to the current user's Jira permissions.
    const res = await api.asApp().requestJira(
      route`/rest/api/3/project/search?startAt=${startAt}&maxResults=50`,
      { headers: { 'Accept': 'application/json' } },
    );

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[jira] getAllJiraProjects ${res.status}: ${body}`);
      return { projects: [], error: `Jira API ${res.status}: ${body.slice(0, 200)}` };
    }

    const data = await res.json();
    // Support both paginated format ({ values: [...] }) and plain array format
    const batch = Array.isArray(data) ? data : (data.values || []);
    projects.push(...batch);
    console.log(`[jira] getAllJiraProjects page startAt=${startAt} got ${batch.length} projects`);
    if (Array.isArray(data) || data.isLast || batch.length < 50) break;
    startAt += 50;
  }

  console.log(`[jira] getAllJiraProjects total: ${projects.length}`);
  return {
    projects: projects.map((p) => ({
      key:       p.key,
      name:      p.name,
      type:      p.projectTypeKey,
      avatarUrl: p.avatarUrls?.['24x24'] || null,
    })),
  };
}
