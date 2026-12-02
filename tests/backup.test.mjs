// Waarborgen voor gelogde data: importeren voegt samen, en de opslaglaag kan niets weggooien.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { S, gebruikOpslag, laad, bewaar, exportData, importData, dagenGesorteerd, afgerondeSessies } from '../js/store.js';
import { startSessie, rondAf } from '../js/progressie.js';

function geheugenOpslag() {
  const data = {};
  return {
    alles: async (s) => Object.values(data[s] ?? {}),
    schrijf: async (s, recs) => { data[s] ??= {}; for (const r of recs) data[s][r.id] = structuredClone(r); },
  };
}

const T0 = Date.parse('2026-12-01T18:00:00Z');
const DAG = 864e5;

beforeEach(async () => {
  gebruikOpslag(geheugenOpslag());
  await laad();
});

async function trainPush(nuMs) {
  const dag = dagenGesorteerd().find((d) => d.id === 'dag-push');
  const s = await startSessie(dag, nuMs);
  for (const x of S.sets.filter((y) => y.sessieId === s.id)) { x.klaar = true; await bewaar('sets', x); }
  await rondAf(s);
  return s;
}

test('import voegt samen: oude backup overschrijft nieuwere trainingen niet', async () => {
  await trainPush(T0);
  const backup = structuredClone(exportData()); // 1 sessie, 1RM 75
  await trainPush(T0 + 2 * DAG); // nieuwere sessie, bankStap 2
  await bewaar('instellingen', { ...S.inst, oneRM: 80 });

  const t = await importData(backup);
  assert.equal(afgerondeSessies().length, 2, 'nieuwere sessie blijft staan');
  assert.equal(S.inst.oneRM, 80, 'nieuwere instellingen winnen van de backup');
  assert.equal(S.inst.bankStap, 2);
  assert.equal(t.toegevoegd, 0);
  assert.equal(t.bijgewerkt, 0);
  assert.ok(t.overgeslagen > 0);
});

test('import voegt toe wat ontbreekt en werkt bij wat nieuwer is', async () => {
  await trainPush(T0);
  const backup = structuredClone(exportData());
  // Telefoon raakt alles kwijt: verse opslag.
  gebruikOpslag(geheugenOpslag());
  await laad();
  assert.equal(afgerondeSessies().length, 0);

  const t = await importData(backup);
  assert.equal(afgerondeSessies().length, 1);
  assert.equal(S.inst.bankStap, 1);
  assert.ok(t.toegevoegd > 0);

  // Backup met een nieuwere 1RM wint van de lokale.
  const nieuwer = structuredClone(exportData());
  nieuwer.instellingen[0].oneRM = 90;
  nieuwer.instellingen[0].updated_at = new Date(Date.now() + 60_000).toISOString();
  const t2 = await importData(nieuwer);
  assert.equal(S.inst.oneRM, 90);
  assert.equal(t2.bijgewerkt, 1);
});

test('import zonder updated_at telt als oud', async () => {
  const backup = structuredClone(exportData());
  backup.instellingen[0].oneRM = 50;
  delete backup.instellingen[0].updated_at;
  await importData(backup);
  assert.equal(S.inst.oneRM, 75);
});

test('opslaglaag kan niets leegmaken of verwijderen', () => {
  const db = readFileSync(new URL('../js/db.js', import.meta.url), 'utf8');
  for (const verboden of ['.clear(', 'deleteObjectStore', 'deleteDatabase', '.delete(']) {
    assert.ok(!db.includes(verboden), `db.js bevat ${verboden}`);
  }
  assert.match(db, /if \(!db\.objectStoreNames\.contains\(s\)\) db\.createObjectStore/, 'bestaande stores blijven bij een upgrade staan');
  const store = readFileSync(new URL('../js/store.js', import.meta.url), 'utf8');
  assert.ok(!store.includes('leegAlles'), 'store.js leegt nooit de opslag');
});
