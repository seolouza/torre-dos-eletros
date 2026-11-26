import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { HOUR, analyze, classifyRatios, dayKey, median, selectOffers, signalFor } from "../site/model.js";
import { priceChart } from "../site/chart.js";
import { appendPoint, asCents, normalizeVoltage, readVariant, observeProduct } from "../scripts/vtex.mjs";
import { sources, watchlist } from "../scripts/sources.mjs";

const read = async path => JSON.parse(await readFile(new URL("../site/" + path,import.meta.url),"utf8"));
const catalog = await read("data/catalog.json");
// Exercita a lógica sobre uma leitura arquivada mesmo se todas as lojas estiverem fora do ar hoje.
let sample;
for (const model of catalog.products) {
  const journal = await read("data/history/" + model.id + ".json");
  for (const variant of model.variants) {
    const point = journal.variants[variant.id].points.find(p => p.price !== null);
    if (point) { sample = { model, variant, journal, point }; break; }
  }
  if (sample) break;
}
const { model, variant, journal, point } = sample;
const now = Date.parse(catalog.generatedAt);

test("o preço anunciado como anterior não cria histórico ou desconto inicial", () => {
  assert.deepEqual(analyze([point]), {kind:"learning",days:0});
  assert.deepEqual(analyze([]), {kind:"unavailable",days:0});
  assert.equal((priceChart([point]).match(/<circle /g)||[]).length,1);
  assert.doesNotMatch(priceChart([point]), /stroke="#6950d3"/);
});
test("limiares de oportunidade e de preço habitual, como razões adimensionais", () => {
  assert.equal(classifyRatios(.85,1,0,0,0).kind,"great");
  assert.equal(classifyRatios(.92,1,0,0,0).kind,"good");
  assert.equal(classifyRatios(.921,1,0,0,0).kind,"typical");
  assert.equal(classifyRatios(1.08,1,0,0,0).kind,"high");
});
test("um desconto inflado e uma alta revertida apontam seus próprios motivos", () => {
  assert.deepEqual(classifyRatios(.99,.87,1.14,0,0),{kind:"alert",reason:"list"});
  assert.deepEqual(classifyRatios(.98,1,0,1.2,1.22),{kind:"alert",reason:"reversal"});
  assert.equal(classifyRatios(.89,.8,1.13,1.2,1.35).kind,"good");
  assert.equal(classifyRatios(1,.96,1.04,1.03,1.03).kind,"typical");
});
test("mediana e dias respeitam o fuso de Brasília", () => {
  assert.equal(median([1,2,3,20]),2.5);
  assert.equal(dayKey("2026-01-02T02:59:59Z"),"2026-01-01");
  assert.equal(dayKey("2026-01-02T03:00:00Z"),"2026-01-02");
});
test("a repetição da mesma observação é idempotente e eventos fora de ordem são rejeitados", () => {
  assert.deepEqual(appendPoint([],point),[point]);
  assert.deepEqual(appendPoint([point],point),[point]);
  const points = catalog.products.flatMap(p => p.variants).map(v => ({at:v.observedAt,price:v.price})).sort((a,b)=>a.at.localeCompare(b.at));
  if (points[0].at < points.at(-1).at) assert.throws(()=>appendPoint([points.at(-1)],points[0]),/anterior/);
});
test("o coletor só aceita vendedores, estoque e preços verificáveis", () => {
  const source = sources.find(s => s.id === model.source);
  const offer = { IsAvailable:true, Price:point.price / 100, ListPrice:point.list ? point.list / 100 : undefined, AvailableQuantity:1 };
  const item = { itemId:variant.sku, Voltagem:[variant.voltage], sellers:[{ sellerId:source.sellerId,sellerName:variant.seller,commertialOffer:offer }] };
  assert.equal(readVariant(item,source,model.url,point.at).point.price,point.price);
  assert.equal(readVariant({...item,sellers:[]},source,model.url,point.at),null);
  offer.Price = null; assert.equal(readVariant(item,source,model.url,point.at),null);
  offer.IsAvailable = false; assert.equal(readVariant(item,source,model.url,point.at).point.price,null);
  assert.equal(asCents(0),null); assert.equal(asCents(""),null); assert.equal(asCents(Infinity),null);
  assert.equal(normalizeVoltage("127v"),"127 V"); assert.equal(normalizeVoltage("110V"),"110 V");
  assert.equal(normalizeVoltage(""),"Não informada");
});
test("resposta incompleta ou URL de outro domínio não altera os registros", () => {
  const entry = watchlist.find(p => p.id === model.id), source = sources.find(s => s.id === model.source);
  assert.throws(()=>observeProduct(null,entry,source,point.at,model,journal),/incompleto/);
  assert.throws(()=>observeProduct({productId:entry.productId,items:[],productName:model.name,brand:model.brand,link:"https://example.org/p"},
    entry,source,point.at,model,journal),/Domínio/);
});
test("dados antigos e consultas falhas ficam fora das oportunidades e dos filtros de preço", () => {
  const expired = now + 13 * HOUR;
  assert.equal(signalFor(variant,expired),"stale");
  assert.equal(signalFor({...variant,check:"error"},now),"stale");
  assert.equal(selectOffers(catalog,{min:0},expired).rows.length,0);
  assert.equal(selectOffers(catalog,{group:"good"},expired).rows.length,0);
});
test("busca, filtros e favoritos selecionam o preço da mesma variante", () => {
  const asObserved = {...variant, check:"ok", observedAt:point.at, price:point.price, list:point.list ?? null, analysis:analyze([point])};
  const snapshot = {products:[{...model,variants:[asObserved]}]};
  const options = {query:model.name.toUpperCase(),category:model.category,brand:model.brand,voltage:variant.voltage,
    min:point.price,max:point.price,favorites:new Set([model.id])};
  const {rows} = selectOffers(snapshot,options,Date.parse(point.at));
  assert.equal(rows.length,1); assert.equal(rows[0].variant.id,variant.id);
  assert.equal(selectOffers(snapshot,{...options,brand:"sem correspondência"},Date.parse(point.at)).rows.length,0);
});
