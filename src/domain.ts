import { z } from "zod";

const text = z.string().trim().min(1).max(160);
const id = z.string().min(1).max(100);
const money = z.number().int().min(0).max(1_000_000_000);
const positive = money.refine(
  (n) => n > 0,
  "El monto debe ser mayor que cero.",
);
const date = z.iso.date();
export const clientSchema = z.object({
  id,
  name: text,
  phone: z.string().max(30),
  notes: z.string().max(2000),
});
export const productSchema = z.object({
  id,
  name: text,
  brand: text,
  variant: z.string().max(100),
  price: money,
  cost: money,
  stock: z.number().int().min(0).max(100000),
});
export const campaignSchema = z.object({
  id,
  brand: text,
  name: text,
  due: date,
  archivedAt: z.string().optional(),
});
const lineSchema = z.object({
  productId: id,
  quantity: z.number().int().min(1).max(10000),
  price: money,
  cost: money,
  source: z.enum(["stock", "campaign"]),
  campaignId: z.string().max(100),
});
export const commandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("profile"), name: text }),
  z.object({ type: z.literal("client"), client: clientSchema }),
  z.object({ type: z.literal("product"), product: productSchema }),
  z.object({
    type: z.literal("editProduct"),
    product: productSchema.omit({ stock: true }),
  }),
  z.object({
    type: z.literal("editCampaign"),
    campaign: campaignSchema.omit({ archivedAt: true }),
  }),
  z.object({
    type: z.literal("editInvoice"),
    id,
    campaignId: id,
    amount: positive,
    due: date,
    notes: z.string().max(2000),
  }),
  z.object({
    type: z.literal("editSale"),
    id,
    clientId: id,
    campaignId: id.optional(),
    date,
    lines: z.array(lineSchema).min(1).max(20),
    installments: z
      .array(z.object({ due: date, amount: positive }))
      .min(1)
      .max(60),
  }),
  z.object({
    type: z.literal("stock"),
    productId: id,
    quantity: z
      .number()
      .int()
      .min(-100000)
      .max(100000)
      .refine((n) => n !== 0),
    reason: text,
  }),
  z.object({ type: z.literal("campaign"), campaign: campaignSchema }),
  z.object({
    type: z.literal("archiveCampaign"),
    campaignId: id,
    archive: z.boolean(),
  }),
  z.object({
    type: z.literal("sale"),
    id,
    clientId: id,
    campaignId: id.optional(),
    date,
    lines: z.array(lineSchema).min(1).max(20),
    payment: money,
    installments: z.array(z.object({ due: date, amount: positive })).max(60),
  }),
  z.object({
    type: z.literal("payment"),
    id,
    clientId: id,
    saleId: id,
    amount: positive,
    date,
    method: z.enum(["Transferencia", "Efectivo", "Otro"]),
  }),
  z.object({ type: z.literal("reversePayment"), paymentId: id, reason: text }),
  z.object({
    type: z.literal("status"),
    saleId: id,
    status: z.enum(["Solicitado", "Recibido", "Entregado"]),
  }),
  z.object({ type: z.literal("cancel"), saleId: id, reason: text }),
  z.object({
    type: z.literal("invoice"),
    id,
    campaignId: id,
    amount: positive,
    due: date,
    notes: z.string().max(2000),
  }),
  z.object({
    type: z.literal("supplierPayment"),
    id,
    invoiceId: id,
    amount: positive,
    date,
  }),
  z.object({
    type: z.literal("reverseSupplierPayment"),
    paymentId: id,
    reason: text,
  }),
]);
export type Command = z.infer<typeof commandSchema>;
export type Client = z.infer<typeof clientSchema>;
export type Product = z.infer<typeof productSchema>;
export type Campaign = z.infer<typeof campaignSchema>;
export interface Sale {
  id: string;
  clientId: string;
  campaignId?: string;
  date: string;
  lines: (z.infer<typeof lineSchema> & {
    name: string;
    brand: string;
    variant: string;
  })[];
  total: number;
  status: "Solicitado" | "Recibido" | "Entregado" | "Cancelado";
  installments: { due: string; amount: number }[];
}
export interface Payment {
  id: string;
  clientId: string;
  amount: number;
  date: string;
  method: string;
  allocations: { saleId: string; amount: number }[];
  reversed?: boolean;
}
export interface Invoice {
  id: string;
  campaignId: string;
  amount: number;
  due: string;
  notes: string;
}
export interface SupplierPayment {
  id: string;
  invoiceId: string;
  amount: number;
  date: string;
  reversed?: boolean;
}
export interface Event {
  id: string;
  date: string;
  description: string;
}
export interface State {
  name: string;
  clients: Client[];
  products: Product[];
  campaigns: Campaign[];
  sales: Sale[];
  payments: Payment[];
  invoices: Invoice[];
  supplierPayments: SupplierPayment[];
  events: Event[];
}
export const collections = [
  "clients",
  "products",
  "campaigns",
  "sales",
  "payments",
  "invoices",
  "supplierPayments",
  "events",
] as const;
export const emptyState = (): State => ({
  name: "",
  clients: [],
  products: [],
  campaigns: [],
  sales: [],
  payments: [],
  invoices: [],
  supplierPayments: [],
  events: [],
});
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const clp = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(value);
export const paidSale = (s: State, saleId: string) =>
  s.payments
    .filter((p) => !p.reversed)
    .flatMap((p) => p.allocations)
    .filter((a) => a.saleId === saleId)
    .reduce((n, a) => n + a.amount, 0);
