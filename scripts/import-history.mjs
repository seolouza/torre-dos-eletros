import { readFile, rename, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { load } from 'cheerio';
import { historySources } from './history-sources.mjs';
import { jotaProduct, retailListings } from './retailers.mjs';
import { asCents } from './vtex.mjs';
import { dayKey, normalize } from '../site/model.js';

const file = new URL('../site/data/market-history.json', import.meta.url);
const temporaryFile = new URL('../site/data/market-history.json.tmp', import.meta.url);
const priceExpression = /R\$\s*(\d+(?:\.\d{3})*),(\d{2})(?!\d)/gu;
const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function prices(text) {
  return Array.from(text.matchAll(priceExpression), ([, whole, fractional]) =>
    Number(whole.replaceAll('.', '')) * 100 + Number(fractional));
}

function isoDate(year, month, day) {
  return [year, month, day].map((part) => String(part).padStart(2, '0')).join('-');
}

function numericDate(text) {
  const match = text.trim().match(/^(\d{2})\/(\d{2})\/(\d{4}|\d{2})$/u);
  if (!match) return null;
  const [, day, month, year] = match;
  return isoDate(year.length === 2 ? '20' + year : year, month, day);
}

function cupoomDate(text) {
  const match = text.trim().match(/^(\d{1,2}) de ([a-z]{3})\.? de (\d{2}|\d{4})$/u);
  if (!match) return null;
  const [, day, name, year] = match;
  const month = months.indexOf(name) + 1;
  return month ? isoDate(year.length === 2 ? '20' + year : year, month, day) : null;
}

function tablePoints($, tables, parseDate) {
  return tables.find('tbody tr').toArray().map((row) => {
    const fields = $(row).children('td');
    const date = parseDate(fields.eq(0).text());
    const [price] = prices(fields.eq(1).text());
    return { date, price };
  });
}

const parsers = {
  Cupoom($, source) {
    const store = $('dt').filter((_, el) => $(el).text().trim() === 'Loja').next('dd').text().trim();
    if (store !== source.store) throw new Error('Loja divergente na ficha do comparador');
    const history = $('table').filter((_, table) =>
      $(table).find('caption').text().includes(source.model) &&
      $(table).find('caption').text().startsWith('Histórico de preço'));
    return tablePoints($, history, cupoomDate);
  },
  FarejaPreço($, source) {
    const history = $('table').filter((_, table) => {
      const headers = $(table).find('th');
      const store = headers.eq(1).text().trim().replace(/^Preço (?:no|na) /u, '');
      return headers.eq(0).text().trim() === 'Dia' && store === source.store;
    });
    if (history.length !== 1) throw new Error('Tabela específica da loja ausente ou ambígua');
    if (!source.gtin && !normalize($('title, main').text()).replace(/\s/g,'').includes(source.voltage.replace(' ','').toLowerCase())) throw new Error('Voltagem não identificada');
    return tablePoints($, history, numericDate);
  },
  Shoprime($) {
    return $('svg[aria-label="Gráfico do histórico de preço"] circle title').toArray().map((title) => {
      const description = $(title).text();
      const [dateText] = description.split(':', 1);
      const [price] = prices(description);
      return { date: numericDate(dateText), price };
    });
  },
  RedeAchados($, source) {
    const summary = JSON.parse($('#ra-og').text());
    if (summary.l !== source.store) throw new Error('A loja indicada na página mudou');
    const published = $('.tempo li').toArray().map((row) => {
      const date = $(row).find('time').attr('datetime');
      const price = prices($(row).text()).at(-1);
      return { date, price };
    });
    const [checkedDate] = summary.q.split(' ', 1);
    published.push({ date: numericDate(checkedDate), price: Math.round(summary.p * 100) });
    return published;
  },
  'Jota Agora'($, source) {
    jotaProduct($, retailListings.find(listing => listing.sku === source.sku && listing.storeId === 'magalu'));
    return JSON.parse($('#phc').attr('data-ph') || '[]').filter(([at]) => Number.isSafeInteger(at) && at > 0)
      .map(([at, amount]) => ({ date: dayKey(at * 1000), price: asCents(amount) }));
  },
  'CaiuPreço'($) {
    if (!/127\s*V/i.test($('body').text()) || !$('.offer-detail-cta').text().includes('Mercado Livre')) throw new Error('Anúncio ou voltagem divergente');
    return $('span').toArray().flatMap(el => {
      const date = $(el).text().trim().match(/^(\d{2}\/\d{2}\/\d{4})(?:\s+a\s+\d{2}\/\d{2}\/\d{4}|\s*·\s*no ar)?$/);
      const [price] = prices($(el).next('span').find('strong').text());
      return date && price ? [{ date:numericDate(date[1]), price }] : [];
    });
  },
  'IA da Economia'($, source) {
    return $('article.of').toArray().flatMap(el => {
      const row = $(el), url = new URL(row.find('a.ir').attr('href') || '/', source.url);
      const title = row.find('.t').text();
      if (!title.includes(source.model) || !/220\s*V/i.test(title) || row.find('.loja').text() !== source.store ||
          url.origin !== 'https://www.amazon.com.br' || url.pathname !== '/dp/B0BYK2VCP7') return [];
      const [price] = prices(row.find('.preco').text());
      return [{ date: row.find('time').attr('datetime')?.slice(0,10), price }];
    });
  },
};

function historicalPoints(rows, today = dayKey(new Date())) {
  const unique = new Map();
  for (const point of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(point.date) || point.date >= today ||
        !Number.isSafeInteger(point.price) || point.price <= 0) continue;
    const date = new Date(point.date);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== point.date) continue;
    unique.set(point.date + '/' + point.price, point);
  }
  return [...unique.values()].sort((left, right) =>
    left.date.localeCompare(right.date) || left.price - right.price);
}

