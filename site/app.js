import { DAY, HOUR, ZONE, attachMarket, dateTime, money, selectOffers, signals, signalFor } from "./model.js";
import { priceChart } from "./chart.js";
import { archiveSection, compareStores, drawArchive, escape, offerDate } from "./market-view.js";
import { bindProductSubmission } from "./submission.js";

const $ = id => document.getElementById(id);
const icon = name => '<svg class="icon" aria-hidden="true" focusable="false"><use href="./assets/icons.svg#' + name + '"></use></svg>';
document.querySelectorAll("[data-icon]").forEach(el => { el.innerHTML = icon(el.dataset.icon); });
const storageKey = "torre-dos-eletros:favoritos:v1";
function loadFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return new Set(Array.isArray(saved) ? saved.filter(id => typeof id === "string") : []);
  } catch { return new Set(); }
}
let favorites = loadFavorites(), catalog, mode = "radar", limit = 12, toastTimer;
let group = "all", min = null, max = null, detailVersion = 0, detailData, range = 30;
let returnView = "radar", navigatedToDetail = false, detailOpener = null;
const journals = new Map();
const detail = $("detail"), method = $("method"), pricePanel = $("price-panel"), priceToggle = $("price-toggle");
const palette = { "Geladeiras":"#eeedf8", "Lavadoras":"#eaf0f4", "Air fryers":"#f4eee9", "Micro-ondas":"#edeef7",
  "Fogões":"#eef1e7", "Lava-louças":"#eceef7", "Cooktops":"#eff1f4", "Fornos":"#f4eeeb" };
const productHref = (p, v) => "#produto/" + encodeURIComponent(p.id) + "/" + encodeURIComponent(v.id);
const photoSrc = product => product.image?.local ? "./" + product.image.local : product.image?.source;
const signal = kind => '<span class="signal ' + signals[kind].group + '">' + signals[kind].label + '</span>';
const variantLabel = (p, v) => {
  const label = (v.store || p.store) + " · " + v.voltage;
  return p.variants.filter(a => a.storeId === v.storeId && a.voltage === v.voltage).length > 1 ? label + " · " + v.sku : label;
};

