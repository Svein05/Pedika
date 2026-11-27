import { describe, expect, it } from "vitest";
import {
  balance,
  demoState,
  execute,
  paidSale,
  today,
  type Command,
} from "../src/domain";
import { passwordRules, validPassword } from "../src/password";

const order = (id: string): Extract<Command, { type: "sale" }> => ({
  type: "sale",
  id,
  clientId: "c1",
  date: today(),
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
  installments: [{ due: today(), amount: 1000 }],
});
describe("payments within orders", () => {
  it("pays only the selected order while older debt remains outstanding", () => {
    let s = execute(demoState(), order("new"));
    const olderBalance = balance(s, s.sales[0]);
    s = execute(s, {
      type: "payment",
      id: "payment",
      clientId: "c1",
      saleId: "new",
      amount: 600,
      date: today(),
      method: "Transferencia",
    });
    expect(balance(s, s.sales[0])).toBe(olderBalance);
    expect(paidSale(s, "new")).toBe(600);
    expect(
      balance(
        s,
        s.sales.find((v) => v.id === "new")!,
      ),
    ).toBe(400);
  });
  it("applies an initial full payment to its new order", () => {
    const before = demoState();
    const s = execute(before, { ...order("new"), payment: 1000 });
    expect(
      balance(
        s,
        s.sales.find((v) => v.id === "new")!,
      ),
    ).toBe(0);
    expect(balance(s, s.sales[0])).toBe(balance(before, before.sales[0]));
  });
  it("rejects another client’s order and order overpayments", () => {
    const s = execute(demoState(), order("new"));
    const payment = {
      type: "payment" as const,
      id: "p",
      saleId: "new",
      clientId: "c2",
      amount: 100,
      date: today(),
      method: "Otro" as const,
    };
    expect(() => execute(s, payment)).toThrow("no pertenece");
    expect(() =>
      execute(s, { ...payment, clientId: "c1", amount: 1001 }),
    ).toThrow("saldo de este pedido");
  });
  it("retains existing allocations on payment reversal", () => {
    let s = execute(demoState(), { ...order("new"), payment: 1000 });
    s = execute(s, {
      type: "reversePayment",
      paymentId: "new-initial",
      reason: "Corrección",
    });
    expect(
      balance(
        s,
        s.sales.find((v) => v.id === "new")!,
      ),
    ).toBe(1000);
    expect(s.payments.find((p) => p.id === "new-initial")?.allocations).toEqual(
      [{ saleId: "new", amount: 1000 }],
    );
  });
});
describe("campaign lifecycle", () => {
  it("archives without deleting orders, stock or balances; reopening permits new orders", () => {
    let s = execute(demoState(), {
      ...order("campaign-order"),
      campaignId: "cam1",
    });
    const before = structuredClone(s);
    s = execute(s, {
      type: "archiveCampaign",
      campaignId: "cam1",
      archive: true,
    });
    expect(s.campaigns[0].archivedAt).toBeTruthy();
    expect(s.sales).toEqual(before.sales);
    expect(s.products).toEqual(before.products);
    expect(s.payments).toEqual(before.payments);
    expect(() =>
      execute(s, { ...order("blocked"), campaignId: "cam1" }),
    ).toThrow("terminada");
    s = execute(s, {
      type: "archiveCampaign",
      campaignId: "cam1",
      archive: false,
    });
    expect(
      execute(s, { ...order("allowed"), campaignId: "cam1" }).sales.at(-1)
        ?.campaignId,
    ).toBe("cam1");
  });
  it("keeps payments available for archived campaign orders", () => {
    let s = execute(demoState(), {
      ...order("campaign-order"),
      campaignId: "cam1",
    });
    s = execute(s, {
      type: "archiveCampaign",
      campaignId: "cam1",
      archive: true,
    });
    s = execute(s, {
      type: "payment",
      id: "pay",
      clientId: "c1",
      saleId: "campaign-order",
      amount: 1000,
      date: today(),
      method: "Otro",
    });
    expect(paidSale(s, "campaign-order")).toBe(1000);
  });
  it("rejects mixing campaigns within one new order", () => {
    let s = execute(demoState(), {
      type: "campaign",
      campaign: {
        id: "cam2",
        name: "Campaña 19",
        brand: "Ésika",
        due: today(),
      },
    });
    expect(() =>
      execute(s, {
        ...order("mixed"),
        campaignId: "cam1",
        lines: [
          { ...order("x").lines[0], source: "campaign", campaignId: "cam2" },
        ],
      }),
    ).toThrow("una sola campaña");
  });
});
describe("registration password rules", () => {
  it("requires every displayed rule and accepts accented letters", () => {
    expect(validPassword("Árbol123!")).toBe(true);
    for (const password of [
      "Ab1!",
      "password1!",
      "PASSWORD1!",
      "Password!!",
      "Password12",
      "Password12 ",
    ])
      expect(validPassword(password)).toBe(false);
    expect(passwordRules).toHaveLength(5);
  });
});
