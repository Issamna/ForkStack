interface Props {
  count: number;
  retrying: boolean;
  onRetry: () => void;
}

/** Shown while changes made on screen have not reached the server. */
export default function UnsavedBanner({ count, retrying, onRetry }: Props) {
  if (count === 0) return null;
  return (
    <div
      role="alert"
      className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-tile border border-danger-line bg-danger-bg px-3 py-2"
    >
      <span className="text-[13px] font-semibold text-danger">
        {count} {count === 1 ? "change is" : "changes are"} not saved yet
      </span>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="pill-outline"
      >
        {retrying ? "Retrying…" : "Retry now"}
      </button>
    </div>
  );
}
