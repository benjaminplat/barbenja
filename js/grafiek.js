// Eén reeks als lijngrafiek in SVG: dunne lijn, markers met ring, rustig raster,
// en een crosshair met waarde bij aanraken (tik of veeg horizontaal).
import { getal, datumKort } from './ui.js';

const B = 340;
const H = 170;
const ML = 38;
const MR = 12;
const MT = 12;
const MB = 24;

let schaal = null;

function mooieStap(bereik, n) {
  const ruw = bereik / n;
  const mag = 10 ** Math.floor(Math.log10(ruw));
  const f = [1, 2, 2.5, 5, 10].find((m) => m * mag >= ruw) ?? 10;
  return f * mag;
}

export function grafiekHtml(reeks, label) {
  schaal = null;
  if (reeks.length < 2) {
    return `<p class="leeg-klein">${reeks.length ? 'Eén meting tot nu toe. Na de volgende sessie verschijnt hier een lijn.' : 'Nog geen gegevens.'}</p>`;
  }
  const w = reeks.map((p) => p.waarde);
  let min = Math.min(...w);
  let max = Math.max(...w);
  if (min === max) { min -= 1; max += 1; }
  const stap = mooieStap(max - min, 3);
  min = Math.max(0, Math.floor(min / stap) * stap);
  max = Math.ceil(max / stap) * stap;

  const x = (i) => ML + (i * (B - ML - MR)) / (reeks.length - 1);
  const y = (v) => MT + (1 - (v - min) / (max - min)) * (H - MT - MB);
  schaal = { x, y, reeks };

  const ticks = [];
  for (let t = min; t <= max + stap / 1000; t += stap) ticks.push(Math.round(t * 100) / 100);

  const raster = ticks.map((t) => `
    <line class="raster" x1="${ML}" x2="${B - MR}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>
    <text class="as" x="${ML - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${getal(t)}</text>`).join('');
  const pad = reeks.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.waarde).toFixed(1)}`).join(' ');
  const toonAlle = reeks.length <= 40;
  const markers = reeks
    .map((p, i) => (toonAlle || i === reeks.length - 1 ? `<circle class="punt" cx="${x(i).toFixed(1)}" cy="${y(p.waarde).toFixed(1)}" r="4"/>` : ''))
    .join('');
  const laatste = reeks.length - 1;

  return `<svg class="grafiek" viewBox="0 0 ${B} ${H}" role="img" aria-label="${label}">
    ${raster}
    <text class="as" x="${ML}" y="${H - 6}">${datumKort(reeks[0].datum)}</text>
    <text class="as" x="${B - MR}" y="${H - 6}" text-anchor="end">${datumKort(reeks[laatste].datum)}</text>
    <path class="lijn" d="${pad}"/>
    ${markers}
    <line class="kruis" x1="${x(laatste).toFixed(1)}" x2="${x(laatste).toFixed(1)}" y1="${MT}" y2="${H - MB}"/>
    <circle class="punt actief" cx="${x(laatste).toFixed(1)}" cy="${y(reeks[laatste].waarde).toFixed(1)}" r="5"/>
  </svg>`;
}

/** Koppelt aanraken/hover aan de grafiek; `tekst(p)` levert de regel voor het tipvak. */
export function koppel(svg, tip, tekst) {
  if (!svg || !schaal) return;
  const { x, y, reeks } = schaal;
  const kruis = svg.querySelector('.kruis');
  const actief = svg.querySelector('.punt.actief');
  const toon = (i) => {
    kruis.setAttribute('x1', x(i));
    kruis.setAttribute('x2', x(i));
    actief.setAttribute('cx', x(i));
    actief.setAttribute('cy', y(reeks[i].waarde));
    tip.textContent = tekst(reeks[i]);
  };
  const bij = (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) * B) / r.width;
    const i = Math.round(((px - ML) * (reeks.length - 1)) / (B - ML - MR));
    toon(Math.min(reeks.length - 1, Math.max(0, i)));
  };
  svg.addEventListener('pointerdown', bij);
  svg.addEventListener('pointermove', bij);
  toon(reeks.length - 1);
}
