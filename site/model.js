export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const ZONE = "America/Sao_Paulo";
const calendar = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: ZONE,
});
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const clock = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: ZONE,
});

export const money = cents => brl.format(cents / 100);
export const dateTime = instant => clock.format(new Date(instant));
export const normalize = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const dayKey = instant => calendar.format(new Date(instant));
export const civilDate = iso => iso.split("-").reverse().join("/");

export function attachMarket(catalog, retail, archive) {
  return { ...catalog, sources:[...catalog.sources, ...retail.sources],
    products:catalog.products.map(p => {
      const archives = archive.series.filter(s => s.productId === p.id);
      const direct = p.variants.map(v => {
        const series = archives.find(s => s.dailyReference && s.gtin && s.gtin === v.gtin && s.voltage === v.voltage &&
          s.seller === v.seller && s.store === p.store);
        if (!series || v.analysis.kind !== "learning" || v.check !== "ok") return v;
        const analysis = analyzeArchive(v,series);
        return analysis ? {...v,analysis} : v;
      });
      return {...p,variants:[...direct,...retail.offers.filter(v => v.productId === p.id)],archives};
    }) };
}

export const signals = {
  great: { label: "Ótima oportunidade", group: "good", rank: 0 },
  good: { label: "Boa oportunidade", group: "good", rank: 1 },
  typical: { label: "Preço habitual", group: "regular", rank: 2 },
  learning: { label: "Em observação", group: "regular", rank: 3 },
  reference: { label: "Via comparador", group: "regular", rank: 3 },
  high: { label: "Acima do habitual", group: "regular", rank: 4 },
  alert: { label: "Promoção em alerta", group: "alert", rank: 5 },
  stale: { label: "Coleta pendente", group: "inactive", rank: 6 },
  unavailable: { label: "Sem estoque", group: "inactive", rank: 7 },
};

export function median(numbers) {
  const values = [...numbers].sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

export function classifyRatios(relativePrice, advertisedRatio, listedVsTypical, recentPeakVsTypical, recentPeakVsCurrent) {
  if (relativePrice >= 0.97) {
    if (recentPeakVsTypical >= 1.12 && recentPeakVsCurrent >= 1.10) return { kind: "alert", reason: "reversal" };
    if (advertisedRatio <= 0.9 && listedVsTypical >= 1.10) return { kind: "alert", reason: "list" };
  }
  if (relativePrice <= 0.85) return { kind: "great" };
  if (relativePrice <= 0.92) return { kind: "good" };
  if (relativePrice >= 1.08) return { kind: "high" };
  return { kind: "typical" };
}

function dailyWindow(prices, today) {
  const firstDay = new Date(Date.parse(today + "T12:00:00Z") - 30 * DAY).toISOString().slice(0, 10);
  const days = new Map();
  for (const point of prices) {
    if (point.price === null) continue;
    const day = point.date || dayKey(point.at);
    if (day >= today || day < firstDay) continue;
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(point.price);
  }
  return { days:days.size, baseline:days.size ? Math.round(median([...days.values()].map(median))) : null };
}

function analyzeArchive(v, series) {
  const {days,baseline} = dailyWindow(series.points,dayKey(v.observedAt));
  if (days < 7) return null;
  const result = classifyRatios(v.price / baseline, v.list ? v.price / v.list : 1, (v.list || 0) / baseline, 0, 0);
  return {...result,days,baseline,provider:series.provider,url:series.url};
}

export function analyze(history) {
  const current = history.at(-1);
  if (!current || current.price === null) return { kind: "unavailable", days: 0 };
  const {days,baseline} = dailyWindow(history,dayKey(current.at));
  if (days < 7) return { kind: "learning", days };
  const cutoff = Date.parse(current.at) - 3 * DAY;
  const peak = history.slice(0,-1).reduce((max,p) =>
    p.price !== null && Date.parse(p.at) >= cutoff ? Math.max(max,p.price) : max, 0);
  const result = classifyRatios(current.price / baseline, current.list ? current.price / current.list : 1,
    (current.list || 0) / baseline, peak / baseline, peak / current.price);
  return { ...result, days, baseline, ...(result.reason === "reversal" ? { peak } : {}) };
}

export function signalFor(variant, now = Date.now()) {
  const lastCheck = variant.indirect ? variant.checkedAt : variant.observedAt;
  if (variant.check !== "ok" || now - Date.parse(lastCheck) > 12 * HOUR) return "stale";
  return variant.analysis.kind;
}

export function selectOffers(catalog, options, now = Date.now()) {
  const { query = "", category = "", brand = "", voltage = "", store = "", min = null, max = null,
    group = "all", sort = "relevance", favorites = null } = options;
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  const rows = [];
  const groups = { all: 0, good: 0, alert: 0, history: 0 };
  for (const product of catalog.products) {
    if (favorites && !favorites.has(product.id)) continue;
    if (category && product.category !== category || brand && product.brand !== brand) continue;
    const search = normalize([product.name, product.sourceName, product.brand, product.category].join(" "));
    const candidates = product.variants.filter(v => {
      if (voltage && v.voltage !== voltage) return false;
      if (store && (v.storeId || product.source) !== store) return false;
      const offerTerms = normalize([v.store || product.store,v.seller,v.sku,v.gtin,v.voltage].join(" "));
      if (!words.every(word => search.includes(word) || offerTerms.includes(word))) return false;
      if ((min !== null || max !== null) && (v.price === null || signalFor(v, now) === "stale")) return false;
      return (min === null || v.price >= min) && (max === null || v.price <= max);
    });
    if (!candidates.length) continue;
    groups.all++;
    const kinds = new Set(candidates.map(v => signals[signalFor(v, now)].group));
    if (kinds.has("good")) groups.good++;
    if (kinds.has("alert")) groups.alert++;
    const hasHistory = Boolean(product.archives?.length);
    if (hasHistory) groups.history++;
    const eligible = candidates.filter(v => group === "all" || group === "history" && hasHistory || signals[signalFor(v, now)].group === group);
    if (!eligible.length) continue;
    eligible.sort((a, b) => {
      const active = v => (v.price !== null && signalFor(v, now) !== "stale") ? 0 : 1;
      return active(a) - active(b) || (a.price ?? Infinity) - (b.price ?? Infinity) ||
        signals[signalFor(a,now)].rank - signals[signalFor(b,now)].rank || a.id.localeCompare(b.id);
    });
    const variant = eligible[0];
    rows.push({ product, variant, kind: signalFor(variant, now) });
  }
  rows.sort((a, b) => {
    const usable = row => signals[row.kind].group === "inactive" ? 1 : 0;
    if (sort === "name") return a.product.name.localeCompare(b.product.name, "pt-BR");
    if (sort === "low" || sort === "high") {
      const ap = a.variant.price, bp = b.variant.price;
      return usable(a) - usable(b) || Number(ap === null) - Number(bp === null)
        || (sort === "low" ? ap - bp : bp - ap) || a.product.order - b.product.order;
    }
    return signals[a.kind].rank - signals[b.kind].rank || a.product.order - b.product.order;
  });
  return { rows, groups };
}
