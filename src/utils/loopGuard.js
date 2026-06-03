/**
 * Loop-prevention utilities.
 *
 * Two independent guards:
 *
 * 1. Idempotency guard  — if the source entity's updated_at <= our last-sync
 *    timestamp, we already processed this revision; skip it.
 *
 * 2. Write-lock guard — when WE write to side A, we record a "write timestamp"
 *    for that item on side A.  When side A subsequently fires an event back at
 *    us within WRITE_LOCK_WINDOW_MS, we know it was caused by our own write and
 *    skip it to prevent the ping-pong loop.
 */

const WRITE_LOCK_WINDOW_MS = 30_000; // 30 seconds

/**
 * Returns true if the incoming event should be skipped because
 * updated_at from the source is not newer than our last-sync timestamp.
 *
 * @param {string} updatedAt     - ISO 8601 timestamp from the source entity
 * @param {string|null} lastSync - ISO 8601 timestamp stored in Forge Storage
 */
export function isAlreadySynced(updatedAt, lastSync) {
  if (!lastSync || !updatedAt) return false;
  return new Date(updatedAt).getTime() <= new Date(lastSync).getTime();
}

/**
 * Returns true if the incoming event timestamp falls within the write-lock
 * window after the last time WE wrote to that entity's side.
 *
 * @param {string} eventTimestamp  - ISO 8601 timestamp of the incoming event
 * @param {string|null} lastWrite  - ISO 8601 timestamp of our last write to this side
 */
export function isOwnWriteEcho(eventTimestamp, lastWrite) {
  if (!lastWrite || !eventTimestamp) return false;
  const eventMs = new Date(eventTimestamp).getTime();
  const writeMs = new Date(lastWrite).getTime();
  return eventMs <= writeMs + WRITE_LOCK_WINDOW_MS;
}

/** Convenience: returns current time as an ISO string. */
export const now = () => new Date().toISOString();
