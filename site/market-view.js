import { civilDate, dateTime, dayKey, money, signalFor } from "./model.js";
import { priceChart } from "./chart.js";

export const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;",
})[ch]);

export function offerDate(v) {
  if (!v.indirect) return "Consultado em " + dateTime(v.observedAt) + " (Brasília)";
  const parts = ["Leitura de " + v.provider + " em " + dateTime(v.observedAt) + " (Brasília)"];
  if (v.sourceAt) parts.push("Última mudança publicada em " + dateTime(v.sourceAt));
  else if (v.sourceLabel) parts.push(v.sourceLabel);
  return parts.join(" · ");
}

export function compareStores(p, selected) {
  const count = new Set(p.variants.map(v => v.storeId || p.source)).size;
  if (count < 2) return "";
  const offers = [...p.variants].sort((a,b) =>
    Number(signalFor(a) === "stale" || a.price === null) - Number(signalFor(b) === "stale" || b.price === null) ||
    (a.price ?? Infinity) - (b.price ?? Infinity) || a.voltage.localeCompare(b.voltage));
  return '<details class="compare"><summary>Comparar ofertas de ' + count + ' lojas</summary><ul>' + offers.map(v => {
    const store = v.store || p.store;
    const seller = v.seller === store ? "" : " · " + v.seller;
    const origin = v.indirect ? "Via " + v.provider : "Catálogo da loja";
    const label = v.price === null ? "Sem estoque" : money(v.price);
    return '<li><div><strong>' + escape(store) + '</strong> · ' + escape(v.voltage) +
      '<small>' + escape(origin + seller) + '</small></div><div class="offer-price"><strong>' + label +
      '</strong><small>' + escape(v.payment || "Preço anunciado") + '</small></div><small class="offer-date">' +
      (signalFor(v) === "stale" ? "Consulta pendente · " : "") + escape(offerDate(v)) +
      '</small><button type="button" class="text-btn offer-select" data-offer="' + escape(v.id) + '"' +
      (v.id === selected.id ? ' disabled>Em exibição' : '>Ver oferta') + '</button></li>';
  }).join("") + '</ul></details>';
}

const seriesLabel = s => [s.store, s.voltage || "Voltagem não informada", s.provider].join(" · ");
export function archiveSection(p, v) {
  if (!p.archives.length) return "";
  const match = s => s.store.toLowerCase().replace(" brasil","") === (v.store || p.store).toLowerCase().replace(" brasil","");
  const first = p.archives.find(s => match(s) && (s.voltage === v.voltage || s.gtin && s.gtin === v.gtin)) ||
    p.archives.find(match) || p.archives[0];
  return '<section class="market-history" aria-labelledby="archive-title"><h3 id="archive-title">Histórico anterior</h3>' +
    '<label class="archive-picker">Fonte e oferta<select id="archive-series">' + p.archives.map(s =>
      '<option value="' + escape(s.id) + '"' + (s.id === first.id ? " selected" : "") + '>' +
      escape(seriesLabel(s)) + '</option>').join("") + '</select></label><div id="archive-plot"></div></section>';
}

function previousPrice(series, v, store) {
  const merchant = name => name.toLowerCase().replace(/ brasil$/, "");
  const sameItem = (series.sku && series.sku === v.sku && series.seller === v.seller) || (series.gtin && series.gtin === v.gtin);
  if (!sameItem || merchant(series.store) !== merchant(store) || !v.price || signalFor(v) === "stale") return "";
  const before = series.points.filter(p => p.date < dayKey(v.observedAt));
  const date = before.at(-1)?.date;
  if (!date) return "";
  const prices = before.filter(p => p.date === date).map(p => p.price);
  const range = Math.min(...prices) === Math.max(...prices) ? money(prices[0]) : money(Math.min(...prices)) + " a " + money(Math.max(...prices));
  return '<p class="prior-price">Em ' + civilDate(date) + ', ' + escape(series.provider) + ' registrou <strong>' + range +
    '</strong> para esta variante na ' + escape(series.store) + '. A oferta selecionada está em <strong>' + money(v.price) + '</strong>.</p>';
}

export function drawArchive(series, width, v, store) {
  const points = series.points;
  const low = points.reduce((best,p) => p.price < best.price ? p : best);
  const records = points.length === 1 ? "1 registro" : points.length + " registros";
  return previousPrice(series,v,store) + '<p class="archive-range">' + civilDate(points[0].date) + ' a ' + civilDate(points.at(-1).date) + ' · ' + records + '</p>' +
    priceChart(points,width,true) + '<div class="chart-facts"><span>Menor preço registrado <strong>' + money(low.price) +
    '</strong> em ' + civilDate(low.date) + '</span></div><p class="source-meta">' + escape(series.condition) +
    (series.seller ? ' Vendedor ' + escape(series.seller) + '.' : '') + ' <a href="' + escape(series.url) +
    '" target="_blank" rel="noopener">Conferir em ' + escape(series.provider) + '</a></p>' +
    '<details class="readings archive-readings"><summary>Ver datas e preços (' + records + ')</summary><div class="table-wrap"><table>' +
    '<thead><tr><th>Data publicada</th><th>Preço</th></tr></thead><tbody>' + [...points].reverse().map(p =>
      '<tr><td>' + civilDate(p.date) + '</td><td>' + money(p.price) + '</td></tr>').join('') + '</tbody></table></div></details>';
}
