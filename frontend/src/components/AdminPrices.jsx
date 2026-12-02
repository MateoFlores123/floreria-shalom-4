import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { money } from "../utils/price";
import { productImageSrc } from "../utils/productImage";
import ProductForm from "./ProductForm";

// Pestaña "Productos" del panel admin.
// - Cambia precio, precio anterior (oferta) y visibilidad de cada producto sin tocar archivos.
// - Añade productos nuevos (con foto) y edita o elimina los que añadiste.
// Todo se guarda en la base de datos; los precios mandan sobre catalog/products.json.

const toNum = (v) => {
  const s = String(v ?? "").replace(",", ".").trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

// Valores que muestran los campos para un producto guardado
const toDraft = (p) => ({
  price: p.price == null ? "" : String(p.price),
  oldPrice: p.price != null && p.oldPrice != null && p.oldPrice > p.price ? String(p.oldPrice) : "",
  active: p.active,
});

// Valores "reales" que se guardarían (el precio anterior solo cuenta si es mayor al actual)
function effective(draft) {
  const price = toNum(draft.price);
  let old = toNum(draft.oldPrice);
  if (price === null || Number.isNaN(price) || old === null || Number.isNaN(old) || old <= price) old = null;
  return { price, old, active: draft.active };
}

function isDirty(row, draft) {
  const a = effective(toDraft(row));
  const b = effective(draft);
  return a.price !== b.price || a.old !== b.old || a.active !== b.active;
}

const invalidMoney = (value) => {
  const n = toNum(value);
  return n !== null && !(n > 0);
};

export default function AdminPrices({ adminToken, active }) {
  const [rows, setRows] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todas");
  const [form, setForm] = useState(null); // null | { product: null | fila } -> formulario abierto

  function applyRows(list) {
    setRows(list);
    setDrafts(Object.fromEntries(list.map((p) => [p.id, toDraft(p)])));
  }

  // Se descarga la primera vez que se abre la pestaña
  useEffect(() => {
    if (!active || loaded) return;
    setLoading(true);
    api
      .get("/admin/products", { adminToken })
      .then((list) => {
        applyRows(list);
        setLoaded(true);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [active, loaded, adminToken]);

  const dirtyIds = useMemo(
    () => rows.filter((p) => drafts[p.id] && isDirty(p, drafts[p.id])).map((p) => p.id),
    [rows, drafts]
  );

  // Después de añadir, editar o eliminar un producto: actualiza la lista sin perder
  // los cambios de precio que ya escribiste y todavía no guardaste.
  function refreshRows(list) {
    const pending = new Set(dirtyIds);
    setRows(list);
    setDrafts((prev) =>
      Object.fromEntries(list.map((p) => [p.id, pending.has(p.id) && prev[p.id] ? prev[p.id] : toDraft(p)]))
    );
  }

  // Avisa si intentan cerrar la página con cambios sin guardar
  useEffect(() => {
    if (!dirtyIds.length) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyIds.length]);

  const categories = useMemo(() => ["Todas", ...new Set(rows.map((p) => p.category).filter(Boolean))], [rows]);

  // Todas las categorías (principales y secundarias) para el formulario de producto
  const categoryNames = useMemo(() => [...new Set(rows.flatMap((p) => p.categories || [p.category]))].filter(Boolean), [rows]);

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Los productos que añadiste van primero (el más nuevo arriba) para encontrarlos fácil
    const ordered = [...rows.filter((p) => p.custom).reverse(), ...rows.filter((p) => !p.custom)];
    return ordered.filter(
      (p) =>
        (category === "Todas" || (p.categories || [p.category]).includes(category)) &&
        (!q || p.name.toLowerCase().includes(q))
    );
  }, [rows, query, category]);

  function setField(id, field, value) {
    setOk("");
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  async function save() {
    setError("");
    setOk("");
    const changed = rows.filter((p) => dirtyIds.includes(p.id));
    const bad = changed.find((p) => invalidMoney(drafts[p.id].price) || invalidMoney(drafts[p.id].oldPrice));
    if (bad) {
      setError(`Revisa los precios de "${bad.name}": deben ser números mayores a 0 (o déjalos vacíos).`);
      return;
    }
    setSaving(true);
    try {
      const list = await api.put(
        "/admin/products",
        {
          items: changed.map((p) => ({
            id: p.id,
            price: drafts[p.id].price,
            oldPrice: drafts[p.id].oldPrice,
            active: drafts[p.id].active,
          })),
        },
        { adminToken }
      );
      applyRows(list);
      setOk(
        `Listo: se guardaron ${changed.length} ${changed.length === 1 ? "cambio" : "cambios"}. Los clientes los verán en uno o dos minutos.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    setError("");
    setOk("");
    setDrafts(Object.fromEntries(rows.map((p) => [p.id, toDraft(p)])));
  }

  function productSaved(list, message) {
    refreshRows(list);
    setForm(null);
    setError("");
    setOk(message);
    setQuery("");
    setCategory("Todas");
  }

  async function removeProduct(product) {
    const ok = window.confirm(
      `¿Eliminar "${product.name}" del catálogo?\n\nSe borrará para siempre, con su foto. Los pedidos que ya se hicieron con este producto no cambian.\n\nSi solo quieres dejar de mostrarlo por un tiempo, desmarca "Visible".`
    );
    if (!ok) return;
    setError("");
    setOk("");
    try {
      refreshRows(await api.delete(`/admin/products/${product.id}`, { adminToken }));
      setOk(`"${product.name}" se eliminó del catálogo.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function restore(product) {
    const original = product.basePrice == null ? "sin precio" : money(product.basePrice);
    if (!window.confirm(`¿Volver "${product.name}" a su precio original (${original})?`)) return;
    setError("");
    setOk("");
    try {
      const list = await api.delete(`/admin/products/${product.id}`, { adminToken });
      const fresh = list.find((p) => p.id === product.id);
      setRows(list);
      setDrafts((prev) => ({ ...prev, [product.id]: toDraft(fresh) }));
      setOk(`"${product.name}" volvió a su precio original.`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="admin-prices" hidden={!active}>
      <div className="admin-prices__toolbar">
        <button type="button" className="btn btn-primary" onClick={() => setForm({ product: null })}>
          + Añadir producto
        </button>
      </div>

      <p className="muted admin-prices__help">
        Cambia el precio y toca <strong>Guardar cambios</strong>. Si dejas el precio vacío, el producto muestra
        “Precio por confirmar”. El <strong>precio anterior</strong> es opcional: si es mayor al precio, el producto
        aparece en oferta con el precio tachado. Los productos que añadas aparecen primero en esta lista.
      </p>

      {error && <div className="form-error">{error}</div>}
      {ok && <div className="form-success">{ok}</div>}

      <div className="admin-prices__filters">
        <input
          type="search"
          placeholder="Buscar producto…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar producto"
        />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filtrar por categoría">
          {categories.map((c) => (
            <option key={c} value={c}>
              {c === "Todas" ? "Todas las categorías" : c}
            </option>
          ))}
        </select>
      </div>

      {loading && <p className="muted">Cargando productos…</p>}

      <div className="admin-prices__list">
        {visibleRows.map((p) => {
          const d = drafts[p.id] || toDraft(p);
          const dirty = dirtyIds.includes(p.id);
          const eff = effective(d);
          const priceBad = invalidMoney(d.price);
          const oldBad = invalidMoney(d.oldPrice);
          const differsFromFile = p.edited && (p.price !== p.basePrice || p.active !== p.baseActive);
          return (
            <div className={`price-row${dirty ? " is-dirty" : ""}${!d.active ? " is-hidden" : ""}`} key={p.id}>
              <div className="price-row__head">
              <div className="price-row__thumb">
                {p.image ? <img src={productImageSrc(p.image)} alt="" loading="lazy" /> : <span aria-hidden="true">🌸</span>}
              </div>

              <div className="price-row__info">
                <strong>{p.name}</strong>
                <span className="muted">{(p.categories || [p.category]).join(" · ")}</span>
                <span className="price-row__tags">
                  {dirty && <span className="badge badge--pending">Sin guardar</span>}
                  {p.custom && <span className="badge badge--success">Añadido por ti</span>}
                  {!dirty && p.edited && <span className="badge">Editado</span>}
                  {eff.old !== null && <span className="badge badge--success">En oferta</span>}
                  {eff.price === null && <span className="badge badge--pending">Por confirmar</span>}
                  {!d.active && <span className="badge badge--danger">Oculto</span>}
                </span>
              </div>
              </div>

              <label className="price-row__field">
                <span>Precio (S/)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.5"
                  value={d.price}
                  placeholder="—"
                  aria-invalid={priceBad}
                  aria-label={`Precio de ${p.name}`}
                  onChange={(e) => setField(p.id, "price", e.target.value)}
                />
              </label>

              <label className="price-row__field">
                <span>Precio anterior (S/)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.5"
                  value={d.oldPrice}
                  placeholder="Sin oferta"
                  aria-invalid={oldBad}
                  aria-label={`Precio anterior de ${p.name}`}
                  onChange={(e) => setField(p.id, "oldPrice", e.target.value)}
                />
              </label>

              <label className="price-row__visible">
                <input
                  type="checkbox"
                  checked={d.active}
                  onChange={(e) => setField(p.id, "active", e.target.checked)}
                />
                <span>Visible</span>
              </label>

              {p.custom && (
                <div className="price-row__restore">
                  <button type="button" className="btn btn-outline" onClick={() => setForm({ product: p })}>
                    Editar producto
                  </button>
                  <button type="button" className="btn btn-danger-outline" onClick={() => removeProduct(p)}>
                    Eliminar
                  </button>
                </div>
              )}

              {p.edited && (
                <div className="price-row__restore">
                  {differsFromFile && (
                    <span className="muted">
                      Original: {p.basePrice == null ? "sin precio" : money(p.basePrice)}
                    </span>
                  )}
                  <button type="button" className="btn btn-ghost" onClick={() => restore(p)}>
                    Volver al original
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {!loading && loaded && visibleRows.length === 0 && <p className="muted">No hay productos con ese filtro.</p>}
      </div>

      {form && (
        <ProductForm
          product={form.product}
          categories={categoryNames}
          adminToken={adminToken}
          onClose={() => setForm(null)}
          onSaved={productSaved}
        />
      )}

      {dirtyIds.length > 0 && (
        <div className="price-savebar" role="region" aria-label="Cambios sin guardar">
          <span>
            {dirtyIds.length} {dirtyIds.length === 1 ? "cambio sin guardar" : "cambios sin guardar"}
          </span>
          <div>
            <button type="button" className="btn btn-ghost" onClick={discard} disabled={saving}>
              Descartar
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}