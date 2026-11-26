import { analyze } from "../site/model.js";

export function asCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function normalizeVoltage(raw) {
  const value = String(raw || "").trim();
  if (/^bi[\s-]?volt/i.test(value)) return "Bivolt";
  const match = value.match(/^(110|115|120|127|220|230|240)\s*v(?:olts?)?$/i);
  return match ? match[1] + " V" : value || "Não informada";
}

export function readVariant(item, source, productUrl, at) {
  const seller = item.sellers?.find(seller => String(seller.sellerId) === source.sellerId);
  const offer = seller?.commertialOffer;
  if (!offer || typeof offer.IsAvailable !== "boolean" || !/^\d+$/.test(item.itemId)) return null;
  const available = offer.IsAvailable && offer.AvailableQuantity !== 0;
  const price = available ? asCents(offer.Price) : null;
  if (available && (price === null || (offer.PriceValidUntil && Date.parse(offer.PriceValidUntil) < Date.parse(at)))) return null;
  const list = available ? asCents(offer.ListPrice) : null;
  const voltage = normalizeVoltage(item.Voltagem?.[0] || item.Voltage?.[0]);
  const sku = String(item.itemId);
  const id = [sku, source.sellerId, voltage.replace(/[^a-z0-9]+/gi, "").toLowerCase()].join("-");
  const url = new URL(productUrl);
  url.searchParams.set("skuId", sku);
  const gtin = /^(?:\d{8}|\d{12,14})$/.test(item.ean || "") ? String(item.ean) : null;
  return { id, sku, voltage, gtin, sellerId: source.sellerId, seller: String(seller.sellerName || source.name),
    url: url.href, point: { at, price, ...(list !== null && list > price ? { list } : {}) } };
}

export function appendPoint(history, point) {
  const previous = history.at(-1);
  if (!previous) return [point];
  const time = Date.parse(point.at);
  if (time < Date.parse(previous.at)) throw new Error("A coleta é anterior à última observação");
  if (time === Date.parse(previous.at)) {
    if (point.price !== previous.price || point.list !== previous.list) throw new Error("Leituras conflitantes no mesmo instante");
    return history;
  }
  return [...history, point];
}

export function observeProduct(raw, entry, source, at, previous, journal) {
  if (String(raw?.productId) !== entry.productId || !Array.isArray(raw.items) || !raw.productName || !raw.brand) {
    throw new Error("Produto ausente ou incompleto");
  }
  const url = new URL(raw.link);
  if (url.origin !== source.origin) throw new Error("Domínio do produto divergente");
  const records = { ...journal.variants };
  const variants = new Map((previous?.variants || []).map(v => [v.id, { ...v, check: "missing" }]));
  let count = 0;
  for (const item of raw.items) {
    const variant = readVariant(item, source, url.href, at);
    if (!variant) continue;
    const { point, ...meta } = variant;
    const points = appendPoint(records[meta.id]?.points || [], point);
    records[meta.id] = { sku: meta.sku, voltage: meta.voltage, sellerId: meta.sellerId, points };
    variants.set(meta.id, { ...meta, check: "ok", observedAt: point.at, price: point.price,
      list: point.list ?? null, analysis: analyze(points) });
    count++;
  }
  if (!count) throw new Error("Nenhuma oferta verificável para o vendedor configurado");
  const product = { id: entry.id, productId: entry.productId, order: entry.order, name: entry.name, sourceName: raw.productName,
    brand: raw.brand, category: entry.category, source: source.id, store: source.name, url: url.href,
    variants: [...variants.values()].sort((a, b) => a.id.localeCompare(b.id)) };
  return { product, journal: { id: entry.id, variants: records }, count };
}
