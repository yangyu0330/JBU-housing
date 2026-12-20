export const listingsKey = "jbu.imports.v1";
export const favoritesKey = "jbu.room-posts.favorites.v1";
export const alertsKey = "jbu.alerts.v1";

// Firefox also reports a synchronous exception from a Web Locks callback
// to the window, even when the request rejection is handled. Return a value
// to the lock manager and propagate the failure to the UI after release.
export async function withDeviceLock<T>(mutate: () => T): Promise<T> {
  if (!navigator.locks?.request) return mutate();
  const result = await navigator.locks.request(listingsKey, () => {
    try {
      return { ok: true, value: mutate() } as const;
    } catch (cause) {
      return { ok: false, cause } as const;
    }
  });
  if (!result.ok) throw result.cause;
  return result.value;
}

// Never clear unrelated keys on the same domain. Share the write lock with
// imports, including migrations from older versions of saved listings.
export async function clearDeviceData() {
  const erase = () => {
    const keys = [alertsKey, favoritesKey, listingsKey];
    let failed = false;
    for (const key of keys) {
      try {
        localStorage.removeItem(key);
      } catch {
        failed = true;
      }
    }
    if (failed || keys.some((key) => localStorage.getItem(key) !== null))
      throw Error("Storage unavailable");
  };
  await withDeviceLock(erase);
}
