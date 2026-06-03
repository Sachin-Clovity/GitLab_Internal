import { glFetch, accessLevelName } from './utils.js';
import { getConfig } from '../utils/storage.js';

const PROJECT_ID = process.env.GITLAB_PROJECT_ID;
const JIRA_KEY_RE = /\b([A-Z][A-Z0-9_]+-\d+)\b/g;

const COMMIT_TYPES = ['feat', 'fix', 'bug', 'docs', 'chore', 'refactor', 'test', 'style', 'perf', 'ci', 'build', 'revert'];

function parseCommitType(title) {
  const lower = (title || '').toLowerCase();
  for (const type of COMMIT_TYPES) {
    if (lower.startsWith(`${type}:`) || lower.startsWith(`${type}(`)) return type;
  }
  return 'other';
}

export async function getGitlabProjectsHandler({ context }) {
  const accountId  = context?.accountId;
  const allProjects = [];
  let page = 1;

  while (true) {
    const res = await glFetch(
      `/projects?membership=true&per_page=50&page=${page}&order_by=last_activity_at&sort=desc`,
      accountId,
    );
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { error: `GitLab ${res.status}: ${body}` };
    }
    const batch = await res.json();
    if (!batch.length) break;
    allProjects.push(...batch);
    if (batch.length < 50) break;
    page++;
  }

  return {
    projects: allProjects.map((p) => ({
      id:              p.id,
      name:            p.name,
      fullPath:        p.path_with_namespace,
      description:     p.description,
      webUrl:          p.web_url,
      defaultBranch:   p.default_branch,
      visibility:      p.visibility,
      openIssuesCount: p.open_issues_count,
      stars:           p.star_count,
      lastActivity:    p.last_activity_at,
      namespace:       p.namespace?.name,
      avatarUrl:       p.avatar_url,
    })),
  };
}

export async function getGitlabOverviewHandler({ payload, context }) {
  const pid       = payload?.projectId || PROJECT_ID;
  const accountId = context?.accountId;

  const [projectRes, issuesRes, pipelinesRes, branchesRes, membersRes] = await Promise.all([
    glFetch(`/projects/${pid}`, accountId),
    glFetch(`/projects/${pid}/issues?state=opened&per_page=5&order_by=updated_at`, accountId),
    glFetch(`/projects/${pid}/pipelines?per_page=5&order_by=updated_at`, accountId),
    glFetch(`/projects/${pid}/repository/branches?per_page=10`, accountId),
    glFetch(`/projects/${pid}/members/all?per_page=10`, accountId),
  ]);

  const project   = projectRes.ok   ? await projectRes.json()  : null;
  const issues    = issuesRes.ok    ? await issuesRes.json()    : [];
  const pipelines = pipelinesRes.ok ? await pipelinesRes.json() : [];
  const branches  = branchesRes.ok  ? await branchesRes.json()  : [];
  const members   = membersRes.ok   ? await membersRes.json()   : [];

  return {
    project: project ? {
      id:              project.id,
      name:            project.name,
      description:     project.description,
      webUrl:          project.web_url,
      defaultBranch:   project.default_branch,
      stars:           project.star_count,
      forks:           project.forks_count,
      openIssuesCount: project.open_issues_count,
      visibility:      project.visibility,
      lastActivity:    project.last_activity_at,
      namespace:       project.namespace?.full_path,
    } : null,
    recentIssues: issues.map((i) => ({
      iid:       i.iid,
      title:     i.title,
      state:     i.state,
      labels:    i.labels,
      assignee:  i.assignee?.name || null,
      updatedAt: i.updated_at,
      webUrl:    i.web_url,
    })),
    recentPipelines: pipelines.map((p) => ({
      id:        p.id,
      status:    p.status,
      ref:       p.ref,
      sha:       p.sha?.slice(0, 8),
      webUrl:    p.web_url,
      updatedAt: p.updated_at,
    })),
    branches: branches.map((b) => ({
      name:      b.name,
      isDefault: b.default,
      protected: b.protected,
      commit:    b.commit?.short_id,
      updatedAt: b.commit?.committed_date,
    })),
    members: members.map((m) => ({
      id:          m.id,
      name:        m.name,
      username:    m.username,
      avatarUrl:   m.avatar_url,
      accessLevel: accessLevelName(m.access_level),
    })),
  };
}

export async function getBranchesHandler({ payload, context }) {
  const pid        = payload?.projectId || PROJECT_ID;
  const accountId  = context?.accountId;
  const allBranches = [];
  let page = 1;

  while (true) {
    const res = await glFetch(
      `/projects/${pid}/repository/branches?per_page=50&page=${page}&order_by=updated_at&sort=desc`,
      accountId,
    );
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { error: `GitLab ${res.status}: ${body}` };
    }
    const batch = await res.json();
    if (!batch.length) break;
    allBranches.push(...batch);
    if (batch.length < 50) break;
    page++;
  }

  return {
    branches: allBranches.map((b) => ({
      name:        b.name,
      isDefault:   b.default,
      protected:   b.protected,
      commit:      b.commit?.short_id,
      commitTitle: b.commit?.title,
      updatedAt:   b.commit?.committed_date,
      webUrl:      b.web_url,
    })),
  };
}

