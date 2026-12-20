import { useSyncExternalStore } from "react";

const noUpdates = () => () => {};
export function useInteractive() {
  return useSyncExternalStore(
    noUpdates,
    () => true,
    () => false,
  );
}
