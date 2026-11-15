import { appUrl } from "./paths";

/**
 * Importing a page that blocks the server's fetch: a bookmarklet runs on the
 * recipe page, opens ForkStack's /import/browser page, and sends it the page's
 * HTML. The two windows talk with postMessage.
 *
 * The page's HTML goes only to ForkStack: the bookmarklet sends it with
 * targetOrigin set to this app's origin, and the import page accepts a message
 * only from the window that opened it.
 */

export const READY_MESSAGE = "forkstack-ready";
export const PAGE_MESSAGE = "forkstack-page";

/** The backend refuses more than this many characters of HTML. */
export const MAX_HTML_CHARS = 3_000_000;

/** The `javascript:` URL to drag to the bookmarks bar. */
export function bookmarkletHref(): string {
  const origin = window.location.origin;
  const importUrl = `${origin}${appUrl("/import/browser")}`;
  const code =
    `(function(){` +
    `var o=${JSON.stringify(origin)};` +
    `var w=window.open(${JSON.stringify(importUrl)});` +
    `if(!w)return;` +
    `function h(e){` +
    `if(e.source!==w||e.origin!==o||!e.data||e.data.type!==${JSON.stringify(READY_MESSAGE)})return;` +
    `window.removeEventListener("message",h);` +
    `w.postMessage({type:${JSON.stringify(PAGE_MESSAGE)},url:location.href,html:document.documentElement.outerHTML},o)}` +
    `window.addEventListener("message",h)})()`;
  return `javascript:${encodeURI(code)}`;
}

/** What the import page accepts from the recipe page's window. */
export function readPageMessage(
  data: unknown,
): { url: string; html: string } | null {
  if (!data || typeof data !== "object") return null;
  const m = data as Record<string, unknown>;
  if (m.type !== PAGE_MESSAGE) return null;
  if (typeof m.url !== "string" || typeof m.html !== "string") return null;
  return { url: m.url, html: m.html };
}

/**
 * The page link from a share. Android often puts the URL inside `text`
 * ("Great pasta https://example.com/pasta") and leaves `url` empty.
 */
export function sharedUrl(params: URLSearchParams): string {
  const asUrl = (s: string | null) => {
    const m = s?.match(/https?:\/\/[^\s<>"']+/i);
    // A sentence ending in the link often ends in a full stop or bracket.
    return m ? m[0].replace(/[.,;:!?)\]]+$/, "") : "";
  };
  return (
    asUrl(params.get("url")) ||
    asUrl(params.get("text")) ||
    asUrl(params.get("title"))
  );
}
