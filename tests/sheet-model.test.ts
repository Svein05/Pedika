import { describe, expect, it } from "vitest";
import {
  demoState,
  execute,
  paidSale,
  today,
  type Command,
} from "../src/domain";
import { changedRecords, executeBatch } from "../src/batch";
import {
  blankRow,
  compileDrafts,
  editable,
  numeric,
  parsePastedValue,
  parseTsv,
  rowsFor,
  columns,
  encodeTsv,
  type Draft,
} from "../src/sheet-model";

const draft = (
  sheet: Draft["sheet"],
  id: string,
  patch: Record<string, string>,
  fresh = false,
): Draft => ({ sheet, id, patch, token: `operation-${id}`, fresh });
const edit = (s = demoState()): Extract<Command, { type: "editSale" }> => {
  const sale = s.sales.find((v) => v.id === "s2")!;
  return {
    type: "editSale",
    id: sale.id,
    clientId: sale.clientId,
    date: sale.date,
    lines: sale.lines.map((l) => ({ ...l, quantity: 3 })),
    installments: [{ due: today(), amount: sale.lines[0].price * 3 }],
  };
};
const unpaid = () => {
  const s = demoState();
  s.payments = s.payments.map((p) => ({ ...p, reversed: true }));
  return s;
};
describe("safe sheet domain commands", () => {
  it("edits a pending order, reconciles stock once, and records only one audit event", () => {
    const s = unpaid(),
      old = s.sales.find((v) => v.id === "s2")!,
      p = s.products.find((p) => p.id === old.lines[0].productId)!;
    const next = execute(s, edit(s));
    expect(next.products.find((x) => x.id === p.id)!.stock).toBe(
      p.stock + old.lines[0].quantity - 3,
    );
    expect(next.sales.filter((v) => v.id === old.id)).toHaveLength(1);
    expect(next.events.length).toBe(s.events.length + 1);
    expect(next.sales.find((v) => v.id === old.id)!.status).toBe(old.status);
    expect(next.payments).toEqual(s.payments);
    expect(s.products.find((x) => x.id === p.id)!.stock).toBe(p.stock);
  });
  it("rejects paid, delivered, cancelled and archived order corrections", () => {
    expect(() => execute(demoState(), edit())).toThrow(/sin pagos/);
    const s = unpaid();
    s.sales.find((v) => v.id === "s2")!.status = "Entregado";
    expect(() => execute(s, edit(s))).toThrow(/no entregados/);
    s.sales.find((v) => v.id === "s2")!.status = "Cancelado";
    expect(() => execute(s, edit(s))).toThrow();
    s.sales.find((v) => v.id === "s2")!.status = "Solicitado";
    s.sales.find((v) => v.id === "s2")!.campaignId = "cam1";
    s.campaigns[0].archivedAt = "now";
    expect(() => execute(s, edit(s))).toThrow(/Reabre/);
  });
  it("rejects shortages and mismatched installments without mutating the original", () => {
    const s = unpaid(),
      original = structuredClone(s),
      c = edit(s);
    c.lines[0].quantity = 10000;
    expect(() => execute(s, c)).toThrow(/Stock insuficiente/);
    expect(s).toEqual(original);
    expect(() =>
      execute(s, { ...edit(s), installments: [{ due: today(), amount: 1 }] }),
    ).toThrow(/cuotas/);
    expect(s).toEqual(original);
  });
  it("product changes preserve historical order snapshots and stock", () => {
    const s = demoState(),
      p = s.products[0];
    const next = execute(s, {
      type: "editProduct",
      product: { ...p, name: "Nuevo nombre", price: 100 },
    });
    expect(next.products[0].stock).toBe(p.stock);
    expect(next.sales).toEqual(s.sales);
  });
  it("locks used brands and paid invoice amounts while allowing notes", () => {
    let s = execute(demoState(), {
      type: "invoice",
      id: "i",
      campaignId: "cam1",
      amount: 1000,
      due: today(),
      notes: "",
    });
    expect(() =>
      execute(s, {
        type: "editCampaign",
        campaign: { ...s.campaigns[0], brand: "Otra" },
      }),
    ).toThrow(/marca/);
    s = execute(s, {
      type: "supplierPayment",
      id: "sp",
      invoiceId: "i",
      amount: 500,
      date: today(),
    });
    expect(() =>
      execute(s, { ...s.invoices[0], type: "editInvoice", amount: 2000 }),
    ).toThrow(/Revierte/);
    expect(
      execute(s, { ...s.invoices[0], type: "editInvoice", notes: "Referencia" })
        .invoices[0].notes,
    ).toBe("Referencia");
  });
});
describe("draft compilation and batch boundaries", () => {
  it("rejects batches exceeding forty changed records", () => {
    const s = demoState();
    const commands: Command[] = Array.from({ length: 19 }, (_, i) => ({
      type: "client",
      client: { id: `new${i}`, name: `Clienta ${i}`, phone: "", notes: "" },
    }));
    commands.push({
      type: "sale",
      id: "large-batch-sale",
      clientId: "c1",
      date: today(),
      lines: [
        {
          productId: "p1",
          quantity: 1,
          price: 1000,
          cost: 500,
          source: "stock",
          campaignId: "",
        },
      ],
      payment: 1000,
      installments: [{ due: today(), amount: 1000 }],
    });
    expect(() => executeBatch(s, commands)).toThrow(/demasiados registros/);
    expect(s.clients.some((c) => c.id === "new0")).toBe(false);
  });
  it("accepts dates copied with Chilean formatting", () => {
    expect(parsePastedValue(demoState(), columns.sales[1], "9/12/2026")).toBe(
      "2026-12-09",
    );
    expect(parsePastedValue(demoState(), columns.sales[1], "29-11-2026")).toBe(
      "2026-11-29",
    );
  });
  it("creates related clients and orders across sheets in dependency order", () => {
    const s = demoState(),
      lines = [
        {
          productId: "p1",
          quantity: 1,
          price: 1000,
          cost: 500,
          source: "stock",
          campaignId: "",
        },
      ];
    const result = compileDrafts(
      s,
      [
        draft(
          "sales",
          "new-sale",
          {
            ...blankRow("sales"),
            clientId: "new-client",
            lines: JSON.stringify(lines),
          },
          true,
        ),
        draft(
          "clients",
          "new-client",
          {
            ...blankRow("clients"),
            name: "Nueva clienta",
            phone: "",
            notes: "",
          },
          true,
        ),
      ],
      [],
    );
    expect(result.commands.map((c) => c.type)).toEqual(["client", "sale"]);
    expect(result.next.sales.find((v) => v.id === "new-sale")!.status).toBe(
      "Recibido",
    );
  });
  it("marks delivered through valid transitions and charges only that order", () => {
    const s = demoState(),
      result = compileDrafts(
        s,
        [
          draft("sales", "s1", {
            delivery: "Entregado",
            charge: "14990",
            paymentDate: today(),
            method: "Efectivo",
          }),
        ],
        [],
      );
    expect(result.next.sales.find((v) => v.id === "s1")!.status).toBe(
      "Entregado",
    );
    expect(paidSale(result.next, "s1")).toBe(24990);
    expect(paidSale(result.next, "s2")).toBe(paidSale(s, "s2"));
    expect(
      rowsFor(result.next, "sales").find((r) => r.id === "s1")!.values
        .completed,
    ).toBe("Sí");
  });
  it("requires a stock adjustment reason and compiles it as an audited command", () => {
    const s = demoState();
    expect(() =>
      compileDrafts(s, [draft("products", "p1", { stock: "10" })], []),
    ).toThrow();
    const result = compileDrafts(
      s,
      [draft("products", "p1", { stock: "10", reason: "Conteo físico" })],
      [],
    );
    expect(result.commands.map((c) => c.type)).toEqual(["stock"]);
    expect(result.next.products[0].stock).toBe(10);
  });
  it("validates whole batches and bounds operations and changed records", () => {
    const s = demoState(),
      old = structuredClone(s),
      command: Command = {
        type: "client",
        client: { id: "new", name: "Nueva", phone: "", notes: "" },
      };
    expect(() =>
      executeBatch(s, [
        command,
        {
          type: "payment",
          id: "bad",
          clientId: "c1",
          saleId: "s1",
          date: today(),
          amount: 9999999,
          method: "Otro",
        },
      ]),
    ).toThrow();
    expect(s).toEqual(old);
    expect(() =>
      executeBatch(
        s,
        Array.from({ length: 21 }, () => command),
      ),
    ).toThrow(/20/);
    expect(changedRecords(s, executeBatch(s, [command]))).toHaveLength(2);
  });
  it("parses CLP amounts without accepting decimals and rejects ambiguous names", () => {
    expect(numeric("$ 12.990")).toBe(12990);
    expect(() => numeric("1.5")).toThrow();
    expect(() => numeric("1,50")).toThrow();
    const s = demoState();
    s.clients.push({ ...s.clients[0], id: "duplicate" });
    expect(() =>
      parsePastedValue(s, columns.sales[0], s.clients[0].name),
    ).toThrow(/ambig/);
    expect(editable(s, "sales", "s1", "date")).toBe(false);
  });
  it("round-trips multiline tabular notes and neutralizes formulas on copy", () => {
    const text = encodeTsv([
      ["Nombre", "línea 1\nlínea 2", '=HYPERLINK("x")'],
      ["Otro", "a\tb", "normal"],
    ]);
    expect(parseTsv(text)).toEqual([
      ["Nombre", "línea 1\nlínea 2", '\'=HYPERLINK("x")'],
      ["Otro", "a\tb", "normal"],
    ]);
    expect(() => parseTsv('"sin cierre')).toThrow();
  });
});
