import {
  Component,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Ticket, ArrowLeft, ArrowRight, X } from "lucide-react";
import type { Page } from "./api";
export function Brand() {
  return (
    <span className="brand">
      <Ticket aria-hidden="true" />
      Boxseat<span className="brand-dot">.</span>
    </span>
  );
}
export class Boundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main>
        <h1>Page unavailable</h1>
        <a href="/">Return to Boxseat</a>
      </main>
    ) : (
      this.props.children
    );
  }
}
export function Feedback({
  error,
  retry,
}: {
  error: string;
  retry?: () => void;
}) {
  return (
    <div role="alert" className="error">
      {error}
      {retry && (
        <button className="secondary" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
export function Loading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={"Loading " + label} className="skeleton">
      <i />
      <i />
      <i />
    </div>
  );
}
export function Pager({
  meta,
  onPage,
}: {
  meta: Page<unknown>["meta"];
  onPage: (page: number) => void;
}) {
  if (meta.total <= meta.pageSize && meta.page === 1) return null;
  return (
    <nav aria-label="Pagination" className="pager">
      <button
        aria-label="Previous page"
        disabled={meta.page <= 1}
        onClick={() => onPage(meta.page - 1)}
      >
        <ArrowLeft />
      </button>
      <span>
        Page {meta.page} of{" "}
        {Math.max(meta.page, Math.ceil(meta.total / meta.pageSize))}
      </span>
      <button
        aria-label="Next page"
        disabled={meta.page * meta.pageSize >= meta.total}
        onClick={() => onPage(meta.page + 1)}
      >
        <ArrowRight />
      </button>
    </nav>
  );
}
export function Modal({
  title,
  close,
  busy = false,
  children,
}: {
  title: string;
  close: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const active = document.activeElement;
    const el = ref.current;
    if (!el) return;
    if (el.showModal) el.showModal();
    else el.setAttribute("open", "");
    return () => {
      el.close?.();
      if (active instanceof HTMLElement) active.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-modal="true"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="modal-head">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="icon"
          disabled={busy}
          aria-label="Close dialog"
          onClick={close}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function useNow(starts: string[]) {
  const [now, setNow] = useState(() => Date.now());
  const next = Math.min(
    ...starts.map((s) => Date.parse(s)).filter((t) => t > now),
  );
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(1, Math.min(next - Date.now(), 2147483647)),
    );
    return () => clearTimeout(timer);
  }, [next, now]);
  return Math.max(now, Date.now());
}
