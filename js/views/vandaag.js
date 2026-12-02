import { S, lopendeSessie, oefening, setsVan, afgerondeSessies, dagenGesorteerd, bewaar, verwijder, nieuwId } from '../store.js';
import { doelVoor, volgendeDag, startSessie, rondAf, pauzeFactor, dagenSindsLaatste, BANK_BLOK, weekZin, weekKern, weekGewicht, bankOefening } from '../progressie.js';
import { esc, getal, kg, leesGetal, tijdKort, sindsTekst, toast, startTimer, stopTimer } from '../ui.js';
import { ELASTIEKEN } from '../schema.js';
import { exporteer, isBeginscherm } from './instellingen.js';
import { recentGesynct } from '../sync.js';

const BACKUP_HERINNERING_DAGEN = 7;
const HINT_SLEUTEL = 'barbenja.beginscherm-hint';
let gekozenDagId = null;
let bekekenWeek = null; // null = huidige week
let cyclusOpen = true; // overzicht van alle weken op de startpagina

// ---------- 6-weekse cyclus (bovenaan) ----------
function cadansHtml(huidig, magWisselen) {
  if (!bankOefening()) return '';
  const k = bekekenWeek ?? huidig;
  const b = BANK_BLOK[k];
  const verschil = k - huidig;
  const status = verschil === 0 ? 'Deze week' : verschil < 0 ? 'Al gedaan deze cyclus' : `Over ${verschil} ${verschil === 1 ? 'week' : 'weken'}`;
  const knoppen = BANK_BLOK.map((w, i) => {
    const cls = ['week-knop', i === huidig && 'huidig', i === k && 'gekozen', i < huidig && 'gedaan'].filter(Boolean).join(' ');
    return `<button class="${cls}" data-actie="bekijk-week" data-week="${i}" aria-pressed="${i === k}"
      aria-label="Week ${i + 1}, ${w.titel}${i === huidig ? ', huidige week' : ''}"><span>${i + 1}</span></button>`;
  }).join('');
  return `<section class="cadans" aria-label="6-weekse cyclus bankdrukken">
    <div class="cadans-kop"><span class="eyebrow">6-weekse cyclus · bankdrukken</span><span class="cadans-status">${status}</span></div>
    <div class="weken" role="group" aria-label="Kies een week">${knoppen}</div>
    <h2>Week ${k + 1}: ${esc(b.titel)}</h2>
    <p class="week-zin">${esc(weekZin(b, weekGewicht(k)))}</p>
    <p class="week-tekst">${esc(b.tekst)}</p>
    ${magWisselen && verschil !== 0 ? `<button class="knop tekst klein links" data-actie="zet-week" data-week="${k}">Maak week ${k + 1} mijn huidige week</button>` : ''}
    ${magWisselen ? cyclusHtml(huidig, k) : ''}
  </section>`;
}

/** Alle 6 weken onder elkaar, met de kilo's bij je huidige 1RM. */
function cyclusHtml(huidig, gekozen) {
  const rijen = BANK_BLOK.map((b, i) => {
    const w = weekGewicht(i);
    const kilos = w.terug ? `${esc(kg(w.gewicht))} <span class="zacht">/ ${esc(kg(w.terug))}</span>` : esc(kg(w.gewicht));
    const cls = [i === huidig && 'huidig', i === gekozen && 'gekozen', i < huidig && 'gedaan'].filter(Boolean).join(' ');
    return `<tr${cls ? ` class="${cls}"` : ''} data-actie="bekijk-week" data-week="${i}">
      <td class="nr">${i + 1}</td><td>${esc(b.titel)}</td><td class="kern">${esc(weekKern(b))}</td><td class="kg">${kilos}</td></tr>`;
  }).join('');
  return `<details class="cyclus"${cyclusOpen ? ' open' : ''}>
    <summary data-actie="cyclus">Hele cyclus · 1RM ${esc(kg(S.inst.oneRM))}</summary>
    <table><tbody>${rijen}</tbody></table>
  </details>`;
}

export function html() {
  const s = lopendeSessie();
  return s ? sessieHtml(s) : startHtml();
}