export function parseHistoricalPage(html, source, today) {
  const $ = load(html);
  const title = $('h1').first().text();
  if (source.provider !== 'IA da Economia' && !title.toUpperCase().includes(source.model)) throw new Error('Modelo ausente do título da página');
  if (source.gtin && source.provider !== 'Jota Agora' && !$('body').text().includes(source.gtin)) {
    throw new Error('EAN ausente do texto da página');
  }
  const points = historicalPoints(parsers[source.provider]($, source),today);
  if (!points.length) throw new Error('Nenhuma leitura histórica identificada');
  return points;
}

async function importSeries(source, existing) {
  let fetched = [];
  let retrievedAt = existing?.retrievedAt;
  try {
    const response = await fetch(source.url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    if (new URL(response.url).origin !== new URL(source.url).origin) throw new Error('Domínio de origem divergente');
    fetched = parseHistoricalPage(await response.text(),source);
    retrievedAt = new Date().toISOString();
    console.log(source.id + ' • ' + fetched.length + ' leituras da página pública');
  } catch (error) {
    console.warn(source.id + ' • ' + error.message + '. Leituras anteriores preservadas.');
  }
  const points = historicalPoints([...(existing?.points ?? []), ...fetched]);
  if (!points.length) return null;
  return { ...source, retrievedAt, points };
}

async function readSnapshot() {
  try {
    const snapshot = JSON.parse(await readFile(file, 'utf8'));
    if (snapshot.version !== 1 || !Array.isArray(snapshot.series)) throw new Error('Snapshot inválido');
    return new Map(snapshot.series.map((series) => [series.id, series]));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return new Map();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const existing = await readSnapshot();
  const imported = await Promise.all(historySources.map((source) => importSeries(source, existing.get(source.id))));
  const series = imported.filter(Boolean).sort((left,right) => left.id.localeCompare(right.id));
  if (!series.length) throw new Error('Nenhuma série disponível para gravação');
  await writeFile(temporaryFile, JSON.stringify({ version:1,series },null,2) + '\n');
  await rename(temporaryFile,file);
  console.log(series.length + ' séries e ' + series.reduce((total,item) => total + item.points.length,0) + ' observações históricas importadas.');
}
