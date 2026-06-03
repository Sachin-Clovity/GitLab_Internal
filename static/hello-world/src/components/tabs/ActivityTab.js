import React, { useState, useEffect } from 'react';
import { invoke } from '@forge/bridge';
import Spinner from '../common/Spinner';

const GL_ORANGE = '#fc6d26';

const TYPE_META = {
  feat:     { label: 'Feature',  bg: '#eff6ff', color: '#1d4ed8' },
  fix:      { label: 'Fix',      bg: '#fff7ed', color: '#c2410c' },
  bug:      { label: 'Bug',      bg: '#fef2f2', color: '#b91c1c' },
  docs:     { label: 'Docs',     bg: '#f0fdf4', color: '#15803d' },
  chore:    { label: 'Chore',    bg: '#f9fafb', color: '#6b7280' },
  refactor: { label: 'Refactor', bg: '#faf5ff', color: '#7e22ce' },
  test:     { label: 'Test',     bg: '#f0fdfa', color: '#0f766e' },
  style:    { label: 'Style',    bg: '#fdf4ff', color: '#a21caf' },
  perf:     { label: 'Perf',     bg: '#fefce8', color: '#a16207' },
  ci:       { label: 'CI',       bg: '#f0f9ff', color: '#0369a1' },
  other:    { label: 'Other',    bg: '#f9fafb', color: '#9ca3af' },
};

function timeAgo(iso) {
  if (!iso) return '';
  const sec = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function initials(name) {
  return (name || '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

function Avatar({ name }) {
  return (
    <div style={{
      width: 28, height: 28, borderRadius: '50%', background: '#e5e7eb',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 10, fontWeight: 700, color: '#6b7280', flexShrink: 0,
    }}>
      {initials(name)}
    </div>
  );
}

function TypeBadge({ type }) {
  const meta = TYPE_META[type] || TYPE_META.other;
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4,
      background: meta.bg, color: meta.color, whiteSpace: 'nowrap',
      textTransform: 'uppercase', letterSpacing: 0.3,
    }}>
      {meta.label}
    </span>
  );
}

