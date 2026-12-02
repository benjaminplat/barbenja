// Draaien: node --test tests/
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { S, gebruikOpslag, laad, bewaar, nieuwId, oefening, dagenGesorteerd, valideerBackup, exportData } from '../js/store.js';
import { doelVoor, volgendeDag, startSessie, rondAf, rond, e1rm, pauzeFactor } from '../js/progressie.js';

// In-memory opslag in plaats van IndexedDB.
function geheugenOpslag() {
  const data = {};
  return {
    alles: async (s) => Object.values(data[s] ?? {}),
    schrijf: async (s, recs) => { data[s] ??= {}; for (const r of recs) data[s][r.id] = structuredClone(r); },
    leegAlles: async () => { for (const k of Object.keys(data)) delete data[k]; },
  };
}

const DAG = 864e5;
const T0 = Date.parse('2026-12-01T18:00:00Z');

beforeEach(async () => {
  gebruikOpslag(geheugenOpslag());
  await laad();
});

async function logSessie(dagId, nuMs, invul) {
  const dag = dagenGesorteerd().find((d) => d.id === dagId);
  const s = await startSessie(dag, nuMs);
  for (const x of S.sets.filter((y) => y.sessieId === s.id)) {
    const r = invul?.(x);
    if (r === null) continue;
    Object.assign(x, r ?? {}, { klaar: true });
    await bewaar('sets', x);
  }
  return { sessie: s, meldingen: await rondAf(s) };
}

test('afronden op stap', () => {
  assert.equal(rond(54.375, 2.5), 55);
  assert.equal(rond(48.75, 2.5), 50);
  assert.equal(rond(21.3, 2), 22);
  assert.equal(rond(7.3, 0), 7.5);
});

test('e1rm volgens Epley', () => {
  assert.equal(e1rm(100, 1), 100);
  assert.equal(e1rm(60, 5), 70);
  assert.equal(e1rm(0, 5), 0);
});

test('standaard: eerste sessie is Push, week 1 = 4×6 @ 52,5 kg + 1×8 @ 47,5 kg', () => {
  assert.equal(volgendeDag().naam, 'Push');
  const d = doelVoor(oefening('oef-bank'), T0);
  assert.equal(d.sets.length, 5);
  assert.deepEqual(d.sets[0], { gewicht: 52.5, reps: 6 });
  assert.deepEqual(d.sets[4], { gewicht: 47.5, reps: 8 });
  assert.equal(d.uitleg, 'Week 1 van 6: 4 setjes van 6 herhalingen op 70% → 52,5 kg, daarna 1 set van 8 op 62,5% → 47,5 kg');
});

test('piekweek heeft geen lichte afsluitset', async () => {
  await bewaar('instellingen', { ...S.inst, bankStap: 3 });
  const d = doelVoor(oefening('oef-bank'), T0);
  assert.equal(d.sets.length, 3);
  assert.deepEqual(d.sets[0], { gewicht: 65, reps: 2 });
});

test('wachtrij schuift door en het bankblok gaat per push-sessie verder', async () => {
  await logSessie('dag-push', T0);
  assert.equal(S.inst.bankStap, 1);
  assert.equal(volgendeDag().naam, 'Pull');
  assert.deepEqual(doelVoor(oefening('oef-bank'), T0 + DAG).sets[0], { gewicht: 57.5, reps: 5 });
  await logSessie('dag-pull', T0 + 2 * DAG);
  assert.equal(volgendeDag().naam, 'Legs');
  await logSessie('dag-legs', T0 + 4 * DAG);
  assert.equal(volgendeDag().naam, 'Push');
  assert.equal(S.inst.bankStap, 1, 'pull/legs veranderen het bankblok niet');
});

test('bankdrukken niet gedaan: blok blijft staan', async () => {
  await logSessie('dag-push', T0, (x) => (x.oefId === 'oef-bank' ? null : {}));
  assert.equal(S.inst.bankStap, 0);
});

test('teststap rekent een nieuwe 1RM uit en begint het blok opnieuw', async () => {
  await bewaar('instellingen', { ...S.inst, bankStap: 5 });
  const d = doelVoor(oefening('oef-bank'), T0);
  assert.equal(d.sets.length, 1);
  assert.equal(d.sets[0].gewicht, 65); // 85% van 75 = 63,75 → 65
  const { meldingen } = await logSessie('dag-push', T0, (x) => (x.oefId === 'oef-bank' ? { gewicht: 65, reps: 6 } : {}));
  assert.equal(S.inst.oneRM, 78); // 65 × 1,2
  assert.equal(S.inst.bankStap, 0);
  assert.ok(meldingen.some((m) => m.includes('Nieuwe 1RM')));
});

test('dubbele progressie: alles op de top → +stap en terug naar repMin', async () => {
  await logSessie('dag-push', T0, (x) => (x.oefId === 'oef-incline-db' ? { gewicht: 20, reps: 12 } : {}));
  const d = doelVoor(oefening('oef-incline-db'), T0 + DAG);
  assert.deepEqual(d.sets[0], { gewicht: 22, reps: 8 });
  assert.match(d.hint, /\+2 kg/);
});

test('dubbele progressie: top niet gehaald → zelfde gewicht, reps van vorige keer', async () => {
  let n = 0;
  await logSessie('dag-push', T0, (x) => (x.oefId === 'oef-incline-db' ? { gewicht: 20, reps: [12, 10, 9][n++] } : {}));
  const d = doelVoor(oefening('oef-incline-db'), T0 + DAG);
  assert.deepEqual(d.sets.map((s) => s.reps), [12, 10, 9]);
  assert.equal(d.sets[0].gewicht, 20);
  assert.equal(d.hint, null);
});

test('elastiek: 3×8 gehaald → volgende keer lichter elastiek', async () => {
  await logSessie('dag-pull', T0, (x) => (x.oefId === 'oef-pullup' ? { elastiek: 'Zwaar', reps: 8 } : {}));
  const d = doelVoor(oefening('oef-pullup'), T0 + DAG);
  assert.equal(d.sets[0].elastiek, 'Middel');
  assert.equal(d.sets[0].reps, 5);
});

test('lange pauze: gewichten 10% lager', async () => {
  await logSessie('dag-push', T0, (x) => (x.oefId === 'oef-incline-db' ? { gewicht: 20, reps: 10 } : {}));
  assert.equal(pauzeFactor(T0 + 5 * DAG), 1);
  assert.equal(pauzeFactor(T0 + 11 * DAG), 0.9);
  const d = doelVoor(oefening('oef-incline-db'), T0 + 11 * DAG);
  assert.equal(d.sets[0].gewicht, 18);
  assert.match(d.hint, /Lange pauze/);
});

test('backup: export is geldig, rommel wordt geweigerd', () => {
  valideerBackup(JSON.parse(JSON.stringify(exportData())));
  assert.throws(() => valideerBackup({ app: 'iets' }), /geen BarBenja-backup/);
  assert.throws(() => valideerBackup({ ...exportData(), sets: [{ geenId: 1 }] }), /Ongeldige rij/);
});

test('verwijderde dag wordt overgeslagen in de wachtrij', async () => {
  await logSessie('dag-push', T0);
  const pull = S.dagen.find((d) => d.id === 'dag-pull');
  await bewaar('schema_dagen', { ...pull, verwijderd: true });
  assert.equal(volgendeDag().naam, 'Legs');
  assert.ok(nieuwId());
});
