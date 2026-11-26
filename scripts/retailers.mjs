import { load } from "cheerio";
import { asCents } from "./vtex.mjs";
import { endpoint } from "./sources.mjs";
import { dayKey } from "../site/model.js";

export const retailStores = [
  { id:"amazon", name:"Amazon Brasil", url:"https://www.amazon.com.br", method:"Cupoom e RedeAchados" },
  { id:"magalu", name:"Magalu", url:"https://www.magazineluiza.com.br", method:"Catálogo parceiro Jota Agora" },
  { id:"fastshop", name:"Fast Shop", url:"https://site.fastshop.com.br", method:"Catálogo da loja" },
];

const jota = (productId,model,sku,voltage,slug,listingPath,part) => ({
  storeId:"magalu", productId, model, sku, voltage, part, sellerId:"magazineluiza", seller:"Magalu",
  url:"https://www.magazineluiza.com.br/" + listingPath + "/", evidenceUrl:"https://jotaagora.com.br/p/" + slug + "/",
  provider:"Jota Agora", basis:"pix", payment:"No Pix", indirect:true,
});
const fast = (productId,model,catalogId,sku,voltage,gtin) => ({
  storeId:"fastshop", productId, model, catalogId, sku, voltage, gtin, sellerId:"1", seller:"Fast Shop",
  provider:"Fast Shop", evidenceUrl:endpoint({origin:"https://site.fastshop.com.br"},[catalogId]),
  basis:"sale", payment:"Preço anunciado",
});
export const retailListings = [
  {
    storeId:"amazon", productId:"brastemp-2016489", model:"BYO4EBR", sku:"B0BVS63S7X", voltage:"Bivolt",
    sellerId:"brastemp-oficial", seller:"Brastemp Oficial", url:"https://www.amazon.com.br/dp/B0BVS63S7X",
    evidenceUrl:"https://cupoom.com.br/fogoes/fogao-brastemp-byo4eb", provider:"Cupoom", basis:"advertised",
    payment:"Condição não informada", indirect:true,
  },
  {
    storeId:"amazon", productId:"consul-1519", model:"CFS5VAR", sku:"B07FTNP6GV", voltage:"Bivolt",
    sellerId:"nao-identificado", seller:"Vendedor não informado", url:"https://www.amazon.com.br/dp/B07FTNP6GV",
    evidenceUrl:"https://redeachados.com.br/achado/fogao-consul-5-bocas-cor-inox-com-mesa-de-vidro-e-grade-de-ferro-fundido-cfs5var/",
    provider:"RedeAchados", basis:"advertised", payment:"Condição não informada", indirect:true,
  },
  jota("brastemp-20127872","BRE66AK","241075300","Bivolt","geladeira-refrigerador-brastemp-frost-free-inverse-inox-500l-bre66ak-y614f",
    "geladeira-refrigerador-brastemp-frost-free-inverse-inox-500l-bre66ak-bivolt/p/241075300/ed/refr"),
  jota("consul-20127885","CWN14AB","241352100","110 V","lavadora-de-roupas-consul-14kg-cesto-inox-12-programas-branco-cwn14ab-m9t3m",
    "lavadora-de-roupas-consul-14kg-cesto-inox-12-programas-branco-cwn14ab/p/241352100/ed/lava"),
  jota("consul-20127885","CWN14AB","241352200","220 V","lavadora-de-roupas-consul-14kg-cesto-inox-12-programas-branco-cwn14ab-nqxzp",
    "lavadora-de-roupas-consul-14kg-cesto-inox-12-programas-branco-cwn14ab/p/241352200/ed/lava"),
  jota("electrolux-2012927","EAF85","240428600","127 V","air-fryer-electrolux-rita-lobo-eaf85-grafite-12l-5311aabr101-1mcyx",
    "air-fryer-electrolux-rita-lobo-eaf85-grafite-12l-5311aabr101/p/240428600/ep/efso","5311AABR101"),
  jota("electrolux-2012927","EAF85","240428700","220 V","air-fryer-electrolux-rita-lobo-eaf85-grafite-12l-5311aabr201-1ay45",
    "air-fryer-electrolux-rita-lobo-eaf85-grafite-12l-5311aabr201/p/240428700/ep/efso","5311AABR201"),
  fast("brastemp-2016489","BYO4EBR","9495","12548","Bivolt","7891129530331"),
  fast("brastemp-2003590","BYS5PCR","9506","12551","Bivolt","7891129264625"),
  fast("brastemp-20101459","BLF61AR","71973","75574","110 V","7891129582026"),
  fast("brastemp-20101459","BLF61AR","71973","75575","220 V","7891129582071"),
  fast("electrolux-2011267","EAF180","90525","94938","110 V","7909569478103"),
  fast("electrolux-2011267","EAF180","90525","94939","220 V","7909569478110"),
];

