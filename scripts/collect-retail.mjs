import { readFile, rename, writeFile } from "node:fs/promises";
import { analyze, dayKey } from "../site/model.js";
import { appendPoint } from "./vtex.mjs";
import { readRetail, retailId, retailListings, retailStores } from "./retailers.mjs";

const file = new URL("../site/data/retail.json",import.meta.url);
const catalog = JSON.parse(await readFile(new URL("../site/data/catalog.json",import.meta.url),"utf8"));
let previous = [];
try { previous = JSON.parse(await readFile(file,"utf8")).offers; }
catch (e) { if (e.code !== "ENOENT") throw e; }
const offers = new Map(previous.map(x=>[x.id,x]));
const sources = [];
for (const store of retailStores) {
  const entries = retailListings.filter(q=>q.storeId === store.id);
  let collected = 0;
  for (const listing of entries) {
    const id = retailId(listing), prior = offers.get(id);
    try {
      const product = catalog.products.find(p=>p.id === listing.productId);
      if (!product || listing.gtin && !product.variants.some(v=>v.gtin === listing.gtin)) throw new Error("Modelo ou EAN ausente do catálogo de origem");
      const { point, ...reported } = await readRetail(listing);
      const checkedAt = new Date().toISOString();
      // A dated, unchanged upstream report is one reference even if retrieved repeatedly.
      const evidence = reported.sourceAt || reported.sourceDate || null;
      const previousEvidence = prior?.sourceAt || prior?.sourceDate;
      if (evidence && previousEvidence && evidence < previousEvidence) throw new Error("A fonte retornou uma publicação mais antiga");
      const sameReport = evidence && evidence === previousEvidence && point.price === prior?.price;
      const points = sameReport ? prior.points : appendPoint(prior?.points || [],point);
      const last = points.at(-1);
      let check = "ok";
      if (reported.sourceDate && reported.sourceDate < dayKey(checkedAt)) check = "dated";
      offers.set(id,{...listing,...reported,id,store:store.name,check,checkedAt,price:last.price,list:last.list ?? null,
        observedAt:last.at,points,analysis:listing.indirect ? {kind:"reference",days:0} : analyze(points)});
      collected++;
    } catch (e) {
      console.warn(store.name + " " + listing.sku + " • " + e.message);
      if (prior) offers.set(id,{...prior,check:"error",checkedAt:new Date().toISOString()});
    }
  }
  sources.push({...store,collected,expected:entries.length,checkedAt:new Date().toISOString(),status:collected === entries.length ? "ok" : collected ? "partial" : "failed"});
  console.log(store.name + " • " + collected + "/" + entries.length + " ofertas verificadas");
}
const tmp = new URL("retail.json.tmp",file);
await writeFile(tmp,JSON.stringify({version:1, sources, offers:[...offers.values()]},null,2) + "\n");
await rename(tmp,file);
