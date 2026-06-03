/**
 * Commits & branches sync — GitLab → Jira
 *
 * 1. Pushes commits and branches to the Jira native Development panel (DevInfo API).
 * 2. Parses Smart Commit directives from commit messages:
 *      PROJ-123 #comment This is a comment
 *      PROJ-123 #time 2h 30m
 *      PROJ-123 #in-progress | #done | #to-do | #close
 *      Closes/Fixes/Resolves PROJ-123  → transitions to Done
 * 3. Falls back to a plain Jira comment if DevInfo push fails.
 */

import * as jira    from '../utils/jira.js';
import * as storage from '../utils/storage.js';
import { now } from '../utils/loopGuard.js';

const PROJECT_ID = process.env.GITLAB_PROJECT_ID || '';

// Jira issue key pattern
const JIRA_KEY_RE = /\b([A-Z][A-Z0-9_]+-\d+)\b/g;

// Closing keywords
const CLOSE_KEY_RE = /\b(?:closes?|fixes?|resolves?)\s+([A-Z][A-Z0-9_]+-\d+)\b/gi;

// Smart commit directives
const COMMENT_RE  = /#comment\s+(.+?)(?=\s+#[a-z]|$)/gi;
const TIME_RE     = /#time\s+((?:\d+[wdhm]\s*)+)/gi;
const STATUS_RE   = /#(in[-\s]?progress|done|close[sd]?|to[-\s]?do|open|reopen|in-review)\b/gi;

// Status keyword → Jira status name mapping
const STATUS_MAP = {
  'in-progress':  'In Progress',
  'inprogress':   'In Progress',
  'in progress':  'In Progress',
  'in-review':    'In Review',
  'done':         'Done',
  'close':        'Done',
  'closed':       'Done',
  'closes':       'Done',
  'to-do':        'To Do',
  'todo':         'To Do',
  'open':         'To Do',
  'reopen':       'To Do',
};

// ── Exported key extractor (used by webhook.js) ───────────────────────────────

export function extractJiraKeys(...sources) {
  const found = new Set();
  for (const src of sources) {
    for (const match of (src || '').matchAll(JIRA_KEY_RE)) {
      found.add(match[1]);
    }
  }
  return [...found];
}

// ── Commits ───────────────────────────────────────────────────────────────────

