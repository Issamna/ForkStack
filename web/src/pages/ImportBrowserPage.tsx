import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import BookmarkletLink from "../components/BookmarkletLink";
import { api, ApiError } from "../lib/api";
import {
  MAX_HTML_CHARS,
  READY_MESSAGE,
  readPageMessage,
} from "../lib/browserImport";

/**
 * Where the import bookmarklet lands. It opens this page from a recipe page,
 * waits for this page to say it is ready, then sends the recipe page's URL and
 * HTML. The HTML is parsed by the backend (no server fetch, so a site that
 * blocks the server still works) and the draft is handed to the new-recipe form.
 */
export default function ImportBrowserPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"waiting" | "working" | "failed">(
    "waiting",
  );
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      // Only the window that opened this one, and only the page message.
      if (!window.opener || e.source !== window.opener) return;
      const page = readPageMessage(e.data);
      if (!page || handled.current) return;
      handled.current = true;

      if (page.html.length > MAX_HTML_CHARS) {
        setStatus("failed");
        setError("That page is too large to import this way.");
        return;
      }
      setStatus("working");
      api.recipes
        .parseHtml(page.url, page.html)
        .then((draft) =>
          navigate("/recipes/new", {
            replace: true,
            state: { importedDraft: { draft, url: page.url } },
          }),
        )
        .catch((err: unknown) => {
          setStatus("failed");
          setError(
            (err instanceof ApiError && err.message) ||
              "Couldn't read a recipe from that page.",
          );
        });
    }

    window.addEventListener("message", onMessage);
    // Say we are ready. This carries no data, so any target origin is safe.
    window.opener?.postMessage({ type: READY_MESSAGE }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, [navigate]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <section className="card-surface p-4 sm:p-[18px]">
        <h1 className="font-serif text-[21px] font-semibold text-primary">
          Import from your browser
        </h1>

        {status === "waiting" && window.opener && (
          <p role="status" className="meta mt-2">
            Waiting for the recipe page to send its contents…
          </p>
        )}
        {status === "waiting" && !window.opener && (
          <div className="mt-2 space-y-3">
            <p className="text-[13px] text-textgray">
              This page receives a recipe from the page you clicked the
              bookmark on. Open it from the bookmark instead of by its address.
            </p>
            <BookmarkletLink />
          </div>
        )}
        {status === "working" && (
          <p role="status" className="meta mt-2">
            Reading the recipe…
          </p>
        )}
        {status === "failed" && (
          <div className="mt-2 space-y-3">
            <p role="alert" className="text-[13px] font-semibold text-danger">
              {error}
            </p>
            <p className="text-[13px] text-textgray">
              You can still paste the recipe’s text into the import box.
            </p>
            <Link to="/recipes/new?import=1" className="pill-outline">
              Go to the import box
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