function say(text) {
  $("toast").textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 2300);
}
function updateFavCount() {
  const size = favorites.size;
  $("fav-count").textContent = size;
  $("fav-count").hidden = !size;
}
function favLabel(p) { return (favorites.has(p.id) ? "Remover dos favoritos" : "Salvar nos favoritos") + " • " + p.name; }
function toggleFavorite(id, button) {
  const p = catalog.products.find(p => p.id === id);
  if (!p) return;
  if (favorites.has(id)) favorites.delete(id); else favorites.add(id);
  let saved = true;
  try { localStorage.setItem(storageKey, JSON.stringify([...favorites])); } catch { saved = false; }
  updateFavCount();
  if (mode === "favoritos") {
    const oldIndex = [...$("cards").querySelectorAll(".fav-btn")].indexOf(button);
    renderCatalog();
    const rest = [...$("cards").querySelectorAll(".fav-btn")];
    (rest[Math.min(oldIndex, rest.length - 1)] || $("empty").querySelector("a") || $("nav-favorites")).focus();
  } else {
    button.classList.toggle("saved", favorites.has(id));
    button.setAttribute("aria-pressed", String(favorites.has(id)));
    button.setAttribute("aria-label", favLabel(p));
    button.title = favLabel(p);
  }
  say(saved ? (favorites.has(id) ? "Produto salvo nos favoritos." : "Produto removido dos favoritos.") : "Favoritos disponíveis apenas nesta sessão.");
}
function card({ product: p, variant: v, kind }) {
  const url = productHref(p, v), photo = photoSrc(p);
  const price = v.price === null ? "Sem preço disponível" : money(v.price);
  return '<article class="card"><div class="image-box" style="--image-bg:' + (palette[p.category] || "#eff0f6") + '">' +
    '<a class="photo-link" href="' + url + '" tabindex="-1" aria-hidden="true">' +
    (photo ? '<img src="' + escape(photo) + '" width="300" height="230" loading="lazy" alt="">' : "") +
    '<span class="photo-fallback"' + (photo ? ' hidden' : '') + '>' + icon("box") + 'Foto indisponível</span></a>' +
    '<button class="fav-btn' + (favorites.has(p.id) ? ' saved' : '') + '" type="button" data-fav="' + escape(p.id) +
    '" aria-label="' + escape(favLabel(p)) + '" title="' + escape(favLabel(p)) + '" aria-pressed="' + favorites.has(p.id) + '">' + icon("heart") + '</button></div>' +
    '<div class="card-copy"><div class="brand-line"><span class="brand-tag">' + escape(p.brand) + '</span><span class="sep">/</span><span>' + escape(v.voltage) +
    '</span></div><h3><a href="' + url + '" title="' + escape(p.name) + '">' + escape(p.name) + '</a></h3>' +
    '<div class="price-block">' + (kind === "stale" && v.price !== null ? '<span class="source-line">Último preço observado</span>' : '') +
    '<div class="card-price' + (v.price === null ? ' missing' : '') + '">' + price + '</div>' +
    '<div class="source-line">' + icon("store") + escape(v.store || p.store) +
    (v.indirect ? ' · via ' + escape(v.provider) : '') + (v.basis === "pix" ? ' · Pix' : '') + '</div></div>' +
    '<div class="card-bottom">' + signal(kind) + '<a class="history-link" href="' + url + '" aria-label="Histórico de ' +
    escape(p.name) + '">' + icon("chart") + 'Histórico</a></div></div></article>';
}
function showEmpty(symbol, title, message, action) {
  $("empty").innerHTML = icon(symbol) + "<h3>" + escape(title) + "</h3><p>" + escape(message) + "</p>" + (action || "");
  $("empty").hidden = false;
  const actionLabel = $("empty").querySelector("button, a")?.textContent;
  $("catalog-announcer").textContent = title + ". " + message + (actionLabel ? " " + actionLabel + "." : "");
}
function hasFilters() {
  return ["search", "category", "brand", "voltage", "store"].some(id => $(id).value) || min !== null || max !== null || group !== "all";
}
function renderCatalog() {
  if (!catalog) return;
  const o = { query: $("search").value, category: $("category").value, brand: $("brand").value, voltage: $("voltage").value,
    store: $("store").value, min, max, group, sort: $("sort").value, favorites: mode === "favoritos" ? favorites : null };
  const { rows } = selectOffers(catalog, o);
  $("cards").innerHTML = rows.slice(0, limit).map(card).join("");
  $("cards").setAttribute("aria-busy", "false");
  $("empty").hidden = true;
  $("more-wrap").hidden = rows.length <= limit;
  $("results-count").textContent = rows.length + (rows.length === 1 ? " modelo" : " modelos");
  $("reset-filters").hidden = !hasFilters();
  document.querySelector(".catalog-toolbar").classList.toggle("unfiltered", !hasFilters() && mode === "radar");
  for (const id of ["category", "brand", "voltage", "store"]) $(id).parentElement.classList.toggle("selected", Boolean($(id).value));
  priceToggle.classList.toggle("selected", min !== null || max !== null);
  priceToggle.querySelector("span").textContent = min !== null || max !== null ? "Preço •" : "Preço";
  document.querySelectorAll("[data-group]").forEach(btn => {
    const active = btn.dataset.group === group;
    btn.setAttribute("aria-pressed", String(active));
    btn.classList.toggle("active", active);
  });
  if (rows.length) {
    $("catalog-announcer").textContent = rows.length + (rows.length === 1 ? " modelo encontrado." : " modelos encontrados.");
    return;
  }
  const clear = '<button class="outline-btn" id="empty-clear">Limpar filtros</button>';
  if (mode === "favoritos" && !favorites.size) {
    showEmpty("heart", "Seus favoritos começam aqui", "Toque no coração de um produto para acompanhar seu preço neste navegador.",
      '<a class="outline-btn" href="#radar">Explorar o radar</a>');
  } else if (group === "history") {
    showEmpty("chart","Nenhum histórico anterior nestes filtros","Tente outro modelo ou uma categoria diferente.",clear);
  } else if (group !== "all") {
    const title = group === "good" ? "Nenhuma oportunidade identificada" : "Nenhuma promoção em alerta";
    showEmpty(group === "good" ? "trend" : "shield", title, "O radar precisa de preços em sete dias anteriores para classificar uma oferta que atenda aos filtros.", clear);
  } else showEmpty("search", "Nenhum modelo encontrado", "Experimente outro termo de busca ou ajuste os filtros.", clear);
}
function filterChanged() { limit = 12; renderCatalog(); }
function resetFilters(returnFocus = false) {
  for (const id of ["search","category","brand","voltage","store","price-min","price-max"]) $(id).value = "";
  min = max = null;
  group = "all";
  filterChanged();
  if (returnFocus) $("search").focus();
}
function setPriceOpen(open, returnFocus = false) {
  pricePanel.hidden = !open;
  priceToggle.setAttribute("aria-expanded", String(open));
  $("price-error").hidden = true;
  if (open) {
    $("price-min").value = min === null ? "" : min / 100;
    $("price-max").value = max === null ? "" : max / 100;
    $("price-min").focus();
  } else if (returnFocus) priceToggle.focus();
}
function populateCatalog() {
  const products = catalog.products;
  $("stat-products").textContent = products.length + (products.length === 1 ? " modelo" : " modelos");
  const storeIds = new Set(products.flatMap(p => p.variants.map(v => v.storeId || p.source)));
  const count = storeIds.size;
  $("stat-stores").textContent = count + (count === 1 ? " loja" : " lojas");
  const checked = catalog.sources.every(s => s.status === "ok") && Date.now() - Date.parse(catalog.generatedAt) <= 12*HOUR;
  $("last-update").textContent = (checked ? "Última coleta em " : "Última atualização do catálogo em ") + dateTime(catalog.generatedAt) + " (Brasília)";
  const fields = { category: products.map(p => p.category), brand: products.map(p => p.brand), voltage: products.flatMap(p => p.variants.map(v => v.voltage)) };
  for (const [id, values] of Object.entries(fields)) {
    $(id).length = 1;
    for (const value of [...new Set(values)].sort((a,b) => a.localeCompare(b, "pt-BR", { numeric:true }))) {
      $(id).append(new Option(value, value));
    }
  }
  $("store").length = 1;
  for (const s of catalog.sources.filter(s => storeIds.has(s.id)).sort((a,b) => a.name.localeCompare(b.name,"pt-BR"))) {
    $("store").append(new Option(s.name,s.id));
  }
  $("source-list").innerHTML = catalog.sources.map(s => '<li><a href="' + escape(s.url) + '" target="_blank" rel="noopener">' + escape(s.name) + '</a>' +
    (s.method ? ' · ' + escape(s.method) : '') +
    (s.status === "ok" ? "" : s.status === "partial" ? " • coleta parcial" : " • coleta pendente") + '</li>').join("");
  route();
}
async function loadCatalog() {
  $("empty").hidden = true;
  $("cards").setAttribute("aria-busy","true");
  $("cards").innerHTML = '<div class="loading-card" aria-hidden="true"></div>'.repeat(4);
  try {
    async function dataset(name, field) {
      const r = await fetch("./data/" + name + ".json", { cache:"no-cache" });
      if (!r.ok) throw new Error(name);
      const data = await r.json();
      if (data.version !== 1 || !Array.isArray(data[field])) throw new Error(name);
      return data;
    }
    const [core, retail, archive] = await Promise.allSettled([
      dataset("catalog","products"), dataset("retail","offers"), dataset("market-history","series"),
    ]);
    if (core.status !== "fulfilled") throw core.reason;
    catalog = attachMarket(core.value, retail.value || { sources:[], offers:[] }, archive.value || {series:[]});
    $("data-status").hidden = retail.status === "fulfilled" && archive.status === "fulfilled";
    populateCatalog();
  } catch {
    $("cards").textContent = "";
    $("cards").setAttribute("aria-busy","false");
    showEmpty("refresh", "O catálogo não carregou", "Tente consultar as lojas monitoradas novamente.", '<button class="outline-btn" id="reload">Tentar novamente</button>');
  }
}

