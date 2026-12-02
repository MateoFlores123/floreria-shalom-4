import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api/client";
import { compressImage } from "../utils/compressImage";
import { productImageSrc } from "../utils/productImage";

// Formulario para añadir un producto nuevo (o editar uno que añadiste desde el panel).
// Se guarda en la base de datos y aparece en el catálogo en uno o dos minutos.

const OCCASIONS = ["Amor", "Cumpleaños", "Aniversario", "Amistad", "Agradecimiento", "Nacimiento", "Graduación", "Condolencias"];

const toNum = (v) => {
  const s = String(v ?? "").replace(",", ".").trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

const sameText = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export default function ProductForm({ product, categories, adminToken, onClose, onSaved }) {
  const editing = Boolean(product);
  const onCloseRef = useRef(onClose);
  const nameRef = useRef(null);

  const [name, setName] = useState(product?.name || "");
  const [selected, setSelected] = useState(product?.categories || []);
  const [extra, setExtra] = useState([]); // categorías nuevas escritas en este formulario
  const [newCategory, setNewCategory] = useState("");
  const [occasions, setOccasions] = useState(product?.occasion || []);
  const [description, setDescription] = useState(product?.description || "");
  const [price, setPrice] = useState(product?.price == null ? "" : String(product.price));
  const [oldPrice, setOldPrice] = useState(
    product && product.price != null && product.oldPrice > product.price ? String(product.oldPrice) : ""
  );
  const [active, setActive] = useState(product ? product.active : true);
  const [photo, setPhoto] = useState(""); // foto nueva (ya comprimida)
  const [removeImage, setRemoveImage] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Siempre usa el "onClose" más reciente sin reiniciar el efecto de abajo
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    nameRef.current?.focus();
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

  const allCategories = [...new Set([...categories, ...selected, ...extra])];
  const preview = photo || (removeImage ? "" : productImageSrc(product?.image));

  function toggle(list, setList, value) {
    setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  function addCategory() {
    const text = newCategory.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!text) return;
    const existing = allCategories.find((c) => sameText(c, text));
    const final = existing || text.charAt(0).toUpperCase() + text.slice(1);
    if (!existing) setExtra((list) => [...list, final]);
    setSelected((list) => (list.includes(final) ? list : [...list, final]));
    setNewCategory("");
  }

  async function choosePhoto(file) {
    if (!file) return;
    setError("");
    setPhotoBusy(true);
    try {
      // 1000 px alcanzan de sobra para la tarjeta del catálogo y la página carga rápido
      setPhoto(await compressImage(file, 1000, 0.8));
      setRemoveImage(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) return setError("Escribe el nombre del producto.");
    if (selected.length === 0) return setError("Elige al menos una categoría (o escribe una nueva).");
    const p = toNum(price);
    const o = toNum(oldPrice);
    if (Number.isNaN(p) || (p !== null && p <= 0)) return setError("El precio debe ser un número mayor a 0 (o déjalo vacío).");
    if (Number.isNaN(o) || (o !== null && o <= 0)) return setError("El precio anterior debe ser un número mayor a 0 (o déjalo vacío).");

    const body = {
      name,
      categories: selected,
      occasions,
      description,
      price,
      oldPrice,
      active,
      image: photo || undefined,
      removeImage: removeImage || undefined,
    };
    setSaving(true);
    try {
      const list = editing
        ? await api.put(`/admin/products/${product.id}`, body, { adminToken })
        : await api.post("/admin/products", body, { adminToken });
      onSaved(list, editing ? `Se guardaron los cambios de "${name.trim()}".` : `"${name.trim()}" ya está en el catálogo.`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return createPortal(
    <div className="order-detail">
      <form className="order-detail__card product-form" onSubmit={submit} aria-labelledby="product-form-title">
        <header className="order-detail__head">
          <div>
            <h2 id="product-form-title">{editing ? "Editar producto" : "Añadir producto"}</h2>
            <p className="muted">
              {editing ? "Cambia lo que necesites y guarda." : "Aparecerá en el catálogo con su foto y precio."}
            </p>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            ✕ Cerrar
          </button>
        </header>

        <div className="pf-photo">
          <div className="pf-photo__box">
            {preview ? <img src={preview} alt="Vista previa" /> : <span aria-hidden="true">🌸</span>}
          </div>
          <div className="pf-photo__actions">
            <label className="btn btn-outline">
              {photoBusy ? "Preparando foto…" : preview ? "Cambiar foto" : "Elegir foto"}
              <input type="file" accept="image/*" hidden onChange={(e) => choosePhoto(e.target.files[0])} />
            </label>
            {preview && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setPhoto("");
                  setRemoveImage(true);
                }}
              >
                Quitar foto
              </button>
            )}
            <p className="muted">Sube una foto clara del arreglo. Se ajusta sola para que la página cargue rápido.</p>
          </div>
        </div>

        <label className="pf-field">
          <span>Nombre del producto *</span>
          <input ref={nameRef} value={name} maxLength={80} placeholder="Ej.: Ramo de girasoles" onChange={(e) => setName(e.target.value)} />
        </label>

        <fieldset className="pf-field">
          <legend>Categorías * <small>(elige una o más; la primera es la principal)</small></legend>
          <div className="pf-chips">
            {allCategories.map((cat) => (
              <button
                type="button"
                key={cat}
                className={`pf-chip${selected.includes(cat) ? " is-on" : ""}`}
                aria-pressed={selected.includes(cat)}
                onClick={() => toggle(selected, setSelected, cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="pf-addcat">
            <input
              value={newCategory}
              maxLength={40}
              placeholder="¿Otra categoría? Escríbela y toca Añadir"
              onChange={(e) => setNewCategory(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCategory();
                }
              }}
            />
            <button type="button" className="btn btn-outline" onClick={addCategory}>
              Añadir
            </button>
          </div>
        </fieldset>

        <fieldset className="pf-field">
          <legend>Ocasiones <small>(opcional: así sale en “Para cada ocasión”)</small></legend>
          <div className="pf-chips">
            {OCCASIONS.map((occ) => (
              <button
                type="button"
                key={occ}
                className={`pf-chip${occasions.includes(occ) ? " is-on" : ""}`}
                aria-pressed={occasions.includes(occ)}
                onClick={() => toggle(occasions, setOccasions, occ)}
              >
                {occ}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="pf-field">
          <span>Descripción</span>
          <textarea
            rows={3}
            maxLength={600}
            value={description}
            placeholder="Ej.: Doce girasoles frescos en un ramo envuelto y listo para regalar."
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>

        <div className="pf-row">
          <label className="pf-field">
            <span>Precio (S/)</span>
            <input type="number" inputMode="decimal" min="0" step="0.5" value={price} placeholder="Vacío = por confirmar" onChange={(e) => setPrice(e.target.value)} />
          </label>
          <label className="pf-field">
            <span>Precio anterior (S/)</span>
            <input type="number" inputMode="decimal" min="0" step="0.5" value={oldPrice} placeholder="Solo si hay oferta" onChange={(e) => setOldPrice(e.target.value)} />
          </label>
        </div>

        <label className="pf-visible">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>Visible en el catálogo</span>
        </label>

        {error && <div className="form-error">{error}</div>}

        <footer className="order-detail__foot">
          <button type="submit" className="btn btn-primary" disabled={saving || photoBusy}>
            {saving ? "Guardando…" : editing ? "Guardar cambios" : "Añadir al catálogo"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
        </footer>
      </form>
    </div>,
    document.body
  );
}