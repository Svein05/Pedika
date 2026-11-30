import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronDown, Plus, Search, X } from "lucide-react";
import { ApiError, load, mutateBatch, type Snapshot } from "./api";
import {
  balance,
  clp,
  invoiceBalance,
  today,
  type Command,
  type Sale,
  type State,
} from "./domain";
import { changedRecords } from "./batch";
import {
  blankRow,
  columns,
  compileDrafts,
  displayValue,
  editable,
  encodeTsv,
  parseTsv,
  parsePastedValue,
  rowsFor,
  SheetError,
  sheetNames,
  type Column,
  type Draft,
  type Operation,
  type Row,
  type Sheet,
} from "./sheet-model";
import { Select } from "./ui";
import type { Target } from "./sheet-model";
import "./planilla.css";
import { SheetDialog, type PlanillaHandle } from "./sheet-dialog";

type Props = {
  snapshot: Snapshot;
  demo: boolean;
  onSnapshot: (next: Snapshot) => void;
  onDirtyChange: (dirty: boolean) => void;
};
type Attempt = ReturnType<typeof compileDrafts> & {
  mutationId: string;
  revision: number;
};
const sheets: Sheet[] = ["clients", "sales", "products", "campaigns"];

export default forwardRef<PlanillaHandle, Props>(function Planilla(
  { snapshot, demo, onSnapshot, onDirtyChange },
  ref,
) {
  const s = snapshot.state;
  const [sheet, setSheet] = useState<Sheet>("clients");
  const [drafts, setDrafts] = useState<Draft[]>([]),
    [operations, setOperations] = useState<Operation[]>([]);
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [sorting, setSorting] = useState<SortingState>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState<[number, number]>([0, 0]),
    [anchor, setAnchor] = useState<[number, number] | null>(null);
  const [editing, setEditing] = useState<string | null>(null),
    [detail, setDetail] = useState<string | null>(null);
  const [error, setError] = useState<SheetError | null>(null),
    [notice, setNotice] = useState("");
  const [review, setReview] = useState<Attempt | null>(null),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const [conflict, setConflict] = useState(false),
    [collisions, setCollisions] = useState<
      { target: Target; current: string; proposed: string }[]
    >([]);
  const [reasonAction, setReasonAction] = useState<
    "cancel" | "reversePayment" | "reverseSupplierPayment" | null
  >(null);
  const [discardDialog, setDiscardDialog] = useState(false);
  const afterSave = useRef<(() => void) | undefined>(undefined);
  const scroller = useRef<HTMLDivElement>(null),
    grid = useRef<HTMLTableElement>(null);
  const dirty = !!(drafts.length || operations.length),
    locked = busy || uncertain;
  useEffect(() => {
    setSelected(new Set());
    setAnchor(null);
    setCursor([0, 0]);
  }, [query, filter]);
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const projected = (area: Sheet): Row[] => {
    const existing = rowsFor(s, area);
    const local = drafts.filter((d) => d.sheet === area);
    return [
      ...existing.map((row) => ({
        ...row,
        values: { ...row.values, ...local.find((d) => d.id === row.id)?.patch },
      })),
      ...local
        .filter((d) => d.fresh)
        .map((d) => ({ id: d.id, values: { ...blankRow(area), ...d.patch } })),
    ];
  };
  const relations: State = {
    ...s,
    clients: projected("clients").map((r) => ({
      id: r.id,
      name: r.values.name,
      phone: r.values.phone,
      notes: r.values.notes,
    })),
    campaigns: projected("campaigns").map((r) => ({
      id: r.id,
      name: r.values.name,
      brand: r.values.brand,
      due: r.values.due,
      archivedAt: s.campaigns.find((c) => c.id === r.id)?.archivedAt,
    })),
    products: projected("products").map((r) => ({
      id: r.id,
      name: r.values.name,
      brand: r.values.brand,
      variant: r.values.variant,
      price: Number(r.values.price),
      cost: Number(r.values.cost),
      stock: Number(r.values.stock),
    })),
  };
  const data = projected(sheet)
    .filter((row) => {
      const searchText = columns[sheet]
        .map((c) => displayValue(relations, c, row.values[c.key] || ""))
        .join(" ")
        .toLocaleLowerCase();
      return (
        searchText.includes(query.toLocaleLowerCase()) &&
        (!filter ||
          row.values.delivery === filter ||
          row.values.paymentState === filter ||
          row.values.archive === filter ||
          row.values.campaignId === filter)
      );
    })
    .sort((a, b) =>
      sheet === "sales"
        ? displayValue(
            relations,
            columns.sales[0],
            a.values.clientId,
          ).localeCompare(
            displayValue(relations, columns.sales[0], b.values.clientId),
            "es",
          )
        : 0,
    );
  const defs = useMemo<ColumnDef<Row>[]>(
    () =>
      columns[sheet].map((column) => ({
        id: column.key,
        accessorFn: (row) =>
          displayValue(relations, column, row.values[column.key] || ""),
        sortingFn:
          column.kind === "number" ||
          ["total", "paid", "balance", "orders", "amount"].includes(column.key)
            ? (a, b) =>
                Number(
                  (a.original.values[column.key] || "").replace(/[^\d-]/g, ""),
                ) -
                Number(
                  (b.original.values[column.key] || "").replace(/[^\d-]/g, ""),
                )
            : "alphanumeric",
        header: column.label,
        size:
          column.kind === "number"
            ? 140
            : column.key === "products" || column.key === "notes"
              ? 260
              : 180,
      })),
    [sheet, s, drafts],
  );
  const table = useReactTable({
    data,
    columns: defs,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    onSortingChange: setSorting,
    state: { sorting },
  });
  const rows = table.getRowModel().rows;
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 48,
    initialRect: { width: 1000, height: 500 },
    overscan: 8,
    enabled: rows.length > 100,
  });
  const virtualRows =
    rows.length > 100
      ? virtual.getVirtualItems()
      : rows.map((_, index) => ({
          index,
          start: index * 48,
          end: (index + 1) * 48,
          size: 48,
        }));
  const width = table.getTotalSize() + 120;
  function changeSheet(next: Sheet) {
    setSheet(next);
    setSelected(new Set());
    setSorting([]);
    setFilter("");
    setQuery("");
    setDetail(null);
    setEditing(null);
    setAnchor(null);
    setCursor([0, 0]);
  }
  function patchMany(
    changes: {
      sheet: Sheet;
      id: string;
      patch: Record<string, string>;
      fresh?: boolean;
    }[],
  ) {
    setDrafts((previous) => {
      const next = [...previous];
      for (const change of changes) {
        const i = next.findIndex(
          (d) => d.sheet === change.sheet && d.id === change.id,
        );
        const old = i >= 0 ? next[i] : undefined;
        const merged = { ...old?.patch, ...change.patch };
        const original = rowsFor(s, change.sheet).find(
          (r) => r.id === change.id,
        );
        if (!change.fresh && !old?.fresh)
          for (const key of Object.keys(merged))
            if (merged[key] === (original?.values[key] ?? ""))
              delete merged[key];
        if (!Object.keys(merged).length && !old?.fresh && !change.fresh) {
          if (i >= 0) next.splice(i, 1);
          continue;
        }
        const entry = {
          sheet: change.sheet,
          id: change.id,
          patch: merged,
          token: old?.token || crypto.randomUUID(),
          fresh: change.fresh || old?.fresh,
        };
        if (i >= 0) next[i] = entry;
        else next.push(entry);
      }
      return next;
    });
    setError(null);
    setNotice("");
  }
  const patch = (id: string, values: Record<string, string>) => {
    if (sheet === "sales" && "campaignId" in values && !("lines" in values)) {
      const row = projected(sheet).find((r) => r.id === id);
      const lines = JSON.parse(row?.values.lines || "[]") as Sale["lines"];
      values = {
        ...values,
        lines: JSON.stringify(
          lines.map((line) =>
            line.source === "campaign"
              ? {
                  ...line,
                  source: values.campaignId ? "campaign" : "stock",
                  campaignId: values.campaignId || "",
                }
              : line,
          ),
        ),
      };
    }
    patchMany([{ sheet, id, patch: values }]);
  };
  function addRow() {
    const id = crypto.randomUUID();
    patchMany([{ sheet, id, patch: blankRow(sheet), fresh: true }]);
    setDetail(id);
  }
  function discard() {
    if (locked) return false;
    setDrafts([]);
    setOperations([]);
    setError(null);
    setReview(null);
    setUncertain(false);
    setConflict(false);
    setCollisions([]);
    setDetail(null);
    setNotice("Cambios descartados.");
    return true;
  }
  function reviewSave(after?: () => void) {
    if (locked) {
      setError(
        new SheetError("Confirma primero el resultado del guardado pendiente."),
      );
      return;
    }
    if (locked) return;
    if (conflict || collisions.length) {
      setError(
        new SheetError("Revisa primero los cambios de la otra ventana."),
      );
      return;
    }
    try {
      const compiled = compileDrafts(s, drafts, operations);
      const attempt = {
        ...compiled,
        mutationId: crypto.randomUUID(),
        revision: snapshot.revision,
      };
      if (
        new TextEncoder().encode(
          JSON.stringify({
            mutationId: attempt.mutationId,
            revision: attempt.revision,
            commands: attempt.commands,
          }),
        ).length > 65536
      )
        throw new SheetError(
          "El guardado supera el tamaño permitido. Guarda menos filas.",
        );
      setError(null);
      afterSave.current = after;
      setReview(attempt);
    } catch (e) {
      const problem = e instanceof SheetError ? e : new SheetError(String(e));
      setError(problem);
      if (problem.target) {
        setSheet(problem.target.sheet);
        setDetail(problem.target.id);
      }
    }
  }
  useImperativeHandle(ref, () => ({ reviewSave, discard }));
  async function persist() {
    if (!review) return;
    setBusy(true);
    setError(null);
    try {
      const next = await mutateBatch(
        demo,
        { state: s, revision: review.revision },
        review.commands,
        review.mutationId,
      );
      onSnapshot(next);
      setDrafts([]);
      setOperations([]);
      setReview(null);
      setUncertain(false);
      setDetail(null);
      setNotice("Cambios guardados.");
      const after = afterSave.current;
      afterSave.current = undefined;
      after?.();
    } catch (e) {
      const unknown = !(e instanceof ApiError) || e.status >= 500;
      setUncertain(unknown);
      const target =
        e instanceof ApiError && e.operationIndex !== undefined
          ? review.targets[e.operationIndex]
          : undefined;
      setError(
        new SheetError(
          unknown
            ? "No se pudo confirmar el guardado. Reintenta sin cambiar el lote para evitar duplicados."
            : e.message,
          target,
        ),
      );
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true);
        setReview(null);
      } else if (!unknown) {
        setReview(null);
        if (target) {
          setSheet(target.sheet);
          setDetail(target.id);
        }
      }
    } finally {
      setBusy(false);
    }
  }
  async function reloadConflict() {
    setBusy(true);
    try {
      const latest = await load(demo),
        found: typeof collisions = [];
      for (const draft of drafts.filter((d) => !d.fresh)) {
        const before =
          rowsFor(s, draft.sheet).find((r) => r.id === draft.id)?.values || {};
        const current =
          rowsFor(latest.state, draft.sheet).find((r) => r.id === draft.id)
            ?.values || {};
        for (const [field, proposed] of Object.entries(draft.patch))
          if (current[field] !== before[field] && current[field] !== proposed)
            found.push({
              target: { sheet: draft.sheet, id: draft.id, field },
              current: current[field] || "",
              proposed,
            });
      }
      onSnapshot(latest);
      setCollisions(found);
      setConflict(false);
      setError(null);
      setNotice(
        found.length
          ? "Elige qué conservar en las celdas en conflicto."
          : "Datos actualizados. Revisa y vuelve a guardar.",
      );
    } catch (e) {
      setError(
        new SheetError(e instanceof Error ? e.message : "No se pudo recargar."),
      );
    } finally {
      setBusy(false);
    }
  }
  function queue(command: Command, id: string, label: string) {
    setOperations((old) => [
      ...old.filter(
        (op) => !(op.target.id === id && op.command.type === command.type),
      ),
      { command, target: { sheet, id }, label },
    ]);
    setError(null);
  }
  function selectedIds() {
    return selected.size ? [...selected] : detail ? [detail] : [];
  }
  function markPaid(ids = selectedIds()) {
    try {
      const preview = dirty ? compileDrafts(s, drafts, operations).next : s;
      patchMany(
        ids.flatMap((id) => {
          const sale = preview.sales.find((v) => v.id === id),
            invoice = preview.invoices.find((v) => v.id === id);
          const amount =
            sheet === "sales" && sale
              ? balance(preview, sale)
              : sheet === "invoices" && invoice
                ? invoiceBalance(preview, invoice)
                : 0;
          return amount > 0
            ? [
                {
                  sheet,
                  id,
                  patch: {
                    charge: String(
                      amount +
                        Number(
                          drafts.find((d) => d.sheet === sheet && d.id === id)
                            ?.patch.charge || 0,
                        ),
                    ),
                    paymentDate: today(),
                  },
                },
              ]
            : [];
        }),
      );
    } catch (e) {
      setError(e instanceof SheetError ? e : new SheetError(String(e)));
    }
  }
  function focusCell(ri: number, ci: number) {
    const r = Math.max(0, Math.min(rows.length - 1, ri)),
      c = Math.max(0, Math.min(columns[sheet].length - 1, ci));
    setCursor([r, c]);
    if (rows.length > 100) virtual.scrollToIndex(r);
    requestAnimationFrame(() =>
      grid.current
        ?.querySelector<HTMLElement>(`[data-ri="${r}"][data-ci="${c}"]`)
        ?.focus(),
    );
  }
  function keydown(e: KeyboardEvent, ri: number, ci: number) {
    if (editing) return;
    const move: Record<string, [number, number]> = {
      ArrowDown: [1, 0],
      ArrowUp: [-1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      Tab: [0, e.shiftKey ? -1 : 1],
    };
    if (move[e.key]) {
      e.preventDefault();
      if (e.shiftKey && e.key !== "Tab") setAnchor((a) => a || [ri, ci]);
      else setAnchor(null);
      const [r, c] = move[e.key];
      if (e.key === "Tab" && ci + c >= columns[sheet].length)
        focusCell(Math.min(ri + 1, rows.length - 1), 0);
      else if (e.key === "Tab" && ci + c < 0)
        focusCell(Math.max(ri - 1, 0), columns[sheet].length - 1);
      else
        focusCell(
          Math.max(0, Math.min(ri + r, rows.length - 1)),
          Math.max(0, Math.min(ci + c, columns[sheet].length - 1)),
        );
    }
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      if (
        !locked &&
        columns[sheet][ci].kind !== "readonly" &&
        editable(s, sheet, rows[ri].id, columns[sheet][ci].key)
      )
        setEditing(`${rows[ri].id}:${ci}`);
    }
    if (e.key === "Escape") setAnchor(null);
  }
  const detailRow = detail
    ? projected(sheet).find((r) => r.id === detail)
    : undefined;
  const currentDraft = detail
    ? drafts.find((d) => d.sheet === sheet && d.id === detail)
    : undefined;
  const sale = detail ? s.sales.find((v) => v.id === detail) : undefined;
  return (
    <section className="sheet-workspace" aria-label="Planilla de gestión">
      <div className="sheet-toolbar">
        <label className="sheet-search">
          <Search size={17} />
          <input
            aria-label="Buscar en esta hoja"
            placeholder="Buscar en esta hoja"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {(sheet === "sales" || sheet === "campaigns") && (
          <Select
            label="Filtrar"
            value={filter}
            required={false}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Todos</option>
            {(sheet === "sales"
              ? [
                  "Solicitado",
                  "Recibido",
                  "Entregado",
                  "Cancelado",
                  "Pendiente",
                  "Parcial",
                  "Pagado",
                ]
              : ["Activa", "Archivada"]
            ).map((v) => (
              <option key={v}>{v}</option>
            ))}
            {sheet === "sales" &&
              relations.campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        )}
        <span className="sheet-change-count" role="status">
          {dirty
            ? `${drafts.length + operations.length} cambios pendientes`
            : "Sin cambios pendientes"}
        </span>
        <button
          className="button secondary"
          disabled={!dirty || locked}
          onClick={() => setDiscardDialog(true)}
        >
          Descartar
        </button>
        <button
          className="button"
          disabled={!dirty || locked || conflict || !!collisions.length}
          onClick={() => reviewSave()}
        >
          Guardar cambios
        </button>
      </div>
      {notice && (
        <p role="status" className="sheet-notice">
          {notice}
        </p>
      )}
      {error && (
        <div className="notice" role="alert">
          {error.message}
          {error.target && (
            <button
              className="inline-link"
              onClick={() => {
                setSheet(error.target!.sheet);
                setDetail(error.target!.id);
              }}
            >
              Revisar fila
            </button>
          )}
          {conflict && (
            <button
              disabled={busy}
              className="button secondary"
              onClick={() => void reloadConflict()}
            >
              Recargar y revisar
            </button>
          )}
        </div>
      )}
      {collisions.map((item, index) => (
        <div
          className="sheet-conflict"
          key={`${item.target.id}:${item.target.field}`}
        >
          <strong>
            {sheetNames[item.target.sheet]} ·{" "}
            {columns[item.target.sheet].find((c) => c.key === item.target.field)
              ?.label || item.target.field}
          </strong>
          <span>
            Actual: {item.current} · Tu cambio: {item.proposed}
          </span>
          <button
            className="button secondary"
            onClick={() => {
              setDrafts((old) =>
                old
                  .map((d) => {
                    if (
                      d.id !== item.target.id ||
                      d.sheet !== item.target.sheet
                    )
                      return d;
                    const patch = { ...d.patch };
                    delete patch[item.target.field!];
                    return { ...d, patch };
                  })
                  .filter((d) => d.fresh || Object.keys(d.patch).length),
              );
              setCollisions((old) => old.filter((_, i) => i !== index));
            }}
          >
            Conservar actual
          </button>
          <button
            className="button secondary"
            onClick={() =>
              setCollisions((old) => old.filter((_, i) => i !== index))
            }
          >
            Conservar mi cambio
          </button>
        </div>
      ))}
      <div className="sheet-actions">
        <strong>{sheetNames[sheet]}</strong>
        <span>
          {rows.length} filas
          {selected.size ? ` · ${selected.size} seleccionadas` : ""}
        </span>
        {!["payments", "supplierPayments"].includes(sheet) && (
          <button
            className="button secondary"
            disabled={locked}
            onClick={addRow}
          >
            <Plus size={16} />
            Añadir fila
          </button>
        )}
        {sheet === "sales" && (
          <>
            <button
              className="button secondary"
              disabled={locked || !selected.size}
              onClick={() =>
                patchMany(
                  [...selected]
                    .filter((id) => editable(s, sheet, id, "delivery"))
                    .map((id) => ({
                      sheet,
                      id,
                      patch: { delivery: "Recibido" },
                    })),
                )
              }
            >
              Marcar recibido
            </button>
            <button
              className="button secondary"
              disabled={locked || !selected.size}
              onClick={() =>
                patchMany(
                  [...selected]
                    .filter((id) => editable(s, sheet, id, "delivery"))
                    .map((id) => ({
                      sheet,
                      id,
                      patch: { delivery: "Entregado" },
                    })),
                )
              }
            >
              Marcar entregado
            </button>
            <button
              className="button secondary"
              disabled={locked || !selected.size}
              onClick={() => markPaid()}
            >
              Cobrar saldo
            </button>
            <button
              className="button secondary"
              disabled={locked || !selected.size}
              onClick={() => setReasonAction("cancel")}
            >
              Cancelar pedidos
            </button>
          </>
        )}
        {sheet === "campaigns" && (
          <>
            <button
              className="button secondary"
              disabled={locked || !selected.size}
              onClick={() =>
                [...selected].forEach((id) =>
                  queue(
                    { type: "archiveCampaign", campaignId: id, archive: true },
                    id,
                    "Archivar campaña",
                  ),
                )
              }
            >
              Archivar
            </button>
            <button
              className="button secondary"
              disabled={locked || !selected.size}
              onClick={() =>
                [...selected].forEach((id) =>
                  queue(
                    { type: "archiveCampaign", campaignId: id, archive: false },
                    id,
                    "Reabrir campaña",
                  ),
                )
              }
            >
              Reabrir
            </button>
          </>
        )}
        {sheet === "invoices" && (
          <button
            className="button secondary"
            disabled={locked || !selected.size}
            onClick={() => markPaid()}
          >
            Pagar saldo
          </button>
        )}
        {["payments", "supplierPayments"].includes(sheet) && (
          <button
            className="button secondary"
            disabled={locked || !selected.size}
            onClick={() =>
              setReasonAction(
                sheet === "payments"
                  ? "reversePayment"
                  : "reverseSupplierPayment",
              )
            }
          >
            Revertir pagos
          </button>
        )}
      </div>
      {["payments", "supplierPayments", "invoices"].includes(sheet) && (
        <div
          className="sheet-finance-tabs"
          role="tablist"
          aria-label="Finanzas"
        >
          {(["payments", "invoices", "supplierPayments"] as Sheet[]).map(
            (area) => (
              <button
                role="tab"
                aria-selected={sheet === area}
                key={area}
                onClick={() => changeSheet(area)}
              >
                {sheetNames[area]}
              </button>
            ),
          )}
        </div>
      )}
      <div
        className="sheet-scroll"
        ref={scroller}
        aria-busy={busy}
        onCopy={(e) => {
          if (editing) return;
          const a = anchor || cursor,
            [r1, r2] = [Math.min(a[0], cursor[0]), Math.max(a[0], cursor[0])],
            [c1, c2] = [Math.min(a[1], cursor[1]), Math.max(a[1], cursor[1])];
          e.clipboardData.setData(
            "text/plain",
            encodeTsv(
              rows
                .slice(r1, r2 + 1)
                .map((row) =>
                  columns[sheet]
                    .slice(c1, c2 + 1)
                    .map((c) =>
                      displayValue(
                        relations,
                        c,
                        row.original.values[c.key] || "",
                      ),
                    ),
                ),
            ),
          );
          e.preventDefault();
        }}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text/plain");
          if (locked || editing) return;
          e.preventDefault();
          try {
            const lines = parseTsv(text);
            if (
              lines.length > 100 ||
              lines.some(
                (line) => line.length + cursor[1] > columns[sheet].length,
              )
            )
              throw new Error(
                "El bloque no cabe en la hoja. Pega hasta 100 filas en columnas editables.",
              );
            const changes: Parameters<typeof patchMany>[0] = [];
            lines.forEach((line, offset) => {
              const row = rows[cursor[0] + offset]?.original,
                id = row?.id || crypto.randomUUID();
              const patch = row
                ? ({} as Record<string, string>)
                : blankRow(sheet);
              line.forEach((value, colOffset) => {
                const column = columns[sheet][cursor[1] + colOffset];
                if (
                  column.kind === "readonly" ||
                  !editable(s, sheet, id, column.key)
                )
                  throw new Error(
                    `No se puede pegar en ${column.label}, fila ${cursor[0] + offset + 1}.`,
                  );
                patch[column.key] = parsePastedValue(
                  relations,
                  column,
                  value.replace(/^'(?=[=+\-@])/, ""),
                );
              });
              changes.push({ sheet, id, patch, fresh: !row });
            });
            patchMany(changes);
            setEditing(null);
          } catch (e) {
            setError(
              new SheetError(
                e instanceof Error ? e.message : "No se pudo pegar el bloque.",
              ),
            );
          }
        }}
      >
        <table
          ref={grid}
          className="sheet-table"
          role="grid"
          aria-label={sheetNames[sheet]}
          aria-rowcount={rows.length + 1}
          aria-colcount={columns[sheet].length + 2}
          style={{ minWidth: width }}
        >
          <thead>
            <tr role="row">
              <th style={{ width: 42 }}>
                <input
                  type="checkbox"
                  aria-label="Seleccionar todas las filas visibles"
                  checked={
                    !!rows.length && rows.every((r) => selected.has(r.id))
                  }
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? new Set(rows.map((r) => r.id))
                        : new Set(),
                    )
                  }
                />
              </th>
              {table.getHeaderGroups()[0].headers.map((header) => (
                <th
                  key={header.id}
                  style={{ width: header.getSize() }}
                  aria-sort={
                    header.column.getIsSorted() === "asc"
                      ? "ascending"
                      : header.column.getIsSorted() === "desc"
                        ? "descending"
                        : "none"
                  }
                >
                  <button onClick={header.column.getToggleSortingHandler()}>
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                    <ChevronDown size={12} />
                  </button>
                </th>
              ))}
              <th style={{ width: 78 }}>Detalle</th>
            </tr>
          </thead>
          <tbody>
            {virtualRows.length > 0 && virtualRows[0].start > 0 && (
              <tr aria-hidden="true">
                <td
                  colSpan={columns[sheet].length + 2}
                  style={{ height: virtualRows[0].start, padding: 0 }}
                />
              </tr>
            )}
            {virtualRows.map((item) => {
              const row = rows[item.index],
                ri = item.index,
                local = drafts.find(
                  (d) => d.sheet === sheet && d.id === row.id,
                );
              return (
                <tr
                  role="row"
                  aria-rowindex={ri + 2}
                  key={row.id}
                  className={selected.has(row.id) ? "is-selected" : ""}
                >
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Seleccionar fila ${ri + 1}`}
                      checked={selected.has(row.id)}
                      onChange={(e) =>
                        setSelected((old) => {
                          const next = new Set(old);
                          if (e.target.checked) next.add(row.id);
                          else next.delete(row.id);
                          return next;
                        })
                      }
                    />
                  </td>
                  {columns[sheet].map((column, ci) => {
                    const active = editing === `${row.id}:${ci}`,
                      allowed =
                        !locked &&
                        column.kind !== "readonly" &&
                        editable(s, sheet, row.id, column.key);
                    const bad =
                      error?.target?.sheet === sheet &&
                      error.target.id === row.id &&
                      (!error.target.field ||
                        error.target.field === column.key);
                    const a = anchor || cursor,
                      inRange =
                        ri >= Math.min(a[0], cursor[0]) &&
                        ri <= Math.max(a[0], cursor[0]) &&
                        ci >= Math.min(a[1], cursor[1]) &&
                        ci <= Math.max(a[1], cursor[1]);
                    return (
                      <td
                        role="gridcell"
                        key={column.key}
                        data-ri={ri}
                        data-ci={ci}
                        aria-label={`${column.label}, fila ${ri + 1}`}
                        aria-readonly={!allowed}
                        aria-invalid={!!bad}
                        tabIndex={cursor[0] === ri && cursor[1] === ci ? 0 : -1}
                        className={`${local?.patch[column.key] !== undefined ? "is-dirty" : ""} ${inRange ? "cell-selected" : ""}`}
                        onFocus={() => setCursor([ri, ci])}
                        onKeyDown={(e) => keydown(e, ri, ci)}
                        onDoubleClick={() =>
                          allowed && setEditing(`${row.id}:${ci}`)
                        }
                        onPointerUp={(e) => {
                          if (e.pointerType === "touch" && allowed)
                            setEditing(`${row.id}:${ci}`);
                        }}
                      >
                        {active && allowed ? (
                          <CellEditor
                            preview={(value) =>
                              patch(row.id, { [column.key]: value })
                            }
                            column={column}
                            value={row.original.values[column.key] || ""}
                            state={relations}
                            sale={s.sales.find((v) => v.id === row.id)}
                            commit={(value) => {
                              patch(row.id, { [column.key]: value });
                              setEditing(null);
                            }}
                            cancel={() => setEditing(null)}
                            next={() =>
                              focusCell(
                                ri,
                                Math.min(ci + 1, columns[sheet].length - 1),
                              )
                            }
                          />
                        ) : (
                          <span
                            className={
                              column.kind === "readonly" ? "sheet-computed" : ""
                            }
                          >
                            {displayValue(
                              relations,
                              column,
                              row.original.values[column.key] || "",
                            ) || "—"}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td>
                    <button
                      className="inline-link"
                      onClick={() => setDetail(row.id)}
                    >
                      Abrir
                    </button>
                  </td>
                </tr>
              );
            })}
            {rows.length > 100 && virtualRows.length > 0 && (
              <tr aria-hidden="true">
                <td
                  colSpan={columns[sheet].length + 2}
                  style={{
                    height: Math.max(
                      0,
                      virtual.getTotalSize() -
                        virtualRows[virtualRows.length - 1].end,
                    ),
                    padding: 0,
                  }}
                />
              </tr>
            )}
          </tbody>
        </table>
        {!rows.length && (
          <div className="sheet-empty">
            <strong>
              No hay {sheetNames[sheet].toLocaleLowerCase()} para mostrar.
            </strong>
            <p>
              {query || filter
                ? "Prueba con otro filtro."
                : "Añade una fila para empezar."}
            </p>
          </div>
        )}
      </div>
      <div className="sheet-footer">
        <span>
          Doble clic o Enter para editar · Tab para avanzar · Copiar y pegar
          desde Excel
        </span>
        <span>Los campos calculados se actualizan al guardar.</span>
      </div>
      <nav className="sheet-tabs" aria-label="Hojas de la planilla">
        {sheets.map((area) => (
          <button
            key={area}
            aria-current={sheet === area ? "page" : undefined}
            onClick={() => changeSheet(area)}
          >
            {sheetNames[area]}
            {drafts.some((d) => d.sheet === area) && (
              <span className="sheet-tab-dot" />
            )}
          </button>
        ))}
        <button
          aria-current={
            ["payments", "supplierPayments", "invoices"].includes(sheet)
              ? "page"
              : undefined
          }
          onClick={() => changeSheet("payments")}
        >
          Finanzas
          {drafts.some((d) => d.sheet === "invoices") && (
            <span className="sheet-tab-dot" />
          )}
        </button>
      </nav>
      {detailRow && (
        <SheetDialog
          panel
          title={`${sheetNames[sheet]} · ${currentDraft?.fresh ? "Nueva fila" : "Detalle"}`}
          close={() => !locked && setDetail(null)}
          busy={locked}
        >
          <div className="sheet-detail-grid">
            {columns[sheet]
              .filter((c) => c.key !== "products" && c.key !== "reason")
              .map((column) => (
                <label className="field" key={column.key}>
                  <span>{column.label}</span>
                  {column.kind === "readonly" ? (
                    <strong>{detailRow.values[column.key] || "—"}</strong>
                  ) : (
                    <DetailField
                      column={column}
                      row={detailRow}
                      state={relations}
                      disabled={
                        locked || !editable(s, sheet, detailRow.id, column.key)
                      }
                      sale={sale}
                      change={(value) =>
                        patch(detailRow.id, { [column.key]: value })
                      }
                    />
                  )}
                </label>
              ))}
          </div>
          {sheet === "products" &&
            detailRow.values.stock !==
              s.products
                .find((p) => p.id === detailRow.id)
                ?.stock?.toString() &&
            !currentDraft?.fresh && (
              <label className="field">
                <span>Motivo del ajuste de stock</span>
                <input
                  disabled={locked}
                  value={detailRow.values.reason || ""}
                  onChange={(e) =>
                    patch(detailRow.id, { reason: e.target.value })
                  }
                />
              </label>
            )}
          {sheet === "sales" && (
            <OrderLines
              row={detailRow}
              state={relations}
              disabled={locked || !editable(s, sheet, detailRow.id, "lines")}
              change={(values) => patch(detailRow.id, values)}
            />
          )}
          {["sales", "invoices"].includes(sheet) && (
            <div className="sheet-detail-grid">
              <label className="field">
                <span>Fecha del pago</span>
                <input
                  type="date"
                  disabled={locked}
                  value={detailRow.values.paymentDate || today()}
                  onChange={(e) =>
                    patch(detailRow.id, { paymentDate: e.target.value })
                  }
                />
              </label>
              {sheet === "sales" && (
                <Select
                  label="Método"
                  disabled={locked}
                  value={detailRow.values.method || "Transferencia"}
                  onChange={(e) =>
                    patch(detailRow.id, { method: e.target.value })
                  }
                >
                  {["Transferencia", "Efectivo", "Otro"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </Select>
              )}
            </div>
          )}
          {sheet === "sales" && sale && (
            <div className="sheet-payment-history">
              <h3>Historial de pagos</h3>
              {s.payments
                .filter((p) => p.allocations.some((a) => a.saleId === sale.id))
                .map((p) => (
                  <p key={p.id}>
                    {p.date} ·{" "}
                    {clp(
                      p.allocations
                        .filter((a) => a.saleId === sale.id)
                        .reduce((n, a) => n + a.amount, 0),
                    )}{" "}
                    · {p.method} · {p.reversed ? "Revertido" : "Vigente"}
                  </p>
                ))}
            </div>
          )}
          {error?.target?.id === detailRow.id && (
            <p className="notice" role="alert">
              {error.message}
            </p>
          )}
          <div className="modal-actions">
            {currentDraft && (
              <button
                className="button secondary"
                disabled={locked}
                onClick={() => {
                  setDrafts((old) =>
                    old.filter(
                      (d) => d.id !== detailRow.id || d.sheet !== sheet,
                    ),
                  );
                  setDetail(null);
                }}
              >
                {currentDraft.fresh
                  ? "Quitar fila nueva"
                  : "Descartar edición de esta fila"}
              </button>
            )}
            <button
              className="button"
              disabled={locked}
              onClick={() => setDetail(null)}
            >
              Volver a la planilla
            </button>
          </div>
        </SheetDialog>
      )}
      {reasonAction && (
        <SheetDialog
          title={
            reasonAction === "cancel" ? "Cancelar pedidos" : "Revertir pagos"
          }
          close={() => setReasonAction(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const reason = String(
                new FormData(e.currentTarget).get("reason"),
              );
              selectedIds().forEach((id) =>
                queue(
                  reasonAction === "cancel"
                    ? { type: "cancel", saleId: id, reason }
                    : { type: reasonAction, paymentId: id, reason },
                  id,
                  `${reasonAction === "cancel" ? "Cancelar pedido" : "Revertir pago"}: ${reason}`,
                ),
              );
              setReasonAction(null);
            }}
          >
            <p>
              Se conservará el historial. Las reversiones no devuelven dinero;
              gestiona cualquier devolución por separado.
            </p>
            <label className="field">
              <span>Motivo</span>
              <textarea name="reason" required maxLength={160} />
            </label>
            <div className="modal-actions">
              <button className="button" type="submit">
                Añadir a los cambios
              </button>
            </div>
          </form>
        </SheetDialog>
      )}
      {discardDialog && (
        <SheetDialog
          title="Descartar cambios"
          close={() => setDiscardDialog(false)}
        >
          <p>
            Se descartarán las ediciones pendientes de todas las hojas. Los
            datos guardados no cambian.
          </p>
          <div className="modal-actions">
            <button
              className="button secondary"
              onClick={() => setDiscardDialog(false)}
            >
              Seguir editando
            </button>
            <button
              className="button"
              onClick={() => {
                discard();
                setDiscardDialog(false);
              }}
            >
              Descartar cambios
            </button>
          </div>
        </SheetDialog>
      )}
      {review && (
        <SheetDialog
          title={
            uncertain ? "Confirmar resultado del guardado" : "Revisar cambios"
          }
          close={() => {
            if (!locked) setReview(null);
          }}
          busy={locked}
        >
          <p>
            {review.commands.length} operaciones ·{" "}
            {changedRecords(s, review.next).length} registros afectados. Se
            guardará todo junto.
          </p>
          <ol className="sheet-review-list">
            {review.labels.map((label, i) => (
              <li key={i}>
                {sheetNames[review.targets[i].sheet]}: {label}
              </li>
            ))}
          </ol>
          <p>
            Por cobrar: {clp(s.sales.reduce((n, v) => n + balance(s, v), 0))} →{" "}
            {clp(
              review.next.sales.reduce(
                (n, v) => n + balance(review.next, v),
                0,
              ),
            )}
          </p>
          <p>
            Stock total: {s.products.reduce((n, p) => n + p.stock, 0)} →{" "}
            {review.next.products.reduce((n, p) => n + p.stock, 0)}
          </p>
          <ul className="sheet-stock-review">
            {review.next.products
              .filter(
                (product) =>
                  product.stock !==
                  (s.products.find((p) => p.id === product.id)?.stock ?? 0),
              )
              .map((product) => (
                <li key={product.id}>
                  {product.name}:{" "}
                  {s.products.find((p) => p.id === product.id)?.stock ?? 0} →{" "}
                  {product.stock}
                </li>
              ))}
          </ul>
          {error && (
            <p className="notice" role="alert">
              {error.message}
            </p>
          )}
          <div className="modal-actions">
            <button
              className="button secondary"
              disabled={locked}
              onClick={() => setReview(null)}
            >
              Volver
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={() => void persist()}
            >
              {busy
                ? "Guardando…"
                : uncertain
                  ? "Reintentar guardado"
                  : "Guardar todo"}
            </button>
          </div>
        </SheetDialog>
      )}
    </section>
  );
});

function DetailField({
  column,
  row,
  state,
  disabled,
  sale,
  change,
}: {
  column: Column;
  row: Row;
  state: State;
  disabled: boolean;
  sale?: Sale;
  change: (value: string) => void;
}) {
  if (column.relation || column.kind === "delivery")
    return (
      <Select
        label={column.label}
        value={row.values[column.key] || ""}
        disabled={disabled}
        required={column.key !== "campaignId"}
        onChange={(e) => change(e.target.value)}
      >
        {column.relation ? (
          <>
            <option value="">
              {column.key === "campaignId" ? "Extra" : "Selecciona"}
            </option>
            {state[column.relation]
              .filter(
                (item) =>
                  !("archivedAt" in item && item.archivedAt) ||
                  item.id === row.values[column.key],
              )
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {"brand" in item ? ` · ${item.brand}` : ""}
                </option>
              ))}
          </>
        ) : (
          <>
            <option value="">Selecciona</option>
            {[
              "Solicitado",
              "Recibido",
              "Entregado",
              ...(sale?.status === "Cancelado" ? ["Cancelado"] : []),
            ].map((value, index) => (
              <option
                key={value}
                value={value}
                disabled={
                  !!sale &&
                  index <
                    [
                      "Solicitado",
                      "Recibido",
                      "Entregado",
                      "Cancelado",
                    ].indexOf(sale.status)
                }
              >
                {value}
              </option>
            ))}
          </>
        )}
      </Select>
    );
  if (column.key === "notes")
    return (
      <textarea
        aria-label={column.label}
        disabled={disabled}
        rows={3}
        value={row.values[column.key] || ""}
        onChange={(e) => change(e.target.value)}
      />
    );
  return (
    <input
      aria-label={column.label}
      disabled={disabled}
      type={column.kind === "date" ? "date" : "text"}
      inputMode={column.kind === "number" ? "numeric" : undefined}
      value={row.values[column.key] || ""}
      onChange={(e) => change(e.target.value)}
    />
  );
}
function CellEditor({
  column,
  value,
  state,
  sale,
  commit,
  preview,
  cancel,
  next,
}: {
  column: Column;
  value: string;
  state: State;
  sale?: Sale;
  commit: (value: string) => void;
  preview: (value: string) => void;
  cancel: () => void;
  next: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const initial = useRef(value),
    input = useRef<HTMLInputElement>(null),
    textarea = useRef<HTMLTextAreaElement>(null),
    relation = useRef<HTMLDivElement>(null),
    done = useRef(false);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
    textarea.current?.focus();
    textarea.current?.select();
    relation.current?.querySelector("button")?.focus();
  }, []);
  const finish = () => {
    if (!done.current) {
      done.current = true;
      commit(draft);
    }
  };
  const update = (value: string) => {
    setDraft(value);
    preview(value);
  };
  const key = (
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      done.current = true;
      commit(initial.current);
      cancel();
    }
    if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
      event.preventDefault();
      finish();
      next();
    }
  };
  if (column.relation || column.kind === "delivery")
    return (
      <div
        ref={relation}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            cancel();
          }
        }}
      >
        <DetailField
          column={column}
          row={{ id: "", values: { [column.key]: value } }}
          state={state}
          disabled={false}
          sale={sale}
          change={commit}
        />
      </div>
    );
  if (column.key === "notes")
    return (
      <textarea
        ref={textarea}
        aria-label={column.label}
        value={draft}
        onChange={(event) => update(event.target.value)}
        onBlur={finish}
        onKeyDown={key}
      />
    );
  return (
    <input
      ref={input}
      aria-label={column.label}
      type={column.kind === "date" ? "date" : "text"}
      inputMode={column.kind === "number" ? "numeric" : undefined}
      value={draft}
      onChange={(event) => update(event.target.value)}
      onBlur={finish}
      onKeyDown={key}
    />
  );
}
function OrderLines({
  row,
  state,
  disabled,
  change,
}: {
  row: Row;
  state: State;
  disabled: boolean;
  change: (values: Record<string, string>) => void;
}) {
  const lines = JSON.parse(row.values.lines || "[]") as Sale["lines"];
  const installments = JSON.parse(
    row.values.installments || "[]",
  ) as Sale["installments"];
  const updateLines = (next: Sale["lines"]) => {
    const total = next.reduce((n, l) => n + l.quantity * l.price, 0);
    change({
      lines: JSON.stringify(next),
      products: next
        .map(
          (l) =>
            `${l.quantity} × ${state.products.find((p) => p.id === l.productId)?.name || "Producto"}`,
        )
        .join(", "),
      total: clp(total),
      ...(installments.length === 1
        ? {
            installments: JSON.stringify([
              { ...installments[0], amount: total },
            ]),
          }
        : {}),
    });
  };
  return (
    <div className="sheet-order-lines">
      <h3>Productos del pedido</h3>
      {lines.map((line, index) => (
        <div className="sheet-line" key={index}>
          <Select
            label={`Producto ${index + 1}`}
            disabled={disabled}
            value={line.productId}
            onChange={(e) => {
              const product = state.products.find(
                (p) => p.id === e.target.value,
              );
              if (product)
                updateLines(
                  lines.map((l, i) =>
                    i === index
                      ? {
                          ...l,
                          productId: product.id,
                          price: product.price,
                          cost: product.cost,
                        }
                      : l,
                  ),
                );
            }}
          >
            <option value="">Selecciona</option>
            {state.products
              .filter(
                (p) =>
                  !row.values.campaignId ||
                  p.brand.toLocaleLowerCase() ===
                    state.campaigns
                      .find((c) => c.id === row.values.campaignId)
                      ?.brand.toLocaleLowerCase(),
              )
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.variant}
                </option>
              ))}
          </Select>
          <label className="field">
            <span>Cantidad</span>
            <input
              aria-label={`Cantidad ${index + 1}`}
              type="number"
              min="1"
              disabled={disabled}
              value={line.quantity}
              onChange={(e) =>
                updateLines(
                  lines.map((l, i) =>
                    i === index
                      ? { ...l, quantity: Number(e.target.value) }
                      : l,
                  ),
                )
              }
            />
          </label>
          <label className="field">
            <span>Precio</span>
            <input
              aria-label={`Precio ${index + 1}`}
              type="number"
              min="0"
              disabled={disabled}
              value={line.price}
              onChange={(e) =>
                updateLines(
                  lines.map((l, i) =>
                    i === index ? { ...l, price: Number(e.target.value) } : l,
                  ),
                )
              }
            />
          </label>
          <label className="field">
            <span>Costo</span>
            <input
              aria-label={`Costo ${index + 1}`}
              type="number"
              min="0"
              disabled={disabled}
              value={line.cost}
              onChange={(e) =>
                updateLines(
                  lines.map((l, i) =>
                    i === index ? { ...l, cost: Number(e.target.value) } : l,
                  ),
                )
              }
            />
          </label>
          <Select
            label={`Origen ${index + 1}`}
            disabled={disabled}
            value={line.source}
            onChange={(e) =>
              updateLines(
                lines.map((l, i) =>
                  i === index
                    ? {
                        ...l,
                        source: e.target.value as "stock" | "campaign",
                        campaignId:
                          e.target.value === "campaign"
                            ? row.values.campaignId || ""
                            : "",
                      }
                    : l,
                ),
              )
            }
          >
            <option value="stock">De casa</option>
            <option value="campaign" disabled={!row.values.campaignId}>
              De campaña
            </option>
          </Select>
          <button
            className="icon-button"
            aria-label={`Quitar producto ${index + 1}`}
            disabled={disabled}
            onClick={() => updateLines(lines.filter((_, i) => i !== index))}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <button
        className="button secondary"
        disabled={disabled || lines.length >= 20}
        onClick={() =>
          updateLines([
            ...lines,
            {
              productId: "",
              quantity: 1,
              price: 0,
              cost: 0,
              source: row.values.campaignId ? "campaign" : "stock",
              campaignId: row.values.campaignId || "",
              name: "",
              brand: "",
              variant: "",
            },
          ])
        }
      >
        <Plus size={16} />
        Añadir producto
      </button>
      <h3>Cuotas</h3>
      {!installments.length && (
        <p>
          Sin cuotas personalizadas: un vencimiento por el total en la fecha del
          pedido.
        </p>
      )}
      {installments.map((item, index) => (
        <div className="sheet-installment" key={index}>
          <label className="field">
            <span>Vencimiento {index + 1}</span>
            <input
              type="date"
              disabled={disabled}
              value={item.due}
              onChange={(e) =>
                change({
                  installments: JSON.stringify(
                    installments.map((i, n) =>
                      n === index ? { ...i, due: e.target.value } : i,
                    ),
                  ),
                })
              }
            />
          </label>
          <label className="field">
            <span>Importe</span>
            <input
              type="number"
              min="1"
              disabled={disabled}
              value={item.amount}
              onChange={(e) =>
                change({
                  installments: JSON.stringify(
                    installments.map((i, n) =>
                      n === index
                        ? { ...i, amount: Number(e.target.value) }
                        : i,
                    ),
                  ),
                })
              }
            />
          </label>
          <button
            className="icon-button"
            aria-label={`Quitar cuota ${index + 1}`}
            disabled={disabled}
            onClick={() =>
              change({
                installments: JSON.stringify(
                  installments.filter((_, n) => n !== index),
                ),
              })
            }
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <button
        className="button secondary"
        disabled={disabled || installments.length >= 60}
        onClick={() =>
          change({
            installments: JSON.stringify([
              ...installments,
              { due: row.values.date || today(), amount: 0 },
            ]),
          })
        }
      >
        Añadir cuota
      </button>
    </div>
  );
}