// ---------- geen lopende sessie: voorbereiden ----------
/** Hint om de app op het beginscherm te zetten: alleen op een touch-apparaat in een browsertab, tot hij is weggeklikt. */
function toonBeginschermHint() {
  try {
    return !isBeginscherm() && navigator.maxTouchPoints > 0 && localStorage.getItem(HINT_SLEUTEL) !== 'weg';
  } catch {
    return false;
  }
}

function meldingenHtml() {
  const uit = [];
  if (toonBeginschermHint()) {
    uit.push(`<div class="melding rij"><span><b>Zet BarBenja op je beginscherm.</b> Deel → Zet op beginscherm. Dan opent hij als app en blijft je data bewaard.</span>
      <button class="icoon" data-actie="hint-weg" aria-label="Hint sluiten">✕</button></div>`);
  }
  if (pauzeFactor() < 1) {
    uit.push(`<p class="melding">Langer dan ${esc(S.inst.pauzeDagen)} dagen niet getraind: de gewichten staan deze keer 10% lager.</p>`);
  }
  const aantal = afgerondeSessies().length;
  if (!aantal) {
    uit.push('<p class="melding">Eerste keer: vul bij elke oefening je gewicht in. Daarna stelt de app zelf de gewichten voor.</p>');
  }
  const laatste = S.inst.laatsteExport ? new Date(S.inst.laatsteExport).getTime() : 0;
  const dagenGeleden = laatste ? Math.floor((Date.now() - laatste) / 864e5) : null;
  // Loopt de cloud-sync en is die de afgelopen week gelukt, dan is een losse backup niet nodig.
  if (aantal >= 1 && !recentGesynct(BACKUP_HERINNERING_DAGEN) && (dagenGeleden === null || dagenGeleden > BACKUP_HERINNERING_DAGEN)) {
    uit.push(`<div class="melding rij backup"><span><b>Backup maken.</b> ${dagenGeleden === null ? 'Je hebt nog geen backup; bewaar hem in iCloud Drive.' : `Laatste backup ${dagenGeleden} dagen geleden.`}</span>
      <button class="knop klein primair" data-actie="backup">Backup</button></div>`);
  }
  return uit.join('');
}

function startHtml() {
  const dagen = dagenGesorteerd();
  if (!dagen.length) {
    return `<section class="leeg"><p>Er staat nog geen schema.</p><a class="knop" href="#schema">Naar schema</a></section>`;
  }
  const volgende = volgendeDag();
  const dag = dagen.find((d) => d.id === gekozenDagId) ?? volgende;
  const laatste = afgerondeSessies().at(-1);
  const sub = laatste
    ? `Laatste training ${sindsTekst(dagenSindsLaatste())}: ${esc(laatste.dagNaam)}`
    : 'Nog geen trainingen gelogd';
  const oefs = dag.oefeningen.map(oefening).filter(Boolean);

  return `
  ${cadansHtml(S.inst.bankStap % BANK_BLOK.length, true)}
  ${meldingenHtml()}
  <section class="hero" aria-label="Volgende sessie">
    <p class="eyebrow">${dag.id === volgende.id ? 'Volgende sessie' : 'Andere sessie gekozen'}</p>
    <h1>${esc(dag.naam)}</h1>
    <p class="sub">${sub}</p>
    <div class="chips" role="group" aria-label="Kies een trainingsdag">
      ${dagen.map((d) => `<button class="chip${d.id === dag.id ? ' actief' : ''}" data-actie="kies-dag" data-dag="${esc(d.id)}">${esc(d.naam)}${d.id === volgende.id ? '<span class="stip" aria-label="volgende"></span>' : ''}</button>`).join('')}
    </div>
    <ol class="preview">
      ${oefs.map((o) => {
        const d = doelVoor(o);
        return `<li>
          <div class="regel"><span class="naam">${esc(o.naam)}</span>${o.optioneel ? '<span class="tag">optioneel</span>' : ''}</div>
          <small>${esc(d.uitleg)}</small>${d.hint ? `<small class="hint">${esc(d.hint)}</small>` : ''}
        </li>`;
      }).join('')}
    </ol>
    <button class="knop primair groot" data-actie="start" data-dag="${esc(dag.id)}">Start ${esc(dag.naam)}</button>
  </section>`;
}

