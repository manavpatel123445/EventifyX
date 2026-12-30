import { useSyncExternalStore } from "react";

/** A small value that stays in this browser, and that all parts of the page can read. */
export function keep<T>(key: string, empty: T) {
  let now = empty;
  try {
    now = JSON.parse(localStorage.getItem(key) ?? "null") ?? empty;
  } catch {
    /* A broken or blocked store is the same as an empty one. */
  }
  const ears = new Set<() => void>();
  const hear = (f: () => void) => (ears.add(f), () => void ears.delete(f));
  return {
    get: () => now,
    set(v: T) {
      now = v;
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* It still works until the page is closed. */
      }
      ears.forEach((f) => f());
    },
    use: () => useSyncExternalStore(hear, () => now),
  };
}

/** The city that the visitor chose. Empty means all cities. */
export const city = keep("city", "");
