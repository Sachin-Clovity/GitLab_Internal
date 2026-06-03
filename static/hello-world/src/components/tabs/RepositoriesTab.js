import React, { useState, useEffect, useRef } from 'react';
import { invoke } from '@forge/bridge';
import Spinner from '../common/Spinner';

const GL_ORANGE = '#fc6d26';

// ── Helpers ───────────────────────────────────────────────────────────────────

function ProjectAvatar({ name, keyStr }) {
  const colors = ['#2563eb','#7c3aed','#059669','#dc2626','#d97706','#0891b2'];
  const idx    = (keyStr || '').charCodeAt(0) % colors.length;
  return (
    <div style={{ width: 32, height: 32, borderRadius: 8, background: colors[idx],
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 12, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
      {(keyStr || name || '?')[0]}
    </div>
  );
}

function RepoChip({ name, onRemove, disabled }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4,
      fontSize: 11, fontWeight: 600, padding: '3px 8px 3px 10px',
      background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0',
      borderRadius: 12, whiteSpace: 'nowrap' }}>
      {name}
      {!disabled && (
        <button onClick={onRemove} style={{ background: 'none', border: 'none', cursor: 'pointer',
          color: '#6b7280', fontSize: 14, lineHeight: 1, padding: 0, display: 'flex', alignItems: 'center' }}
          title="Unlink this repository">×</button>
      )}
    </span>
  );
}

