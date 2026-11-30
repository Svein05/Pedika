import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
export type PlanillaHandle = {
  reviewSave: (after?: () => void) => void;
  discard: () => boolean;
};
export function SheetDialog({
  title,
  close,
  children,
  busy = false,
  panel = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
  panel?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    label = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={`modal wide sheet-dialog ${panel ? "sheet-panel" : ""}`}
      aria-labelledby={label}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="modal-heading">
        <h2 id={label}>{title}</h2>
        <button
          className="icon-button"
          aria-label="Cerrar"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
