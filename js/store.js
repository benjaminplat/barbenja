// In-memory staat + write-through naar IndexedDB. Elk record heeft een uuid-`id`, `updated_at`
// en `verwijderd` (soft delete), zodat later sync of overzetten mogelijk is.
import * as db from './db.js';
import { standaardSchema } from './schema.js';

export const S = { inst: null, oefeningen: [], dagen: [], sessies: [], sets: [] };
const LIJST = { oefeningen: 'oefeningen', schema_dagen: 'dagen', sessies: 'sessies', sets: 'sets' };

let opslag = db;
/** Alleen voor tests: vervang IndexedDB door een andere opslag. */
export function gebruikOpslag(o) { opslag = o; }

export const nu = () => new Date().toISOString();
export const nieuwId = () => crypto.randomUUID();

export const STANDAARD_INST = {
  id: 'profiel',
  oneRM: 75,
  bankStap: 0,
  pauzeDagen: 10,
  lichaamsgewicht: null,
  lengte: null,
  laatsteExport: null,
};

export async function laad() {
  const [inst, oefeningen, dagen, sessies, sets] = await Promise.all(db.STORES.map((s) => opslag.alles(s)));
  S.inst = inst.find((i) => i.id === 'profiel') ?? null;
  S.oefeningen = oefeningen;
  S.dagen = dagen;
  S.sessies = sessies;
  S.sets = sets;
  if (!S.inst) await zaaiStandaard();
}

// Standaardrecords krijgen een oude tijdstempel, zodat een teruggezette backup er altijd van wint.
const ZAAI_TIJD = '2000-01-01T00:00:00.000Z';

async function zaaiStandaard() {
  const { oefeningen, dagen } = standaardSchema();
  const stempel = (recs) => recs.map((r) => ({ ...r, updated_at: ZAAI_TIJD }));
  S.inst = { ...STANDAARD_INST, updated_at: ZAAI_TIJD };
  S.oefeningen = stempel(oefeningen);
  S.dagen = stempel(dagen);
  await opslag.schrijf('instellingen', [S.inst]);
  await opslag.schrijf('oefeningen', S.oefeningen);
  await opslag.schrijf('schema_dagen', S.dagen);
}

function zetInGeheugen(store, recs) {
  for (const r of recs) {
    if (store === 'instellingen') {
      if (r.id === 'profiel') S.inst = r;
    } else {
      const l = S[LIJST[store]];
      const i = l.findIndex((x) => x.id === r.id);
      if (i >= 0) l[i] = r;
      else l.push(r);
    }
  }
}

// Wordt (door app.js) gezet om na elke schrijfactie de cloud-sync te laten weten wat er is gewijzigd.
let naBewaar = null;
export function zetNaBewaar(f) { naBewaar = f; }

export async function bewaar(store, ...recs) {
  const t = nu();
  for (const r of recs) {
    // Strikt oplopend per record: twee wijzigingen binnen dezelfde milliseconde zouden anders dezelfde
    // tijdstempel krijgen, en dan ziet de cloud (nieuwste wint) de tweede als "niet nieuwer".
    r.updated_at = r.updated_at && r.updated_at >= t ? new Date(Date.parse(r.updated_at) + 1).toISOString() : t;
  }
  zetInGeheugen(store, recs);
  await opslag.schrijf(store, recs);
  naBewaar?.(store, recs);
}

/** Alle records uit het geheugen, als `{ store, record }`. */
export function alleRecords() {
  const uit = [];
  for (const store of db.STORES) {
    const l = store === 'instellingen' ? (S.inst ? [S.inst] : []) : S[LIJST[store]];
    for (const record of l) uit.push({ store, record });
  }
  return uit;
}

export function recordVan(store, id) {
  if (store === 'instellingen') return S.inst?.id === id ? S.inst : null;
  return S[LIJST[store]]?.find((r) => r.id === id) ?? null;
}

export async function verwijder(store, ...recs) {
  for (const r of recs) r.verwijderd = true;
  await bewaar(store, ...recs);
}

// ---- queries ----
export const actief = (l) => l.filter((x) => !x.verwijderd);
export const oefening = (id) => S.oefeningen.find((o) => o.id === id && !o.verwijderd);
export const dagenGesorteerd = () => actief(S.dagen).sort((a, b) => a.volgorde - b.volgorde);
export const afgerondeSessies = () =>
  actief(S.sessies).filter((s) => s.status === 'klaar').sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
export const lopendeSessie = () => actief(S.sessies).find((s) => s.status === 'bezig');
export const setsVan = (sessieId, oefId) =>
  actief(S.sets).filter((x) => x.sessieId === sessieId && (!oefId || x.oefId === oefId)).sort((a, b) => a.nr - b.nr);

// ---- schema terugzetten ----
export async function zetStandaardSchemaTerug() {
  const { oefeningen, dagen } = standaardSchema();
  const ids = new Set(dagen.map((d) => d.id));
  const weg = actief(S.dagen).filter((d) => !ids.has(d.id));
  if (weg.length) await verwijder('schema_dagen', ...weg);
  await bewaar('oefeningen', ...oefeningen);
  await bewaar('schema_dagen', ...dagen);
}

// ---- backup ----
export function exportData() {
  return {
    app: 'barbenja',
    formaat: 1,
    geexporteerd: nu(),
    instellingen: [S.inst],
    oefeningen: S.oefeningen,
    schema_dagen: S.dagen,
    sessies: S.sessies,
    sets: S.sets,
  };
}

export function valideerBackup(o) {
  if (!o || typeof o !== 'object' || o.app !== 'barbenja' || o.formaat !== 1) {
    throw new Error('Dit is geen BarBenja-backup.');
  }
  for (const s of db.STORES) {
    if (!Array.isArray(o[s])) throw new Error(`Onderdeel "${s}" ontbreekt in de backup.`);
    for (const r of o[s]) {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string') throw new Error(`Ongeldige rij in "${s}".`);
    }
  }
  if (!o.instellingen.some((i) => i.id === 'profiel')) throw new Error('Profiel ontbreekt in de backup.');
}

/**
 * Voegt records samen met wat er al staat: per record wint de nieuwste `updated_at`.
 * Er wordt nooit iets geleegd, dus oude data (backup of cloud) kan nieuwere trainingen niet overschrijven.
 * Gebruikt door backup terugzetten én door de cloud-sync.
 */
export async function voegSamen(store, records) {
  const telling = { toegevoegd: 0, bijgewerkt: 0, overgeslagen: 0 };
  const huidig = new Map((await opslag.alles(store)).map((r) => [r.id, r]));
  const schrijven = [];
  for (const r of records) {
    const oud = huidig.get(r.id);
    if (!oud) { schrijven.push(r); telling.toegevoegd++; }
    else if ((r.updated_at ?? '') > (oud.updated_at ?? '')) { schrijven.push(r); telling.bijgewerkt++; }
    else telling.overgeslagen++;
  }
  if (schrijven.length) {
    await opslag.schrijf(store, schrijven);
    zetInGeheugen(store, schrijven);
  }
  return telling;
}

export async function importData(o) {
  valideerBackup(o);
  const telling = { toegevoegd: 0, bijgewerkt: 0, overgeslagen: 0 };
  for (const s of db.STORES) {
    const t = await voegSamen(s, o[s]);
    for (const k of Object.keys(telling)) telling[k] += t[k];
  }
  return telling;
}
