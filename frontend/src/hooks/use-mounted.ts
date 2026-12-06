import { useSyncExternalStore } from "react";

/** True after hydration: browser-only settings (theme, language) are unknown on the server. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}
