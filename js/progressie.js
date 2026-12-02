// Trainingslogica: wachtrij, bankdrukblok, dubbele progressie, elastiek en lange pauzes.
import { S, afgerondeSessies, setsVan, dagenGesorteerd, oefening, bewaar, nieuwId, nu } from './store.js';
import { ELASTIEKEN } from './schema.js';
import { getal, kg } from './ui.js';

// 6-weekse cyclus voor paused bankdrukken. Eén week = één afgeronde push-sessie, zodat een gemiste
// training de cyclus niet breekt: je gaat verder waar je was. `terug` = lichtere afsluitset (back-off).
const TERUG = { pct: 0.625, reps: 8 };
export const BANK_BLOK = [
  { pct: 0.70, sets: 4, reps: 6, terug: TERUG, titel: 'Instappen',
    tekst: 'Veel nette herhalingen om de techniek en de pauze in te slijpen: 1–2 tellen stil op de borst, dan pas drukken. De lichte set op het eind is extra volume.' },
  { pct: 0.75, sets: 4, reps: 5, terug: TERUG, titel: 'Opbouwen',
    tekst: 'Zwaarder, een herhaling minder. Elke herhaling even netjes als in week 1.' },
  { pct: 0.80, sets: 4, reps: 4, terug: TERUG, titel: 'Zwaarder',
    tekst: 'Zware sets met de volle pauze. Lukt een set niet meer netjes, stop dan en noteer wat je haalde.' },
  { pct: 0.85, sets: 3, reps: 2, titel: 'Piekweek',
    tekst: 'Weinig herhalingen op het testgewicht, zodat je lichaam eraan went. Geen lichte set deze week.' },
  { pct: 0.65, sets: 3, reps: 5, deload: true, titel: 'Deload',
    tekst: 'Bewust lichter, zodat je lichaam herstelt voor de test. Ook bij de andere oefeningen mag je het rustig aan doen.' },
  { pct: 0.85, sets: 1, reps: null, test: true, titel: 'Testweek',
    tekst: 'Na een goede warming-up één set met zoveel mogelijk nette, gepauzeerde herhalingen. De app rekent daarna je nieuwe 1RM uit en je begint weer bij week 1, met nieuwe gewichten.' },
];

export const PAUZE_FACTOR = 0.9;

const pct = (x) => `${getal(x * 100)}%`;

/** Kort: "4×6 @ 70% + 1×8". */
export function weekKern(b) {
  if (b.test) return `1 set max @ ${pct(b.pct)}`;
  return `${b.sets}×${b.reps} @ ${pct(b.pct)}${b.terug ? ` + 1×${b.terug.reps}` : ''}`;
}

/** Voor keuzelijsten: "Week 1: Instappen, 4×6 @ 70% + 1×8". */
export function stapLabel(b, k = BANK_BLOK.indexOf(b)) {
  return `Week ${k + 1}: ${b.titel}, ${weekKern(b)}`;
}

/** Volzin: "4 setjes van 6 herhalingen op 70% → 52,5 kg, daarna 1 set van 8 op 62,5% → 47,5 kg". */
export function weekZin(b, w) {
  if (b.test) return `1 set zoveel mogelijk nette herhalingen op ${pct(b.pct)} → ${kg(w.gewicht)}`;
  const kern = `${b.sets} setjes van ${b.reps} herhalingen op ${pct(b.pct)} → ${kg(w.gewicht)}`;
  return b.terug ? `${kern}, daarna 1 set van ${b.terug.reps} op ${pct(b.terug.pct)} → ${kg(w.terug)}` : kern;
}

export const bankOefening = () => S.oefeningen.find((o) => o.type === 'bankblok' && !o.verwijderd);

/** Gewichten van week k: { gewicht, terug } (terug = null zonder lichte set). */
export function weekGewicht(k, factor = 1, stap = bankOefening()?.stap ?? 2.5) {
  const b = BANK_BLOK[k];
  const g = (p) => rond(S.inst.oneRM * p * factor, stap);
  return { gewicht: g(b.pct), terug: b.terug ? g(b.terug.pct) : null };
}

export function rond(waarde, stap) {
  const s = stap > 0 ? stap : 0.5;
  return Math.round((Math.round(waarde / s) * s) * 100) / 100;
}

/** Epley-schatting van de 1RM. */
export const e1rm = (gewicht, reps) => {
  if (!(gewicht > 0) || !(reps > 0)) return 0;
  return reps === 1 ? gewicht : gewicht * (1 + reps / 30);
};

export function dagenSindsLaatste(nuMs = Date.now()) {
  const l = afgerondeSessies().at(-1);
  if (!l) return null;
  return Math.floor((nuMs - new Date(l.datum).getTime()) / 864e5);
}

export function pauzeFactor(nuMs = Date.now()) {
  const d = dagenSindsLaatste(nuMs);
  return d !== null && d > S.inst.pauzeDagen ? PAUZE_FACTOR : 1;
}

export function volgendeDag() {
  const dagen = dagenGesorteerd();
  if (!dagen.length) return null;
  const l = afgerondeSessies().at(-1);
  if (!l) return dagen[0];
  const i = dagen.findIndex((d) => d.id === l.dagId);
  return dagen[(i + 1) % dagen.length];
}

/** Laatste afgeronde sessie met afgevinkte sets voor deze oefening. */
export function laatsteSets(oefId) {
  const sessies = afgerondeSessies();
  for (let i = sessies.length - 1; i >= 0; i--) {
    const sets = setsVan(sessies[i].id, oefId).filter((x) => x.klaar);
    if (sets.length) return { sessie: sessies[i], sets };
  }
  return null;
}