export default function ActivityTab({ onGoRepositories }) {
  const [commits, setCommits]   = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [warning, setWarning]   = useState(null);
  const [repos, setRepos]       = useState([]);
  const [repoFilter, setFilter] = useState('all');
  const [typeFilter, setType]   = useState('all');

  useEffect(() => { load(null); }, []);

  async function load(projectId) {
    setLoading(true); setError(null); setWarning(null);
    try {
      const res = await invoke('getRecentCommits', projectId ? { projectId } : {});
      if (res.error) { setError(res.error); return; }
      const list = res.commits || [];
      setCommits(list);
      if (res.warning) setWarning(res.warning);
      const seen = {};
      list.forEach((c) => { seen[c.repoId] = c.repoName; });
      setRepos(Object.entries(seen).map(([id, name]) => ({ id, name })));
    } catch (e) {
      setError(e.message || 'Failed to load commits');
    } finally {
      setLoading(false);
    }
  }

  function handleRepoFilter(repoId) {
    setFilter(repoId);
    load(repoId === 'all' ? null : repoId);
  }

  const displayed = commits.filter((c) => typeFilter === 'all' || c.type === typeFilter);
  const types = [...new Set(commits.map((c) => c.type))].filter(Boolean);

  const totalWithKeys = commits.filter((c) => c.jiraKeys?.length > 0).length;

  return (
    <div className="max-w-4xl">

      {/* Page header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#111827', margin: 0, marginBottom: 4 }}>GitLab Activity</h2>
            <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>Recent commits across your linked repositories</p>
          </div>
          <button onClick={() => load(repoFilter === 'all' ? null : repoFilter)} disabled={loading}
            style={{ fontSize: 12, padding: '6px 14px', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6, color: '#374151', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            {loading ? <Spinner /> : '↺'} Refresh
          </button>
        </div>

        {/* Stats row */}
        {!loading && commits.length > 0 && (
          <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
            {[
              { label: 'Total Commits', value: commits.length },
              { label: 'Jira Linked',   value: totalWithKeys },
              { label: 'Repositories',  value: repos.length },
            ].map((s) => (
              <div key={s.label} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '12px 16px', minWidth: 80 }}>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#111827', lineHeight: 1 }}>{s.value}</div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3 }}>{s.label}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Warning */}
      {warning && (
        <div style={{ marginBottom: 16, padding: '12px 16px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 16 }}>⚠️</span>
          <p style={{ fontSize: 13, color: '#92400e', flex: 1, margin: 0 }}>{warning}</p>
          <button onClick={onGoRepositories} style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px', background: GL_ORANGE, color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            Link Repos →
          </button>
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{ marginBottom: 16, padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, fontSize: 13, color: '#b91c1c' }}>{error}</div>
      )}

      {/* Filters */}
      {!loading && commits.length > 0 && (
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          {repos.length > 1 && (
            <select value={repoFilter} onChange={(e) => handleRepoFilter(e.target.value)}
              style={{ fontSize: 12, padding: '6px 10px', border: '1px solid #e5e7eb', borderRadius: 6, background: '#fff', color: '#374151', cursor: 'pointer' }}>
              <option value="all">All Repositories</option>
              {repos.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}
          {types.length > 1 && (
            <select value={typeFilter} onChange={(e) => setType(e.target.value)}
              style={{ fontSize: 12, padding: '6px 10px', border: '1px solid #e5e7eb', borderRadius: 6, background: '#fff', color: '#374151', cursor: 'pointer' }}>
              <option value="all">All Types</option>
              {types.map((t) => <option key={t} value={t}>{(TYPE_META[t] || TYPE_META.other).label}</option>)}
            </select>
          )}
          <span style={{ fontSize: 12, color: '#9ca3af', marginLeft: 'auto' }}>
            {displayed.length} commit{displayed.length !== 1 ? 's' : ''}
          </span>
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '80px 0', gap: 10, color: '#9ca3af' }}>
          <Spinner /> <span style={{ fontSize: 13 }}>Loading commits…</span>
        </div>
      ) : commits.length === 0 ? (
        /* Empty state */
        <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: '56px 24px', textAlign: 'center' }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>📭</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#374151', marginBottom: 6 }}>No commits yet</div>
          <p style={{ fontSize: 13, color: '#9ca3af', marginBottom: 20, maxWidth: 320, margin: '0 auto 20px' }}>
            Link your GitLab repositories to start tracking commit activity across your Jira projects.
          </p>
          <button onClick={onGoRepositories}
            style={{ fontSize: 13, fontWeight: 600, padding: '8px 20px', background: GL_ORANGE, color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
            Link Repositories →
          </button>
        </div>
      ) : (
        /* Commit list */
        <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10, overflow: 'hidden' }}>
          {displayed.map((c, i) => (
            <div key={`${c.shortId}-${c.repoId}`}
              style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 16px', borderBottom: i < displayed.length - 1 ? '1px solid #f3f4f6' : 'none', transition: 'background 0.1s' }}
              onMouseEnter={(e) => e.currentTarget.style.background = '#fafafa'}
              onMouseLeave={(e) => e.currentTarget.style.background = '#fff'}>

              <Avatar name={c.authorName} />

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                  <TypeBadge type={c.type} />
                  {c.jiraKeys?.map((k) => (
                    <span key={k} style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', background: '#eff6ff', color: '#1d4ed8', borderRadius: 8, border: '1px solid #bfdbfe' }}>{k}</span>
                  ))}
                </div>
                <div style={{ fontSize: 13, color: '#111827', fontWeight: 500, marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.title}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, color: '#6b7280' }}>{c.authorName}</span>
                  <span style={{ color: '#d1d5db' }}>·</span>
                  <span style={{ fontSize: 11, color: '#9ca3af' }}>{timeAgo(c.committedAt)}</span>
                  {repos.length > 1 && c.repoName && (
                    <>
                      <span style={{ color: '#d1d5db' }}>·</span>
                      <span style={{ fontSize: 11, color: '#9ca3af', fontStyle: 'italic' }}>{c.repoName}</span>
                    </>
                  )}
                </div>
              </div>

              {/* SHA */}
              <div style={{ flexShrink: 0, textAlign: 'right' }}>
                {c.webUrl ? (
                  <a href={c.webUrl} target="_blank" rel="noreferrer"
                    style={{ fontSize: 11, color: '#2563eb', fontFamily: 'monospace', textDecoration: 'none', padding: '2px 6px', background: '#eff6ff', borderRadius: 4 }}>
                    {c.shortId}
                  </a>
                ) : (
                  <code style={{ fontSize: 11, color: '#9ca3af', fontFamily: 'monospace', padding: '2px 6px', background: '#f3f4f6', borderRadius: 4 }}>{c.shortId}</code>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
