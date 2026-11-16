import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { paymentBadgeClass } from "../utils/orderStatus";
import { customerWhatsAppLink } from "../utils/customerMessages";
import { money } from "../utils/price";
import DeliveryPhoto from "./DeliveryPhoto";
import { WhatsAppIcon } from "./icons";

// Ventana con todo el detalle de un pedido (para preparar y entregar).
// Se cierra con el botón, con Esc o tocando fuera.

const dateTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString("es-PE", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

function Row({ label, children }) {
  if (!children) return null;
  return (
    <div className="order-detail__row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function OrderDetail({ order, onClose, canDelete, onDelete }) {
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [copied, setCopied] = useState(false);

  // Siempre usa el "onClose" más reciente sin reiniciar el efecto de abajo
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const c = order.customer || {};
  const firstName = String(c.name || "").trim().split(" ")[0];
  const items = order.items || [];

  async function copyAddress() {
    const text = [c.address, c.district, c.reference ? `Ref.: ${c.reference}` : ""].filter(Boolean).join(" · ");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return createPortal(
    <div className="order-detail" onClick={onClose}>
      <div
        className="order-detail__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-detail-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="order-detail__head">
          <div>
            <h2 id="order-detail-title">
              Pedido {order.code}
              {order.source === "personalizado" && <span className="order-tag">Personalizado</span>}
            </h2>
            <p className="muted">Registrado el {dateTime(order.createdAt)}</p>
          </div>
          <button ref={closeRef} type="button" className="btn btn-ghost" onClick={onClose} aria-label="Cerrar detalle">
            ✕ Cerrar
          </button>
        </header>

        <section className="order-detail__section">
          <h3>Cliente</h3>
          <dl>
            <Row label="Nombre">{c.name}</Row>
            <Row label="Celular">
              {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}
            </Row>
            <Row label="Cuenta">{order.userId ? "Pedido hecho con su cuenta" : "Pedido como invitado"}</Row>
          </dl>
        </section>

        <section className="order-detail__section">
          <h3>Entrega</h3>
          <dl>
            <Row label="Fecha">{order.deliveryDate}</Row>
            <Row label="Hora">{order.deliveryTime}</Row>
            <Row label="Distrito">{c.district}</Row>
            <Row label="Dirección">{c.address}</Row>
            <Row label="Referencia">{c.reference}</Row>
            <Row label="Zona de delivery">
              {order.deliveryZone
                ? `${order.deliveryZone} · ${order.deliveryFee == null ? "por cotizar" : money(order.deliveryFee)}`
                : ""}
            </Row>
          </dl>
        </section>

        <section className="order-detail__section">
          <h3>Productos</h3>
          <table className="order-detail__table">
            <thead>
              <tr>
                <th>Cant.</th>
                <th>Producto</th>
                <th className="num">P. unit.</th>
                <th className="num">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.productId}>
                  <td>{it.qty}</td>
                  <td>{it.name}</td>
                  <td className="num">{it.price == null ? "—" : money(it.price)}</td>
                  <td className="num">{it.price == null ? "por confirmar" : money(it.price * it.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="order-detail__totals">
            <Row label="Arreglos">{money(order.subtotal || 0)}</Row>
            <Row label="Delivery">{order.deliveryFee == null ? "por cotizar" : money(order.deliveryFee)}</Row>
            <div className="order-detail__row order-detail__row--total">
              <dt>Total</dt>
              <dd>
                {money(order.total || 0)}
                {order.pendingPrices && <small> (parcial: hay precios por confirmar)</small>}
              </dd>
            </div>
          </dl>
          {order.dedication && (
            <blockquote className="order-detail__quote">
              <strong>Dedicatoria</strong>
              “{order.dedication}”
            </blockquote>
          )}
        </section>

        <section className="order-detail__section">
          <h3>Pago y estado</h3>
          <dl>
            <Row label="Método de pago">{order.paymentMethod}</Row>
            <Row label="Estado del pago">
              <span className={`badge ${paymentBadgeClass(order.paymentStatus)}`}>{order.paymentStatus || "Pendiente"}</span>
            </Row>
            <Row label="Estado de la entrega">{order.status}</Row>
          </dl>
          {(order.statusHistory?.length > 0 || order.paymentStatusHistory?.length > 0) && (
            <details className="order-detail__history">
              <summary>Ver historial de cambios</summary>
              <ul>
                {(order.paymentStatusHistory || []).map((h, i) => (
                  <li key={`p${i}`}>
                    <span>Pago: {h.status}</span>
                    <time>{dateTime(h.date)}</time>
                  </li>
                ))}
                {(order.statusHistory || []).map((h, i) => (
                  <li key={`s${i}`}>
                    <span>Entrega: {h.status}</span>
                    <time>{dateTime(h.date)}</time>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {order.termsAccepted && (
            <p className="muted order-detail__terms">
              Aceptó los términos y condiciones (v{order.termsVersion}) el {dateTime(order.termsAcceptedAt)}.
            </p>
          )}
        </section>

        {(order.referencePhoto || order.deliveryPhoto) && (
          <section className="order-detail__section">
            <h3>Fotos</h3>
            <div className="order-detail__photos">
              {order.referencePhoto && (
                <DeliveryPhoto photo={order.referencePhoto} title="Diseño de referencia" alt="Foto de referencia del arreglo" />
              )}
              {order.deliveryPhoto && <DeliveryPhoto photo={order.deliveryPhoto} title="Foto de entrega" />}
            </div>
          </section>
        )}

        <footer className="order-detail__foot">
          {c.phone && (
            <a
              className="btn btn-primary"
              href={customerWhatsAppLink(c.phone, `Hola ${firstName} 🌸 te escribimos por tu pedido ${order.code}.`)}
              target="_blank"
              rel="noreferrer"
            >
              <WhatsAppIcon size={17} /> WhatsApp al cliente
            </a>
          )}
          <button type="button" className="btn btn-outline" onClick={copyAddress}>
            {copied ? "¡Dirección copiada!" : "Copiar dirección"}
          </button>
          {canDelete && (
            <button type="button" className="btn btn-danger" onClick={onDelete}>
              Eliminar pedido
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
}