// ---------- lopende sessie: loggen ----------
function stepper(x, veld, stap) {
  return `<div class="stepper">
    <button type="button" data-actie="stap" data-set="${esc(x.id)}" data-veld="${veld}" data-d="${-stap}" aria-label="${veld} omlaag">−</button>
    <input inputmode="decimal" autocomplete="off" data-set="${esc(x.id)}" data-veld="${veld}" value="${getal(x[veld])}" aria-label="${veld}">
    <button type="button" data-actie="stap" data-set="${esc(x.id)}" data-veld="${veld}" data-d="${stap}" aria-label="${veld} omhoog">+</button>
  </div>`;
}

function elastiekKeuze(x) {
  return `<select data-set="${esc(x.id)}" data-veld="elastiek" aria-label="elastiek">
    ${ELASTIEKEN.map((e) => `<option${e === x.elastiek ? ' selected' : ''}>${e}</option>`).join('')}
  </select>`;
}

function kolommen(o) {
  if (o.type === 'tijd') return ['minuten', ''];
  if (o.type === 'elastiek') return ['elastiek', 'reps'];
  return ['kg', 'reps'];
}

function setRij(o, x) {
  let a;
  let b;
  if (o.type === 'tijd') {
    a = stepper(x, 'minuten', 1);
    b = '<span></span>';
  } else {
    a = o.type === 'elastiek' ? elastiekKeuze(x) : stepper(x, 'gewicht', o.stap > 0 ? o.stap : 1);
    b = stepper(x, 'reps', 1);
  }
  return `<div class="setrij${x.klaar ? ' klaar' : ''}">
    <span class="nr">${esc(x.nr)}</span>${a}${b}
    <button class="vink" data-actie="vink" data-set="${esc(x.id)}" aria-pressed="${x.klaar}" aria-label="Set ${esc(x.nr)} afvinken">✓</button>
  </div>`;
}

function kaart(s, o) {
  if (!o) return '';
  const sets = setsVan(s.id, o.id);
  const doel = s.doelen?.[o.id] ?? {};
  const compleet = sets.length > 0 && sets.every((x) => x.klaar);
  const [k1, k2] = kolommen(o);
  return `<article class="oef${compleet ? ' compleet' : ''}${o.optioneel ? ' optioneel' : ''}">
    <header class="regel"><h2>${esc(o.naam)}</h2>${o.optioneel ? '<span class="tag">optioneel</span>' : ''}</header>
    ${doel.uitleg ? `<p class="doel">${esc(doel.uitleg)}</p>` : ''}
    ${doel.hint ? `<p class="hint">${esc(doel.hint)}</p>` : ''}
    ${o.notitie ? `<p class="notitie">${esc(o.notitie)}</p>` : ''}
    <div class="setkop"><span>#</span><span>${k1}</span><span>${k2}</span><span></span></div>
    ${sets.map((x) => setRij(o, x)).join('')}
    <div class="oef-acties">
      <button class="knop klein" data-actie="set-erbij" data-oef="${esc(o.id)}">+ set</button>
      ${sets.length ? `<button class="knop klein" data-actie="set-eraf" data-oef="${esc(o.id)}">− set</button>` : ''}
    </div>
  </article>`;
}

function sessieHtml(s) {
  const alle = setsVan(s.id);
  const klaar = alle.filter((x) => x.klaar).length;
  return `
  ${cadansHtml((s.bankStap ?? 0) % BANK_BLOK.length, false)}
  <section class="sessie-kop">
    <div class="regel tussen">
      <div><p class="eyebrow">Bezig · gestart ${tijdKort(s.datum)}</p><h1>${esc(s.dagNaam)}</h1></div>
      <span class="teller" aria-label="${klaar} van ${alle.length} sets">${klaar}<small>/${alle.length}</small></span>
    </div>
    <div class="voortgang" role="progressbar" aria-valuemin="0" aria-valuemax="${alle.length}" aria-valuenow="${klaar}">
      <div class="voortgang-balk" data-pct="${alle.length ? Math.round((klaar / alle.length) * 100) : 0}"></div>
    </div>
  </section>
  ${s.oefeningen.map((id) => kaart(s, oefening(id))).join('')}
  <div class="eind-acties">
    <button class="knop primair groot" data-actie="afronden">Sessie afronden</button>
    <button class="knop tekst gevaar" data-actie="annuleren">Sessie verwijderen</button>
  </div>`;
}

