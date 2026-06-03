import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@forge/bridge';

export default function useConfig() {
  const [config, setConfig]   = useState({ projectKey: '', issueType: 'Task', lastPoll: null, gitlabUser: null, gitlab: null });
  const [stats, setStats]     = useState({ status: 'loading', lastPoll: null });
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, st, connStatus] = await Promise.all([
        invoke('getConfig'),
        invoke('getSyncStats'),
        invoke('getConnectionStatus'),
      ]);
      // Merge connection status's gitlab field into config so OverviewTab
      // can access config.gitlab (with status, authMethod, user, baseUrl).
      setConfig({ ...cfg, gitlab: connStatus?.gitlab ?? null });
      setStats(st);
    } catch (e) {
      setError(String(e));
      setStats({ status: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return { config, stats, loading, error, reload: load };
}