function analysisText(v, kind) {
  const a = v.analysis;
  if (kind === "stale") return "A confirmação deste valor está pendente. Consulte a oferta na loja para verificar preço e disponibilidade.";
  if (kind === "reference") return "Preço publicado por " + v.provider + " para este anúncio. Confira o valor e o vendedor na loja antes de comprar.";
  if (kind === "unavailable") return "A loja informou que esta variante estava sem estoque na última consulta.";
  if (kind === "learning") return a.days === 0 ? "Primeiro dia com preço registrado. A classificação precisa de sete dias anteriores com leituras." :
    "Histórico em formação. Já registramos preços em " + a.days + " de sete dias anteriores necessários para a comparação.";
  const percent = (Math.abs(v.price / a.baseline - 1) * 100).toLocaleString("pt-BR", { maximumFractionDigits:1 });
  const delta = v.price === a.baseline ? "O preço atual coincide com a referência" : "O preço atual está " + percent + "% " + (v.price < a.baseline ? "abaixo" : "acima") + " da referência";
  const reference = delta + " de " + money(a.baseline) + ", calculada com " + a.days + " dias anteriores" +
    (a.provider ? " publicados por " + a.provider + " para a mesma loja, voltagem e código de barras." : ".");
  if (a.reason === "reversal") return reference + " Nas últimas 72 horas chegou a " + money(a.peak) + ". A queda após essa alta manteve o preço perto ou acima do habitual.";
  return kind === "alert" ? reference + " O preço “de” anunciado pela loja pode inflar o desconto." : reference;
}
function drawJournal() {
  if (!detailData) return;
  const { points } = detailData;
  const readings = points.filter(p => range === 0 || Date.parse(p.at) >= Date.now() - range * DAY);
  const priced = readings.filter(p => p.price !== null);
  const prices = priced.map(p => p.price);
  const count = readings.length + (readings.length === 1 ? " coleta" : " coletas");
  $("plot").innerHTML = priceChart(readings, $("plot").clientWidth) + (priced.length === 1 ? '<p class="chart-help">Há uma única leitura de preço neste período.</p>' : '') +
    (priced.length ? '<div class="chart-facts"><span>Mínimo <strong>' + money(Math.min(...prices)) + '</strong></span><span>Máximo <strong>' + money(Math.max(...prices)) + '</strong></span></div>' : '') +
    '<details class="readings"><summary>Ver registros (' + count + ')</summary><div class="table-wrap"><table>' +
    '<thead><tr><th>Data e hora (Brasília)</th><th>Preço</th><th>Preço “de”</th></tr></thead><tbody>' +
    [...readings].reverse().map(p => '<tr><td>' + dateTime(p.at) + '</td><td>' + (p.price === null ? "Sem estoque" : money(p.price)) + '</td><td>' + (p.list ? money(p.list) : "—") + '</td></tr>').join("") +
    '</tbody></table></div></details>';
  document.querySelectorAll("[data-range]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.range) === range)));
}
async function openDetail(p, v) {
  const serial = ++detailVersion;
  detailData = undefined;
  const kind = signalFor(v);
  const photo = photoSrc(p);
  $("detail-content").innerHTML = '<div class="detail-top"><div class="detail-image">' + (photo ? '<img src="' + escape(photo) + '" alt="">' : icon("box")) +
    '</div><div><span class="brand-tag">' + escape(p.brand) + ' / ' + escape(p.category) + '</span><h2 id="detail-title">' + escape(p.name) +
    '</h2><div class="source-line">' + icon("store") + escape(v.store || p.store) + (v.indirect ? ' · via ' + escape(v.provider) : '') + '</div></div></div>' +
    '<label class="variant-field">Loja e voltagem<select id="detail-variant" aria-label="Variante do produto">' +
    p.variants.map(other => '<option value="' + escape(other.id) + '"' + (v.id === other.id ? " selected" : "") + '>' + escape(variantLabel(p,other)) + '</option>').join("") +
    '</select></label><div class="detail-tools"><div><div class="dialog-price"><strong>' + (v.price === null ? "Sem preço disponível" : money(v.price)) +
    '</strong>' + signal(kind) + '</div><p class="source-time">' + escape(v.payment || "Preço anunciado") +
    ' · ' + escape(offerDate(v)) + '</p></div>' +
    '<a class="store-link" href="' + escape(v.url) + '" target="_blank" rel="noopener">Ver na loja</a></div><p>' + escape(analysisText(v,kind)) + '</p>' +
    (v.analysis.url ? '<p class="source-meta"><a target="_blank" rel="noopener" href="' + escape(v.analysis.url) + '">Ver histórico usado na classificação</a></p>' : '') +
    '<p class="source-meta">SKU ' + escape(v.sku) + ' · Vendedor ' + escape(v.seller) + ' · <a href="' +
    escape(v.evidenceUrl || p.api) + '" target="_blank" rel="noopener">Dados da fonte</a></p>' +
    (v.list ? '<p class="source-meta">A loja anunciou o preço “de” de ' + money(v.list) + '.</p>' : '') +
    compareStores(p,v) + archiveSection(p,v) +
    '<div class="chart-header"><h3>Coletas da Torre</h3><div class="chart-periods" role="group" aria-label="Período do gráfico">' +
    [7,30,90,0].map(n => '<button type="button" data-range="' + n + '" aria-pressed="' + (range === n) + '">' + (n ? n + ' dias' : 'Tudo') + '</button>').join("") +
    '</div></div><div id="plot"><p>Carregando registros…</p></div>';
  if (!detail.open) detail.showModal();
  if ($("archive-series")) {
    const changeArchive = () => {
      const series = p.archives.find(s => s.id === $("archive-series").value);
      $("archive-plot").innerHTML = drawArchive(series,$("archive-plot").clientWidth,v,v.store || p.store);
    };
    $("archive-series").onchange = changeArchive;
    changeArchive();
  }
  function changeOffer(id) {
    const next = p.variants.find(other => other.id === id);
    history.replaceState(history.state, "", productHref(p,next));
    openDetail(p,next);
    $("detail-variant").focus();
  }
  $("detail-variant").onchange = e => changeOffer(e.target.value);
  document.querySelectorAll("[data-offer]").forEach(b => b.onclick = () => changeOffer(b.dataset.offer));
  try {
    if (v.storeId) {
      detailData = {points:v.points};
      drawJournal();
      return;
    }
    let journal = journals.get(p.id);
    if (!journal) {
      const r = await fetch("./data/history/" + encodeURIComponent(p.id) + ".json?t=" + encodeURIComponent(catalog.generatedAt));
      if (!r.ok) throw new Error("history");
      journal = await r.json();
      if (journal.id !== p.id) throw new Error("product");
      journals.set(p.id,journal);
    }
    if (serial !== detailVersion || !detail.open) return;
    const points = journal.variants[v.id].points;
    if (!Array.isArray(points)) throw new Error("variant");
    detailData = { points };
    drawJournal();
  } catch {
    if (serial === detailVersion && detail.open) $("plot").innerHTML = '<p>O histórico não carregou. <button class="text-btn" id="retry-history">Tentar novamente</button></p>';
  }
}
function closeDetailRoute() {
  if (navigatedToDetail) history.back();
  else { history.replaceState(null,"","#" + returnView); route(); }
}
function route() {
  const [section, pid, vid] = location.hash.slice(1).split("/");
  if (section === "produto" && catalog) {
    const p = catalog.products.find(p => p.id === pid);
    const v = p?.variants.find(v => v.id === vid) || p?.variants[0];
    if (p && v) { openDetail(p,v); return; }
    history.replaceState(null,"","#radar");
    say("Este produto não está no catálogo.");
  }
  if (detail.open) { ++detailVersion; detail.close(); }
  const next = section === "favoritos" ? "favoritos" : "radar";
  if (next !== mode) { mode = next; resetFilters(); }
  returnView = mode;
  navigatedToDetail = false;
  for (const [key,id] of [["radar","nav-radar"],["favoritos","nav-favorites"]]) {
    if (mode === key) $(id).setAttribute("aria-current","page"); else $(id).removeAttribute("aria-current");
  }
  $("catalog-title").textContent = mode === "favoritos" ? "Meus favoritos" : "Produtos no radar";
  if (mode === "favoritos") $("catalog-note").textContent = "Modelos salvos neste navegador.";
  else if (catalog) {
    const at = new Date(catalog.generatedAt);
    const day = at.toLocaleDateString("pt-BR", { day:"2-digit", month:"2-digit", timeZone:ZONE });
    const time = at.toLocaleTimeString("pt-BR", { hour:"2-digit", minute:"2-digit", timeZone:ZONE });
    $("catalog-note").textContent = "Coleta de " + day + " às " + time;
    $("catalog-note").title = dateTime(at) + " (horário de Brasília)";
  }
  document.title = (mode === "favoritos" ? "Meus favoritos" : "Radar de preços") + " • Torre dos Eletros";
  renderCatalog();
  if (detailOpener) {
    const link = [...$("cards").querySelectorAll("h3 a")].find(a => a.hash === detailOpener);
    (link || $("catalog-title")).focus({ preventScroll:true });
    detailOpener = null;
  }
}

$("cards").addEventListener("click", e => {
  const button = e.target.closest("[data-fav]");
  if (button) toggleFavorite(button.dataset.fav, button);
  const link = e.target.closest("a[href^='#produto/']");
  if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    returnView = mode; navigatedToDetail = true; detailOpener = link.hash; range = 30;
  }
});
$("cards").addEventListener("error", e => {
  if (e.target.tagName === "IMG") { e.target.hidden = true; e.target.nextElementSibling.hidden = false; }
},true);
$("search").addEventListener("input", filterChanged);
for (const id of ["category","brand","voltage","store","sort"]) $(id).addEventListener("change", filterChanged);
$("data-retry").onclick = loadCatalog;
document.querySelector(".groups").addEventListener("click", e => {
  const btn = e.target.closest("[data-group]");
  if (btn) { group = btn.dataset.group; filterChanged(); }
});
$("reset-filters").onclick = () => resetFilters(true);
$("more").onclick = () => {
  const firstNew = limit; limit += 12; renderCatalog();
  $("cards").querySelectorAll("h3 a")[firstNew]?.focus({ preventScroll:true });
};
$("empty").onclick = e => { if (e.target.id === "empty-clear") resetFilters(true); if (e.target.id === "reload") loadCatalog(); };
priceToggle.onclick = () => setPriceOpen(pricePanel.hidden);
pricePanel.onsubmit = e => {
  e.preventDefault();
  const cents = id => $(id).value === "" ? null : Math.round($(id).valueAsNumber * 100);
  const lo = cents("price-min"), hi = cents("price-max");
  if (lo !== null && hi !== null && lo > hi) {
    $("price-error").textContent = "O máximo deve ser igual ou maior que o mínimo."; $("price-error").hidden = false; return;
  }
  min = lo; max = hi; setPriceOpen(false,true); filterChanged();
};
$("clear-price").onclick = () => { min = max = null; setPriceOpen(false,true); filterChanged(); };
document.addEventListener("click", e => { if (!pricePanel.hidden && !e.target.closest(".price-wrap")) setPriceOpen(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !pricePanel.hidden) setPriceOpen(false,true); });
$("method-open").onclick = () => method.showModal();
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => b.dataset.close === "detail" ? closeDetailRoute() : method.close());
for (const dialog of [detail,method]) dialog.onclick = e => {
  if (e.target === dialog) { if (dialog === detail) closeDetailRoute(); else method.close(); }
};
detail.addEventListener("cancel", e => { e.preventDefault(); closeDetailRoute(); });
$("detail-content").addEventListener("click", e => {
  const b = e.target.closest("[data-range]");
  if (b) { range = Number(b.dataset.range); drawJournal(); }
  if (e.target.id === "retry-history") route();
});
window.addEventListener("hashchange",route);
window.addEventListener("storage", e => {
  if (e.key === storageKey || e.key === null) { favorites = loadFavorites(); updateFavCount(); renderCatalog(); }
});
updateFavCount();
bindProductSubmission();
loadCatalog();
