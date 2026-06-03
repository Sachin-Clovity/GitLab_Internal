import React, { useState } from 'react';
import useConfig from './hooks/useConfig';

import OverviewTab      from './components/tabs/OverviewTab';
import RepositoriesTab  from './components/tabs/RepositoriesTab';
import ActivityTab      from './components/tabs/ActivityTab';
import SettingsTab      from './components/tabs/SettingsTab';

const TABS = [
  { id: 'overview',      label: 'Overview' },
  { id: 'repositories',  label: 'Repositories' },
  { id: 'activity',      label: 'Activity' },
  { id: 'settings',      label: 'Settings' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const { config, stats, loading, reload } = useConfig();

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <svg width="28" height="28" viewBox="0 0 380 380" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M190 350.1L264.9 117.6H115.1L190 350.1Z" fill="#E24329"/>
              <path d="M190 350.1L115.1 117.6L29.3 117.6L190 350.1Z" fill="#FC6D26"/>
              <path d="M29.3 117.6L8.5 181.6C6.7 187.1 8.7 193.2 13.4 196.5L190 350.1L29.3 117.6Z" fill="#FCA326"/>
              <path d="M29.3 117.6H115.1L78.3 4C76.5 -1.5 68.8 -1.5 67 4L29.3 117.6Z" fill="#E24329"/>
              <path d="M190 350.1L264.9 117.6H350.7L190 350.1Z" fill="#FC6D26"/>
              <path d="M350.7 117.6L371.5 181.6C373.3 187.1 371.3 193.2 366.6 196.5L190 350.1L350.7 117.6Z" fill="#FCA326"/>
              <path d="M350.7 117.6H264.9L301.7 4C303.5 -1.5 311.2 -1.5 313 4L350.7 117.6Z" fill="#E24329"/>
            </svg>
            <div>
              <h1 className="text-base font-bold text-gray-900 leading-tight">GitLab ↔ Jira Connector</h1>
              <p className="text-xs text-gray-400 leading-tight">Bidirectional sync · AGC-compliant</p>
            </div>
          </div>
          <button onClick={reload} className="btn-subtle text-xs">↺ Refresh</button>
        </div>
      </header>

      {/* Tab navigation */}
      <div className="bg-white border-b border-gray-200 px-6">
        <div className="max-w-5xl mx-auto flex">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`nav-tab ${activeTab === tab.id ? 'nav-tab-active' : 'nav-tab-inactive'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <main className="max-w-5xl mx-auto px-6 py-6">

        {activeTab === 'overview' && (
          <OverviewTab
            config={config}
            stats={stats}
            loading={loading}
            onReload={reload}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'repositories' && (
          <RepositoriesTab onGoSettings={() => setActiveTab('settings')} />
        )}

        {activeTab === 'activity' && (
          <ActivityTab onGoRepositories={() => setActiveTab('repositories')} />
        )}

        {activeTab === 'settings' && (
          <SettingsTab config={config} onSaved={reload} />
        )}

      </main>

      <footer className="text-center text-xs text-gray-300 py-6">
        No external logging · Data within GitLab &amp; Forge/AGC boundary
      </footer>
    </div>
  );
}
