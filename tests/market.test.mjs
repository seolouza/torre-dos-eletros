import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { attachMarket, civilDate, dayKey, money, selectOffers, signalFor } from "../site/model.js";
import { priceChart } from "../site/chart.js";
import { parseHistoricalPage } from "../scripts/import-history.mjs";
import { parseCupoom, parseFastshop, retailListings } from "../scripts/retailers.mjs";

const data = async name => JSON.parse(await readFile(new URL("../site/data/" + name + ".json",import.meta.url)));
const [catalog,retail,archive] = await Promise.all(["catalog","retail","market-history"].map(data));
const emptyRetail = {sources:[],offers:[]};

test("a tabela do varejista exclui o agregado, datas ausentes e pontos repetidos", () => {
  const series = archive.series.find(s=>s.id === "fareja-eaf90-electrolux-127");
  const [first,second] = series.points;
  const row = p => "<tr><td>" + civilDate(p.date) + "</td><td>" + money(p.price) + "</td></tr>";
  const table = (label,rows) => "<table><thead><tr><th>Dia</th><th>" + label + "</th></tr></thead><tbody>" + rows + "</tbody></table>";
  const title = "<h1>" + series.model + "</h1><p>" + series.gtin + "</p>";
  const aggregate = table("Preço",row(second));
  const store = table("Preço na Electrolux",row(first) + row(first));
  assert.deepEqual(parseHistoricalPage(title + aggregate + store,series,second.date),[first]);
  assert.throws(()=>parseHistoricalPage(title + aggregate,series),/Tabela/);
  assert.throws(()=>parseHistoricalPage(store,series),/Modelo/);
  assert.doesNotMatch(priceChart([first,second],360,true),/00:00|21:00/);
  assert.equal((priceChart([first,second],360,true).match(/<circle/g) || []).length,2);
});

test("referência externa exige sete dias anteriores e o mesmo EAN, tensão, vendedor e loja", async () => {
  const series = archive.series.find(s=>s.dailyReference);
  const p = catalog.products.find(p=>p.id === series.productId);
  const variant = p.variants.find(v=>v.gtin === series.gtin);
  const journal = await data("history/" + p.id);
  const first = journal.variants[variant.id].points.find(v=>v.price);
  const direct = {...variant,price:first.price,list:first.list ?? null,observedAt:first.at,check:"ok",analysis:{kind:"learning",days:0}};
  function result(changes = {}, points = series.points) {
    return attachMarket({sources:[],products:[{...p,variants:[direct]}]},emptyRetail,{series:[{...series,points,...changes}]}).products[0].variants[0];
  }
  assert.equal(result().analysis.url,series.url);
  assert(result().analysis.days >= 7);
  assert.equal(signalFor(result(),Date.parse(first.at)),result().analysis.kind);
  assert.equal(result({gtin:null}).analysis.kind,"learning");
  assert.equal(result({voltage:"Não informada"}).analysis.kind,"learning");
  assert.equal(result({seller:null}).analysis.kind,"learning");
  assert.equal(result({store:"Mercado Livre"}).analysis.kind,"learning");
  assert.equal(result({},series.points.slice(0,6)).analysis.kind,"learning");
  assert.equal(result({},series.points.filter(p=>p.date >= dayKey(first.at))).analysis.kind,"learning");
});

test("um preço da Amazon depende da linha do mesmo ASIN e do mesmo vendedor", () => {
  const listing = retailListings.find(l=>l.provider === "Cupoom");
  const reading = retail.offers.find(v=>v.sku === listing.sku);
  const markup = (sku,seller) => '<main><b>' + listing.model + '</b><div>vendido por ' + seller +
    ' · preço às 14:11 (horário de Brasília) · <div class="text-right"><span>' + money(reading.price) +
    '</span></div><a href="https://www.amazon.com.br/dp/' + sku + '">Ver na Amazon</a></div></main>';
  const at = reading.observedAt;
  const report = parseCupoom(markup(listing.sku,listing.seller),listing,at);
  assert.equal(report.point.price,reading.price);
  assert.match(report.sourceLabel,/sem indicar o dia/);
  assert.throws(()=>parseCupoom(markup("",listing.seller),listing,at),/ASIN/);
  assert.throws(()=>parseCupoom(markup(listing.sku,""),listing,at),/vendedor/);
});

test("a Fast Shop exige o SKU, EAN, vendedor e tensão do próprio anúncio", () => {
  const listing = retailListings.find(l=>l.storeId === "fastshop");
  const reading = retail.offers.find(v=>v.storeId === listing.storeId && v.sku === listing.sku);
  const sale = reading.points.find(p=>p.price !== null);
  const item = {itemId:listing.sku,ean:listing.gtin,Voltagem:[listing.voltage],sellers:[{sellerId:listing.sellerId,
    sellerName:listing.seller,commertialOffer:{IsAvailable:true,AvailableQuantity:1,Price:sale.price/100}}]};
  const product = {productId:listing.catalogId,productName:listing.model,link:reading.url,items:[item]};
  assert.equal(parseFastshop([product],listing,sale.at).point.price,sale.price);
  assert.throws(()=>parseFastshop([product],{...listing,gtin:""},sale.at),/EAN/);
  assert.throws(()=>parseFastshop([product],{...listing,voltage:"Não informada"},sale.at),/Voltagem/);
});

test("leituras em comparadores preservam a condição e nunca geram alertas automáticos", () => {
  const joined = attachMarket(catalog,retail,archive);
  for (const v of retail.offers.filter(v=>v.indirect)) {
    assert(v.payment && v.provider);
    assert.equal(v.analysis.kind,"reference");
    const now = Date.parse(v.checkedAt);
    assert.equal(selectOffers(joined,{group:"good",store:v.storeId},now).rows.length,0);
    assert.equal(selectOffers(joined,{group:"alert",store:v.storeId},now).rows.length,0);
    assert.equal(signalFor({...v,check:"error"},now),"stale");
  }
});
