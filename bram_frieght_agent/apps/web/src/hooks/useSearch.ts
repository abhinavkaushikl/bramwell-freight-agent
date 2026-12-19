import { useSyncExternalStore } from "react";

// Global search query shared by the top bar and the Command Centre list. In memory only.
let query = "";
const subs = new Set<() => void>();
export function setSearch(q: string) { query = q; subs.forEach((f) => f()); }
export function useSearch(): [string, (q: string) => void] {
  const q = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => query);
  return [q, setSearch];
}