export async function getBranchDetailsHandler({ payload, context }) {
  const { projectId, branchName } = payload || {};
  const pid        = projectId || PROJECT_ID;
  const accountId  = context?.accountId;
  const ref        = encodeURIComponent(branchName);

  const [commitsRes, treeRes] = await Promise.all([
    glFetch(`/projects/${pid}/repository/commits?ref_name=${ref}&per_page=20`, accountId),
    glFetch(`/projects/${pid}/repository/tree?ref=${ref}&per_page=100`, accountId),
  ]);

  const commits = commitsRes.ok ? await commitsRes.json() : [];
  const tree    = treeRes.ok    ? await treeRes.json()    : [];

  return {
    commits: commits.map((c) => ({
      shortId:     c.short_id,
      title:       c.title,
      message:     c.message,
      authorName:  c.author_name,
      committedAt: c.committed_date,
      webUrl:      c.web_url,
      type:        parseCommitType(c.title),
    })),
    tree: tree.map((f) => ({
      name: f.name,
      type: f.type,
      path: f.path,
    })),
  };
}

export async function getBranchTreeHandler({ payload, context }) {
  const { projectId, branchName, path = '' } = payload || {};
  const pid        = projectId || PROJECT_ID;
  const accountId  = context?.accountId;
  const ref        = encodeURIComponent(branchName);
  const pathParam  = path ? `&path=${encodeURIComponent(path)}` : '';

  const res = await glFetch(`/projects/${pid}/repository/tree?ref=${ref}${pathParam}&per_page=100`, accountId);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { error: `GitLab ${res.status}: ${body}` };
  }
  const tree = await res.json();
  return {
    path,
    tree: tree.map((f) => ({ name: f.name, type: f.type, path: f.path })),
  };
}

export async function getFileContentHandler({ payload, context }) {
  const { projectId, branchName, filePath } = payload || {};
  const pid        = projectId || PROJECT_ID;
  const accountId  = context?.accountId;
  const ref        = encodeURIComponent(branchName);
  const encodedPath = encodeURIComponent(filePath);

  const res = await glFetch(`/projects/${pid}/repository/files/${encodedPath}/raw?ref=${ref}`, accountId);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { error: `GitLab ${res.status}: ${body}` };
  }
  const content = await res.text();
  return { filePath, content };
}

export async function verifyGitlabConnectionHandler() {
  const res = await glFetch('/user');
  if (!res.ok) return { connected: false, error: `GitLab returned ${res.status}` };
  const user = await res.json();
  return {
    connected: true,
    user: { id: user.id, name: user.name, username: user.username, avatarUrl: user.avatar_url },
  };
}

export async function getIssueActivityHandler({ payload, context }) {
  const { issueKey } = payload || {};
  const accountId   = context?.accountId;
  if (!issueKey) return { commits: [], branches: [] };

  const mappings = (await getConfig('project-repo-mappings')) || {};
  const allIds   = new Set();
  Object.values(mappings).forEach((ids) => ids.forEach((id) => allIds.add(id)));
  let projectIds = [...allIds];
  if (projectIds.length === 0 && PROJECT_ID) projectIds = [PROJECT_ID];
  if (projectIds.length === 0) return { commits: [], branches: [], warning: 'No repositories mapped.' };

  const encoded = encodeURIComponent(issueKey);
  const results = await Promise.all(
    projectIds.slice(0, 5).map(async (pid) => {
      const [commitsRes, branchesRes, projRes, mrsRes] = await Promise.all([
        glFetch(`/projects/${pid}/search?scope=commits&search=${encoded}`, accountId),
        glFetch(`/projects/${pid}/repository/branches?search=${encoded}&per_page=10`, accountId),
        glFetch(`/projects/${pid}`, accountId),
        glFetch(`/projects/${pid}/merge_requests?search=${encoded}&scope=all&per_page=5`, accountId),
      ]);
      const repoName = projRes.ok ? (await projRes.json()).name : String(pid);
      const commits  = commitsRes.ok  ? await commitsRes.json()  : [];
      const branches = branchesRes.ok ? await branchesRes.json() : [];
      const mrs      = mrsRes.ok      ? await mrsRes.json()      : [];
      return {
        commits: commits.slice(0, 10).map((c) => ({
          shortId:     c.short_id,
          title:       c.title,
          authorName:  c.author_name,
          committedAt: c.committed_date,
          webUrl:      c.web_url,
          type:        parseCommitType(c.title),
          repoName,
        })),
        branches: branches.map((b) => ({
          name:      b.name,
          isDefault: b.default,
          protected: b.protected,
          updatedAt: b.commit?.committed_date,
          webUrl:    b.web_url,
          repoName,
        })),
        mrs: mrs.map((m) => ({
          iid:          m.iid,
          title:        m.title,
          state:        m.state,
          authorName:   m.author?.name,
          sourceBranch: m.source_branch,
          targetBranch: m.target_branch,
          webUrl:       m.web_url,
          updatedAt:    m.updated_at,
          repoName,
        })),
      };
    }),
  );

  return {
    commits:  results.flatMap((r) => r.commits),
    branches: results.flatMap((r) => r.branches),
    mrs:      results.flatMap((r) => r.mrs),
  };
}

