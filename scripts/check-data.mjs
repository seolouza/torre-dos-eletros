import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { analyze, dayKey } from "../site/model.js";
import { sources, watchlist, endpoint } from "./sources.mjs";
import { retailId, retailListings, retailStores } from "./retailers.mjs";
import { historySources } from "./history-sources.mjs";

const site = new URL("../site/", import.meta.url);
const get = async file => JSON.parse(await readFile(new URL(file,site),"utf8"));
const catalog = await get("data/catalog.json");
assert.equal(catalog.version,1);
assert.equal(catalog.currency,"BRL");
assert.equal(catalog.unit,"centavos");
assert(Number.isFinite(Date.parse(catalog.generatedAt)));
assert(catalog.products.length > 0);
const unique = values => assert.equal(new Set(values).size, values.length, "IDs duplicados");
unique(catalog.products.map(p => p.id));
unique(catalog.sources.map(s => s.id));
assert.deepEqual(catalog.sources.map(s => s.id).sort(), sources.map(s => s.id).sort());
let count = 0, observations = 0;
for (const p of catalog.products) {
  const entry = watchlist.find(e => e.id === p.id);
  assert(entry, p.id);
  const source = sources.find(s => s.id === p.source);
  assert.equal(p.productId,entry.productId);
  assert.equal(new URL(p.url).origin,source.origin);
  assert.equal(p.api,endpoint(source,[p.productId]));
  assert(p.name && p.sourceName && p.brand && p.category);
  if (p.image?.local) {
    assert.match(p.image.local,/^assets\/produtos\/[a-z0-9-]+\.(jpg|png|webp)$/);
    assert.equal(new URL(p.image.source).protocol,"https:");
    await access(new URL(p.image.local,site));
  }
  const history = await get("data/history/" + p.id + ".json");
  assert.equal(history.id,p.id);
  assert(p.variants.length);
  unique(p.variants.map(v => v.id));
  for (const v of p.variants) {
    const record = history.variants[v.id];
    assert.equal(record.sku,v.sku);
    assert.equal(record.voltage,v.voltage);
    assert.equal(record.sellerId,source.sellerId);
    assert.equal(v.sellerId,source.sellerId);
    assert.equal(new URL(v.url).origin,source.origin);
    assert.equal(new URL(v.url).searchParams.get("skuId"),v.sku);
    assert(["ok","missing","error"].includes(v.check));
    let prev = -Infinity;
    for (const point of record.points) {
      const time = Date.parse(point.at);
      assert(time > prev && time <= Date.parse(catalog.generatedAt), "Data inválida em " + v.id);
      assert(point.price === null || Number.isSafeInteger(point.price) && point.price > 0);
      if (Object.hasOwn(point,"list")) assert(point.price !== null && Number.isSafeInteger(point.list) && point.list > point.price);
      prev = time; observations++;
    }
    const last = record.points.at(-1);
    assert.equal(v.price,last.price);
    assert.equal(v.list,last.list ?? null);
    assert.equal(v.observedAt,last.at);
    assert.deepEqual(v.analysis,analyze(record.points));
    count++;
  }
}
console.log(catalog.products.length + " modelos, " + count + " variantes e " + observations + " registros validados.");

const retail = await get("data/retail.json");
assert.equal(retail.version,1);
unique(retail.offers.map(v=>v.id));
assert.deepEqual(retail.sources.map(s=>s.id).sort(),retailStores.map(s=>s.id).sort());
for (const source of retail.sources) {
  assert.equal(source.expected,retailListings.filter(l=>l.storeId === source.id).length);
  const confirmed = retail.offers.filter(o=>o.storeId === source.id && ["ok","dated"].includes(o.check));
  assert.equal(source.collected,confirmed.length);
}
for (const v of retail.offers) {
  const listing = retailListings.find(l=>retailId(l) === v.id);
  assert(listing,v.id);
  const product = catalog.products.find(p=>p.id === listing.productId);
  assert(product && product.sourceName.toUpperCase().includes(listing.model),v.productId);
  for (const field of ["productId","sku","voltage","sellerId","seller","basis","payment","provider","evidenceUrl","gtin","indirect"]) assert.equal(v[field],listing[field],v.id + " " + field);
  if (v.gtin) assert(product.variants.some(official=>official.gtin === v.gtin));
  assert.equal(new URL(v.url).origin,new URL(retailStores.find(s=>s.id === v.storeId).url).origin);
  assert.equal(new URL(v.evidenceUrl).protocol,"https:");
  if (listing.url) assert.equal(v.url,listing.url);
  else assert.equal(new URL(v.url).searchParams.get("skuId"),v.sku);
  assert(["ok","dated","error"].includes(v.check));
  let prev = -Infinity;
  for (const point of v.points) {
    const time = Date.parse(point.at);
    assert(time > prev && time <= Date.parse(v.checkedAt),v.id);
    assert(point.price === null || Number.isSafeInteger(point.price) && point.price > 0);
    if (point.list !== undefined) assert(Number.isSafeInteger(point.list) && point.price && point.list > point.price);
    prev = time;
  }
  const last = v.points.at(-1);
  assert.equal(v.observedAt,last.at);
  assert.equal(v.price,last.price);
  assert.equal(v.list,last.list ?? null);
  assert.deepEqual(v.analysis,v.indirect ? {kind:"reference",days:0} : analyze(v.points));
}
const archive = await get("data/market-history.json");
assert.equal(archive.version,1);
unique(archive.series.map(s=>s.id));
let dated = 0;
for (const s of archive.series) {
  const config = historySources.find(c=>c.id === s.id);
  assert(config && s.points.length,s.id);
  for (const key of Object.keys(config)) assert.deepEqual(s[key],config[key],s.id + " " + key);
  const product = catalog.products.find(p=>p.id === s.productId);
  assert(product,s.productId);
  if (s.gtin) assert(product.variants.some(v=>v.gtin === s.gtin),s.id);
  assert.equal(new URL(s.url).protocol,"https:");
  const retrieved = dayKey(s.retrievedAt);
  unique(s.points.map(p=>p.date + "/" + p.price));
  let prev = "";
  for (const point of s.points) {
    assert.match(point.date,/^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(point.date).toISOString().slice(0,10),point.date);
    assert(point.date >= prev && point.date < retrieved,s.id);
    assert(Number.isSafeInteger(point.price) && point.price > 0);
    prev = point.date;
    dated++;
  }
}
console.log(retail.offers.length + " ofertas adicionais e " + dated + " preços anteriores em " + archive.series.length + " séries validados.");
