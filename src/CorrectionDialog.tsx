import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import type { Command } from "./domain";
export type Correction = {
  type: "cancel" | "reversePayment" | "reverseSupplierPayment";
  id: string;
};
export function CorrectionDialog({
  correction,
  busy,
  close,
  save,
}: {
  correction: Correction;
  busy: boolean;
  close: () => void;
  save: (command: Command) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason"));
    try {
      await save(
        correction.type === "cancel"
          ? { type: "cancel", saleId: correction.id, reason }
          : { type: correction.type, paymentId: correction.id, reason },
      );
      close();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo guardar la corrección.",
      );
    }
  }
  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="modal-heading">
        <h2 id={titleId}>
          {correction.type === "cancel" ? "Cancelar pedido" : "Revertir pago"}
        </h2>
        <button
          className="icon-button"
          aria-label="Cerrar corrección"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      <form onSubmit={submit}>
        <p className="form-hint">
          {correction.type === "cancel"
            ? "Se conservará el historial y se restituirán las unidades descontadas de casa. Si hubo pagos, reviértelos primero y gestiona su devolución."
            : "Se conservará el pago en el historial y se recalcularán los saldos. Esta acción no devuelve dinero."}
        </p>
        <label className="field">
          <span>Motivo</span>
          <textarea name="reason" required minLength={1} maxLength={160} />
        </label>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            className="button secondary"
            type="button"
            disabled={busy}
            onClick={close}
          >
            Volver
          </button>
          <button className="button" type="submit" disabled={busy}>
            Confirmar
          </button>
        </div>
      </form>
    </dialog>
  );
}
