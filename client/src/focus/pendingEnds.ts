/* Ending a session must never lose the plant. The id is written down before the request is sent and removed only when
   the server answers, so a closed tab or a missing network just means the "end" is sent later (it is idempotent).
   If this browser never comes back, the server closes the idle session itself (services/sessions.py). */
import { api, ApiError } from "../api";
import { KEYS, storage } from "../lib/storage";

const read = (): string[] => {
  try {
    const v = JSON.parse(storage.get(KEYS.pendingEnds) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const write = (ids: string[]) => (ids.length ? storage.set(KEYS.pendingEnds, JSON.stringify(ids)) : storage.remove(KEYS.pendingEnds));
const forget = (id: string) => write(read().filter((x) => x !== id));

/** Worth trying again later: no network, server trouble, login expired. (404 = not this user's / deleted: give up.) */
export const isRetryable = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500);

export async function endSession<T>(id: string, keepalive = false): Promise<T> {
  write([...new Set([...read(), id])]);
  try {
    const res = await api<T>(`/api/sessions/${id}/end`, { method: "POST", keepalive });
    forget(id);
    return res;
  } catch (e) {
    if (!isRetryable(e)) forget(id);
    throw e;
  }
}

export async function flushPendingEnds() {
  for (const id of read()) await endSession(id).catch(() => {});
}
