import { HOUR, ZONE, civilDate, dateTime, money } from "./model.js";

const axisDay = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: ZONE });
const axisTime = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: ZONE });
const compactMoney = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });

export function priceChart(readings, width = 530, civil = false) {
  const priced = readings.filter(point => point.price !== null);
  if (!priced.length) return '<p class="chart-help">Nenhum preço disponível neste período.</p>';
  const w = Math.max(240, Math.min(660, Math.round(width))), h = 148, left = 87, right = w - 22, top = 24, bottom = h - 30;
  const instant = p => Date.parse(civil ? p.date : p.at);
  const t0 = instant(readings[0]), t1 = instant(readings.at(-1));
  const prices = priced.map(p => p.price);
  const low = Math.min(...prices), high = Math.max(...prices);
  const x = p => t1 === t0 ? (left + right) / 2 : left + (instant(p) - t0) * (right - left) / (t1 - t0);
  const y = price => high === low ? (top + bottom) / 2 : bottom - (price - low) / (high - low) * (bottom - top);
  const levels = [...new Set(high === low ? [low] : [low, Math.round((low + high) / 2), high])];
  const grid = levels.map(p => '<line x1="' + left + '" x2="' + right + '" y1="' + y(p) + '" y2="' + y(p) +
    '" stroke="#dce0ed" stroke-dasharray="4 4"/><text x="' + (left - 7) + '" y="' + (y(p) + 4) +
    '" text-anchor="end">' + compactMoney.format(p / 100) + '</text>').join("");
  let previous = null;
  const strokes = [], dots = [];
  for (const p of readings) {
    if (p.price === null) { previous = null; continue; }
    if (!civil && previous && instant(p) - instant(previous) <= 9 * HOUR) {
      strokes.push('<line x1="' + x(previous) + '" x2="' + x(p) + '" y1="' + y(previous.price) +
        '" y2="' + y(p.price) + '" stroke="#6950d3" stroke-width="2"/>');
    }
    dots.push('<circle cx="' + x(p) + '" cy="' + y(p.price) + '" r="' + (priced.length < 4 ? 4.5 : 2.6) +
      '" fill="#6550cc" stroke="white" stroke-width="1"><title>' + (civil ? civilDate(p.date) : dateTime(p.at)) + ' • ' + money(p.price) + '</title></circle>');
    previous = p;
  }
  const formatter = t1 - t0 < 24 * HOUR ? axisTime : axisDay;
  const axis = p => civil ? civilDate(p.date).slice(0,5) : formatter.format(instant(p));
  const dates = t1 === t0
    ? '<text x="' + ((left + right) / 2) + '" text-anchor="middle" y="139">' + (civil ? civilDate(readings[0].date) : axisDay.format(t0) + ' · ' + axisTime.format(t0)) + '</text>'
    : '<text x="' + left + '" y="139">' + axis(readings[0]) + '</text><text x="' + right + '" y="139" text-anchor="end">' + axis(readings.at(-1)) + '</text>';
  const description = priced.length === 1 ? 'Uma observação de ' + money(low) : priced.length + ' observações, de ' + money(low) + ' a ' + money(high);
  return '<svg class="chart" role="img" aria-label="Gráfico de preços. ' + description + '" viewBox="0 0 ' + w + ' ' + h +
    '" xmlns="http://www.w3.org/2000/svg"><g fill="#566074" font-family="DM Sans, sans-serif" font-size="12">' +
    grid + strokes.join("") + dots.join("") + dates + '</g></svg>';
}
