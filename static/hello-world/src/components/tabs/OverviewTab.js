import React, { useState } from 'react';
import { invoke, requestScope } from '@forge/bridge';
import Spinner from '../common/Spinner';
import Alert from '../common/Alert';

const GL_ORANGE = '#fc6d26';

const GITLAB_LOGO_LG = (
  <svg width="28" height="28" viewBox="0 0 380 380" fill="none">
    <path d="M190 350.1L264.9 117.6H115.1L190 350.1Z" fill="#E24329"/>
    <path d="M190 350.1L115.1 117.6L29.3 117.6L190 350.1Z" fill="#FC6D26"/>
    <path d="M29.3 117.6L8.5 181.6C6.7 187.1 8.7 193.2 13.4 196.5L190 350.1L29.3 117.6Z" fill="#FCA326"/>
    <path d="M29.3 117.6H115.1L78.3 4C76.5-1.5 68.8-1.5 67 4L29.3 117.6Z" fill="#E24329"/>
    <path d="M190 350.1L264.9 117.6H350.7L190 350.1Z" fill="#FC6D26"/>
    <path d="M350.7 117.6L371.5 181.6C373.3 187.1 371.3 193.2 366.6 196.5L190 350.1L350.7 117.6Z" fill="#FCA326"/>
    <path d="M350.7 117.6H264.9L301.7 4C303.5-1.5 311.2-1.5 313 4L350.7 117.6Z" fill="#E24329"/>
  </svg>
);

const GITLAB_LOGO_SM = (
  <svg width="18" height="18" viewBox="0 0 380 380" fill="none">
    <path d="M190 350.1L264.9 117.6H115.1L190 350.1Z" fill="#E24329"/>
    <path d="M190 350.1L115.1 117.6L29.3 117.6L190 350.1Z" fill="#FC6D26"/>
    <path d="M29.3 117.6L8.5 181.6C6.7 187.1 8.7 193.2 13.4 196.5L190 350.1L29.3 117.6Z" fill="#FCA326"/>
    <path d="M29.3 117.6H115.1L78.3 4C76.5-1.5 68.8-1.5 67 4L29.3 117.6Z" fill="#E24329"/>
    <path d="M190 350.1L264.9 117.6H350.7L190 350.1Z" fill="#FC6D26"/>
    <path d="M350.7 117.6L371.5 181.6C373.3 187.1 371.3 193.2 366.6 196.5L190 350.1L350.7 117.6Z" fill="#FCA326"/>
    <path d="M350.7 117.6H264.9L301.7 4C303.5-1.5 311.2-1.5 313 4L350.7 117.6Z" fill="#E24329"/>
  </svg>
);

const SYNC_FEATURES = [
  'Commits → Development panel',
  'Branches → Development panel',
  'Merge Requests',
  'CI/CD Pipelines',
  'Issues / Tickets',
  'Comments',
  'Status Transitions',
  'Close ticket via commit',
];