export async function syncCommitsToJira(commits, branchRef, repoInfo = {}) {
  const branchName = (branchRef || '').replace(/^refs\/heads\//, '');
  const repoId     = String(repoInfo.id || PROJECT_ID || 'gitlab');
  const repoName   = repoInfo.name || 'GitLab Repository';
  const repoUrl    = repoInfo.homepage || 'https://gitlab.com';

  const devInfoCommits = [];

  for (const commit of commits) {
    const jiraKeys  = extractJiraKeys(commit.message, branchName);
    const closeKeys = extractCloseKeys(commit.message);
    const sha       = (commit.id || '').slice(0, 8);
    const author    = commit.author_name || 'Unknown';
    const msgLine   = firstLine(commit.message);

    if (jiraKeys.length > 0) {
      // Build DevInfo commit entry
      devInfoCommits.push({
        id:                commit.id || sha,
        issueKeys:         jiraKeys,
        message:           msgLine,
        author:            { name: author, email: commit.author_email || '' },
        displayId:         sha,
        fileCount:         0,
        timestamp:         commit.timestamp || new Date().toISOString(),
        url:               commit.url || '',
        updateSequenceId:  Date.now(),
      });
    }

    // Smart Commit: #comment
    const commentDirectives = [...(commit.message || '').matchAll(COMMENT_RE)];
    for (const m of commentDirectives) {
      const commentText = m[1].trim();
      for (const jiraKey of jiraKeys) {
        try {
          await storage.setLastJiraWrite(jiraKey, now());
          await jira.addComment(jiraKey, `💬 ${commentText}\n_via commit \`${sha}\` by ${author}_`);
          console.log(`[commits] #comment on ${jiraKey} from commit ${sha}`);
        } catch (e) {
          console.error(`[commits] #comment failed on ${jiraKey}:`, e);
        }
      }
    }

    // Smart Commit: #time
    const timeDirectives = [...(commit.message || '').matchAll(TIME_RE)];
    for (const m of timeDirectives) {
      const timeSpent = m[1].trim();
      for (const jiraKey of jiraKeys) {
        try {
          await jira.logWork(jiraKey, timeSpent);
          console.log(`[commits] #time ${timeSpent} logged on ${jiraKey}`);
        } catch (e) {
          console.error(`[commits] #time log failed on ${jiraKey}:`, e);
        }
      }
    }

    // Smart Commit: #status transitions
    const statusDirectives = [...(commit.message || '').matchAll(STATUS_RE)];
    for (const m of statusDirectives) {
      const keyword    = m[1].toLowerCase().replace(/\s+/, '-');
      const jiraStatus = STATUS_MAP[keyword] || STATUS_MAP[keyword.replace('-', '')];
      if (!jiraStatus) continue;
      for (const jiraKey of jiraKeys) {
        try {
          await storage.setLastJiraWrite(jiraKey, now());
          await jira.transitionToStatus(jiraKey, jiraStatus);
          console.log(`[commits] #${m[1]} → transitioned ${jiraKey} to "${jiraStatus}"`);
        } catch (e) {
          console.error(`[commits] transition failed on ${jiraKey}:`, e);
        }
      }
    }

    // Closes/Fixes/Resolves → Done
    for (const jiraKey of closeKeys) {
      try {
        await storage.setLastJiraWrite(jiraKey, now());
        await jira.transitionToStatus(jiraKey, 'Done');
        console.log(`[commits] Closed ${jiraKey} via commit ${sha}`);
      } catch (e) {
        console.error(`[commits] Close failed on ${jiraKey}:`, e);
      }
    }

    // Fallback comment if no smart directives but key was mentioned
    const hasSmartDirective = commentDirectives.length || timeDirectives.length || statusDirectives.length || closeKeys.length;
    if (!hasSmartDirective && jiraKeys.length > 0) {
      const fallbackComment = `🔨 Commit \`${sha}\` by ${author} on \`${branchName}\`\n> ${msgLine}${commit.url ? `\n${commit.url}` : ''}`;
      for (const jiraKey of jiraKeys) {
        try {
          await storage.setLastJiraWrite(jiraKey, now());
          await jira.addComment(jiraKey, fallbackComment);
        } catch (e) {
          console.error(`[commits] fallback comment failed on ${jiraKey}:`, e);
        }
      }
    }
  }

  // Push all commits to Jira DevInfo panel in one bulk call
  if (devInfoCommits.length > 0) {
    const pushed = await jira.pushDevInfo({
      repositories: [{
        id:              `gitlab-${repoId}`,
        name:            repoName,
        url:             repoUrl,
        commits:         devInfoCommits,
        updateSequenceId: Date.now(),
      }],
      preventTransitions: false,
    });
    if (pushed) {
      console.log(`[commits] Pushed ${devInfoCommits.length} commit(s) to Jira DevInfo panel`);
    }
  }
}

// ── Branches ──────────────────────────────────────────────────────────────────

export async function syncBranchToJira(branchRef, action, authorName, webUrl, repoInfo = {}) {
  const branchName = (branchRef || '').replace(/^refs\/heads\//, '');
  const jiraKeys   = extractJiraKeys('', branchName);
  if (!jiraKeys.length) return;

  const repoId  = String(repoInfo.id || PROJECT_ID || 'gitlab');
  const repoName = repoInfo.name || 'GitLab Repository';
  const repoUrl  = repoInfo.homepage || 'https://gitlab.com';

  // Push to Jira DevInfo panel
  if (action !== 'delete') {
    const pushed = await jira.pushDevInfo({
      repositories: [{
        id:   `gitlab-${repoId}`,
        name:  repoName,
        url:   repoUrl,
        branches: [{
          id:               branchName,
          issueKeys:        jiraKeys,
          name:             branchName,
          url:              webUrl || `${repoUrl}/-/tree/${branchName}`,
          createPullRequestUrl: `${repoUrl}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branchName)}`,
          updateSequenceId: Date.now(),
        }],
        updateSequenceId: Date.now(),
      }],
      preventTransitions: false,
    });
    if (pushed) {
      console.log(`[commits] Branch "${branchName}" (${action}) pushed to Jira DevInfo panel`);
      return;
    }
  }

  // Fallback comment
  const actionLabel = { create: '🌿 Branch created', update: '🔀 Branch updated', delete: '🗑️ Branch deleted' }[action] || `Branch ${action}`;
  const comment = `${actionLabel}: \`${branchName}\` by ${authorName || 'Unknown'}${webUrl ? `\n${webUrl}` : ''}`;
  for (const jiraKey of jiraKeys) {
    try {
      await storage.setLastJiraWrite(jiraKey, now());
      await jira.addComment(jiraKey, comment);
    } catch (e) {
      console.error(`[commits] Branch comment failed on ${jiraKey}:`, e);
    }
  }
}

// ── Merge Requests ────────────────────────────────────────────────────────────

export async function syncMergeRequestToJira(mr, repoInfo = {}) {
  const jiraKeys = extractJiraKeys(mr.title || '', mr.sourceBranch || '', mr.description || '');
  if (!jiraKeys.length) return;

  const repoId   = String(repoInfo.id || PROJECT_ID || 'gitlab');
  const repoName = repoInfo.name || 'GitLab Repository';
  const repoUrl  = repoInfo.homepage || 'https://gitlab.com';

  // Map GitLab MR state to Jira DevInfo PR status
  const statusMap = { opened: 'OPEN', closed: 'DECLINED', merged: 'MERGED' };
  const status = statusMap[mr.state] || 'OPEN';

  const pushed = await jira.pushDevInfo({
    repositories: [{
      id:   `gitlab-${repoId}`,
      name:  repoName,
      url:   repoUrl,
      pullRequests: [{
        id:             String(mr.iid),
        issueKeys:      jiraKeys,
        title:          mr.title || '',
        status,
        author:         { name: mr.authorName || 'Unknown', url: mr.authorUrl || '' },
        commentCount:   mr.commentCount || 0,
        sourceBranch:   mr.sourceBranch || '',
        sourceBranchUrl: `${repoUrl}/-/tree/${encodeURIComponent(mr.sourceBranch || '')}`,
        destinationBranch: mr.targetBranch || '',
        lastUpdate:     mr.updatedAt || new Date().toISOString(),
        url:            mr.url || '',
        updateSequenceId: Date.now(),
      }],
      updateSequenceId: Date.now(),
    }],
    preventTransitions: false,
  });

  if (pushed) {
    console.log(`[commits] MR !${mr.iid} "${mr.title}" pushed to Jira DevInfo panel for keys: ${jiraKeys.join(', ')}`);
  } else {
    // Fallback comment
    const icon = { OPEN: '🔀', MERGED: '✅', DECLINED: '❌' }[status] || '🔀';
    const comment = `${icon} Merge Request !${mr.iid} [${status}]: **${mr.title}**\n\`${mr.sourceBranch}\` → \`${mr.targetBranch}\`\n${mr.url || ''}`;
    for (const jiraKey of jiraKeys) {
      try {
        await storage.setLastJiraWrite(jiraKey, now());
        await jira.addComment(jiraKey, comment);
      } catch (e) {
        console.error(`[commits] MR comment failed on ${jiraKey}:`, e);
      }
    }
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function extractCloseKeys(message) {
  const found = new Set();
  for (const match of (message || '').matchAll(CLOSE_KEY_RE)) {
    found.add(match[1]);
  }
  return [...found];
}

function firstLine(message) {
  return (message || '').split('\n')[0].trim();
}