const reeks = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/** Doel voor de volgende keer: voorgevulde sets + uitleg + eventuele hint. */
export function doelVoor(oef, nuMs = Date.now()) {
  const f = pauzeFactor(nuMs);
  const pauzeHint = f < 1 ? `Lange pauze: ${getal((1 - f) * 100)}% lichter` : null;

  if (oef.type === 'bankblok') {
    const stap = S.inst.bankStap % BANK_BLOK.length;
    const b = BANK_BLOK[stap];
    const w = weekGewicht(stap, f, oef.stap);
    const sets = reeks(b.sets, () => ({ gewicht: w.gewicht, reps: b.test ? 5 : b.reps }));
    if (b.terug) sets.push({ gewicht: w.terug, reps: b.terug.reps });
    return {
      sets,
      uitleg: `Week ${stap + 1} van ${BANK_BLOK.length}: ${weekZin(b, w)}`,
      hint: pauzeHint,
    };
  }

  const vorig = laatsteSets(oef.id);

  if (oef.type === 'tijd') {
    const minuten = vorig?.sets[0]?.minuten ?? oef.minuten ?? 15;
    return { sets: [{ minuten }], uitleg: `${getal(minuten)} min`, hint: null };
  }

  const n = Math.max(1, oef.sets);
  const range = `${n}×${oef.repMin}–${oef.repMax}`;
  const alleTop = !!vorig && vorig.sets.length >= n && vorig.sets.every((x) => (x.reps ?? 0) >= oef.repMax);
  const repsVoor = (i) => (alleTop || !vorig ? oef.repMin : (vorig.sets[i]?.reps ?? vorig.sets.at(-1).reps ?? oef.repMin));

  if (oef.type === 'elastiek') {
    let elastiek = vorig?.sets[0]?.elastiek ?? ELASTIEKEN[0];
    let hint = vorig ? null : 'Begin met het zwaarste elastiek';
    if (alleTop) {
      const i = ELASTIEKEN.indexOf(elastiek);
      if (i >= 0 && i < ELASTIEKEN.length - 1) {
        elastiek = ELASTIEKEN[i + 1];
        hint = `Vorige keer alles ${oef.repMax}+: nu elastiek ${elastiek.toLowerCase()}`;
      }
    }
    return { sets: reeks(n, (i) => ({ elastiek, reps: repsVoor(i) })), uitleg: range, hint };
  }

  // dubbele progressie
  if (!vorig) {
    const gewicht = rond((oef.startGewicht || 0) * f, oef.stap);
    return {
      sets: reeks(n, () => ({ gewicht, reps: oef.repMin })),
      uitleg: range,
      hint: pauzeHint,
    };
  }
  const vorigGewicht = Math.max(...vorig.sets.map((x) => x.gewicht || 0));
  const omhoog = alleTop && oef.stap > 0;
  const gewicht = rond((omhoog ? vorigGewicht + oef.stap : vorigGewicht) * f, oef.stap);
  return {
    sets: reeks(n, (i) => ({ gewicht, reps: repsVoor(i) })),
    uitleg: gewicht ? `${range} @ ${kg(gewicht)}` : range,
    hint: pauzeHint ?? (omhoog ? `Vorige keer alles ${oef.repMax}+: +${kg(oef.stap)}` : null),
  };
}

export async function startSessie(dag, nuMs = Date.now()) {
  const oefIds = dag.oefeningen.filter((id) => oefening(id));
  const sessie = {
    id: nieuwId(),
    dagId: dag.id,
    dagNaam: dag.naam,
    datum: new Date(nuMs).toISOString(),
    eind: null,
    status: 'bezig',
    bankStap: S.inst.bankStap,
    oefeningen: oefIds,
    doelen: {},
    verwijderd: false,
  };
  const sets = [];
  for (const id of oefIds) {
    const d = doelVoor(oefening(id), nuMs);
    sessie.doelen[id] = { uitleg: d.uitleg, hint: d.hint };
    d.sets.forEach((s, i) =>
      sets.push({
        id: nieuwId(),
        sessieId: sessie.id,
        oefId: id,
        nr: i + 1,
        gewicht: s.gewicht ?? null,
        reps: s.reps ?? null,
        elastiek: s.elastiek ?? null,
        minuten: s.minuten ?? null,
        klaar: false,
        verwijderd: false,
      }),
    );
  }
  await bewaar('sessies', sessie);
  await bewaar('sets', ...sets);
  return sessie;
}

/** Rondt een sessie af; schuift het bankblok door en rekent na de test een nieuwe 1RM uit. */
export async function rondAf(sessie) {
  const meldingen = [];
  const bank = sessie.oefeningen.map(oefening).find((o) => o?.type === 'bankblok');
  if (bank) {
    const gedaan = setsVan(sessie.id, bank.id).filter((x) => x.klaar);
    if (gedaan.length) {
      const b = BANK_BLOK[sessie.bankStap % BANK_BLOK.length];
      const inst = { ...S.inst };
      if (b.test) {
        const best = Math.max(...gedaan.map((x) => e1rm(x.gewicht, x.reps)));
        if (best > 0) {
          inst.oneRM = Math.round(best * 2) / 2;
          meldingen.push(`Nieuwe 1RM bankdrukken: ${kg(inst.oneRM)} (was ${kg(S.inst.oneRM)})`);
        }
      }
      inst.bankStap = (sessie.bankStap + 1) % BANK_BLOK.length;
      meldingen.push(`Volgende push-sessie: week ${inst.bankStap + 1} van ${BANK_BLOK.length} (${BANK_BLOK[inst.bankStap].titel})`);
      await bewaar('instellingen', inst);
    }
  }
  sessie.status = 'klaar';
  sessie.eind = nu();
  await bewaar('sessies', sessie);
  return meldingen;
}