function requireValue(test, message) { if (!test) throw new Error(message); }
const norm = text => String(text || "").normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();
const containsModel = (text, model) => new RegExp("\\b" + model + "\\b","i").test(text);
export const retailId = x => ["varejo",x.storeId,x.sku,x.sellerId,x.basis].join("-").toLowerCase();
const apiReads = new Map();
async function publicPage(url, format = "text") {
  const r = await fetch(url,{ signal:AbortSignal.timeout(18_000), headers:{
    "User-Agent":"TorreDosEletros/1.0 (+https://github.com/seolouza/torre-dos-eletros)", Accept:format === "json" ? "application/json" : "text/html",
  } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  requireValue(new URL(r.url).origin === new URL(url).origin,"A fonte mudou de domínio");
  return format === "json" ? r.json() : r.text();
}

export function parseFastshop(products, listing, now) {
  const product = products.find(p => String(p.productId) === listing.catalogId && containsModel(p.productName,listing.model));
  const item = product?.items.find(i => String(i.itemId) === listing.sku && i.ean === listing.gtin);
  const seller = item?.sellers.find(s => s.sellerId === listing.sellerId && norm(s.sellerName) === norm(listing.seller));
  const offer = seller?.commertialOffer;
  requireValue(typeof offer?.IsAvailable === "boolean","SKU, EAN ou vendedor divergente na Fast Shop");
  const declaredVoltage = norm(item.Voltagem?.[0]).replace(/\s*v$/,"");
  requireValue(declaredVoltage === norm(listing.voltage).replace(/\s*v$/,""),"Voltagem divergente na Fast Shop");
  const available = offer.IsAvailable && offer.AvailableQuantity !== 0;
  const price = available ? asCents(offer.Price) : null;
  requireValue(!available || (price && !(Date.parse(offer.PriceValidUntil) < Date.parse(now))),"Preço inválido ou expirado");
  const url = new URL(product.link);
  requireValue(url.origin === "https://site.fastshop.com.br","Domínio de compra divergente");
  url.searchParams.set("skuId",listing.sku);
  const list = asCents(offer.ListPrice);
  return { url:url.href, point:{at:now,price,...(price !== null && list > price ? {list} : {})} };
}

function currencyBR(text) {
  const m = String(text).trim().match(/^R\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?$/u);
  return m ? Number(m[1].replaceAll(".","")) * 100 + Number(m[2] || 0) : null;
}
function amazonAnchor($,listing) {
  return $("a[href]").filter((_,a) => {
    try {
      const url = new URL($(a).attr("href"));
      return url.origin === "https://www.amazon.com.br" && url.pathname === "/dp/" + listing.sku;
    } catch { return false; }
  }).first();
}
export function parseCupoom(html,listing,now) {
  const $ = load(html);
  const modelFound = $("main *").contents().toArray().some(node => node.type === "text" && containsModel(node.data,listing.model));
  requireValue(modelFound,"Modelo ausente no comparador");
  const anchor = amazonAnchor($,listing);
  const row = anchor.parent();
  requireValue(anchor.length && row.text().includes("vendido por " + listing.seller),"ASIN ou vendedor não conferem");
  const price = currencyBR(row.find(".text-right span").last().text());
  requireValue(price > 0,"Preço da Amazon não identificado");
  const note = row.text().match(/preço\s+(?:às|em)\s+([^·]+?)\s*·/i)?.[0].replace(/·$/,"").trim();
  const clock = note?.match(/^preço às (\d{1,2}:\d{2})/i);
  const sourceLabel = clock ? "A fonte informa " + clock[1] + " (Brasília), sem indicar o dia" : note;
  return {url:listing.url,point:{at:now,price},sourceLabel:sourceLabel || null};
}
export function parseRedeAchados(html,listing,now) {
  const $ = load(html), h1 = $("h1").first().text();
  const data = JSON.parse($("#ra-og").text());
  requireValue(containsModel(h1,listing.model) && /bivolt/i.test(h1) && data.l === "Amazon" && amazonAnchor($,listing).length,"ASIN, modelo ou loja divergente");
  const price = asCents(data.p);
  const date = String(data.q).match(/^(\d{2})\/(\d{2})\/(\d{4})\s+às\s+\d{2}h\d{2}$/u);
  requireValue(price && date,"Preço ou data ausente no comparador");
  const sourceDate = [date[3],date[2],date[1]].join("-");
  requireValue(sourceDate <= dayKey(now) && new Date(sourceDate).toISOString().slice(0,10) === sourceDate,"Data de conferência inválida");
  return {url:listing.url,point:{at:now,price},sourceDate,sourceLabel:"Fonte conferiu em " + data.q};
}
export function jotaProduct($,listing) {
  const schema = $('script[type="application/ld+json"]').toArray().map(t => JSON.parse($(t).text())).find(p=>p["@type"] === "Product");
  requireValue(schema && String(schema.sku) === listing.sku && containsModel(schema.name,listing.model),"SKU ou modelo divergente no Magalu");
  const buy = new URL($("a.big").first().attr("href"));
  requireValue(buy.origin + buy.pathname === listing.url && buy.searchParams.get("seller_id") === listing.sellerId,"Anúncio ou vendedor divergente");
  const version = listing.part || listing.voltage.replace(" ","");
  const specifications = $("title,h1,table.spec").text().replace(/\s+/g,"");
  requireValue(specifications.toLowerCase().includes(version.toLowerCase()),"Voltagem ou código de variante divergente");
  return schema;
}
export function parseJota(html,listing,now) {
  const $ = load(html);
  const schema = jotaProduct($,listing);
  const offer = schema.offers;
  const price = asCents(Number(offer?.price));
  requireValue(price && offer.priceCurrency === "BRL" && offer.availability === "https://schema.org/InStock","Não há preço de venda disponível");
  requireValue(norm($(".pr .pix").first().text()) === "no pix","Condição de pagamento não identificada");
  const changes = JSON.parse($("#phc").attr("data-ph") || "[]");
  const last = changes.at(-1);
  requireValue(last && Number.isInteger(last[0]) && asCents(last[1]) === price,"Preço atual diverge da última mudança publicada");
  const sourceAt = new Date(last[0] * 1000).toISOString();
  requireValue(Date.parse(sourceAt) <= Date.parse(now) + 5*60_000,"Data de mudança futura");
  return {url:listing.url, point:{at:now,price},sourceAt};
}

export async function readRetail(listing) {
  if (listing.storeId === "fastshop") {
    if (!apiReads.has(listing.evidenceUrl)) apiReads.set(listing.evidenceUrl,publicPage(listing.evidenceUrl,"json"));
    const data = await apiReads.get(listing.evidenceUrl);
    return parseFastshop(data,listing,new Date().toISOString());
  }
  const html = await publicPage(listing.evidenceUrl);
  const parser = listing.provider === "Cupoom" ? parseCupoom : listing.provider === "RedeAchados" ? parseRedeAchados : parseJota;
  return parser(html,listing,new Date().toISOString());
}
