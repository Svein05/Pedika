import { useState, type ReactNode } from "react";
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import {
  balance,
  clp,
  paidSale,
  today,
  type Command,
  type Sale,
  type State,
} from "./domain";
import { Select } from "./ui";

const dateLabel = (date: string) =>
  new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short" }).format(
    new Date(`${date}T12:00:00`),
  );
export const belongsToCampaign = (sale: Sale, id: string) =>
  sale.campaignId === id ||
  sale.lines.some(
    (line) => line.source === "campaign" && line.campaignId === id,
  );
export const isExtraOrder = (sale: Sale) =>
  !sale.campaignId &&
  !sale.lines.some((line) => line.source === "campaign" && line.campaignId);

export function CampaignOrders({
  s,
  busy,
  search,
  selected,
  select,
  newOrder,
  save,
  renderOrder,
}: {
  s: State;
  busy: boolean;
  search: string;
  selected: string | null;
  select: (id: string | null) => void;
  newOrder: () => void;
  save: (command: Command) => Promise<void>;
  renderOrder: (sale: Sale) => ReactNode;
}) {
  const [archived, setArchived] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState("");
  const campaign = s.campaigns.find((c) => c.id === selected);
  const matches = (text: string) =>
    text.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  const orderMatches = (sale: Sale) =>
    matches(
      `${s.clients.find((c) => c.id === sale.clientId)?.name} ${sale.lines.map((l) => `${l.name} ${l.brand}`).join(" ")}`,
    );
  const orders = s.sales.filter(
    (sale) => campaign && belongsToCampaign(sale, campaign.id),
  );
  async function archive(archive: boolean) {
    if (!campaign) return;
    try {
      await save({ type: "archiveCampaign", campaignId: campaign.id, archive });
      setFinishing(false);
      if (archive) {
        select(null);
        setArchived(false);
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo actualizar la campaña.",
      );
    }
  }
  if (campaign)
    return (
      <section className="campaign-detail">
        <div className="campaign-toolbar">
          <button
            className="inline-link"
            onClick={() => {
              select(null);
              setFinishing(false);
            }}
          >
            <ArrowLeft size={16} /> Campañas
          </button>
          <span className={`badge ${campaign.archivedAt ? "neutral" : "plum"}`}>
            {campaign.archivedAt ? "Archivada" : campaign.brand}
          </span>
          <span className="muted">Cierre {dateLabel(campaign.due)}</span>
          <div className="button-row">
            {campaign.archivedAt ? (
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => void archive(false)}
              >
                <RotateCcw size={16} /> Reabrir campaña
              </button>
            ) : (
              <>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => setFinishing(!finishing)}
                >
                  <Archive size={16} /> Terminar campaña
                </button>
                <button className="button" onClick={newOrder}>
                  <Plus size={17} /> Agregar pedido
                </button>
              </>
            )}
          </div>
        </div>
        {finishing && (
          <div className="archive-confirm">
            <div>
              <h2>¿Terminar esta campaña?</h2>
              <p>
                Pasará a Archivadas. Sus pedidos, pagos y saldos se conservan.
              </p>
            </div>
            <div className="button-row">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setFinishing(false)}
              >
                Volver
              </button>
              <button
                className="button"
                disabled={busy}
                onClick={() => void archive(true)}
              >
                Terminar y archivar
              </button>
            </div>
          </div>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="campaign-summary">
          <span>
            <strong>
              {orders.filter((v) => v.status !== "Cancelado").length}
            </strong>{" "}
            pedidos
          </span>
          <span>
            <strong>
              {clp(orders.reduce((n, v) => n + balance(s, v), 0))}
            </strong>{" "}
            por cobrar
          </span>
        </div>
        {orders.filter(orderMatches).map(renderOrder)}
        {!orders.filter(orderMatches).length && (
          <div className="empty-state">
            <CalendarDays size={28} />
            <h2>{search ? "Sin coincidencias" : "Agrega el primer pedido"}</h2>
            {!campaign.archivedAt && !search && (
              <button className="button" onClick={newOrder}>
                <Plus size={16} /> Agregar pedido
              </button>
            )}
          </div>
        )}
      </section>
    );
  const campaigns = s.campaigns.filter(
    (c) =>
      Boolean(c.archivedAt) === archived && matches(`${c.name} ${c.brand}`),
  );
  const extras = s.sales.filter(isExtraOrder).filter(orderMatches);
  return (
    <>
      <div className="orders-tabs" role="group" aria-label="Estado de campañas">
        <button
          className={!archived ? "selected" : ""}
          aria-pressed={!archived}
          onClick={() => setArchived(false)}
        >
          En curso
        </button>
        <button
          className={archived ? "selected" : ""}
          aria-pressed={archived}
          onClick={() => setArchived(true)}
        >
          <Archive size={15} /> Archivadas
        </button>
      </div>
      <div className="campaign-grid">
        {campaigns.map((c) => {
          const sales = s.sales.filter(
            (v) => belongsToCampaign(v, c.id) && v.status !== "Cancelado",
          );
          return (
            <button
              className="campaign-card"
              key={c.id}
              onClick={() => select(c.id)}
            >
              <div className="campaign-card-top">
                <span className="campaign-symbol">
                  <CalendarDays size={22} />
                </span>
                <span>{c.brand}</span>
                <ChevronRight size={18} />
              </div>
              <h2>{c.name}</h2>
              <p>Cierre {dateLabel(c.due)}</p>
              <div className="campaign-card-bottom">
                <span>{sales.length} pedidos</span>
                <strong>
                  {clp(sales.reduce((n, v) => n + balance(s, v), 0))} por cobrar
                </strong>
              </div>
            </button>
          );
        })}
      </div>
      {!campaigns.length && (
        <div className="empty-state">
          <CalendarDays size={28} />
          <h2>
            {search
              ? "Sin coincidencias"
              : archived
                ? "No hay campañas archivadas"
                : "Todavía no hay campañas en curso"}
          </h2>
        </div>
      )}
      {!archived && (
        <>
          <div className="section-title extras-heading">
            <h2>Pedidos extras</h2>
            <button className="button secondary" onClick={newOrder}>
              <Plus size={16} /> Agregar pedido extra
            </button>
          </div>
          {extras.map(renderOrder)}
          {!extras.length && (
            <p className="empty">
              Aquí aparecerán los pedidos que no pertenecen a una campaña.
            </p>
          )}
        </>
      )}
    </>
  );
}

