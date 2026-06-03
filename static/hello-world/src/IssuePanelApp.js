import React, { useState, useEffect } from 'react';
import { invoke } from '@forge/bridge';

// ── Constants ─────────────────────────────────────────────────────────────────

const TYPE_COLOR = {
  feat: '#2563eb', fix: '#ea580c', bug: '#dc2626', docs: '#16a34a',
  chore: '#6b7280', refactor: '#9333ea', test: '#0d9488', other: '#9ca3af',
};

const MR_STATE = {
  opened: { label: 'Open',   bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  merged: { label: 'Merged', bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
  closed: { label: 'Closed', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
};

const GL_ORANGE = '#fc6d26';

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeAgo(iso) {
  if (!iso) return '';
  const sec = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function initials(name) {
  return (name || '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

// ── Sub-components ────────────────────────────────────────────────────────────

function GitLabLogo({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 380 380" fill="none">
      <path d="M190 350.1L264.9 117.6H115.1L190 350.1Z" fill="#E24329"/>
      <path d="M190 350.1L115.1 117.6L29.3 117.6L190 350.1Z" fill="#FC6D26"/>
      <path d="M29.3 117.6L8.5 181.6C6.7 187.1 8.7 193.2 13.4 196.5L190 350.1L29.3 117.6Z" fill="#FCA326"/>
      <path d="M29.3 117.6H115.1L78.3 4C76.5-1.5 68.8-1.5 67 4L29.3 117.6Z" fill="#E24329"/>
      <path d="M190 350.1L264.9 117.6H350.7L190 350.1Z" fill="#FC6D26"/>
      <path d="M350.7 117.6L371.5 181.6C373.3 187.1 371.3 193.2 366.6 196.5L190 350.1L350.7 117.6Z" fill="#FCA326"/>
      <path d="M350.7 117.6H264.9L301.7 4C303.5-1.5 311.2-1.5 313 4L350.7 117.6Z" fill="#E24329"/>
    </svg>
  );
}

function Avatar({ name, size = 24 }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: '#e5e7eb', display: 'flex', alignItems: 'center',
      justifyContent: 'center', fontSize: size * 0.38, fontWeight: 700,
      color: '#6b7280', flexShrink: 0,
    }}>
      {initials(name)}
    </div>
  );
}

function TypeBadge({ type }) {
  const color = TYPE_COLOR[type] || TYPE_COLOR.other;
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, fontFamily: 'monospace',
      padding: '1px 5px', borderRadius: 3,
      background: color + '18', color, border: `1px solid ${color}40`,
      whiteSpace: 'nowrap', textTransform: 'uppercase', flexShrink: 0,
    }}>
      {type}
    </span>
  );
}