export const balance = (s: State, sale: Sale) =>
  sale.status === "Cancelado" ? 0 : sale.total - paidSale(s, sale.id);
export const clientBalance = (s: State, clientId: string) =>
  s.sales
    .filter((v) => v.clientId === clientId)
    .reduce((n, v) => n + balance(s, v), 0);
export const invoiceBalance = (s: State, invoice: Invoice) =>
  invoice.amount -
  s.supplierPayments
    .filter((p) => p.invoiceId === invoice.id && !p.reversed)
    .reduce((n, p) => n + p.amount, 0);
export function overdue(s: State, sale: Sale, day = today()) {
  if (sale.status === "Cancelado") return 0;
  return Math.max(
    0,
    sale.installments
      .filter((i) => i.due < day)
      .reduce((n, i) => n + i.amount, 0) - paidSale(s, sale.id),
  );
}
function requireValue<T>(value: T | undefined, message: string): T {
  if (!value) throw new Error(message);
  return value;
}
function unique(items: { id: string }[], value: string) {
  if (items.some((i) => i.id === value))
    throw new Error("Este registro ya existe.");
}
function applyPayment(
  s: State,
  payment: Omit<Payment, "allocations">,
  saleId: string,
) {
  unique(s.payments, payment.id);
  const sale = requireValue(
    s.sales.find((v) => v.id === saleId && v.clientId === payment.clientId),
    "El pedido no pertenece a este cliente.",
  );
  if (payment.amount > balance(s, sale))
    throw new Error("El pago supera el saldo de este pedido.");
  s.payments.push({
    ...payment,
    allocations: [{ saleId, amount: payment.amount }],
  });
}
export function execute(
  previous: State,
  input: Command,
  timestamp = new Date().toISOString(),
): State {
  const c = commandSchema.parse(input);
  const s = structuredClone(previous);
  switch (c.type) {
    case "profile":
      s.name = c.name;
      break;
    case "client": {
      const existing = s.clients.findIndex((x) => x.id === c.client.id);
      if (existing < 0) s.clients.push(c.client);
      else s.clients[existing] = c.client;
      break;
    }
    case "product":
      unique(s.products, c.product.id);
      s.products.push(c.product);
      break;
    case "editProduct": {
      const product = requireValue(
        s.products.find((p) => p.id === c.product.id),
        "Producto inexistente.",
      );
      Object.assign(product, c.product);
      break;
    }
    case "editCampaign": {
      const campaign = requireValue(
        s.campaigns.find((v) => v.id === c.campaign.id),
        "Campaña inexistente.",
      );
      if (
        campaign.brand !== c.campaign.brand &&
        (s.sales.some(
          (v) =>
            v.campaignId === campaign.id ||
            v.lines.some((l) => l.campaignId === campaign.id),
        ) ||
          s.invoices.some((i) => i.campaignId === campaign.id))
      )
        throw new Error(
          "No se puede cambiar la marca de una campaña con pedidos o facturas.",
        );
      Object.assign(campaign, c.campaign);
      break;
    }
    case "editInvoice": {
      const invoice = requireValue(
        s.invoices.find((i) => i.id === c.id),
        "Factura inexistente.",
      );
      requireValue(
        s.campaigns.find((v) => v.id === c.campaignId),
        "Campaña inexistente.",
      );
      if (
        (invoice.amount !== c.amount || invoice.campaignId !== c.campaignId) &&
        s.supplierPayments.some(
          (p) => p.invoiceId === invoice.id && !p.reversed,
        )
      )
        throw new Error(
          "Revierte los pagos antes de cambiar el importe o la campaña de esta factura.",
        );
      Object.assign(invoice, {
        campaignId: c.campaignId,
        amount: c.amount,
        due: c.due,
        notes: c.notes,
      });
      break;
    }
    case "editSale": {
      const sale = requireValue(
        s.sales.find((v) => v.id === c.id),
        "Pedido inexistente.",
      );
      if (
        !["Solicitado", "Recibido"].includes(sale.status) ||
        paidSale(s, sale.id) > 0
      )
        throw new Error(
          "Solo puedes editar pedidos sin pagos y todavía no entregados.",
        );
      const originalCampaign =
        sale.campaignId || sale.lines.find((l) => l.campaignId)?.campaignId;
      if (s.campaigns.find((v) => v.id === originalCampaign)?.archivedAt)
        throw new Error("Reabre la campaña antes de editar sus pedidos.");
      for (const line of sale.lines.filter((l) => l.source === "stock"))
        requireValue(
          s.products.find((p) => p.id === line.productId),
          "Producto inexistente.",
        ).stock += line.quantity;
      const index = s.sales.findIndex((v) => v.id === c.id);
      s.sales.splice(index, 1);
      // Reuse all order creation validations on a private working copy. No writes
      // or extra audit events escape if inventory, dates or installments fail.
      const rebuilt = execute(s, { ...c, type: "sale", payment: 0 }, timestamp);
      if (rebuilt.products.some((p) => p.stock > 100000))
        throw new Error("Revisa las unidades disponibles.");
      const replacement = rebuilt.sales.pop()!;
      replacement.status = sale.status;
      rebuilt.sales.splice(index, 0, replacement);
      s.products = rebuilt.products;
      s.sales = rebuilt.sales;
      break;
    }
    case "stock": {
      const product = requireValue(
        s.products.find((p) => p.id === c.productId),
        "Producto inexistente.",
      );
      if (product.stock + c.quantity < 0 || product.stock + c.quantity > 100000)
        throw new Error("Revisa las unidades disponibles.");
      product.stock += c.quantity;
      break;
    }
    case "campaign":
      unique(s.campaigns, c.campaign.id);
      s.campaigns.push(c.campaign);
      break;
    case "archiveCampaign": {
      const campaign = requireValue(
        s.campaigns.find((campaign) => campaign.id === c.campaignId),
        "Campaña inexistente.",
      );
      campaign.archivedAt = c.archive ? timestamp : undefined;
      break;
    }
    case "sale": {
      unique(s.sales, c.id);
      requireValue(
        s.clients.find((x) => x.id === c.clientId),
        "Selecciona un cliente.",
      );
      const campaignIds = new Set(
        c.lines.filter((l) => l.source === "campaign").map((l) => l.campaignId),
      );
      if (c.campaignId) campaignIds.add(c.campaignId);
      if (campaignIds.size > 1)
        throw new Error("Cada pedido debe pertenecer a una sola campaña.");
      const orderCampaignId = [...campaignIds][0];
      if (orderCampaignId) {
        const campaign = requireValue(
          s.campaigns.find((v) => v.id === orderCampaignId),
          "Campaña inexistente.",
        );
        if (campaign.archivedAt)
          throw new Error(
            "Esta campaña está terminada. Reábrela para agregar pedidos.",
          );
      }
      const lines = c.lines.map((line) => {
        const product = requireValue(
          s.products.find((p) => p.id === line.productId),
          "Selecciona un producto válido.",
        );
        if (line.source === "stock") {
          if (product.stock < line.quantity)
            throw new Error(`Stock insuficiente: ${product.name}.`);
          product.stock -= line.quantity;
        } else {
          const campaign = requireValue(
            s.campaigns.find((v) => v.id === line.campaignId),
            "Selecciona una campaña.",
          );
          if (
            campaign.brand.toLocaleLowerCase() !==
            product.brand.toLocaleLowerCase()
          )
            throw new Error(
              "El producto y la campaña deben pertenecer a la misma marca.",
            );
        }
        return {
          ...line,
          name: product.name,
          brand: product.brand,
          variant: product.variant,
        };
      });
      const total = lines.reduce((n, l) => n + l.price * l.quantity, 0);
      if (total <= 0 || total > 1_000_000_000 || c.payment > total)
        throw new Error("Revisa el total y el pago inicial.");
      if (c.installments.reduce((n, i) => n + i.amount, 0) !== total)
        throw new Error("Las cuotas deben sumar el total de la venta.");
      if (c.installments.some((i) => i.due < c.date))
        throw new Error("El vencimiento no puede ser anterior a la venta.");
      s.sales.push({
        id: c.id,
        clientId: c.clientId,
        campaignId: orderCampaignId,
        date: c.date,
        lines,
        total,
        installments: c.installments,
        status: lines.some((l) => l.source === "campaign")
          ? "Solicitado"
          : "Recibido",
      });
      // Initial payments always belong to the order being created.
      if (c.payment)
        applyPayment(
          s,
          {
            id: `${c.id}-initial`,
            clientId: c.clientId,
            amount: c.payment,
            date: c.date,
            method: "Otro",
          },
          c.id,
        );
      break;
    }
    case "payment":
      requireValue(
        s.clients.find((x) => x.id === c.clientId),
        "Cliente inexistente.",
      );
      applyPayment(s, c, c.saleId);
      break;
    case "reversePayment": {
      const p = requireValue(
        s.payments.find((p) => p.id === c.paymentId),
        "Pago inexistente.",
      );
      if (p.reversed) throw new Error("Este pago ya fue revertido.");
      p.reversed = true;
      break;
    }
    case "status": {
      const sale = requireValue(
        s.sales.find((v) => v.id === c.saleId),
        "Venta inexistente.",
      );
      const order = ["Solicitado", "Recibido", "Entregado"];
      if (
        sale.status === "Cancelado" ||
        order.indexOf(c.status) !== order.indexOf(sale.status) + 1
      )
        throw new Error("El pedido debe avanzar al siguiente estado.");
      sale.status = c.status;
      break;
    }
    case "cancel": {
      const sale = requireValue(
        s.sales.find((v) => v.id === c.saleId),
        "Venta inexistente.",
      );
      if (sale.status === "Cancelado")
        throw new Error("La venta ya está cancelada.");
      if (paidSale(s, sale.id) > 0)
        throw new Error(
          "Revierte los pagos y gestiona su devolución antes de cancelar.",
        );
      sale.lines
        .filter((l) => l.source === "stock")
        .forEach((l) => {
          requireValue(
            s.products.find((p) => p.id === l.productId),
            "Producto inexistente.",
          ).stock += l.quantity;
        });
      sale.status = "Cancelado";
      break;
    }
    case "invoice":
      unique(s.invoices, c.id);
      requireValue(
        s.campaigns.find((v) => v.id === c.campaignId),
        "Campaña inexistente.",
      );
      s.invoices.push(c);
      break;
    case "supplierPayment": {
      unique(s.supplierPayments, c.id);
      const invoice = requireValue(
        s.invoices.find((i) => i.id === c.invoiceId),
        "Factura inexistente.",
      );
      if (c.amount > invoiceBalance(s, invoice))
        throw new Error("El pago supera el saldo de la factura.");
      s.supplierPayments.push(c);
      break;
    }
    case "reverseSupplierPayment": {
      const p = requireValue(
        s.supplierPayments.find((p) => p.id === c.paymentId),
        "Pago inexistente.",
      );
      if (p.reversed) throw new Error("El pago ya fue revertido.");
      p.reversed = true;
      break;
    }
  }
  const labels: Record<Command["type"], string> = {
    profile: "Perfil actualizado",
    client: "Cliente guardado",
    product: "Producto registrado",
    editProduct: "Producto actualizado",
    editCampaign: "Campaña actualizada",
    editInvoice: "Factura actualizada",
    editSale: "Pedido corregido",
    stock: "Inventario ajustado",
    campaign: "Campaña creada",
    archiveCampaign:
      c.type === "archiveCampaign" && !c.archive
        ? "Campaña reabierta"
        : "Campaña terminada",
    sale: "Venta registrada",
    payment: "Pago recibido",
    reversePayment: "Pago revertido",
    status: "Pedido actualizado",
    cancel: "Venta cancelada",
    invoice: "Factura registrada",
    supplierPayment: "Pago a marca registrado",
    reverseSupplierPayment: "Pago a marca revertido",
  };
  s.events.push({
    id: crypto.randomUUID(),
    date: timestamp,
    description: `${labels[c.type]}${"reason" in c ? `: ${c.reason}` : ""}`,
  });
  return s;
}

