import { useEffect } from "react";
import { usePersistentState } from "./usePersistentState.ts";

export type Theme = "dark" | "light";
const systemTheme = (): Theme => (window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark");

export function useTheme() {
  const [theme, setTheme] = usePersistentState<Theme>("bf.theme", systemTheme());
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return { theme, toggle: () => setTheme(theme === "dark" ? "light" : "dark") };
}
