import { fileUrl } from "../api/client";

// Las fotos de los productos del archivo viven en el sitio (/images/products/...).
// Las de los productos añadidos desde el panel admin viven en el backend (/uploads/...).
export function productImageSrc(path) {
  if (!path) return "";
  return path.startsWith("/uploads/") ? fileUrl(path) : path;
}