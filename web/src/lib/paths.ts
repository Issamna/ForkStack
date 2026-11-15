/**
 * Clerk URL helper.
 *
 * Clerk resolves every URL prop against the *origin*, not the router basename.
 * When the app is served from a sub-path (a plain `npm run build` uses
 * '/ForkStack/'), a bare '/recipes' sends the user to the origin's /recipes --
 * off the app, a 404. On CloudFront the base is '/' and this is a no-op, but
 * every Clerk `*Url` / `path` prop must still go through it.
 *
 * react-router's own `to=` props are basename-relative and must NOT use it.
 */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export function appUrl(path: string): string {
  return `${BASE}${path.startsWith("/") ? path : `/${path}`}`;
}
