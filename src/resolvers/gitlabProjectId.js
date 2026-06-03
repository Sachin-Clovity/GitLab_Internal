import { getGitlabProjectId, setGitlabProjectId, deleteGitlabProjectId } from '../utils/storage.js';

export async function saveGitlabProjectIdHandler({ payload }) {
  const id = (payload?.projectId || '').trim();
  if (!id) {
    await deleteGitlabProjectId();
    return { success: true, cleared: true };
  }
  await setGitlabProjectId(id);
  return { success: true };
}

export async function clearGitlabProjectIdHandler() {
  await deleteGitlabProjectId();
  return { success: true };
}
