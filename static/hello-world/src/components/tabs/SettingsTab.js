import React, { useState, useEffect } from 'react';
import { invoke } from '@forge/bridge';
import Spinner from '../common/Spinner';
import Alert from '../common/Alert';

// ── Shared save helper ────────────────────────────────────────────────────────
async function doSave(fn, setSaving, setMsg) {
  setSaving(true); setMsg(null);
  try {
    const r = await fn();
    if (!r?.success) { setMsg({ type: 'error', text: r?.error || 'Failed.' }); return false; }
    return true;
  } catch (e) { setMsg({ type: 'error', text: String(e) }); return false; }
  finally { setSaving(false); }
}

// ── Toggle ────────────────────────────────────────────────────────────────────
function Toggle({ checked, onChange, label }) {
  return (
    <label className="flex items-center gap-3 cursor-pointer select-none" onClick={() => onChange(!checked)}>
      <div className={`relative w-10 h-5 rounded-full transition-colors ${checked ? 'bg-blue-600' : 'bg-gray-300'}`}>
        <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </div>
      <span className="text-sm text-gray-700">{label}</span>
    </label>
  );
}

// ── Chip input ────────────────────────────────────────────────────────────────
function ChipInput({ chips, onChange, placeholder, colorClass = 'bg-blue-100 text-blue-700' }) {
  const [input, setInput] = useState('');
  const add = () => { const v = input.trim(); if (v && !chips.includes(v)) onChange([...chips, v]); setInput(''); };
  return (
    <div className="flex flex-wrap gap-1.5 border-2 border-gray-200 rounded bg-gray-50 p-2 min-h-[40px] focus-within:border-blue-500 focus-within:bg-white transition-colors">
      {chips.map((c) => (
        <span key={c} className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${colorClass}`}>
          {c}<button type="button" onClick={() => onChange(chips.filter((x) => x !== c))} className="hover:opacity-60">×</button>
        </span>
      ))}
      <input
        className="flex-1 min-w-[120px] text-sm outline-none bg-transparent"
        placeholder={chips.length === 0 ? placeholder : 'Add…'}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ',') && input.trim()) { e.preventDefault(); add(); } if (e.key === 'Backspace' && !input && chips.length) onChange(chips.slice(0, -1)); }}
        onBlur={() => { if (input.trim()) add(); }}
      />
    </div>
  );
}

export default function SettingsTab({ config, onSaved }) {
  // ── GitLab connection ──────────────────────────────────────────────────────
  const [gitlabUrl, setGitlabUrl]         = useState('');
  const [urlSaving, setUrlSaving]         = useState(false);
  const [urlMsg, setUrlMsg]               = useState(null);


  // ── Jira config ────────────────────────────────────────────────────────────
  const [projectKey, setProjectKey] = useState('');
  const [issueType, setIssueType]   = useState('Task');
  const [cfgSaving, setCfgSaving]   = useState(false);
  const [cfgMsg, setCfgMsg]         = useState(null);

  // ── Dev panel sync ─────────────────────────────────────────────────────────
  const [devSyncing, setDevSyncing] = useState(false);
  const [devSyncMsg, setDevSyncMsg] = useState(null);

  // ── Webhook ────────────────────────────────────────────────────────────────
  const [webhookStatus, setWebhookStatus] = useState(null); // { registered, webhookId, webhookUrl, hasSecret }
  const [webhookLoading, setWebhookLoad]  = useState(false);
  const [webhookMsg, setWebhookMsg]       = useState(null);

  // ── Sync filters ───────────────────────────────────────────────────────────
  const [requiredLabels, setReqL]   = useState([]);
  const [excludedLabels, setExcL]   = useState([]);
  const [labelMode, setLabelMode]   = useState('any');
  const [stateFilter, setStateFil]  = useState('all');
  const [syncUnassigned, setSyncU]  = useState(true);
  const [filterSaving, setFiltSav]  = useState(false);
  const [filterMsg, setFilterMsg]   = useState(null);

  useEffect(() => {
    invoke('getWebhookStatus').then(setWebhookStatus).catch(() => {});
  }, []);

  useEffect(() => {
    setProjectKey(config.projectKey || '');
    setIssueType(config.issueType   || 'Task');
    setGitlabUrl(config.gitlabBaseUrl || '');
    const f = config.syncFilters;
    if (f) {
      setReqL(f.requiredLabels  || []);
      setExcL(f.excludedLabels  || []);
      setLabelMode(f.labelMatchMode || 'any');
      setStateFil(f.stateFilter  || 'all');
      setSyncU(f.syncUnassigned !== false);
    }
  }, [config]);

  // handlers
  async function saveUrl() {
    const ok = await doSave(() => invoke('saveGitlabUrl', { url: gitlabUrl.trim() }), setUrlSaving, setUrlMsg);
    if (ok) { setUrlMsg({ type: 'success', text: gitlabUrl.trim() ? 'GitLab URL saved.' : 'Reverted to gitlab.com.' }); onSaved?.(); }
  }

async function saveConfig() {
    if (!projectKey.trim()) { setCfgMsg({ type: 'error', text: 'Project key is required.' }); return; }
    const ok = await doSave(() => invoke('saveConfig', { projectKey: projectKey.trim().toUpperCase(), issueType }), setCfgSaving, setCfgMsg);
    if (ok) { setCfgMsg({ type: 'success', text: 'Saved.' }); onSaved?.(); }
  }

  async function syncDevPanel() {
    setDevSyncing(true); setDevSyncMsg(null);
    try {
      const res = await invoke('syncDevPanel');
      setDevSyncMsg({ type: res.success ? 'success' : 'error', text: res.message || res.error || 'Done.' });
    } catch (e) { setDevSyncMsg({ type: 'error', text: String(e) }); }
    finally { setDevSyncing(false); }
  }

  async function registerWebhook() {
    setWebhookLoad(true); setWebhookMsg(null);
    try {
      const res = await invoke('setupWebhook');
      if (res.success) {
        setWebhookStatus((s) => ({ ...s, registered: true, webhookId: res.webhookId, webhookUrl: res.webhookUrl }));
        const label = { created: 'Webhook registered in GitLab.', updated: 'Webhook updated in GitLab.', already_registered: 'Webhook already registered.' }[res.action] || 'Done.';
        setWebhookMsg({ type: 'success', text: label });
      } else {
        setWebhookMsg({ type: 'error', text: res.error || 'Failed to register webhook.' });
      }
    } catch (e) { setWebhookMsg({ type: 'error', text: String(e) }); }
    finally { setWebhookLoad(false); }
  }

  async function removeWebhook() {
    setWebhookLoad(true); setWebhookMsg(null);
    try {
      await invoke('deleteWebhook');
      setWebhookStatus((s) => ({ ...s, registered: false, webhookId: null }));
      setWebhookMsg({ type: 'success', text: 'Webhook removed from GitLab.' });
    } catch (e) { setWebhookMsg({ type: 'error', text: String(e) }); }
    finally { setWebhookLoad(false); }
  }

  async function saveFilters() {
    const ok = await doSave(
      () => invoke('saveSyncFilters', { requiredLabels, excludedLabels, labelMatchMode: labelMode, stateFilter, syncUnassigned }),
      setFiltSav, setFilterMsg,
    );
    if (ok) { setFilterMsg({ type: 'success', text: 'Sync filters saved.' }); onSaved?.(); }
  }

  return (
    <div className="max-w-2xl">

      {/* ── 1. GitLab Instance ─────────────────────────────────────────────── */}
      <div className="card">
        <p className="section-title">GitLab Instance</p>
        <p className="text-sm text-gray-500 mb-4">
          Leave blank to use <strong>gitlab.com</strong>. Enter your self-managed GitLab URL if needed.
        </p>
        {urlMsg && <Alert type={urlMsg.type}>{urlMsg.text}</Alert>}
        <div className="flex gap-3 items-end mb-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">GitLab Base URL</label>
            <input className="form-input" placeholder="https://gitlab.com  (default)" value={gitlabUrl} onChange={(e) => setGitlabUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveUrl()} />
          </div>
          <button className="btn-primary whitespace-nowrap" disabled={urlSaving} onClick={saveUrl}>
            {urlSaving ? <><Spinner /> Saving…</> : 'Save'}
          </button>
        </div>
        {gitlabUrl && (
          <button className="text-xs text-gray-500 underline" onClick={() => { setGitlabUrl(''); saveUrl(); }}>
            Clear — revert to gitlab.com
          </button>
        )}
      </div>

      {/* ── 2. Jira Configuration ──────────────────────────────────────────── */}
      <div className="card">
        <p className="section-title">Jira Configuration</p>
        {cfgMsg && <Alert type={cfgMsg.type}>{cfgMsg.text}</Alert>}
        <div className="flex gap-4 mb-4">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Jira Project Key *</label>
            <input className="form-input" placeholder="e.g. PROJ" value={projectKey} onChange={(e) => setProjectKey(e.target.value.toUpperCase())} />
            <p className="text-xs text-gray-400 mt-1">New GitLab issues will sync into this Jira project.</p>
          </div>
          <div className="w-40">
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Default Issue Type</label>
            <select className="form-input cursor-pointer" value={issueType} onChange={(e) => setIssueType(e.target.value)}>
              <option>Task</option><option>Story</option><option>Bug</option><option>Sub-task</option><option>Epic</option>
            </select>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button className="btn-primary" disabled={cfgSaving} onClick={saveConfig}>
            {cfgSaving ? <><Spinner /> Saving…</> : 'Save Configuration'}
          </button>
        </div>

        {/* Dev Panel sync */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <p className="text-xs font-semibold text-gray-600 mb-1">Sync Development Panel</p>
          <p className="text-xs text-gray-400 mb-2">
            Push the last 90 days of commits from all linked repos to the Jira Development panel. Run this once after setup or if the panel is empty.
          </p>
          {devSyncMsg && <Alert type={devSyncMsg.type}>{devSyncMsg.text}</Alert>}
          <button className="btn-primary" disabled={devSyncing} onClick={syncDevPanel}>
            {devSyncing ? <><Spinner /> Syncing commits…</> : '▶ Sync Dev Panel Now'}
          </button>
        </div>
      </div>

      {/* ── 4. Webhook ─────────────────────────────────────────────────────── */}
      <div className="card">
        <p className="section-title">GitLab Webhook</p>
        <p className="text-sm text-gray-500 mb-4">
          Automatically registers a webhook in your GitLab project so commits, MRs, pipelines, and issues appear in Jira in real time.
        </p>
        {webhookMsg && <Alert type={webhookMsg.type}>{webhookMsg.text}</Alert>}

        {webhookStatus?.registered ? (
          <div>
            <div className="flex items-center gap-2 mb-3 bg-green-50 border border-green-200 rounded-lg px-4 py-3">
              <span className="text-green-600 text-lg">✓</span>
              <div className="flex-1">
                <p className="text-sm font-semibold text-green-800">
                  Webhook active — {webhookStatus.hookedCount}/{webhookStatus.repoCount} {webhookStatus.repoCount === 1 ? 'repo' : 'repos'} registered
                </p>
                <p className="text-xs text-green-600 mt-0.5">GitLab will push commits, MRs, pipelines and issues to Jira automatically.</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button className="btn-primary text-sm" disabled={webhookLoading} onClick={registerWebhook}>
                {webhookLoading ? <><Spinner /> Updating…</> : '↺ Re-register'}
              </button>
              <button className="text-xs text-red-500 border border-red-200 px-3 py-1.5 rounded hover:bg-red-50" disabled={webhookLoading} onClick={removeWebhook}>
                Remove
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 text-sm text-amber-800">
              No webhook registered. GitLab events (commits, MRs, pipelines) will not reach Jira automatically.
            </div>
            <button className="btn-primary" disabled={webhookLoading} onClick={registerWebhook}>
              {webhookLoading ? <><Spinner /> Registering…</> : 'Register Webhook in GitLab'}
            </button>
            <p className="text-xs text-gray-400 mt-2">
              Registers in all repos you linked in the Repositories tab. Requires GitLab PAT to be saved above.
            </p>
          </div>
        )}

        <div className="mt-4 pt-4 border-t border-gray-100">
          <p className="text-xs text-gray-400">
            Events enabled: <span className="font-mono">push · issues · comments · merge_requests · pipelines · deployments</span>
          </p>
        </div>
      </div>

      {/* ── 5. Sync Filters ────────────────────────────────────────────────── */}
      <div className="card">
        <p className="section-title">Sync Filters</p>
        <p className="text-sm text-gray-500 mb-4">
          Control which GitLab issues get synced to Jira. Only applies to <strong>new</strong> issues.
        </p>
        {filterMsg && <Alert type={filterMsg.type}>{filterMsg.text}</Alert>}

        <div className="space-y-5">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Required Labels <span className="font-normal text-gray-400">(issue must have these)</span></label>
            <ChipInput chips={requiredLabels} onChange={setReqL} placeholder="Type label and press Enter…" colorClass="bg-green-100 text-green-700" />
            {requiredLabels.length > 1 && (
              <div className="flex items-center gap-4 mt-2">
                <span className="text-xs text-gray-500 font-semibold">Match mode:</span>
                {['any', 'all'].map((m) => (
                  <label key={m} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="lm" value={m} checked={labelMode === m} onChange={() => setLabelMode(m)} className="accent-blue-600" />
                    <span className="text-xs text-gray-700"><strong>{m.toUpperCase()}</strong> {m === 'any' ? '— at least one' : '— all must match'}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Excluded Labels <span className="font-normal text-gray-400">(skip issues with these)</span></label>
            <ChipInput chips={excludedLabels} onChange={setExcL} placeholder="Type label and press Enter…" colorClass="bg-red-100 text-red-700" />
          </div>

          <div className="flex gap-6 flex-wrap">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">State Filter</label>
              <select className="form-input w-44 cursor-pointer" value={stateFilter} onChange={(e) => setStateFil(e.target.value)}>
                <option value="all">All issues</option>
                <option value="opened">Open only</option>
                <option value="closed">Closed only</option>
              </select>
            </div>
            <div className="pt-6">
              <Toggle checked={syncUnassigned} onChange={setSyncU} label="Sync unassigned issues" />
            </div>
          </div>
        </div>

        <div className="mt-4">
          <button className="btn-primary" disabled={filterSaving} onClick={saveFilters}>
            {filterSaving ? <><Spinner /> Saving…</> : 'Save Filters'}
          </button>
        </div>
      </div>

      {/* ── 6. Smart Commits reference ─────────────────────────────────────── */}
      <div className="card">
        <p className="section-title">Smart Commits</p>
        <p className="text-sm text-gray-500 mb-4">Control Jira issues directly from your GitLab commit messages.</p>
        <div className="space-y-4">
          {[
            { title: 'Close a ticket',       examples: ['git commit -m "Closes PROJ-123 - fixed the bug"', 'git commit -m "Fixes PROJ-456"'] },
            { title: 'Post a comment',        examples: ['git commit -m "PROJ-123 #comment Fixed null pointer"'] },
            { title: 'Log time',              examples: ['git commit -m "PROJ-123 #time 2h 30m"'] },
            { title: 'Transition status',     examples: ['git commit -m "PROJ-123 #in-progress working on it"', 'git commit -m "PROJ-456 #done all tests pass"'] },
          ].map(({ title, examples }) => (
            <div key={title}>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">{title}</p>
              {examples.map((ex) => (
                <code key={ex} className="block bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs font-mono text-gray-800 mb-1 select-all">{ex}</code>
              ))}
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