function AddRepoDropdown({ gitlabRepos, linked, onAdd, disabled }) {
  const [open, setOpen]   = useState(false);
  const [query, setQuery] = useState('');
  const ref               = useRef(null);

  useEffect(() => {
    function handle(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);

  const available = gitlabRepos.filter(
    (r) => !linked.includes(r.id) &&
      (!query || r.name.toLowerCase().includes(query.toLowerCase()) || String(r.id).includes(query))
  );

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button onClick={() => { setOpen((v) => !v); setQuery(''); }} disabled={disabled}
        style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', background: open ? '#eff6ff' : '#fff',
          color: '#2563eb', border: '1px dashed #93c5fd', borderRadius: 12, cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
        + Link repo
      </button>
      {open && (
        <div style={{ position: 'absolute', top: '110%', left: 0, zIndex: 50, background: '#fff',
          border: '1px solid #e5e7eb', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
          minWidth: 240, maxHeight: 280, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '8px 10px', borderBottom: '1px solid #f3f4f6' }}>
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Search GitLab repositories…"
              style={{ width: '100%', fontSize: 12, padding: '5px 8px', border: '1px solid #e5e7eb',
                borderRadius: 5, outline: 'none', boxSizing: 'border-box' }} />
          </div>
          <div style={{ overflowY: 'auto', maxHeight: 220 }}>
            {available.length === 0 ? (
              <div style={{ padding: '12px 14px', fontSize: 12, color: '#9ca3af', textAlign: 'center' }}>
                {query ? 'No repos match' : 'All repos already linked'}
              </div>
            ) : available.map((r) => (
              <button key={r.id} onClick={() => { onAdd(r.id); setOpen(false); }}
                style={{ width: '100%', textAlign: 'left', padding: '9px 14px', background: 'none',
                  border: 'none', cursor: 'pointer', fontSize: 12, color: '#111827',
                  borderBottom: '1px solid #f9fafb', display: 'flex', flexDirection: 'column', gap: 1 }}
                onMouseEnter={(e) => e.currentTarget.style.background = '#f9fafb'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'none'}>
                <span style={{ fontWeight: 600 }}>{r.name}</span>
                {r.fullPath && <span style={{ fontSize: 10, color: '#9ca3af', fontFamily: 'monospace' }}>{r.fullPath}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function RepositoriesTab({ onGoSettings }) {
  const [loading, setLoading]       = useState(true);
  const [jiraProjects, setJira]     = useState([]);
  const [gitlabRepos, setGitlab]    = useState([]);
  const [mappings, setMappings]     = useState({});
  const [connected, setConnected]   = useState(false);
  const [search, setSearch]         = useState('');
  const [saving, setSaving]         = useState({});
  const [error, setError]           = useState(null);

  useEffect(() => { loadAll(); }, []);

  async function loadAll() {
    setLoading(true); setError(null);
    const [jp, mp, conn] = await Promise.allSettled([
      invoke('getAllJiraProjects'),
      invoke('getProjectMappings'),
      invoke('getConnectionStatus'),
    ]);

    if (jp.status === 'fulfilled' && !jp.value?.error) setJira(jp.value.projects || []);
    if (mp.status === 'fulfilled') setMappings(mp.value?.mappings || {});

    const isConn = conn.status === 'fulfilled' && conn.value?.gitlab?.status === 'CONNECTED';
    setConnected(isConn);

    if (isConn) {
      try {
        const gl = await invoke('getGitlabProjects');
        if (!gl.error) setGitlab(gl.projects || []);
        else setError('Could not load GitLab repositories: ' + gl.error);
      } catch (e) { setError('GitLab fetch failed: ' + e.message); }
    }
    setLoading(false);
  }

  async function addRepo(jiraKey, repoId) {
    setSaving((s) => ({ ...s, [jiraKey]: true }));
    const current = mappings[jiraKey] || [];
    if (!current.includes(repoId)) {
      const next = [...current, repoId];
      const res  = await invoke('saveProjectMapping', { jiraProjectKey: jiraKey, gitlabRepoIds: next });
      if (res.success) setMappings((prev) => ({ ...prev, [jiraKey]: next }));
    }
    setSaving((s) => ({ ...s, [jiraKey]: false }));
  }

  async function removeRepo(jiraKey, repoId) {
    setSaving((s) => ({ ...s, [jiraKey]: true }));
    const next = (mappings[jiraKey] || []).filter((x) => x !== repoId);
    const res  = await invoke('saveProjectMapping', { jiraProjectKey: jiraKey, gitlabRepoIds: next });
    if (res.success) {
      setMappings((prev) => {
        const u = { ...prev };
        if (next.length === 0) delete u[jiraKey];
        else u[jiraKey] = next;
        return u;
      });
    }
    setSaving((s) => ({ ...s, [jiraKey]: false }));
  }

  const repoById = Object.fromEntries(gitlabRepos.map((r) => [r.id, r]));
  const filtered = jiraProjects.filter(
    (p) => p.name.toLowerCase().includes(search.toLowerCase()) || p.key.toLowerCase().includes(search.toLowerCase()),
  );

  const totalLinked = Object.values(mappings).flat().length;

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '80px 0', gap: 10, color: '#9ca3af', fontFamily: 'sans-serif' }}>
      <Spinner /> <span style={{ fontSize: 13 }}>Loading projects…</span>
    </div>
  );

  return (
    <div style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', maxWidth: 860 }}>

      {/* Page header */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#111827', margin: 0, marginBottom: 4 }}>Repository Mapping</h2>
            <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
              Link GitLab repositories to Jira projects. One Jira project can have <strong>multiple repositories</strong> linked.
            </p>
          </div>
          <button onClick={loadAll} style={{ fontSize: 12, padding: '6px 14px', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6, color: '#374151', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            ↺ Refresh
          </button>
        </div>

        {/* Stats */}
        <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
          {[
            { label: 'Jira Projects',    value: jiraProjects.length },
            { label: 'GitLab Repos',     value: gitlabRepos.length },
            { label: 'Active Mappings',  value: Object.keys(mappings).filter((k) => mappings[k]?.length > 0).length },
            { label: 'Total Repo Links', value: totalLinked },
          ].map((s) => (
            <div key={s.label} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '12px 16px' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#111827', lineHeight: 1 }}>{s.value}</div>
              <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3 }}>{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Not connected banner */}
      {!connected && (
        <div style={{ marginBottom: 20, padding: '14px 18px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 20 }}>⚠️</span>
          <div style={{ flex: 1 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#92400e' }}>GitLab not connected</p>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: '#b45309' }}>Connect your GitLab account on the Overview tab before linking repositories.</p>
          </div>
          <button onClick={onGoSettings} style={{ fontSize: 12, fontWeight: 600, padding: '7px 16px', background: GL_ORANGE, color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            Connect GitLab →
          </button>
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{ marginBottom: 16, padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, fontSize: 12, color: '#b91c1c' }}>{error}</div>
      )}

      {/* Search */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 12, alignItems: 'center' }}>
        <input value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search Jira projects by name or key…"
          style={{ flex: 1, maxWidth: 320, fontSize: 13, padding: '7px 12px', border: '1px solid #e5e7eb', borderRadius: 6, outline: 'none' }} />
        <span style={{ fontSize: 12, color: '#9ca3af' }}>{filtered.length} project{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {/* Table */}
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10, overflow: 'hidden' }}>

        {/* Table header */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 120px', padding: '10px 16px',
          background: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.5 }}>Jira Project</div>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.5 }}>GitLab Repositories</div>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.5 }}>Status</div>
        </div>

        {/* Rows */}
        {filtered.length === 0 ? (
          <div style={{ padding: '40px 24px', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
            {jiraProjects.length === 0 ? 'No Jira projects found in this instance.' : 'No projects match your search.'}
          </div>
        ) : filtered.map((project, i) => {
          const linked    = mappings[project.key] || [];
          const isSaving  = saving[project.key];
          const isLast    = i === filtered.length - 1;

          return (
            <div key={project.key}
              style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 120px', padding: '14px 16px',
                borderBottom: isLast ? 'none' : '1px solid #f3f4f6', alignItems: 'start',
                transition: 'background 0.1s' }}
              onMouseEnter={(e) => e.currentTarget.style.background = '#fafafa'}
              onMouseLeave={(e) => e.currentTarget.style.background = '#fff'}>

              {/* Col 1: Jira Project */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingRight: 12 }}>
                <ProjectAvatar name={project.name} keyStr={project.key} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{project.name}</div>
                  <div style={{ fontSize: 11, color: '#9ca3af', fontFamily: 'monospace', marginTop: 1 }}>{project.key}</div>
                </div>
              </div>

              {/* Col 2: GitLab Repos */}
              <div style={{ paddingRight: 12 }}>
                {isSaving ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Spinner />
                    <span style={{ fontSize: 11, color: '#9ca3af' }}>Saving…</span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    {linked.length === 0 ? (
                      <span style={{ fontSize: 11, color: '#d1d5db', fontStyle: 'italic' }}>No repositories linked</span>
                    ) : linked.map((repoId) => {
                      const repo = repoById[repoId];
                      return (
                        <RepoChip
                          key={repoId}
                          name={repo ? repo.name : `Repo ${repoId}`}
                          disabled={!connected}
                          onRemove={() => removeRepo(project.key, repoId)}
                        />
                      );
                    })}
                    {connected && (
                      <AddRepoDropdown
                        gitlabRepos={gitlabRepos}
                        linked={linked}
                        disabled={isSaving}
                        onAdd={(repoId) => addRepo(project.key, repoId)}
                      />
                    )}
                  </div>
                )}
                {linked.length > 1 && (
                  <p style={{ fontSize: 10, color: '#9ca3af', marginTop: 5, marginBottom: 0 }}>
                    {linked.length} repositories — commits from all are tracked under <strong>{project.key}</strong>
                  </p>
                )}
              </div>

              {/* Col 3: Status */}
              <div>
                {linked.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#15803d', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', display: 'inline-block' }} />
                      {linked.length} repo{linked.length !== 1 ? 's' : ''} linked
                    </span>
                  </div>
                ) : (
                  <span style={{ fontSize: 11, color: '#d1d5db' }}>—</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* How it works info box */}
      <div style={{ marginTop: 20, background: '#f8faff', border: '1px solid #c7d7fd', borderRadius: 10, padding: '14px 18px' }}>
        <p style={{ fontSize: 12, fontWeight: 700, color: '#1e40af', margin: '0 0 8px' }}>How mapping works</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {[
            { icon: '🔗', text: 'One Jira project can link to multiple GitLab repos — all their commits appear under that project.' },
            { icon: '📝', text: 'Commits in linked repos appear in the Jira Development panel when the commit message includes the issue key (e.g. MS-2).' },
            { icon: '🌿', text: 'Branches named feature/MS-2-work automatically link to issue MS-2 in the Development panel.' },
            { icon: '🔁', text: 'Merge Requests mentioning the issue key in title or branch name also appear in the Development panel.' },
          ].map((item) => (
            <div key={item.icon} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <span style={{ fontSize: 14, flexShrink: 0 }}>{item.icon}</span>
              <p style={{ fontSize: 11, color: '#374151', margin: 0, lineHeight: 1.5 }}>{item.text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
