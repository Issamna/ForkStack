import { formatSavedAt } from "../lib/offlineCopy";

interface Props {
  /** "list" or "recipe": what is being shown. */
  what: string;
  savedAt: number;
  /** Said after the time, e.g. that ticks are kept. */
  children?: string;
  onRetry: () => void;
  retrying?: boolean;
}

/** Shown above a stored copy of something that could not be loaded. */
export default function OfflineNotice({
  what,
  savedAt,
  children,
  onRetry,
  retrying = false,
}: Props) {
  return (
    <div
      role="status"
      className="note-plan mt-3 flex flex-wrap items-center justify-between gap-2"
    >
      <span>
        You're offline. This is the {what} as of {formatSavedAt(savedAt)}.
        {children ? ` ${children}` : ""}
      </span>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="pill-outline px-3 py-1.5"
      >
        {retrying ? "Trying…" : "Try again"}
      </button>
    </div>
  );
}