// ── Create Merge Request ──────────────────────────────────────────────────────

export async function createMrHandler({ payload, context }) {
  const { repoId, sourceBranch, targetBranch, title, description } = payload || {};
  const accountId = context?.accountId;
  if (!repoId || !sourceBranch || !targetBranch || !title)
    return { success: false, error: 'repoId, sourceBranch, targetBranch and title are required.' };

  const res = await glFetch(`/projects/${encodeURIComponent(repoId)}/merge_requests`, accountId, {
    method: 'POST',
    body: JSON.stringify({
      source_branch:        sourceBranch,
      target_branch:        targetBranch,
      title,
      description:          description || '',
      remove_source_branch: true,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const msg  = (() => { try { return JSON.parse(body).message || body; } catch { return body; } })();
    return { success: false, error: msg || `GitLab ${res.status}` };
  }
  const mr = await res.json();
  return { success: true, mr: { iid: mr.iid, title: mr.title, webUrl: mr.web_url, state: mr.state } };
}

// ── Create Branch ─────────────────────────────────────────────────────────────

export async function createBranchHandler({ payload, context }) {
  const { repoId, branchName, ref } = payload || {};
  const accountId = context?.accountId;
  if (!repoId || !branchName) return { success: false, error: 'repoId and branchName are required.' };

  const name = branchName.trim().replace(/\s+/g, '-');
  const qs   = new URLSearchParams({ branch: name, ref: ref || 'main' }).toString();
  const res  = await glFetch(`/projects/${encodeURIComponent(repoId)}/repository/branches?${qs}`, accountId, { method: 'POST' });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const msg  = (() => { try { return JSON.parse(body).message || body; } catch { return body; } })();
    return { success: false, error: msg || `GitLab ${res.status}` };
  }
  const branch = await res.json();
  return { success: true, branch: { name: branch.name, webUrl: branch.web_url } };
}

// ── Get default branch for a repo ─────────────────────────────────────────────

export async function getRepoBranchesHandler({ payload, context }) {
  const { repoId } = payload || {};
  const accountId  = context?.accountId;
  if (!repoId) return { branches: [] };

  const res = await glFetch(`/projects/${encodeURIComponent(repoId)}`, accountId);
  if (!res.ok) return { branches: [], defaultBranch: 'main' };
  const proj = await res.json();

  const brRes = await glFetch(`/projects/${encodeURIComponent(repoId)}/repository/branches?per_page=50`, accountId);
  const branches = brRes.ok ? (await brRes.json()).map((b) => ({ name: b.name, isDefault: b.default })) : [];
  return { branches, defaultBranch: proj.default_branch || 'main', projectName: proj.name };
}

export async function getRecentCommitsHandler({ payload, context }) {
  const { projectId, perPage = 30 } = payload || {};
  const accountId = context?.accountId;

  let projectIds = [];
  if (projectId) {
    projectIds = [projectId];
  } else {
    const mappings = (await getConfig('project-repo-mappings')) || {};
    const allIds = new Set();
    Object.values(mappings).forEach((ids) => ids.forEach((id) => allIds.add(id)));
    projectIds = [...allIds];
    if (projectIds.length === 0 && PROJECT_ID) projectIds = [PROJECT_ID];
  }

  if (projectIds.length === 0) {
    return { commits: [], warning: 'No repositories mapped. Link repos in the Repositories tab.' };
  }

  const results = await Promise.all(
    projectIds.slice(0, 5).map(async (pid) => {
      const [projRes, commitsRes] = await Promise.all([
        glFetch(`/projects/${pid}`, accountId),
        glFetch(`/projects/${pid}/repository/commits?per_page=${perPage}`, accountId),
      ]);
      const repoName = projRes.ok ? (await projRes.json()).name : String(pid);
      if (!commitsRes.ok) return [];
      const commits = await commitsRes.json();
      return commits.map((c) => ({
        shortId:     c.short_id,
        title:       c.title,
        authorName:  c.author_name,
        committedAt: c.committed_date,
        webUrl:      c.web_url,
        type:        parseCommitType(c.title),
        jiraKeys:    [...new Set((`${c.title} ${c.message || ''}`).match(JIRA_KEY_RE) || [])],
        repoName,
        repoId:      pid,
      }));
    }),
  );

  const all = results.flat().sort((a, b) => new Date(b.committedAt) - new Date(a.committedAt));
  return { commits: all.slice(0, 50) };
}