function fmt(iso) {
  if (!iso) return 'Never';
  try { return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
  catch { return iso; }
}

function initials(name) {
  return (name || '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

export default function OverviewTab({ config, stats, loading, onReload, onNavigate }) {
  const gitlabConn = config.gitlab || {};
  const user       = gitlabConn.user;
  const authMethod = gitlabConn.authMethod;
  const connected  = gitlabConn.status === 'CONNECTED';

  const [oauthLoading,  setOAuthLoad]  = useState(false);
  const [patLoading,    setPatLoading] = useState(false);
  const [showPat,       setShowPat]    = useState(false);
  const [pat,           setPat]        = useState('');
  const [disconnecting, setDisc]       = useState(false);
  const [msg,           setMsg]        = useState(null);

  async function connectOAuth() {
    setOAuthLoad(true); setMsg(null);
    try {
      await requestScope('gitlab-oauth');
      const res = await invoke('markOAuthConnected');
      if (res.success) { onReload?.(); }
      else setMsg({ type: 'error', text: res.error || 'OAuth connection failed.' });
    } catch (e) {
      const msg = String(e?.message || e || 'Unknown error');
      if (!msg.toLowerCase().includes('cancel'))
        setMsg({ type: 'error', text: `OAuth failed: ${msg}` });
    } finally { setOAuthLoad(false); }
  }

  async function connectPat() {
    if (!pat.trim()) return;
    setPatLoading(true); setMsg(null);
    try {
      const res = await invoke('saveGitlabPat', { pat: pat.trim() });
      if (res.success) { setPat(''); setShowPat(false); onReload?.(); }
      else setMsg({ type: 'error', text: res.error || 'Token connection failed.' });
    } catch (e) { setMsg({ type: 'error', text: String(e) }); }
    finally { setPatLoading(false); }
  }

  async function disconnect() {
    if (authMethod === 'env') {
      setMsg({ type: 'info', text: 'Service Account is managed via the GITLAB_PAT environment variable. Ask your admin to remove it, or connect via OAuth or PAT above to override it.' });
      return;
    }
    setDisc(true); setMsg(null);
    try {
      if (authMethod === 'oauth') await invoke('revokeOAuth');
      else await invoke('clearGitlabPat');
      onReload?.();
    } catch (e) { setMsg({ type: 'error', text: String(e) }); }
    finally { setDisc(false); }
  }

  const s = { // shared inline style shortcuts
    card:    { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, marginBottom: 16, overflow: 'hidden' },
    row:     (active) => ({ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', background: active ? '#fff' : '#f9fafb', borderBottom: '1px solid #f3f4f6', transition: 'background 0.1s' }),
    iconBox: (active, bg) => ({ width: 36, height: 36, borderRadius: 8, background: active ? bg : '#e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }),
    badge:   (bg, color) => ({ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 20, background: bg, color }),
    btn:     (primary) => ({ fontSize: 12, fontWeight: 600, padding: '6px 14px', borderRadius: 6, cursor: 'pointer', border: primary ? 'none' : '1px solid #e5e7eb', background: primary ? GL_ORANGE : '#fff', color: primary ? '#fff' : '#374151', display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }),
    btnRed:  { fontSize: 12, fontWeight: 600, padding: '6px 14px', borderRadius: 6, cursor: 'pointer', border: '1px solid #fca5a5', background: '#fff', color: '#ef4444', display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' },
  };

  return (
    <div style={{ maxWidth: 700 }}>

      {/* ── Connection status card ───────────────────────────────── */}
      <div style={s.card}>
        {/* Header */}
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #e5e7eb', background: '#f9fafb', display: 'flex', alignItems: 'center', gap: 10 }}>
          {GITLAB_LOGO_LG}
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, color: '#111827' }}>GitLab Connection</div>
            <div style={{ fontSize: 11, color: '#9ca3af' }}>Manage how this app authenticates with GitLab</div>
          </div>
        </div>

        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '20px 16px', color: '#9ca3af' }}>
            <Spinner /><span style={{ fontSize: 13 }}>Checking connection…</span>
          </div>
        ) : (
          <div style={{ padding: '16px' }}>

            {/* Connected user banner */}
            {connected && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, marginBottom: 16 }}>
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" style={{ width: 40, height: 40, borderRadius: '50%', flexShrink: 0 }}
                    onError={(e) => { e.target.style.display = 'none'; }} />
                ) : (
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: '#fff7ed', border: '2px solid #fed7aa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, color: GL_ORANGE, flexShrink: 0 }}>
                    {initials(user?.name || 'GL')}
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, fontSize: 14, color: '#111827' }}>{user?.name || 'GitLab Account'}</span>
                    {user?.username && <span style={{ fontSize: 12, color: '#6b7280' }}>@{user.username}</span>}
                    <span style={s.badge('#dcfce7', '#15803d')}>✓ Connected</span>
                    {authMethod === 'oauth' && <span style={s.badge('#fff7ed', GL_ORANGE)}>OAuth 2.0</span>}
                    {authMethod === 'pat'   && <span style={s.badge('#eff6ff', '#2563eb')}>Access Token</span>}
                    {authMethod === 'env'   && <span style={s.badge('#f3f4f6', '#6b7280')}>Service Account</span>}
                  </div>
                  <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>GitLab connected — repositories ready to link</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button onClick={() => onNavigate?.('repositories')} style={s.btn(true)}>Manage Repos →</button>
                  <button onClick={disconnect} disabled={disconnecting} style={s.btnRed}>
                    {disconnecting ? <><Spinner />…</> : 'Disconnect'}
                  </button>
                </div>
              </div>
            )}

            {msg && <div style={{ marginBottom: 14 }}><Alert type={msg.type}>{msg.text}</Alert></div>}

            {/* ── Auth method title ── */}
            <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>
              Authentication Method
            </div>

            {/* ── OAuth 2.0 row ── */}
            <div style={{ ...s.row(authMethod === 'oauth'), borderRadius: '8px 8px 0 0', border: authMethod === 'oauth' ? '1px solid #fed7aa' : '1px solid #f3f4f6' }}>
              <div style={s.iconBox(authMethod === 'oauth', '#fff7ed')}>
                {GITLAB_LOGO_SM}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>OAuth 2.0</span>
                  <span style={s.badge('#dcfce7', '#15803d')}>Recommended</span>
                  {authMethod === 'oauth' && <span style={s.badge('#fff7ed', GL_ORANGE)}>✓ Active</span>}
                </div>
                <div style={{ fontSize: 12, color: '#9ca3af' }}>
                  Secure GitLab authorization — no token to manage. Scopes: <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3, fontSize: 11 }}>api</code> · <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3, fontSize: 11 }}>read_user</code>
                </div>
              </div>
              <div style={{ flexShrink: 0 }}>
                {authMethod === 'oauth' ? (
                  <button onClick={disconnect} disabled={disconnecting} style={s.btnRed}>
                    {disconnecting ? <><Spinner />…</> : 'Disconnect'}
                  </button>
                ) : (
                  <button onClick={connectOAuth} disabled={oauthLoading}
                    style={{ ...s.btn(true), background: GL_ORANGE }}>
                    {oauthLoading ? <><Spinner />Connecting…</> : <>{GITLAB_LOGO_SM} {connected ? 'Switch to OAuth' : 'Connect with GitLab →'}</>}
                  </button>
                )}
              </div>
            </div>

            {/* ── PAT row ── */}
            <div style={{ border: authMethod === 'pat' ? '1px solid #bfdbfe' : '1px solid #f3f4f6', borderTop: 'none', background: authMethod === 'pat' ? '#fff' : '#f9fafb' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px' }}>
                <div style={s.iconBox(authMethod === 'pat', '#eff6ff')}>
                  <span style={{ fontSize: 16 }}>🔑</span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>Personal Access Token</span>
                    {authMethod === 'pat' && <span style={s.badge('#eff6ff', '#2563eb')}>✓ Active</span>}
                  </div>
                  <div style={{ fontSize: 12, color: '#9ca3af' }}>
                    GitLab → User Settings → Access Tokens. Scopes: <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3, fontSize: 11 }}>api</code> · <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3, fontSize: 11 }}>read_user</code>
                  </div>
                </div>
                <div style={{ flexShrink: 0 }}>
                  {authMethod === 'pat' ? (
                    <button onClick={disconnect} disabled={disconnecting} style={s.btnRed}>
                      {disconnecting ? <><Spinner />…</> : 'Disconnect'}
                    </button>
                  ) : (
                    <button onClick={() => setShowPat((v) => !v)} style={s.btn(false)}>
                      {showPat ? '▲ Hide' : (connected ? 'Switch to PAT' : 'Use Token')}
                    </button>
                  )}
                </div>
              </div>
              {showPat && authMethod !== 'pat' && (
                <div style={{ padding: '0 16px 14px' }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input type="password" placeholder="glpat-xxxxxxxxxxxxxxxxxxxx" value={pat}
                      onChange={(e) => setPat(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && connectPat()}
                      autoFocus autoComplete="off"
                      style={{ flex: 1, fontSize: 13, padding: '7px 10px', border: '1px solid #d1d5db', borderRadius: 6, outline: 'none' }} />
                    <button onClick={connectPat} disabled={!pat.trim() || patLoading} style={s.btn(true)}>
                      {patLoading ? <><Spinner />Saving…</> : 'Save & Connect'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* ── Service Account row ── */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', background: authMethod === 'env' ? '#fff' : '#f9fafb', border: authMethod === 'env' ? '1px solid #e5e7eb' : '1px solid #f3f4f6', borderTop: 'none', borderRadius: '0 0 8px 8px', opacity: authMethod === 'env' ? 1 : 0.7 }}>
              <div style={s.iconBox(authMethod === 'env', '#f3f4f6')}>
                <span style={{ fontSize: 16 }}>🖥️</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>Service Account</span>
                  {authMethod === 'env' && <span style={s.badge('#f3f4f6', '#6b7280')}>✓ Active</span>}
                  <span style={s.badge('#f3f4f6', '#9ca3af')}>System-managed</span>
                </div>
                <div style={{ fontSize: 12, color: '#9ca3af' }}>
                  Set via <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3, fontSize: 11 }}>GITLAB_PAT</code> env variable by admin.
                  {authMethod === 'env' && ' Use OAuth or PAT above to connect personally.'}
                </div>
              </div>
              {authMethod === 'env' && (
                <button onClick={disconnect} style={s.btnRed}>Disconnect</button>
              )}
            </div>

          </div>
        )}
      </div>

      {/* ── Stats row ─────────────────────────────────────────────── */}
      {connected && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
          {[
            { label: 'Jira Project', value: config.projectKey || '—' },
            { label: 'Poller',       value: stats?.status === 'active' ? '● Running' : '○ Idle' },
            { label: 'Last Sync',    value: fmt(stats?.lastPoll) },
          ].map((s) => (
            <div key={s.label} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '14px 16px' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', marginBottom: 2 }}>{s.value}</div>
              <div style={{ fontSize: 11, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* ── What syncs ────────────────────────────────────────────── */}
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: '16px 16px 12px' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 12 }}>
          What This Connector Syncs
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 0 }}>
          {SYNC_FEATURES.map((label) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid #f9fafb' }}>
              <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 9, color: '#15803d', fontWeight: 900 }}>✓</span>
              <span style={{ fontSize: 12, color: '#374151' }}>{label}</span>
            </div>
          ))}
        </div>
        {connected && (
          <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
            <button onClick={() => onNavigate?.('repositories')} style={{ fontSize: 12, fontWeight: 600, padding: '6px 14px', background: GL_ORANGE, color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
              Link Repositories →
            </button>
            <button onClick={() => onNavigate?.('activity')} style={{ fontSize: 12, padding: '6px 14px', background: '#fff', color: '#374151', border: '1px solid #e5e7eb', borderRadius: 6, cursor: 'pointer' }}>
              View Activity
            </button>
            <button onClick={() => onNavigate?.('settings')} style={{ fontSize: 12, padding: '6px 14px', background: '#fff', color: '#374151', border: '1px solid #e5e7eb', borderRadius: 6, cursor: 'pointer' }}>
              Settings
            </button>
          </div>
        )}
      </div>

    </div>
  );
}
