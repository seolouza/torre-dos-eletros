import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { analyze } from "../site/model.js";
import { sources, watchlist, endpoint } from "./sources.mjs";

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
