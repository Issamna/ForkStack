import { useEffect, useRef, type ReactNode } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface Props {
  /** id of the element inside the dialog that names it. */
  labelledBy: string;
  onClose: () => void;
  /** Classes for the dimmed backdrop; use them to align the panel. */
  overlayClassName?: string;
  /** Classes for the dialog panel itself. */
  panelClassName?: string;
  children: ReactNode;
}

/**
 * A dialog: labelled, modal, Tab stays inside it, Escape closes it, and focus
 * goes back to whatever opened it. Clicking the backdrop does not close it, so
 * a stray tap can't throw away a half-filled form.
 */
export default function Modal({
  labelledBy,
  onClose,
  overlayClassName = "items-center",
  panelClassName = "",
  children,
}: Props) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel.current)?.focus();
    return () => {
      if (opener && opener.isConnected) opener.focus();
    };
  }, []);

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      // Stop here so page-level shortcuts don't also act on this key.
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !panel.current) return;
    const items = Array.from(
      panel.current.querySelectorAll<HTMLElement>(FOCUSABLE),
    );
    if (!items.length) {
      e.preventDefault();
      return;
    }
    const firstEl = items[0];
    const lastEl = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === firstEl || active === panel.current)) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && active === lastEl) {
      e.preventDefault();
      firstEl.focus();
    } else if (!panel.current.contains(active)) {
      e.preventDefault();
      firstEl.focus();
    }
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-center bg-primary/30 p-4 ${overlayClassName}`}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`focus:outline-none ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}
