import { getGitlabBaseUrl, setGitlabBaseUrl, deleteGitlabBaseUrl } from '../utils/storage.js';

export async function saveGitlabUrlHandler({ payload }) {
  const url = (payload?.url || '').trim().replace(/\/$/, '');
  if (!url) {
    await deleteGitlabBaseUrl();
    return { success: true, cleared: true };
  }
  try {
    const u = new URL(url);
    if (!['http:', 'https:'].includes(u.protocol)) {
      return { success: false, error: 'URL must use http:// or https://' };
    }
  } catch {
    return { success: false, error: 'Invalid URL format. Example: https://gitlab.example.com' };
  }
  await setGitlabBaseUrl(url);
  return { success: true };
}

export async function clearGitlabUrlHandler() {
  await deleteGitlabBaseUrl();
  return { success: true };
}
