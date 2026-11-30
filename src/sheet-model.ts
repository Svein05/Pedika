import {
  balance,
  clientBalance,
  clp,
  commandSchema,
  invoiceBalance,
  paidSale,
  today,
  type Command,
  type State,
} from "./domain";
import { BatchError, executeBatch } from "./batch";

export type Sheet =
  | "clients"
  | "sales"
  | "products"
  | "campaigns"
  | "payments"
  | "invoices"
  | "supplierPayments";
export type Row = { id: string; values: Record<string, string> };
export type Draft = {
  sheet: Sheet;
  id: string;
  patch: Record<string, string>;
  token: string;
  fresh?: boolean;
};
export type Target = { sheet: Sheet; id: string; field?: string };
export type Operation = { command: Command; target: Target; label: string };
export type Column = {
  key: string;
  label: string;
  kind?: "number" | "date" | "relation" | "delivery" | "readonly";
  relation?: "clients" | "products" | "campaigns";
  width?: number;
};
export const sheetNames: Record<Sheet, string> = {
  clients: "Clientes",
  sales: "Pedidos",
  products: "Productos",
  campaigns: "Campañas",
  payments: "Cobros",
  invoices: "Facturas",
  supplierPayments: "Pagos a marcas",
};
const col = (
  key: string,
  label: string,
  kind?: Column["kind"],
  relation?: Column["relation"],
): Column => ({ key, label, kind, relation });
export const columns: Record<Sheet, Column[]> = {
  clients: [
    col("name", "Cliente"),
    col("phone", "Teléfono"),
    col("notes", "Notas"),
    col("orders", "Pedidos", "readonly"),
    col("balance", "Por cobrar", "readonly"),
  ],
  products: [
    col("name", "Producto"),
    col("brand", "Marca"),
    col("variant", "Variante"),
    col("price", "Precio", "number"),
    col("cost", "Costo", "number"),
    col("stock", "Existencias", "number"),
    col("reason", "Motivo del ajuste"),
  ],
  campaigns: [
    col("name", "Campaña"),
    col("brand", "Marca"),
    col("due", "Vencimiento", "date"),
    col("archive", "Estado", "readonly"),
    col("total", "Ventas", "readonly"),
    col("balance", "Por cobrar", "readonly"),
  ],
  sales: [
    col("clientId", "Cliente", "relation", "clients"),
    col("date", "Fecha", "date"),
    col("campaignId", "Campaña / Extra", "relation", "campaigns"),
    col("products", "Productos", "readonly"),
    col("total", "Total", "readonly"),
    col("paid", "Cobrado", "readonly"),
    col("balance", "Pendiente", "readonly"),
    col("delivery", "Entrega", "delivery"),
    col("paymentState", "Pago", "readonly"),
    col("completed", "Completado", "readonly"),
    col("charge", "Abono a registrar", "number"),
  ],
  invoices: [
    col("campaignId", "Campaña", "relation", "campaigns"),
    col("amount", "Importe", "number"),
    col("due", "Vencimiento", "date"),
    col("notes", "Notas"),
    col("balance", "Pendiente", "readonly"),
    col("charge", "Pago a registrar", "number"),
  ],
  payments: [
    col("client", "Cliente", "readonly"),
    col("order", "Pedido", "readonly"),
    col("date", "Fecha", "readonly"),
    col("amount", "Importe", "readonly"),
    col("method", "Método", "readonly"),
    col("state", "Estado", "readonly"),
  ],
  supplierPayments: [
    col("invoice", "Factura / Campaña", "readonly"),
    col("date", "Fecha", "readonly"),
    col("amount", "Importe", "readonly"),
    col("state", "Estado", "readonly"),
  ],
};
export const rowKey = (sheet: Sheet, id: string) => `${sheet}:${id}`;
export function rowsFor(s: State, sheet: Sheet): Row[] {
  const client = (id: string) =>
    s.clients.find((c) => c.id === id)?.name || "Cliente";
  const campaign = (id: string) =>
    s.campaigns.find((c) => c.id === id)?.name || "Campaña";
  switch (sheet) {
    case "clients":
      return s.clients.map((c) => ({
        id: c.id,
        values: {
          ...c,
          orders: String(s.sales.filter((v) => v.clientId === c.id).length),
          balance: clp(clientBalance(s, c.id)),
        },
      }));
    case "products":
      return s.products.map((p) => ({
        id: p.id,
        values: {
          name: p.name,
          brand: p.brand,
          variant: p.variant,
          price: String(p.price),
          cost: String(p.cost),
          stock: String(p.stock),
          reason: "",
        },
      }));
    case "campaigns":
      return s.campaigns.map((c) => {
        const sales = s.sales.filter(
          (v) =>
            v.campaignId === c.id || v.lines.some((l) => l.campaignId === c.id),
        );
        return {
          id: c.id,
          values: {
            name: c.name,
            brand: c.brand,
            due: c.due,
            archive: c.archivedAt ? "Archivada" : "Activa",
            total: clp(
              sales
                .filter((v) => v.status !== "Cancelado")
                .reduce((n, v) => n + v.total, 0),
            ),
            balance: clp(sales.reduce((n, v) => n + balance(s, v), 0)),
          },
        };
      });
    case "sales":
      return s.sales.map((v) => ({
        id: v.id,
        values: {
          clientId: v.clientId,
          date: v.date,
          campaignId:
            v.campaignId || v.lines.find((l) => l.campaignId)?.campaignId || "",
          products: v.lines.map((l) => `${l.quantity} × ${l.name}`).join(", "),
          total: clp(v.total),
          paid: clp(paidSale(s, v.id)),
          balance: clp(balance(s, v)),
          delivery: v.status,
          paymentState:
            v.status === "Cancelado"
              ? "Cancelado"
              : !balance(s, v)
                ? "Pagado"
                : paidSale(s, v.id)
                  ? "Parcial"
                  : "Pendiente",
          completed:
            v.status === "Cancelado"
              ? "Cancelado"
              : v.status === "Entregado" && !balance(s, v)
                ? "Sí"
                : "No",
          lines: JSON.stringify(v.lines),
          installments: JSON.stringify(v.installments),
          charge: "",
          paymentDate: today(),
          method: "Transferencia",
        },
      }));
    case "invoices":
      return s.invoices.map((i) => ({
        id: i.id,
        values: {
          campaignId: i.campaignId,
          amount: String(i.amount),
          due: i.due,
          notes: i.notes,
          balance: clp(invoiceBalance(s, i)),
          charge: "",
          paymentDate: today(),
        },
      }));
    case "payments":
      return s.payments.map((p) => ({
        id: p.id,
        values: {
          client: client(p.clientId),
          order: p.allocations.map((a) => a.saleId.slice(-6)).join(", "),
          date: p.date,
          amount: clp(p.amount),
          method: p.method,
          state: p.reversed ? "Revertido" : "Vigente",
        },
      }));
    case "supplierPayments":
      return s.supplierPayments.map((p) => ({
        id: p.id,
        values: {
          invoice: campaign(
            s.invoices.find((i) => i.id === p.invoiceId)?.campaignId || "",
          ),
          date: p.date,
          amount: clp(p.amount),
          state: p.reversed ? "Revertido" : "Vigente",
        },
      }));
  }
}
export function blankRow(sheet: Sheet): Record<string, string> {
  const base = Object.fromEntries(columns[sheet].map((c) => [c.key, ""]));
  return {
    ...base,
    date: today(),
    due: today(),
    paymentDate: today(),
    method: "Transferencia",
    lines: "[]",
    installments: "[]",
    stock: "0",
    price: "0",
    cost: "0",
    delivery: "",
  };
}
export function editable(s: State, sheet: Sheet, id: string, field: string) {
  if (sheet === "payments" || sheet === "supplierPayments") return false;
  if (sheet === "sales") {
    const sale = s.sales.find((v) => v.id === id);
    if (!sale) return true;
    if (field === "charge")
      return sale.status !== "Cancelado" && balance(s, sale) > 0;
    if (field === "delivery")
      return sale.status !== "Cancelado" && sale.status !== "Entregado";
    return (
      !paidSale(s, id) &&
      !["Entregado", "Cancelado"].includes(sale.status) &&
      !s.campaigns.find(
        (c) =>
          c.id ===
          (sale.campaignId || sale.lines.find((l) => l.campaignId)?.campaignId),
      )?.archivedAt
    );
  }
  if (sheet === "campaigns" && field === "brand")
    return (
      !s.sales.some(
        (v) => v.campaignId === id || v.lines.some((l) => l.campaignId === id),
      ) && !s.invoices.some((i) => i.campaignId === id)
    );
  if (sheet === "invoices" && ["amount", "campaignId"].includes(field))
    return !s.supplierPayments.some((p) => p.invoiceId === id && !p.reversed);
  return true;
}
export function displayValue(s: State, column: Column, value: string) {
  if (column.relation) {
    const found = s[column.relation].find((item) => item.id === value);
    return (
      found?.name || (column.key === "campaignId" && !value ? "Extra" : value)
    );
  }
  return value;
}
export function parsePastedValue(s: State, column: Column, raw: string) {
  const value = raw.trim();
  if (column.kind === "date") {
    const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
    if (local)
      return `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
  }
  if (!column.relation) return value;
  if (
    (!value && column.key === "campaignId") ||
    (value.toLocaleLowerCase() === "extra" && column.key === "campaignId")
  )
    return "";
  const matches = s[column.relation].filter(
    (item) => item.name.toLocaleLowerCase() === value.toLocaleLowerCase(),
  );
  if (matches.length !== 1)
    throw new Error(
      `“${value}”: selecciona un ${column.label.toLocaleLowerCase()} sin ambigüedades.`,
    );
  return matches[0].id;
}
export function numeric(value: string) {
  const stripped = value.trim().replace(/\$/g, "").replace(/\s/g, "");
  if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(stripped))
    throw new Error("Ingresa un número entero, sin decimales.");
  const result = Number(stripped.replace(/\./g, ""));
  if (!Number.isSafeInteger(result))
    throw new Error("El número es demasiado grande.");
  return result;
}
export class SheetError extends Error {
  constructor(
    message: string,
    public target?: Target,
  ) {
    super(message);
  }
}
export function compileDrafts(
  s: State,
  drafts: Draft[],
  operations: Operation[],
) {
  const commands: Command[] = [],
    targets: Target[] = [],
    labels: string[] = [];
  const add = (input: unknown, target: Target, label: string) => {
    const parsed = commandSchema.safeParse(input);
    if (!parsed.success) {
      const path = parsed.error.issues[0]?.path;
      const field =
        typeof path?.at(-1) === "string" ? String(path.at(-1)) : target.field;
      throw new SheetError("Revisa los campos obligatorios, montos y fechas.", {
        ...target,
        field,
      });
    }
    commands.push(parsed.data);
    targets.push(target);
    labels.push(label);
  };
  const order: Sheet[] = [
    "clients",
    "products",
    "campaigns",
    "invoices",
    "sales",
  ];
  for (const sheet of order)
    for (const draft of drafts.filter((d) => d.sheet === sheet)) {
      const target = { sheet, id: draft.id };
      const original = rowsFor(s, sheet).find((r) => r.id === draft.id);
      const v = { ...(original?.values || blankRow(sheet)), ...draft.patch };
      const changed = (...keys: string[]) =>
        draft.fresh ||
        keys.some(
          (key) =>
            key in draft.patch && draft.patch[key] !== original?.values[key],
        );
      try {
        if (sheet === "clients")
          add(
            {
              type: "client",
              client: {
                id: draft.id,
                name: v.name,
                phone: v.phone,
                notes: v.notes,
              },
            },
            target,
            `${draft.fresh ? "Crear" : "Editar"} cliente: ${v.name}`,
          );
        if (sheet === "products") {
          const product = {
            id: draft.id,
            name: v.name,
            brand: v.brand,
            variant: v.variant,
            price: numeric(v.price),
            cost: numeric(v.cost),
          };
          if (draft.fresh)
            add(
              {
                type: "product",
                product: { ...product, stock: numeric(v.stock) },
              },
              target,
              `Crear producto: ${v.name}`,
            );
          else {
            if (changed("name", "brand", "variant", "price", "cost"))
              add(
                { type: "editProduct", product },
                target,
                `Editar producto: ${v.name}`,
              );
            const delta = numeric(v.stock) - numeric(original!.values.stock);
            if (delta)
              add(
                {
                  type: "stock",
                  productId: draft.id,
                  quantity: delta,
                  reason: v.reason,
                },
                { ...target, field: v.reason ? "stock" : "reason" },
                `Ajustar ${v.name}: ${delta > 0 ? "+" : ""}${delta} unidades (${v.reason || "falta motivo"})`,
              );
          }
        }
        if (sheet === "campaigns" && changed("name", "brand", "due"))
          add(
            {
              type: draft.fresh ? "campaign" : "editCampaign",
              campaign: {
                id: draft.id,
                name: v.name,
                brand: v.brand,
                due: v.due,
              },
            },
            target,
            `${draft.fresh ? "Crear" : "Editar"} campaña: ${v.name}`,
          );
        if (sheet === "invoices") {
          if (changed("campaignId", "amount", "due", "notes"))
            add(
              {
                type: draft.fresh ? "invoice" : "editInvoice",
                id: draft.id,
                campaignId: v.campaignId,
                amount: numeric(v.amount),
                due: v.due,
                notes: v.notes,
              },
              target,
              "Guardar factura",
            );
          if (v.charge)
            add(
              {
                type: "supplierPayment",
                id: draft.token,
                invoiceId: draft.id,
                amount: numeric(v.charge),
                date: v.paymentDate,
              },
              { ...target, field: "charge" },
              `Pagar a marca: ${clp(numeric(v.charge))} · ${v.paymentDate}`,
            );
        }
        if (sheet === "sales") {
          if (
            changed("clientId", "date", "campaignId", "lines", "installments")
          ) {
            const lines = JSON.parse(
              v.lines,
            ) as State["sales"][number]["lines"];
            const total = lines.reduce(
              (sum, l) => sum + l.quantity * l.price,
              0,
            );
            const installments = JSON.parse(
              v.installments,
            ) as State["sales"][number]["installments"];
            add(
              {
                type: draft.fresh ? "sale" : "editSale",
                id: draft.id,
                clientId: v.clientId,
                date: v.date,
                campaignId: v.campaignId || undefined,
                lines,
                installments: installments.length
                  ? installments
                  : [{ due: v.date, amount: total }],
                ...(draft.fresh ? { payment: 0 } : {}),
              },
              target,
              `${draft.fresh ? "Crear" : "Editar"} pedido (${clp(total)})`,
            );
          }
          const sale = s.sales.find((sale) => sale.id === draft.id);
          const initial =
            sale?.status ??
            ((JSON.parse(v.lines) as { source: string }[]).some(
              (l) => l.source === "campaign",
            )
              ? "Solicitado"
              : "Recibido");
          const statuses = ["Solicitado", "Recibido", "Entregado"];
          if (changed("delivery") && v.delivery && v.delivery !== initial) {
            if (statuses.indexOf(v.delivery) < statuses.indexOf(initial))
              throw new Error(
                "El pedido solo puede avanzar al siguiente estado.",
              );
            for (
              let i = statuses.indexOf(initial) + 1;
              i <= statuses.indexOf(v.delivery);
              i++
            )
              add(
                { type: "status", saleId: draft.id, status: statuses[i] },
                { ...target, field: "delivery" },
                `Entrega: ${statuses[i]}`,
              );
          }
          if (v.charge)
            add(
              {
                type: "payment",
                id: draft.token,
                clientId: v.clientId,
                saleId: draft.id,
                amount: numeric(v.charge),
                date: v.paymentDate,
                method: v.method,
              },
              { ...target, field: "charge" },
              `Cobrar ${clp(numeric(v.charge))} · ${v.method} · ${v.paymentDate}`,
            );
        }
      } catch (error) {
        if (error instanceof SheetError) throw error;
        throw new SheetError(
          error instanceof Error ? error.message : "Revisa esta fila.",
          target,
        );
      }
    }
  operations.forEach((op) => add(op.command, op.target, op.label));
  targets.forEach((target, index) => {
    const row = rowsFor(s, target.sheet).find((r) => r.id === target.id);
    const values = {
      ...row?.values,
      ...drafts.find((d) => d.sheet === target.sheet && d.id === target.id)
        ?.patch,
    };
    const client =
      drafts.find((d) => d.sheet === "clients" && d.id === values.clientId)
        ?.patch.name || s.clients.find((c) => c.id === values.clientId)?.name;
    const name =
      values.name ||
      (client && `${client}, ${values.date}`) ||
      values.client ||
      "";
    if (name) labels[index] = `${name}: ${labels[index]}`;
  });
  if (!commands.length) throw new SheetError("No hay cambios para guardar.");
  try {
    const next = executeBatch(s, commands);
    return { commands, targets, labels, next };
  } catch (error) {
    throw new SheetError(
      error instanceof Error ? error.message : "Revisa los cambios.",
      error instanceof BatchError && error.operationIndex !== undefined
        ? targets[error.operationIndex]
        : undefined,
    );
  }
}

export function safeClipboard(value: string) {
  return /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
}
export function encodeTsv(rows: string[][]) {
  return rows
    .map((row) =>
      row
        .map((raw) => {
          const value = safeClipboard(raw);
          return /[\t\n\r"]/.test(value)
            ? `"${value.replace(/"/g, '""')}"`
            : value;
        })
        .join("\t"),
    )
    .join("\n");
}
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [],
    row: string[] = [];
  let cell = "",
    quoted = false;
  const input = text.replace(/\r\n/g, "\n");
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === '"' && (quoted || !cell)) {
      if (quoted && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (char === "\t" || char === "\n")) {
      row.push(cell);
      cell = "";
      if (char === "\n") {
        rows.push([...row]);
        row.length = 0;
      }
    } else cell += char;
  }
  if (quoted) throw new Error("El bloque pegado tiene comillas sin cerrar.");
  if (cell || row.length || !rows.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
