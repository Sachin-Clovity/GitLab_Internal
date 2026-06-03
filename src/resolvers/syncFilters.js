import { getSyncFilters, setSyncFilters } from '../utils/storage.js';

export async function getSyncFiltersHandler() {
  const filters = await getSyncFilters();
  return { filters: filters || null };
}

export async function saveSyncFiltersHandler({ payload }) {
  const { requiredLabels, excludedLabels, labelMatchMode, stateFilter, syncUnassigned } = payload || {};
  await setSyncFilters({
    requiredLabels: Array.isArray(requiredLabels) ? requiredLabels.map(String) : [],
    excludedLabels: Array.isArray(excludedLabels) ? excludedLabels.map(String) : [],
    labelMatchMode: ['any', 'all'].includes(labelMatchMode) ? labelMatchMode : 'any',
    stateFilter:    ['all', 'opened', 'closed'].includes(stateFilter) ? stateFilter : 'all',
    syncUnassigned: syncUnassigned !== false,
  });
  return { success: true };
}
