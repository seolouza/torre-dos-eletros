import { appendFile, readFile, rename, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { addedProducts, sources, watchlist, watchlistFile } from "./sources.mjs";

export const issueTitle = "[Adicionar produto]";
const owner = "seolouza";
const repository = owner + "/torre-dos-eletros";
const label = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,()&+’'®°ºª/–-]*$/u;

function cleanLabel(value, maxLength) {
  const result = typeof value === "string" ? value.normalize("NFC").trim().replace(/ +/g, " ") : "";
  return result.length <= maxLength && label.test(result) ? result : null;
}

export function parseProductUrl(value) {
  const match = /^https:\/\/([a-z0-9.-]+)\/([a-z0-9][a-z0-9-]{0,199})\/p\/?(?:[?#][^\s\\]*)?$/i.exec(value);
  if (!match || value.length > 2048) throw new Error("Use o endereço HTTPS completo da página do produto, terminado em /p.");
  const hostname = match[1].toLowerCase();
  const source = sources.find(source => {
    const canonical = new URL(source.origin).hostname;
    return hostname === canonical || (canonical.startsWith("www.") && hostname === canonical.slice(4));
  });
  if (!source) throw new Error("Use a loja oficial Brastemp, Consul, Electrolux ou Panasonic.");
  return { source, slug: match[2].toLowerCase() };
}

export function parseIssue(event) {
  if (event.repository?.full_name !== repository || event.repository.default_branch !== "main"
    || event.sender?.login?.toLowerCase() !== owner || event.issue?.user?.login?.toLowerCase() !== owner
    || event.issue.author_association !== "OWNER" || event.issue.title !== issueTitle
    || event.issue.state !== "open") throw new Error("Cadastro autorizado apenas para issues abertas pelo proprietário.");
  const body = event.issue.body;
  if (typeof body !== "string" || body.length > 2300) throw new Error("Preencha a linha URL e, se quiser, a linha Categoria.");
  const fields = new Map();
  for (const line of body.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean)) {
    const match = /^(URL|Categoria):[ \t]*(.*)$/.exec(line);
    if (!match || fields.has(match[1])) throw new Error("Preencha uma linha URL e, se quiser, uma linha Categoria.");
    fields.set(match[1], match[2]);
  }
  const category = cleanLabel(fields.get("Categoria"), 60);
  if (fields.get("Categoria") && !category) throw new Error("A categoria deve ter até 60 caracteres e usar texto simples.");
  return { ...parseProductUrl(fields.get("URL") || ""), category };
}

export async function resolveProduct(request, fetcher = fetch) {
  const { source, slug, category } = request;
  const api = new URL("/api/catalog_system/pub/products/search/" + slug + "/p", source.origin);
  const response = await fetcher(api, {
    headers: { Accept: "application/json", "User-Agent": "TorreDosEletros/1.0 (+https://github.com/seolouza/torre-dos-eletros)" },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("A consulta ao catálogo da loja retornou HTTP " + response.status + ".");
  const results = await response.json();
  if (!Array.isArray(results)) throw new Error("A loja não retornou uma lista de produtos.");
  const exact = results.filter(product => {
    try {
      const link = parseProductUrl(product?.link || "");
      return link.source === source && link.slug === slug && new URL(product.link).origin === source.origin;
    } catch { return false; }
  });
  if (exact.length !== 1) throw new Error("O catálogo da loja precisa retornar exatamente um produto para esse endereço.");
  const product = exact[0];
  const productId = String(product.productId);
  const name = typeof product.productName === "string" ? product.productName.normalize("NFC").trim() : "";
  if (!/^\d{1,20}$/.test(productId) || !name || name.length > 240 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    throw new Error("O catálogo da loja retornou um identificador ou nome inválido.");
  }
  const inferredCategory = Array.isArray(product.categories)
    ? product.categories.flatMap(path => typeof path === "string" ? path.split("/").filter(Boolean).reverse() : [])
      .map(part => cleanLabel(part, 60)).find(Boolean)
    : null;
  return { id: source.id + "-" + productId, row: [source.id, productId, category || inferredCategory || "Outros", name] };
}

async function main() {
  if (process.argv[2] === "--check") {
    const id = process.env.REGISTERED_PRODUCT;
    const catalog = JSON.parse(await readFile(new URL("../site/data/catalog.json", import.meta.url), "utf8"));
    const product = catalog.products.find(product => product.id === id);
    if (!product || !product.variants.some(variant => variant.check === "ok")) {
      throw new Error("A coleta não confirmou uma oferta do vendedor oficial para o produto.");
    }
    return;
  }
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"));
  const product = await resolveProduct(parseIssue(event));
  const existing = watchlist.some(entry => entry.id === product.id);
  if (!existing) {
    const temporary = new URL(watchlistFile.href + "." + process.pid + ".tmp");
    await writeFile(temporary, JSON.stringify([...addedProducts, product.row], null, 2) + "\n", { flag: "wx" });
    await rename(temporary, watchlistFile);
  }
  await appendFile(process.env.GITHUB_OUTPUT, "id=" + product.id + "\nexisting=" + existing + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
