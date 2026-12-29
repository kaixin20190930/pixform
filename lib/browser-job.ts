export const IMAGE_JOB_KEY = "pixform:image-to-image:request";
export type SavedImageJob = { id: string; token?: string; style: string; userId: string | null };
type TaskStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export function readImageJob(storage: TaskStorage, userId: string | null): SavedImageJob | null {
  try {
    const value = JSON.parse(storage.getItem(IMAGE_JOB_KEY) || "null");
    if (!value) return null;
    if (typeof value.id !== "string" || !/^[a-f0-9-]{36}$/.test(value.id) || typeof value.style !== "string" || value.userId !== userId ||
        value.token !== undefined && typeof value.token !== "string") {
      storage.removeItem(IMAGE_JOB_KEY); return null;
    }
    return value;
  } catch { forgetImageJob(storage);return null; }
}

export function saveImageJob(storage: TaskStorage, job: SavedImageJob) {
  try { storage.setItem(IMAGE_JOB_KEY, JSON.stringify(job)); return true; } catch { return false; }
}

export function forgetImageJob(storage: TaskStorage) {
  try { storage.removeItem(IMAGE_JOB_KEY); } catch { /* Storage may be disabled. */ }
}

export function clearPixformTasks(storage: TaskStorage) {
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key?.startsWith("pixform:")) storage.removeItem(key);
    }
  } catch { /* Signing out must still work when storage is disabled. */ }
}
