import { S, afgerondeSessies, setsVan, actief, dagenGesorteerd, verwijder } from '../store.js';
import { e1rm } from '../progressie.js';
import { grafiekHtml, koppel } from '../grafiek.js';
import { esc, getal, kg, datumKort } from '../ui.js';

let gekozen = null;

function metriek(o, gewichtGebruikt) {
  if (o.type === 'tijd') return { soort: 'min', titel: 'Minuten per sessie', eenheid: 'min' };
  if (o.type !== 'elastiek' && gewichtGebruikt) return { soort: 'e1rm', titel: 'Geschatte 1RM', eenheid: 'kg' };
  return { soort: 'reps', titel: 'Totaal reps per sessie', eenheid: 'reps' };
}

function setTekst(o, x) {
  if (o.type === 'tijd') return `${getal(x.minuten)} min`;
  if (o.type === 'elastiek') return `${x.elastiek ?? '?'} ${getal(x.reps)}`;
  return x.gewicht ? `${getal(x.gewicht)}×${getal(x.reps)}` : `${getal(x.reps)} reps`;
}

function gegevens(o) {
  const rijen = [];
  for (const s of afgerondeSessies()) {
    const sets = setsVan(s.id, o.id).filter((x) => x.klaar);
    if (sets.length) rijen.push({ sessie: s, sets });
  }
  const gewichtGebruikt = rijen.some((r) => r.sets.some((x) => x.gewicht > 0));
  const m = metriek(o, gewichtGebruikt);
  const reeks = rijen.map(({ sessie, sets }) => {
    let waarde;
    if (m.soort === 'min') waarde = sets.reduce((t, x) => t + (x.minuten || 0), 0);
    else if (m.soort === 'e1rm') waarde = Math.max(...sets.map((x) => e1rm(x.gewicht, x.reps)));
    else waarde = sets.reduce((t, x) => t + (x.reps || 0), 0);
    return { datum: sessie.datum, waarde: Math.round(waarde * 10) / 10, sets };
  });
  return { m, reeks };
}

function keuzes() {
  const inSchema = new Set(dagenGesorteerd().flatMap((d) => d.oefeningen));
  const metHistorie = new Set(actief(S.sets).filter((x) => x.klaar).map((x) => x.oefId));
  return actief(S.oefeningen).filter((o) => inSchema.has(o.id) || metHistorie.has(o.id));
}

function tegel(label, waarde) {
  return `<div class="tegel"><span class="tegel-label">${label}</span><span class="tegel-waarde">${waarde}</span></div>`;
}

export function html() {
  const opties = keuzes();
  if (!opties.length) return '<section class="kop"><h1>Voortgang</h1><p class="sub">Nog geen oefeningen.</p></section>';
  const metData = new Set(actief(S.sets).filter((x) => x.klaar).map((x) => x.oefId));
  if (!opties.some((o) => o.id === gekozen)) gekozen = (opties.find((o) => metData.has(o.id)) ?? opties[0]).id;
  const o = opties.find((x) => x.id === gekozen);
  const { m, reeks } = gegevens(o);

  let tegels;
  if (m.soort === 'e1rm') {
    const alleSets = reeks.flatMap((r) => r.sets);
    const zwaarste = alleSets.reduce((b, x) => ((x.gewicht || 0) > (b?.gewicht || 0) ? x : b), null);
    tegels = tegel('Beste 1RM (geschat)', reeks.length ? kg(Math.max(...reeks.map((r) => r.waarde))) : '–')
      + tegel('Zwaarste set', zwaarste ? `${getal(zwaarste.gewicht)}×${getal(zwaarste.reps)}` : '–');
  } else {
    tegels = tegel(m.soort === 'min' ? 'Meeste minuten' : 'Meeste reps', reeks.length ? getal(Math.max(...reeks.map((r) => r.waarde))) : '–')
      + tegel('Laatste', reeks.length ? getal(reeks.at(-1).waarde) : '–');
  }
  tegels += tegel('Sessies', String(reeks.length));

  const historie = [...reeks].reverse().slice(0, 20);
  const sessies = [...afgerondeSessies()].reverse().slice(0, 30);

  return `
  <section class="kop"><h1>Voortgang</h1></section>
  <select class="groot-select" data-veld="oefening" aria-label="Oefening">
    ${opties.map((x) => `<option value="${esc(x.id)}"${x.id === gekozen ? ' selected' : ''}>${esc(x.naam)}</option>`).join('')}
  </select>
  <div class="tegels">${tegels}</div>
  <section class="kaart">
    <h2>${m.titel}${m.soort === 'e1rm' ? ' (kg)' : ''}</h2>
    <p class="tip" id="tip" aria-live="polite"></p>
    ${grafiekHtml(reeks, `${m.titel} voor ${esc(o.naam)}`)}
  </section>
  ${historie.length ? `<section class="kaart">
    <h2>Historie</h2>
    <table class="tabel">
      <thead><tr><th>Datum</th><th>Sets</th><th class="r">${m.soort === 'e1rm' ? '1RM' : m.eenheid}</th></tr></thead>
      <tbody>${historie.map((r) => `<tr><td>${datumKort(r.datum)}</td><td>${r.sets.map((x) => esc(setTekst(o, x))).join(' · ')}</td><td class="r">${getal(r.waarde)}</td></tr>`).join('')}</tbody>
    </table>
  </section>` : ''}
  ${sessies.length ? `<section class="kaart">
    <h2>Sessies</h2>
    <ul class="sessielijst">
      ${sessies.map((s) => `<li><span>${datumKort(s.datum)} · ${esc(s.dagNaam)} · ${setsVan(s.id).filter((x) => x.klaar).length} sets</span>
        <button class="icoon gevaar" data-actie="sessie-weg" data-sessie="${esc(s.id)}" aria-label="Sessie verwijderen">✕</button></li>`).join('')}
    </ul>
  </section>` : ''}`;
}

export function na(main) {
  const o = S.oefeningen.find((x) => x.id === gekozen);
  if (!o) return;
  const { m } = gegevens(o);
  koppel(main.querySelector('.grafiek'), main.querySelector('#tip'), (p) =>
    `${datumKort(p.datum)}: ${getal(p.waarde)} ${m.eenheid}`);
}

export const acties = {
  'sessie-weg': async (el) => {
    const s = S.sessies.find((x) => x.id === el.dataset.sessie);
    if (!s || !confirm(`Sessie ${s.dagNaam} van ${datumKort(s.datum)} verwijderen?`)) return false;
    await verwijder('sets', ...setsVan(s.id));
    await verwijder('sessies', s);
  },
};

export function wijzig(el) {
  if (el.dataset.veld === 'oefening') {
    gekozen = el.value;
    return true; // opnieuw tekenen
  }
}
