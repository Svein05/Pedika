import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  balance,
  clientBalance,
  demoState,
  execute,
  invoiceBalance,
  overdue,
  paidSale,
  type Command,
} from "../src/domain";
const sale = (
  id: string,
  extra: Partial<Extract<Command, { type: "sale" }>> = {},
): Extract<Command, { type: "sale" }> => ({
  type: "sale",
  id,
  clientId: "c1",
  date: "2026-11-26",
  lines: [
    {
      productId: "p1",
      quantity: 1,
      price: 1000,
      cost: 600,
      source: "stock",
      campaignId: "",
    },
  ],
  payment: 0,
  installments: [{ due: "2026-11-27", amount: 1000 }],
  ...extra,
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-26T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());
describe("business rules", () => {
  it("pays the specified older order without spilling into another sale", () => {
    let s = demoState();
    s = execute(s, sale("new"));
    s = execute(s, {
      type: "payment",
      id: "pay",
      clientId: "c1",
      saleId: "s1",
      amount: 14990,
      date: "2026-11-26",
      method: "Efectivo",
    });
    expect(
      balance(
        s,
        s.sales.find((v) => v.id === "s1")!,
      ),
    ).toBe(0);
    expect(paidSale(s, "new")).toBe(0);
  });
  it("keeps data unchanged when stock fails, including repeated product lines", () => {
    const s = demoState();
    const before = structuredClone(s);
    expect(() =>
      execute(
        s,
        sale("bad", {
          lines: [sale("x").lines[0], { ...sale("x").lines[0], quantity: 20 }],
        }),
      ),
    ).toThrow("Stock insuficiente");
    expect(s).toEqual(before);
  });
  it("rejects overpayments and duplicate sales", () => {
    const s = demoState();
    expect(() =>
      execute(s, {
        type: "payment",
        id: "pay",
        clientId: "c1",
        saleId: "s1",
        amount: 999999,
        date: "2026-11-26",
        method: "Otro",
      }),
    ).toThrow("supera");
    expect(() => execute(s, sale("s1"))).toThrow("ya existe");
  });
  it("requires complete installment totals and valid dates", () => {
    expect(() =>
      execute(
        demoState(),
        sale("bad", { installments: [{ due: "2026-11-27", amount: 900 }] }),
      ),
    ).toThrow("sumar");
    expect(() =>
      execute(
        demoState(),
        sale("bad", { installments: [{ due: "2026-11-25", amount: 1000 }] }),
      ),
    ).toThrow("anterior");
  });
  it("computes overdue portions after payments", () => {
    let s = execute(
      demoState(),
      sale("new", {
        clientId: "c3",
        installments: [
          { due: "2026-11-26", amount: 600 },
          { due: "2026-12-01", amount: 400 },
        ],
      }),
    );
    s = execute(s, {
      type: "payment",
      id: "p",
      clientId: "c3",
      saleId: "new",
      amount: 200,
      date: "2026-11-26",
      method: "Otro",
    });
    expect(
      overdue(
        s,
        s.sales.find((v) => v.id === "new")!,
        "2026-11-27",
      ),
    ).toBe(400);
  });
  it("reverses payments without deleting history", () => {
    const s = execute(demoState(), {
      type: "reversePayment",
      paymentId: "s1-initial",
      reason: "Monto incorrecto",
    });
    expect(clientBalance(s, "c1")).toBe(24990);
    expect(s.payments[0].reversed).toBe(true);
    expect(() =>
      execute(s, {
        type: "reversePayment",
        paymentId: "s1-initial",
        reason: "Otra vez",
      }),
    ).toThrow("ya fue");
  });
  it("restores stock only once when cancelling", () => {
    let s = execute(demoState(), sale("new"));
    const quantity = s.products[0].stock;
    s = execute(s, {
      type: "cancel",
      saleId: "new",
      reason: "Cliente canceló",
    });
    expect(s.products[0].stock).toBe(quantity + 1);
    expect(() =>
      execute(s, { type: "cancel", saleId: "new", reason: "Otra vez" }),
    ).toThrow("ya está");
  });
  it("requires reversing allocations before cancelling a paid sale", () => {
    expect(() =>
      execute(demoState(), {
        type: "cancel",
        saleId: "s1",
        reason: "Devolución",
      }),
    ).toThrow("Revierte");
  });
  it("does not deduct campaign orders from home stock", () => {
    const before = demoState();
    const s = execute(
      before,
      sale("campaign", {
        lines: [
          { ...sale("x").lines[0], source: "campaign", campaignId: "cam1" },
        ],
      }),
    );
    expect(s.products[0].stock).toBe(before.products[0].stock);
    expect(s.sales.at(-1)?.status).toBe("Solicitado");
  });
  it("rejects cross-brand campaign items and negative stock adjustments", () => {
    expect(() =>
      execute(
        demoState(),
        sale("bad", {
          lines: [
            {
              ...sale("x").lines[0],
              productId: "p2",
              source: "campaign",
              campaignId: "cam1",
            },
          ],
        }),
      ),
    ).toThrow("misma marca");
    expect(() =>
      execute(demoState(), {
        type: "stock",
        productId: "p1",
        quantity: -999,
        reason: "Ajuste",
      }),
    ).toThrow("unidades");
  });
  it("only advances deliveries one stage at a time", () => {
    expect(() =>
      execute(demoState(), {
        type: "status",
        saleId: "s1",
        status: "Solicitado",
      }),
    ).toThrow("siguiente");
    const s = execute(demoState(), {
      type: "status",
      saleId: "s1",
      status: "Entregado",
    });
    expect(s.sales[0].status).toBe("Entregado");
  });
  it("tracks actual supplier invoices and reversals", () => {
    let s = execute(demoState(), {
      type: "invoice",
      id: "i",
      campaignId: "cam1",
      amount: 10000,
      due: "2026-12-01",
      notes: "Incluye despacho",
    });
    s = execute(s, {
      type: "supplierPayment",
      id: "sp",
      invoiceId: "i",
      amount: 4000,
      date: "2026-11-26",
    });
    expect(invoiceBalance(s, s.invoices[0])).toBe(6000);
    expect(() =>
      execute(s, {
        type: "supplierPayment",
        id: "sp2",
        invoiceId: "i",
        amount: 7000,
        date: "2026-11-26",
      }),
    ).toThrow("supera");
    s = execute(s, {
      type: "reverseSupplierPayment",
      paymentId: "sp",
      reason: "Error",
    });
    expect(invoiceBalance(s, s.invoices[0])).toBe(10000);
  });
  it("preserves product descriptions and prices on historical sales", () => {
    const s = execute(demoState(), sale("new"));
    s.products[0].name = "Nuevo nombre";
    expect(s.sales.at(-1)?.lines[0].name).toBe("Perfume floral");
  });
  it("rejects fractional CLP and invalid dates", () => {
    expect(() =>
      execute(demoState(), {
        type: "payment",
        id: "p",
        clientId: "c1",
        saleId: "s1",
        amount: 1.5,
        date: "2026-11-26",
        method: "Otro",
      }),
    ).toThrow();
    expect(() =>
      execute(demoState(), sale("bad", { date: "2026-02-30" })),
    ).toThrow();
  });
});
