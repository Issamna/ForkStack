import { useEffect, useRef } from "react";
import { bookmarkletHref } from "../lib/browserImport";

/**
 * The import bookmarklet as a link to drag to the bookmarks bar.
 *
 * React refuses to render a `javascript:` href, so it is set on the element
 * directly. Clicking it here does nothing useful; it is meant to be dragged.
 */
export default function BookmarkletLink({ dark = false }: { dark?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    ref.current?.setAttribute("href", bookmarkletHref());
  }, []);

  return (
    <div>
      <p className={`text-[12px] ${dark ? "text-paper" : "text-textgray"}`}>
        Drag this to your bookmarks bar. On a recipe page that won’t import,
        click it.
      </p>
      <a
        ref={ref}
        draggable
        onClick={(e) => e.preventDefault()}
        className={`mt-2 ${dark ? "pill-accent" : "pill-outline"}`}
      >
        Import to ForkStack
      </a>
    </div>
  );
}
