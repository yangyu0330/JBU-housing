export const listingsKey = "jbu.imports.v1";
export const favoritesKey = "jbu.room-posts.favorites.v1";
export const alertsKey = "jbu.alerts.v1";

// Never clear unrelated keys on the same domain. Share the write lock with
// imports, including migrations from older versions of saved listings.
export async function clearDeviceData() {
  const erase = () => {
    const keys = [alertsKey, favoritesKey, listingsKey];
    for (const key of keys) localStorage.removeItem(key);
    if (keys.some((key) => localStorage.getItem(key) !== null)) throw Error("Storage unavailable");
  };
  if (navigator.locks?.request) await navigator.locks.request(listingsKey, erase);
  else erase();
}
