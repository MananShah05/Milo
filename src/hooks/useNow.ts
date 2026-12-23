// One shared clock for every availability strip, so all screens refresh together.
import { useSyncExternalStore } from "react";

const STEP_MS = 5000;
let current = 0;
let timer: number | null = null;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  if (timer === null) {
    current = Date.now();
    timer = window.setInterval(() => {
      current = Date.now();
      listeners.forEach((l) => l());
    }, STEP_MS);
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}
/** Current time, refreshed every few seconds; 0 until the browser has started the clock. */
export const useNow = () => useSyncExternalStore(subscribe, () => current, () => 0);