export function OrderCard({
  sale,
  s,
  busy,
  save,
  cancel,
  reverse,
}: {
  sale: Sale;
  s: State;
  busy: boolean;
  save: (command: Command) => Promise<void>;
  cancel: () => void;
  reverse: (id: string) => void;
}) {
  const [paying, setPaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState("");
  const remaining = balance(s, sale);
  const payments = s.payments.filter((p) =>
    p.allocations.some((a) => a.saleId === sale.id),
  );
  let allocated = paidSale(s, sale.id);
  const installments = sale.installments.map((i) => {
    const paid = Math.min(allocated, i.amount);
    allocated -= paid;
    return { ...i, remaining: i.amount - paid };
  });
  return (
    <article className="panel order-card">
      <div className="order-heading">
        <div>
          <h2>{s.clients.find((c) => c.id === sale.clientId)?.name}</h2>
          <span className="order-date">{dateLabel(sale.date)}</span>
        </div>
        <span
          className={`badge ${sale.status === "Entregado" ? "green" : "neutral"}`}
        >
          {sale.status}
        </span>
        <div className="order-menu">
          <button
            className="icon-button"
            aria-label="Opciones del pedido"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <MoreHorizontal size={20} />
          </button>
          {menu && (
            <div className="order-menu-panel">
              <button
                onClick={() => {
                  setMenu(false);
                  setExpanded(true);
                }}
              >
                Ver cuotas y pagos
              </button>
              {sale.status !== "Cancelado" && (
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => {
                    setMenu(false);
                    cancel();
                  }}
                >
                  Cancelar / devolver pedido
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="order-products">
        {sale.lines.map((line, index) => (
          <div className="order-product" key={index}>
            <span className="order-quantity">{line.quantity}</span>
            <div>
              <strong>{line.name}</strong>
              <small>
                {[line.brand, line.variant].filter(Boolean).join(" · ")}
              </small>
            </div>
            <span>{clp(line.price * line.quantity)}</span>
          </div>
        ))}
      </div>
      <div className="order-footer">
        <div className="order-amount">
          <small>
            {remaining > 0
              ? "Pendiente"
              : sale.status === "Cancelado"
                ? "Cancelado"
                : "Pagado"}
          </small>
          <strong>{remaining > 0 ? clp(remaining) : clp(sale.total)}</strong>
          {remaining > 0 && <span>de {clp(sale.total)}</span>}
        </div>
        <div className="button-row">
          {(sale.status === "Solicitado" || sale.status === "Recibido") && (
            <button
              className="button secondary"
              disabled={busy}
              onClick={() =>
                void save({
                  type: "status",
                  saleId: sale.id,
                  status:
                    sale.status === "Solicitado" ? "Recibido" : "Entregado",
                }).catch((e) => setError(e.message))
              }
            >
              {sale.status === "Solicitado" ? "Recibido" : "Entregado"}
            </button>
          )}
          {remaining > 0 && (
            <button
              className="button"
              aria-expanded={paying}
              onClick={() => {
                setPaying(!paying);
                setError("");
              }}
            >
              Pagar
            </button>
          )}
          {sale.status !== "Cancelado" && (
            <button
              className="order-expand icon-button"
              aria-label={
                expanded ? "Ocultar cuotas y pagos" : "Ver cuotas y pagos"
              }
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <ChevronDown size={18} />
            </button>
          )}
        </div>
      </div>
      {paying && (
        <form
          className="order-payment"
          onSubmit={async (event) => {
            event.preventDefault();
            const f = new FormData(event.currentTarget);
            try {
              await save({
                type: "payment",
                id: crypto.randomUUID(),
                clientId: sale.clientId,
                saleId: sale.id,
                amount: Number(f.get("amount")),
                date: String(f.get("date")),
                method: String(f.get("method")) as
                  "Transferencia" | "Efectivo" | "Otro",
              });
              setPaying(false);
              setError("");
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "No se pudo guardar el pago.",
              );
            }
          }}
        >
          <div className="payment-heading">
            <h3>Pago de este pedido</h3>
            <button
              type="button"
              className="icon-button"
              aria-label="Cerrar pago"
              onClick={() => setPaying(false)}
            >
              <X size={17} />
            </button>
          </div>
          <div className="payment-fields">
            <label className="field">
              <span>Monto (CLP)</span>
              <input
                required
                name="amount"
                type="number"
                min="1"
                max={remaining}
                step="1"
                defaultValue={remaining}
              />
            </label>
            <label className="field">
              <span>Fecha</span>
              <input required name="date" type="date" defaultValue={today()} />
            </label>
            <Select label="Medio de pago" name="method">
              <option>Transferencia</option>
              <option>Efectivo</option>
              <option>Otro</option>
            </Select>
          </div>
          <div className="payment-actions">
            <button type="submit" className="button" disabled={busy}>
              Confirmar pago
            </button>
          </div>
        </form>
      )}
      {expanded && (
        <div className="order-history">
          <h3>{installments.length > 1 ? "Cuotas" : "Vencimiento"}</h3>
          {installments.map((i, index) => (
            <div className="installment-row" key={index}>
              <span>
                {installments.length > 1 ? `Cuota ${index + 1} · ` : ""}
                {dateLabel(i.due)}
              </span>
              <span>{clp(i.amount)}</span>
              <span
                className={`badge ${i.remaining === 0 ? "green" : "neutral"}`}
              >
                {i.remaining === 0 ? (
                  <>
                    <Check size={12} /> Pagada
                  </>
                ) : (
                  `${clp(i.remaining)} pendiente`
                )}
              </span>
            </div>
          ))}
          {payments.length > 0 && (
            <>
              <h3>Pagos</h3>
              {payments.map((p) => (
                <div className="installment-row" key={p.id}>
                  <span>
                    {dateLabel(p.date)} · {p.method}
                    {p.reversed ? " · Revertido" : ""}
                  </span>
                  <strong>
                    {clp(
                      p.allocations
                        .filter((a) => a.saleId === sale.id)
                        .reduce((n, a) => n + a.amount, 0),
                    )}
                  </strong>
                  {!p.reversed && (
                    <button
                      className="inline-link danger"
                      disabled={busy}
                      onClick={() => reverse(p.id)}
                    >
                      Revertir
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}