export function demoState(): State {
  let s = emptyState();
  s = execute(s, { type: "profile", name: "Isabel" });
  for (const [i, name, phone] of [
    ["c1", "Carolina Muñoz", "56912345678"],
    ["c2", "Patricia Rojas", "56987654321"],
    ["c3", "Marcela Soto", ""],
  ] as const)
    s = execute(s, {
      type: "client",
      client: { id: i, name, phone, notes: "" },
    });
  s = execute(s, {
    type: "campaign",
    campaign: { id: "cam1", brand: "Ésika", name: "Campaña 18", due: today() },
  });
  const products = [
    {
      id: "p1",
      name: "Perfume floral",
      brand: "Ésika",
      variant: "50 ml",
      price: 24990,
      cost: 16000,
      stock: 5,
    },
    {
      id: "p2",
      name: "Labial hidratante",
      brand: "Avon",
      variant: "Rosa suave",
      price: 6990,
      cost: 4200,
      stock: 8,
    },
    {
      id: "p3",
      name: "Crema de manos",
      brand: "Natura",
      variant: "75 g",
      price: 8990,
      cost: 5500,
      stock: 3,
    },
  ];
  for (const product of products) s = execute(s, { type: "product", product });
  s = execute(s, {
    type: "sale",
    id: "s1",
    clientId: "c1",
    date: today(),
    lines: [
      {
        productId: "p1",
        quantity: 1,
        price: 24990,
        cost: 16000,
        source: "stock",
        campaignId: "",
      },
    ],
    payment: 10000,
    installments: [{ due: today(), amount: 24990 }],
  });
  s = execute(s, {
    type: "sale",
    id: "s2",
    clientId: "c2",
    date: today(),
    lines: [
      {
        productId: "p2",
        quantity: 2,
        price: 6990,
        cost: 4200,
        source: "stock",
        campaignId: "",
      },
    ],
    payment: 13980,
    installments: [{ due: today(), amount: 13980 }],
  });
  s = execute(s, {
    type: "sale",
    id: "s3",
    clientId: "c3",
    campaignId: "cam1",
    date: today(),
    lines: [
      {
        productId: "p1",
        quantity: 1,
        price: 24990,
        cost: 16000,
        source: "campaign",
        campaignId: "cam1",
      },
    ],
    payment: 0,
    installments: [{ due: today(), amount: 24990 }],
  });
  return s;
}
