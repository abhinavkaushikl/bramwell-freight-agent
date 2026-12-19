import { useEffect, useState } from "react";

export type Page = "command" | "mail" | "studio" | "approvals" | "analytics" | "activity" | "monitor";
export interface Route { page: Page; id: string | null }
const PAGES: Page[] = ["command", "mail", "studio", "approvals", "analytics", "activity", "monitor"];

function parse(): Route {
  const [, page, ...rest] = window.location.hash.split("/");
  return { page: PAGES.includes(page as Page) ? (page as Page) : "command", id: rest.length ? decodeURIComponent(rest.join("/")) : null };
}
/** Tiny hash router: deep-linkable, back/forward work, no dependency. */
export function useRoute() {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
export const go = (page: Page, id?: string | null) => { window.location.hash = `/${page}${id ? `/${encodeURIComponent(id)}` : ""}`; };
