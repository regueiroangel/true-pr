import type { DataSource } from './storage';

/**
 * Hevy's Developer Terms (§9) require deleting data when the connection ends. Users revoke access
 * inside Hevy, so the only signal is that no session can be obtained any more. A network or server
 * error says nothing about access, so data is kept then.
 */
export async function purgeIfRevoked(
  source: DataSource | undefined,
  getToken: () => Promise<string | null>,
  purge: () => Promise<void>,
): Promise<boolean> {
  if (source !== 'hevy') return false;
  try {
    if ((await getToken()) !== null) return false;
  } catch {
    return false;
  }
  await purge();
  return true;
}
