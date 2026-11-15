import { Link } from "react-router-dom";
import { ApiError } from "../lib/api";

interface Props {
  /** Shown for any failure, e.g. "We couldn't load your recipes." */
  message: string;
  onRetry: () => void;
  /** Shown instead, with no retry, when the server says the item does not exist. */
  notFound?: { message: string; to: string; linkText: string };
  error?: Error | null;
  /** Cook mode sits on the dark panel. */
  dark?: boolean;
}

/** A failed load: what failed, and a way to try again. */
export default function LoadError({
  message,
  onRetry,
  notFound,
  error,
  dark = false,
}: Props) {
  const missing = notFound && error instanceof ApiError && error.status === 404;
  const text = dark ? "text-paper" : "text-primary";

  return (
    <div role="alert" className="text-center">
      <p className={`font-serif text-[17px] font-semibold ${text}`}>
        {missing ? notFound.message : message}
      </p>
      {missing ? (
        <Link
          to={notFound.to}
          className={`mt-4 ${dark ? "pill-accent" : "pill-outline"}`}
        >
          {notFound.linkText}
        </Link>
      ) : (
        <button
          type="button"
          onClick={onRetry}
          className={`mt-4 ${dark ? "pill-accent" : "pill-outline"}`}
        >
          Try again
        </button>
      )}
    </div>
  );
}
