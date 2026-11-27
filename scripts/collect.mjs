import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { sources, watchlist, endpoint } from "./sources.mjs";
import { observeProduct } from "./vtex.mjs";

const site = fileURLToPath(new URL("../site/", import.meta.url));
const data = path.join(site, "data");
const historyDir = path.join(data, "history");
const photos = path.join(site, "assets", "produtos");
await Promise.all([mkdir(historyDir, { recursive: true }), mkdir(photos, { recursive: true })]);

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (e) { if (e.code === "ENOENT") return fallback; throw e; }
}
async function writeAtomic(file, body) {
  const temp = file + "." + process.pid + ".tmp";
  await writeFile(temp, body);
  await rename(temp, file);
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function download(url, format) {
  let error;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { headers: { Accept: format, "User-Agent": "TorreDosEletros/1.0 (+https://github.com/seolouza/torre-dos-eletros)" },
        signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error("HTTP " + response.status);
      return format === "application/json" ? await response.json() : Buffer.from(await response.arrayBuffer());
    } catch (e) { error = e; if (attempt < 2) await wait((attempt + 1) * 900); }
  }
  throw error;
}

async function cachePhoto(raw, entry, prior) {
  const image = raw.items.flatMap(i => i.images || []).find(i => i.imageUrl);
  if (!image) return prior;
  const url = new URL(image.imageUrl);
  if (url.protocol !== "https:" || !/\.vtex(img|assets)\.com(\.br)?$/.test(url.hostname)) return prior;
  url.pathname = url.pathname.replace(/(\/arquivos\/ids\/\d+)(?:-\d+-\d+)?\//, "$1-480-480/");
  if (prior?.source === url.href && prior.local) {
    try { await access(path.join(site, prior.local)); return prior; } catch { /* Recover a missing local copy. */ }
  }
  try {
    const img = await download(url.href, "image/*");
    let ext;
    if (img[0] === 0xff && img[1] === 0xd8) ext = "jpg";
    if (img.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ext = "png";
    if (img.toString("ascii", 0, 4) === "RIFF" && img.toString("ascii", 8, 12) === "WEBP") ext = "webp";
    if (!ext || img.length > 3_000_000) throw new Error("Formato ou tamanho de imagem inválido");
    const local = "assets/produtos/" + entry.id + "." + ext;
    await writeAtomic(path.join(site, local), img);
    return { source: url.href, local };
  } catch (e) {
    console.warn("Imagem " + entry.id + " • " + e.message);
    return prior || { source: url.href };
  }
}
const catalogFile = path.join(data, "catalog.json");
const prior = await readJson(catalogFile, { products: [] });
const products = new Map(prior.products.map(p => [p.id, p]));
const results = [];
let observations = 0;
for (const source of sources) {
  const entries = watchlist.filter(entry => entry.source === source.id);
  let good = 0;
  for (let offset = 0; offset < entries.length; offset += 50) {
    const batch = entries.slice(offset, offset + 50);
    try {
      const response = await download(endpoint(source, batch.map(e => e.productId)), "application/json");
      if (!Array.isArray(response)) throw new Error("O catálogo não retornou uma lista");
      const at = new Date().toISOString();
      for (const entry of batch) {
        const previous = products.get(entry.id);
        try {
          const raw = response.find(p => String(p.productId) === entry.productId);
          const journalPath = path.join(historyDir, entry.id + ".json");
          const journal = await readJson(journalPath, { id: entry.id, variants: {} });
          const observed = observeProduct(raw, entry, source, at, previous, journal);
          observed.product.api = endpoint(source, [entry.productId]);
          observed.product.image = await cachePhoto(raw, entry, previous?.image);
          await writeAtomic(journalPath, JSON.stringify(observed.journal) + "\n");
          products.set(entry.id, observed.product);
          observations += observed.count;
          good++;
        } catch (error) {
          if (error.code || error instanceof SyntaxError) throw error;
          console.warn(entry.id + " • " + error.message);
          if (previous) products.set(entry.id, { ...previous, variants: previous.variants.map(v => ({ ...v, check: "missing" })) });
        }
      }
    } catch (error) {
      if (error.code && !["ECONNRESET", "ETIMEDOUT", "ENOTFOUND"].includes(error.code)) throw error;
      console.warn(source.name + " • " + error.message);
      for (const entry of batch) {
        const previous = products.get(entry.id);
        if (previous) products.set(entry.id, { ...previous, variants: previous.variants.map(v => ({ ...v, check: "error" })) });
      }
    }
  }
  results.push({ id: source.id, name: source.name, url: source.origin, checkedAt: new Date().toISOString(),
    status: good === entries.length ? "ok" : good ? "partial" : "failed", collected: good, expected: entries.length });
  console.log(source.name + " • " + good + "/" + entries.length + " modelos verificados");
}
if (!observations) throw new Error("Nenhuma observação nova. Catálogo publicado preservado.");
const catalog = { version: 1, generatedAt: new Date().toISOString(), currency: "BRL", unit: "centavos", sources: results,
  products: [...products.values()].sort((a,b) => a.order - b.order) };
await writeAtomic(catalogFile, JSON.stringify(catalog, null, 2) + "\n");
console.log(observations + " variantes verificadas.");
