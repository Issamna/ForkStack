import { useState } from "react";

interface Props {
  count: number;
  retrying: boolean;
  onRetry: () => void;
  /** The week was changed in another tab or device and the save was refused. */
  conflict?: boolean;
  /** Reads the week again from the server. Rejects if that fails. */
  onReload?: () => Promise<void>;
}

const box =
  "mt-3 flex flex-wrap items-center justify-between gap-2 rounded-tile border border-danger-line bg-danger-bg px-3 py-2";

/** Shown while changes made on screen have not reached the server. */
export default function UnsavedBanner({
  count,
  retrying,
  onRetry,
  conflict = false,
  onReload,
}: Props) {
  const [reloading, setReloading] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);

  async function reload() {
    if (!onReload) return;
    setReloading(true);
    setReloadFailed(false);
    try {
      await onReload();
    } catch {
      setReloadFailed(true);
    } finally {
      setReloading(false);
    }
  }

  if (conflict && onReload) {
    return (
      <div role="alert" className={box}>
        <span className="text-[13px] font-semibold text-danger">
          This week was changed in another tab or device. Your last changes here
          were not saved.
          {reloadFailed &&
            " We couldn't reload it. Check your connection and try again."}
        </span>
        <button
          type="button"
          onClick={() => void reload()}
          disabled={reloading}
          className="pill-outline"
        >
          {reloading ? "Reloading…" : "Reload"}
        </button>
      </div>
    );
  }

  if (count === 0) return null;
  return (
    <div role="alert" className={box}>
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