function CreateBranchForm({ issueKey, onClose, onCreated }) {
  const [repoList, setRepoList]           = useState([]);
  const [loadingRepos, setLoadingRepos]   = useState(true);
  const [selectedRepoId, setSelectedRepo] = useState('');
  const [branchName, setBranchName]       = useState(`feature/${(issueKey || '').toLowerCase()}-`);
  const [sourceBranch, setSourceBranch]   = useState('');
  const [creating, setCreating]           = useState(false);
  const [result, setResult]               = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const mp       = await invoke('getProjectMappings');
        const mappings = mp?.mappings || {};
        const key      = (issueKey || '').split('-')[0];
        const ids      = [...new Set(mappings[key] || Object.values(mappings).flat())].slice(0, 5);
        if (!ids.length) { setResult({ error: 'No repositories linked. Go to Apps → GitLab Connector → Repositories.' }); setLoadingRepos(false); return; }
        const loaded = await Promise.all(ids.map(async (id) => {
          try {
            const r = await invoke('getRepoBranches', { repoId: id });
            return { id: String(id), name: r.projectName || String(id), defaultBranch: r.defaultBranch || 'main', branches: r.branches || [] };
          } catch { return { id: String(id), name: String(id), defaultBranch: 'main', branches: [] }; }
        }));
        setRepoList(loaded);
        setSelectedRepo(loaded[0].id);
        setSourceBranch(loaded[0].defaultBranch);
      } catch (e) { setResult({ error: String(e) }); }
      finally { setLoadingRepos(false); }
    })();
  }, []);

  const selectedRepo = repoList.find((r) => r.id === selectedRepoId);

  async function handleCreate() {
    if (!selectedRepoId || !branchName.trim()) return;
    setCreating(true); setResult(null);
    const res = await invoke('createBranch', { repoId: selectedRepoId, branchName: branchName.trim(), ref: sourceBranch || 'main' });
    setCreating(false);
    if (res.success) { setResult({ success: true, name: res.branch?.name, webUrl: res.branch?.webUrl }); onCreated?.(); }
    else setResult({ error: res.error || 'Branch creation failed.' });
  }

  return (
    <div style={{ background: '#f8faff', border: '1px solid #c7d7fd', borderRadius: 8, padding: '12px 14px', marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#1e40af' }}>Create Branch</span>
        <button onClick={onClose} style={{ fontSize: 14, color: '#9ca3af', background: 'none', border: 'none', cursor: 'pointer', lineHeight: 1 }}>✕</button>
      </div>

      {loadingRepos ? (
        <div style={{ fontSize: 11, color: '#9ca3af' }}>Loading repositories…</div>
      ) : result?.success ? (
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, padding: '10px 12px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#15803d', marginBottom: 4 }}>Branch created successfully</div>
          <code style={{ fontSize: 11, color: '#166534', fontFamily: 'monospace', display: 'block', marginBottom: 6 }}>{result.name}</code>
          {result.webUrl && <a href={result.webUrl} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: '#2563eb' }}>Open in GitLab →</a>}
          <br /><button onClick={onClose} style={{ fontSize: 11, color: '#6b7280', background: 'none', border: 'none', cursor: 'pointer', marginTop: 6 }}>Close</button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {result?.error && <div style={{ fontSize: 11, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 4, padding: '6px 8px' }}>{result.error}</div>}

          {repoList.length > 1 && (
            <div>
              <label style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, display: 'block', marginBottom: 3 }}>Repository</label>
              <select style={{ width: '100%', fontSize: 11, border: '1px solid #d1d5db', borderRadius: 4, padding: '5px 8px', background: '#fff' }}
                value={selectedRepoId} onChange={(e) => { setSelectedRepo(e.target.value); const r = repoList.find((r) => r.id === e.target.value); setSourceBranch(r?.defaultBranch || 'main'); }}>
                {repoList.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          )}

          <div>
            <label style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, display: 'block', marginBottom: 3 }}>Branch name</label>
            <input autoFocus type="text"
              style={{ width: '100%', fontSize: 11, border: '1px solid #d1d5db', borderRadius: 4, padding: '5px 8px', fontFamily: 'monospace', background: '#fff', boxSizing: 'border-box' }}
              value={branchName} onChange={(e) => setBranchName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()} />
          </div>

          {selectedRepo?.branches?.length > 0 && (
            <div>
              <label style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, display: 'block', marginBottom: 3 }}>From branch</label>
              <select style={{ width: '100%', fontSize: 11, border: '1px solid #d1d5db', borderRadius: 4, padding: '5px 8px', background: '#fff' }}
                value={sourceBranch} onChange={(e) => setSourceBranch(e.target.value)}>
                {selectedRepo.branches.map((b) => <option key={b.name} value={b.name}>{b.name}{b.isDefault ? ' (default)' : ''}</option>)}
              </select>
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, paddingTop: 2 }}>
            <button onClick={handleCreate} disabled={creating || !branchName.trim() || !selectedRepoId}
              style={{ fontSize: 11, fontWeight: 600, padding: '6px 12px', background: creating ? '#93c5fd' : '#2563eb', color: '#fff', border: 'none', borderRadius: 4, cursor: creating ? 'default' : 'pointer' }}>
              {creating ? 'Creating…' : 'Create Branch'}
            </button>
            <button onClick={onClose} style={{ fontSize: 11, padding: '6px 10px', background: 'none', border: '1px solid #e5e7eb', borderRadius: 4, color: '#6b7280', cursor: 'pointer' }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function CreateMRForm({ issueKey, onClose, onCreated }) {
  const [repoList,      setRepoList]      = useState([]);
  const [loadingRepos,  setLoadingRepos]  = useState(true);
  const [selectedRepoId, setSelectedRepo] = useState('');
  const [sourceBranch,  setSourceBranch]  = useState('');
  const [targetBranch,  setTargetBranch]  = useState('');
  const [title,         setTitle]         = useState(issueKey ? `${issueKey}: ` : '');
  const [description,   setDescription]   = useState(issueKey ? `Closes ${issueKey}` : '');
  const [creating,      setCreating]      = useState(false);
  const [result,        setResult]        = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const mp       = await invoke('getProjectMappings');
        const mappings = mp?.mappings || {};
        const key      = (issueKey || '').split('-')[0];
        const ids      = [...new Set(mappings[key] || Object.values(mappings).flat())].slice(0, 5);
        if (!ids.length) { setResult({ error: 'No repositories linked. Go to Apps → GitLab Connector → Repositories.' }); setLoadingRepos(false); return; }
        const loaded = await Promise.all(ids.map(async (id) => {
          try {
            const r = await invoke('getRepoBranches', { repoId: id });
            return { id: String(id), name: r.projectName || String(id), defaultBranch: r.defaultBranch || 'main', branches: r.branches || [] };
          } catch { return { id: String(id), name: String(id), defaultBranch: 'main', branches: [] }; }
        }));
        setRepoList(loaded);
        setSelectedRepo(loaded[0].id);
        setTargetBranch(loaded[0].defaultBranch);
      } catch (e) { setResult({ error: String(e) }); }
      finally { setLoadingRepos(false); }
    })();
  }, []);

  const selectedRepo = repoList.find((r) => r.id === selectedRepoId);

  async function handleCreate() {
    if (!selectedRepoId || !sourceBranch || !targetBranch || !title.trim()) return;
    setCreating(true); setResult(null);
    const res = await invoke('createMr', {
      repoId: selectedRepoId,
      sourceBranch,
      targetBranch,
      title: title.trim(),
      description,
    });
    setCreating(false);
    if (res.success) { setResult({ success: true, iid: res.mr?.iid, title: res.mr?.title, webUrl: res.mr?.webUrl }); onCreated?.(); }
    else setResult({ error: res.error || 'MR creation failed.' });
  }

  const inp = { width: '100%', fontSize: 11, border: '1px solid #d1d5db', borderRadius: 4, padding: '5px 8px', background: '#fff', boxSizing: 'border-box' };

  return (
    <div style={{ background: '#f5f3ff', border: '1px solid #c4b5fd', borderRadius: 8, padding: '12px 14px', marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#6d28d9' }}>Create Merge Request</span>
        <button onClick={onClose} style={{ fontSize: 14, color: '#9ca3af', background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
      </div>

      {loadingRepos ? (
        <div style={{ fontSize: 11, color: '#9ca3af' }}>Loading repositories…</div>
      ) : result?.success ? (
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, padding: '10px 12px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#15803d', marginBottom: 4 }}>Merge Request created</div>
          <div style={{ fontSize: 11, color: '#166534', marginBottom: 6 }}>!{result.iid} — {result.title}</div>
          {result.webUrl && <a href={result.webUrl} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: '#2563eb' }}>Open in GitLab →</a>}
          <br /><button onClick={onClose} style={{ fontSize: 11, color: '#6b7280', background: 'none', border: 'none', cursor: 'pointer', marginTop: 6 }}>Close</button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {result?.error && <div style={{ fontSize: 11, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 4, padding: '6px 8px' }}>{result.error}</div>}

          {repoList.length > 1 && (
            <div>
              <label style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, display: 'block', marginBottom: 3 }}>Repository</label>
              <select style={inp} value={selectedRepoId}
                onChange={(e) => { setSelectedRepo(e.target.value); const r = repoList.find((r) => r.id === e.target.value); setTargetBranch(r?.defaultBranch || 'main'); setSourceBranch(''); }}>
                {repoList.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          )}

          <div>
            <label style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, display: 'block', marginBottom: 3 }}>Source branch</label>
            <select style={inp} value={sourceBranch} onChange={(e) => setSourceBranch(e.target.value)}>
              <option value="">— Select source branch —</option>
              {(selectedRepo?.branches || []).map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
            </select>
          </div>

          <div>
            <label style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, display: 'block', marginBottom: 3 }}>Target branch</label>
            <select style={inp} value={targetBranch} onChange={(e) => setTargetBranch(e.target.value)}>
              {(selectedRepo?.branches || []).map((b) => <option key={b.name} value={b.name}>{b.name}{b.isDefault ? ' (default)' : ''}</option>)}
            </select>
          </div>

          <div>
            <label style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, display: 'block', marginBottom: 3 }}>Title</label>
            <input type="text" style={inp} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>

          <div>
            <label style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, display: 'block', marginBottom: 3 }}>Description</label>
            <textarea style={{ ...inp, resize: 'vertical', minHeight: 48, fontFamily: 'inherit' }} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          <div style={{ display: 'flex', gap: 6, paddingTop: 2 }}>
            <button onClick={handleCreate}
              disabled={creating || !sourceBranch || !targetBranch || !title.trim() || !selectedRepoId}
              style={{ fontSize: 11, fontWeight: 600, padding: '6px 12px', background: creating ? '#a78bfa' : '#7c3aed', color: '#fff', border: 'none', borderRadius: 4, cursor: creating ? 'default' : 'pointer', opacity: (!sourceBranch || !title.trim()) ? 0.5 : 1 }}>
              {creating ? 'Creating…' : 'Create MR'}
            </button>
            <button onClick={onClose} style={{ fontSize: 11, padding: '6px 10px', background: 'none', border: '1px solid #e5e7eb', borderRadius: 4, color: '#6b7280', cursor: 'pointer' }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function IssuePanelApp({ issueKey }) {
  const [state, setState]           = useState('loading');
  const [activeTab, setActiveTab]   = useState('commits');
  const [commits, setCommits]       = useState([]);
  const [branches, setBranches]     = useState([]);
  const [mrs, setMrs]               = useState([]);
  const [errorMsg, setErrorMsg]     = useState(null);
  const [showCreate,   setShowCreate]   = useState(false);
  const [showCreateMR, setShowCreateMR] = useState(false);
  const [isConnected,  setConnected]    = useState(false);

  useEffect(() => { load(); }, [issueKey]);

  async function load() {
    setState('loading'); setErrorMsg(null);
    try {
      const conn = await invoke('getConnectionStatus');
      if (conn?.gitlab?.status !== 'CONNECTED') { setConnected(false); setState('not-connected'); return; }
      setConnected(true);
      const mp = await invoke('getProjectMappings');
      if (!Object.values(mp?.mappings || {}).some((a) => a.length > 0)) { setState('no-repos'); return; }
      if (!issueKey) { setState('ready'); setCommits([]); setBranches([]); setMrs([]); return; }
      const res = await invoke('getIssueActivity', { issueKey });
      if (res.error) { setErrorMsg(res.error); setState('error'); return; }
      setCommits(res.commits   || []);
      setBranches(res.branches || []);
      setMrs(res.mrs           || []);
      setState('ready');
    } catch (e) { setErrorMsg(e.message || 'Failed to load'); setState('error'); }
  }

  // ── States ──

  if (state === 'loading') return (
    <div style={{ padding: 12, fontFamily: 'sans-serif' }}>
      <Header issueKey={issueKey} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '16px 0', fontSize: 12, color: '#9ca3af' }}>
        <span style={{ animation: 'spin 1s linear infinite' }}>↺</span> Loading GitLab data…
      </div>
    </div>
  );

  if (state === 'not-connected') return (
    <div style={{ padding: 12 }}>
      <Header issueKey={issueKey} onRefresh={load} />
      <InfoCard color="#fef3c7" border="#fde68a" titleColor="#92400e" title="GitLab not connected"
        body="Connect your GitLab account to see commits, branches and merge requests."
        note="Apps → GitLab Connector → Overview" />
    </div>
  );

  if (state === 'no-repos') return (
    <div style={{ padding: 12 }}>
      <Header issueKey={issueKey} onRefresh={load} />
      <InfoCard color="#eff6ff" border="#bfdbfe" titleColor="#1e40af" title="No repositories linked"
        body="Link your GitLab repositories to this Jira project to track commits and branches."
        note="Apps → GitLab Connector → Repositories" />
    </div>
  );

  if (state === 'error') return (
    <div style={{ padding: 12 }}>
      <Header issueKey={issueKey} onRefresh={load} />
      <div style={{ fontSize: 11, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '8px 10px' }}>{errorMsg}</div>
    </div>
  );

  // ── Ready ──
  const empty = commits.length === 0 && branches.length === 0 && mrs.length === 0;

  return (
    <div style={{ padding: 12, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', fontSize: 13 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid #f3f4f6' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <GitLabLogo size={15} />
          <span style={{ fontWeight: 700, fontSize: 12, color: '#374151' }}>GitLab</span>
          {issueKey && <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 6px', background: '#f3f4f6', color: '#6b7280', borderRadius: 10 }}>{issueKey}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isConnected && (
            <>
              <button onClick={() => { setShowCreate((v) => !v); setShowCreateMR(false); }}
                style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', background: showCreate ? '#dbeafe' : GL_ORANGE, color: showCreate ? '#1d4ed8' : '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
                {showCreate ? '✕' : '+ Branch'}
              </button>
              <button onClick={() => { setShowCreateMR((v) => !v); setShowCreate(false); }}
                style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', background: showCreateMR ? '#ede9fe' : '#7c3aed', color: showCreateMR ? '#6d28d9' : '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
                {showCreateMR ? '✕' : '+ MR'}
              </button>
            </>
          )}
          <button onClick={load} style={{ fontSize: 12, color: '#9ca3af', background: 'none', border: 'none', cursor: 'pointer' }}>↺</button>
        </div>
      </div>

      {showCreate && (
        <CreateBranchForm issueKey={issueKey} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); load(); }} />
      )}
      {showCreateMR && (
        <CreateMRForm issueKey={issueKey} onClose={() => setShowCreateMR(false)} onCreated={() => { setShowCreateMR(false); load(); }} />
      )}

      {empty ? (
        /* Empty State */
        <div style={{ textAlign: 'center', padding: '24px 12px' }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>📭</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 4 }}>Nothing linked to {issueKey}</div>
          <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 16, lineHeight: 1.5 }}>
            Include <strong>{issueKey}</strong> in your commit message or branch name to link it here.
          </div>
          <div style={{ textAlign: 'left', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 6, padding: '10px 12px', marginBottom: 14 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#9ca3af', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 1 }}>Examples</div>
            <code style={{ display: 'block', fontSize: 10, color: '#374151', marginBottom: 3 }}>git commit -m "{issueKey} fix the issue"</code>
            <code style={{ display: 'block', fontSize: 10, color: '#374151', marginBottom: 3 }}>git checkout -b feature/{issueKey && issueKey.toLowerCase()}-my-work</code>
            <code style={{ display: 'block', fontSize: 10, color: '#374151' }}>Closes {issueKey} — auto-transitions ticket to Done</code>
          </div>
          {!showCreate && (
            <button onClick={() => setShowCreate(true)}
              style={{ fontSize: 11, fontWeight: 600, padding: '6px 14px', background: GL_ORANGE, color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
              + Create Branch
            </button>
          )}
        </div>
      ) : (
        <div>
          {/* Tabs */}
          <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid #e5e7eb', marginBottom: 12 }}>
            {[
              { key: 'commits',  label: 'Commits',  count: commits.length },
              { key: 'branches', label: 'Branches', count: branches.length },
              { key: 'mrs',      label: 'Merge Requests', count: mrs.length },
            ].map((tab) => (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                style={{
                  fontSize: 11, fontWeight: 600, padding: '6px 12px', background: 'none', border: 'none',
                  borderBottom: activeTab === tab.key ? `2px solid ${GL_ORANGE}` : '2px solid transparent',
                  color: activeTab === tab.key ? GL_ORANGE : '#6b7280', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 5,
                }}>
                {tab.label}
                {tab.count > 0 && (
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '0 5px', background: activeTab === tab.key ? GL_ORANGE : '#e5e7eb', color: activeTab === tab.key ? '#fff' : '#6b7280', borderRadius: 8 }}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Commits Tab */}
          {activeTab === 'commits' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {commits.length === 0 ? (
                <EmptyTab label="No commits found" sub={`No commits mention ${issueKey}`} />
              ) : commits.map((c) => (
                <div key={`${c.shortId}-${c.repoName}`} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6, padding: '8px 10px' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, marginBottom: 5 }}>
                    <TypeBadge type={c.type} />
                    <span style={{ fontSize: 12, color: '#111827', lineHeight: 1.4, flex: 1 }}>{c.title}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Avatar name={c.authorName} size={18} />
                    <span style={{ fontSize: 10, color: '#6b7280' }}>{c.authorName}</span>
                    <span style={{ fontSize: 10, color: '#d1d5db' }}>·</span>
                    <span style={{ fontSize: 10, color: '#6b7280' }}>{timeAgo(c.committedAt)}</span>
                    {c.webUrl ? (
                      <a href={c.webUrl} target="_blank" rel="noreferrer" style={{ fontSize: 10, color: '#2563eb', fontFamily: 'monospace', marginLeft: 'auto', textDecoration: 'none' }}>{c.shortId}</a>
                    ) : (
                      <code style={{ fontSize: 10, color: '#9ca3af', fontFamily: 'monospace', marginLeft: 'auto' }}>{c.shortId}</code>
                    )}
                    {c.repoName && <span style={{ fontSize: 10, color: '#9ca3af' }}>{c.repoName}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Branches Tab */}
          {activeTab === 'branches' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {branches.length === 0 ? (
                <EmptyTab label="No branches found" sub={`No branches contain ${issueKey}`} />
              ) : branches.map((b) => (
                <div key={`${b.name}-${b.repoName}`} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 14, flexShrink: 0 }}>🌿</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {b.webUrl ? (
                      <a href={b.webUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: '#1d4ed8', fontFamily: 'monospace', fontWeight: 600, textDecoration: 'none', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.name}</a>
                    ) : (
                      <code style={{ fontSize: 12, color: '#374151', fontWeight: 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.name}</code>
                    )}
                    {b.repoName && <span style={{ fontSize: 10, color: '#9ca3af' }}>{b.repoName} · {timeAgo(b.updatedAt)}</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    {b.isDefault  && <Chip label="default"   bg="#eff6ff" color="#1d4ed8" />}
                    {b.protected  && <Chip label="protected" bg="#fff7ed" color="#c2410c" />}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* MRs Tab */}
          {activeTab === 'mrs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {mrs.length === 0 ? (
                <EmptyTab label="No merge requests found" sub={`No MRs linked to ${issueKey}`} />
              ) : mrs.map((m) => {
                const st = MR_STATE[m.state] || MR_STATE.opened;
                return (
                  <div key={`${m.iid}-${m.repoName}`} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6, padding: '8px 10px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 5 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', background: st.bg, color: st.color, border: `1px solid ${st.border}`, borderRadius: 10, flexShrink: 0, marginTop: 1 }}>{st.label}</span>
                      {m.webUrl ? (
                        <a href={m.webUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: '#111827', fontWeight: 500, textDecoration: 'none', flex: 1, lineHeight: 1.4 }}>{m.title}</a>
                      ) : (
                        <span style={{ fontSize: 12, color: '#111827', fontWeight: 500, flex: 1, lineHeight: 1.4 }}>{m.title}</span>
                      )}
                      <span style={{ fontSize: 10, color: '#9ca3af', flexShrink: 0 }}>!{m.iid}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingLeft: 2 }}>
                      <Avatar name={m.authorName} size={16} />
                      <span style={{ fontSize: 10, color: '#6b7280' }}>{m.authorName}</span>
                      <span style={{ fontSize: 10, color: '#d1d5db' }}>·</span>
                      <code style={{ fontSize: 10, color: '#9ca3af', fontFamily: 'monospace' }}>{m.sourceBranch}</code>
                      <span style={{ fontSize: 10, color: '#d1d5db' }}>→</span>
                      <code style={{ fontSize: 10, color: '#9ca3af', fontFamily: 'monospace' }}>{m.targetBranch}</code>
                      <span style={{ fontSize: 10, color: '#9ca3af', marginLeft: 'auto' }}>{timeAgo(m.updatedAt)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Small helpers ─────────────────────────────────────────────────────────────

function Header({ issueKey, onRefresh }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid #f3f4f6' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <GitLabLogo size={15} />
        <span style={{ fontWeight: 700, fontSize: 12, color: '#374151' }}>GitLab</span>
        {issueKey && <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 6px', background: '#f3f4f6', color: '#6b7280', borderRadius: 10 }}>{issueKey}</span>}
      </div>
      {onRefresh && <button onClick={onRefresh} style={{ fontSize: 12, color: '#9ca3af', background: 'none', border: 'none', cursor: 'pointer' }}>↺</button>}
    </div>
  );
}

function InfoCard({ color, border, titleColor, title, body, note }) {
  return (
    <div style={{ background: color, border: `1px solid ${border}`, borderRadius: 8, padding: '12px 14px' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: titleColor, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 11, color: titleColor, opacity: 0.8, marginBottom: 8 }}>{body}</div>
      <code style={{ fontSize: 10, color: titleColor, opacity: 0.7, fontFamily: 'monospace' }}>{note}</code>
    </div>
  );
}

function EmptyTab({ label, sub }) {
  return (
    <div style={{ textAlign: 'center', padding: '20px 0', color: '#9ca3af' }}>
      <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 10 }}>{sub}</div>
    </div>
  );
}

function Chip({ label, bg, color }) {
  return (
    <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 6px', background: bg, color, borderRadius: 8 }}>{label}</span>
  );
}
