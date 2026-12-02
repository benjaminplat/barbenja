// Trainingslogica: wachtrij, bankdrukblok, dubbele progressie, elastiek en lange pauzes.
import { S, afgerondeSessies, setsVan, dagenGesorteerd, oefening, bewaar, nieuwId, nu } from './store.js';
import { ELASTIEKEN } from './schema.js';
import { getal, kg } from './ui.js';

// 6-weekse cyclus voor paused bankdrukken. Eén week = één afgeronde push-sessie, zodat een gemiste
// training de cyclus niet breekt: je gaat verder waar je was.
export const BANK_BLOK = [
  { pct: 0.70, sets: 3, reps: 5, titel: 'Instappen',
    tekst: 'Rustig instappen. Focus op techniek en de pauze: 1–2 tellen stil op de borst, dan pas drukken.' },
  { pct: 0.725, sets: 3, reps: 5, titel: 'Opbouwen',
    tekst: 'Iets zwaarder, zelfde aantal herhalingen. Elke herhaling even netjes als in week 1.' },
  { pct: 0.75, sets: 3, reps: 4, titel: 'Zwaarder',
    tekst: 'Een herhaling minder per set, wel zwaarder. Houd de pauze vast, ook als het zwaar wordt.' },
  { pct: 0.80, sets: 3, reps: 3, titel: 'Piekweek',
    tekst: 'De zwaarste week. Kwaliteit boven alles: lukt de pauze niet meer netjes, stop dan de set.' },
  { pct: 0.65, sets: 3, reps: 5, deload: true, titel: 'Deload',
    tekst: 'Bewust lichter, zodat je lichaam herstelt voor de test. Ook bij de andere oefeningen mag je het rustig aan doen.' },
  { pct: 0.85, sets: 1, reps: null, test: true, titel: 'Testweek',
    tekst: 'Na een goede warming-up één set met zoveel mogelijk nette, gepauzeerde herhalingen. De app rekent daarna je nieuwe 1RM uit en je begint weer bij week 1, met nieuwe gewichten.' },
];

export const PAUZE_FACTOR = 0.9;

const pctTekst = (b) => `${getal(b.pct * 100)}%`;

/** Kort, voor keuzelijsten: "Week 1: Instappen, 3×5 @ 70%". */
export function stapLabel(b, k = BANK_BLOK.indexOf(b)) {
  const kern = b.test ? `1 set max @ ${pctTekst(b)}` : `${b.sets}×${b.reps} @ ${pctTekst(b)}`;
  return `Week ${k + 1}: ${b.titel}, ${kern}`;
}

/** Volzin: "3 setjes van 5 herhalingen op 70% → 52,5 kg". */
export function weekZin(b, gewicht) {
  if (b.test) return `1 set zoveel mogelijk nette herhalingen op ${pctTekst(b)} → ${kg(gewicht)}`;
  return `${b.sets} setjes van ${b.reps} herhalingen op ${pctTekst(b)} → ${kg(gewicht)}`;
}

export const bankOefening = () => S.oefeningen.find((o) => o.type === 'bankblok' && !o.verwijderd);

export function weekGewicht(k, factor = 1) {
  return rond(S.inst.oneRM * BANK_BLOK[k].pct * factor, bankOefening()?.stap ?? 2.5);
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
    const gewicht = rond(S.inst.oneRM * b.pct * f, oef.stap);
    return {
      sets: reeks(b.sets, () => ({ gewicht, reps: b.test ? 5 : b.reps })),
      uitleg: `Week ${stap + 1} van ${BANK_BLOK.length}: ${weekZin(b, gewicht)}`,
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