export function na(main) {
  const balk = main.querySelector('.voortgang-balk');
  if (balk) balk.style.width = `${balk.dataset.pct}%`;
}

const zoekSet = (id) => S.sets.find((x) => x.id === id);

export const acties = {
  'kies-dag': (el) => { gekozenDagId = el.dataset.dag; },

  cyclus: () => { cyclusOpen = !cyclusOpen; },

  'bekijk-week': (el) => {
    const k = Number(el.dataset.week);
    const huidig = (lopendeSessie()?.bankStap ?? S.inst.bankStap) % BANK_BLOK.length;
    bekekenWeek = k === huidig ? null : k;
  },

  'zet-week': async (el) => {
    const k = Number(el.dataset.week);
    if (!Number.isInteger(k) || k < 0 || k >= BANK_BLOK.length) return false;
    await bewaar('instellingen', { ...S.inst, bankStap: k });
    bekekenWeek = null;
    toast(`Je zit nu in week ${k + 1}: ${BANK_BLOK[k].titel}`);
  },

  start: async (el) => {
    const dag = dagenGesorteerd().find((d) => d.id === el.dataset.dag);
    if (!dag) return;
    await startSessie(dag);
    gekozenDagId = null;
    bekekenWeek = null;
    window.scrollTo(0, 0);
  },

  stap: async (el) => {
    const x = zoekSet(el.dataset.set);
    if (!x) return false;
    const veld = el.dataset.veld;
    const d = parseFloat(el.dataset.d);
    x[veld] = Math.max(0, Math.round(((x[veld] ?? 0) + d) * 100) / 100);
    await bewaar('sets', x);
    el.parentElement.querySelector('input').value = getal(x[veld]);
    return false;
  },

  vink: async (el) => {
    const x = zoekSet(el.dataset.set);
    if (!x) return;
    x.klaar = !x.klaar;
    await bewaar('sets', x);
    if (x.klaar) startTimer(oefening(x.oefId)?.rust ?? 90);
  },

  'set-erbij': async (el) => {
    const s = lopendeSessie();
    const oefId = el.dataset.oef;
    const vorige = setsVan(s.id, oefId).at(-1);
    await bewaar('sets', {
      id: nieuwId(),
      sessieId: s.id,
      oefId,
      nr: (vorige?.nr ?? 0) + 1,
      gewicht: vorige?.gewicht ?? null,
      reps: vorige?.reps ?? null,
      elastiek: vorige?.elastiek ?? null,
      minuten: vorige?.minuten ?? null,
      klaar: false,
      verwijderd: false,
    });
  },

  'set-eraf': async (el) => {
    const s = lopendeSessie();
    const laatste = setsVan(s.id, el.dataset.oef).at(-1);
    if (laatste) await verwijder('sets', laatste);
  },

  afronden: async () => {
    const s = lopendeSessie();
    const klaar = setsVan(s.id).filter((x) => x.klaar).length;
    if (!klaar && !confirm('Je hebt nog geen sets afgevinkt. Toch afronden?')) return false;
    const meldingen = await rondAf(s);
    bekekenWeek = null;
    stopTimer();
    toast(['Sessie opgeslagen', ...meldingen].join('\n'));
    window.scrollTo(0, 0);
  },

  annuleren: async () => {
    if (!confirm('Deze sessie en alle sets verwijderen?')) return false;
    const s = lopendeSessie();
    await verwijder('sets', ...setsVan(s.id));
    await verwijder('sessies', s);
    stopTimer();
  },

  backup: async () => { await exporteer(); },

  'hint-weg': () => {
    try { localStorage.setItem(HINT_SLEUTEL, 'weg'); } catch { /* privémodus: hint komt gewoon terug */ }
  },
};

export async function wijzig(el) {
  const x = zoekSet(el.dataset.set);
  if (!x) return;
  const veld = el.dataset.veld;
  if (veld === 'elastiek') {
    x.elastiek = ELASTIEKEN.includes(el.value) ? el.value : x.elastiek;
  } else {
    const n = leesGetal(el.value);
    x[veld] = n === null ? null : Math.max(0, n);
    el.value = getal(x[veld]);
  }
  await bewaar('sets', x);
}
