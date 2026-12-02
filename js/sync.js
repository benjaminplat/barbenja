// Cloud-sync met een eigen Supabase-project. Geen sleutels in de code: project-URL, publieke sleutel en
// sessie staan alleen op de telefoon (localStorage, sleutel `barbenja.sync`). Praat rechtstreeks met de
// REST-API (PostgREST) en de Auth-API, zonder library, zodat de app offline-first en zonder build blijft.
//
// Werking: eerst de records pushen die lokaal zijn gewijzigd (lijst `vuil`, bewaard naast de sessie; de
// eerste keer alles) als upsert op user_id+store+id, waarbij de server oudere versies weigert. Daarna alles
// ophalen dat sinds de vorige pull op de server is bijgewerkt (servertijd) en lokaal samenvoegen met
// "nieuwste updated_at wint". Er wordt nooit iets verwijderd, lokaal noch in de cloud.
import * as db from './db.js';
import { nu, alleRecords, recordVan, voegSamen } from './store.js';

const SLEUTEL = 'barbenja.sync';
const BATCH = 500;
const PAGINA = 1000;
const WACHT_MS = 1500;
const BIJNA_VERLOPEN_MS = 60_000;

let config; // undefined = nog niet gelezen; null = geen sync ingesteld
let bezig = null;
let timer = null;
const luisteraars = [];

let opslagConfig = {
  lees: () => {
    try { return JSON.parse(globalThis.localStorage?.getItem(SLEUTEL) ?? 'null'); } catch { return null; }
  },
  schrijf: (c) => {
    try {
      if (c) globalThis.localStorage?.setItem(SLEUTEL, JSON.stringify(c));
      else globalThis.localStorage?.removeItem(SLEUTEL);
    } catch { /* geen localStorage: dan alleen in het geheugen */ }
  },
};
/** Alleen voor tests: vervang localStorage door een andere opslag voor de sync-instellingen. */
export function gebruikConfigOpslag(o) { opslagConfig = o; config = undefined; }

const lees = () => (config === undefined ? (config = opslagConfig.lees()) : config);
function schrijf(c) {
  config = c;
  opslagConfig.schrijf(c);
  meld();
}
const meld = () => { for (const f of luisteraars) f(status()); };
/** Roept `f(status())` aan bij elke verandering (ingelogd, bezig, klaar, fout). */
export function bijStatus(f) { luisteraars.push(f); }

export const actief = () => !!lees()?.refresh_token;

export function status() {
  const c = lees();
  if (!c) return { actief: false };
  return {
    actief: true,
    url: c.url,
    key: c.key,
    email: c.email,
    laatsteSync: c.laatsteSync ?? null,
    fout: c.fout ?? null,
    verlopen: !!c.verlopen,
    bezig: !!bezig,
    wachtend: c.volledigGepusht ? (c.vuil?.length ?? 0) : alleRecords().length,
  };
}

/** Na elke schrijfactie (hook uit store.js): onthoud wat nog gepusht moet worden en plan een sync. */
export function markeer(store, recs) {
  const c = lees();
  if (!c) return;
  const vuil = new Set(c.vuil ?? []);
  for (const r of recs) vuil.add(`${store}/${r.id}`);
  schrijf({ ...c, vuil: [...vuil] });
  plan();
}

/** Is er recent (binnen `dagen`) met succes gesynct? Dan is een losse backup minder dringend. */
export function recentGesynct(dagen = 7) {
  const c = lees();
  return !!c?.laatsteSync && Date.now() - Date.parse(c.laatsteSync) < dagen * 864e5;
}

export function valideerUrl(u) {
  const s = String(u ?? '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(s)) throw new Error('De project-URL ziet er zo uit: https://xxxx.supabase.co');
  return s;
}

// ---- koppelcode: alle gegevens in één tekst, zodat je op een telefoon niets hoeft te typen ----
// Gemaakt door tools/koppelcode.py (als QR met de app-link + `#koppel=...`). Bevat het wachtwoord, dus
// de app gooit hem na gebruik weg.
export const KOPPEL_PREFIX = 'bb1~';

export const isKoppelcode = (s) => String(s ?? '').trim().startsWith(KOPPEL_PREFIX);

export function leesKoppelcode(s) {
  let t = String(s ?? '').trim();
  try { t = decodeURIComponent(t); } catch { /* geen percent-codering */ }
  if (!t.startsWith(KOPPEL_PREFIX)) throw new Error('Dit is geen BarBenja-koppelcode.');
  const [url, key, email, wachtwoord, ...rest] = t.slice(KOPPEL_PREFIX.length).split('~');
  if (!url || !key || !email?.includes('@') || !wachtwoord || rest.length) throw new Error('De koppelcode is niet compleet.');
  return { url: valideerUrl(url), key, email, wachtwoord };
}

export function maakKoppelcode({ url, key, email, wachtwoord }) {
  const velden = [valideerUrl(url), key, email, wachtwoord];
  if (velden.some((v) => !v || String(v).includes('~'))) throw new Error('Velden mogen niet leeg zijn of een ~ bevatten.');
  return KOPPEL_PREFIX + velden.join('~');
}

// ---- auth ----
async function authAanroep(c, grant, body) {
  const r = await fetch(`${c.url}/auth/v1/token?grant_type=${grant}`, {
    method: 'POST',
    headers: { apikey: c.key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description ?? j.msg ?? j.message ?? `Inloggen mislukt (${r.status})`);
  return j;
}

export async function login({ url, key, email, wachtwoord }) {
  url = valideerUrl(url);
  key = String(key ?? '').trim();
  email = String(email ?? '').trim();
  if (!key) throw new Error('Vul de publieke sleutel van het project in.');
  if (!email || !wachtwoord) throw new Error('Vul e-mail en wachtwoord in.');
  const j = await authAanroep({ url, key }, 'password', { email, password: wachtwoord });
  const oud = lees();
  // Zelfde project en account als eerder: dan hoeft niet alles opnieuw gepusht/gepulld te worden.
  const zelfde = oud && oud.url === url && oud.user_id === j.user?.id;
  schrijf({
    url,
    key,
    email: j.user?.email ?? email,
    user_id: j.user?.id,
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: j.expires_at,
    volledigGepusht: zelfde ? !!oud.volledigGepusht : false,
    vuil: zelfde ? (oud.vuil ?? []) : [],
    laatstePull: zelfde ? (oud.laatstePull ?? '') : '',
    laatsteSync: zelfde ? (oud.laatsteSync ?? null) : null,
    fout: null,
    verlopen: false,
  });
  return sync();
}

export async function logout() {
  const c = lees();
  if (c?.access_token) {
    fetch(`${c.url}/auth/v1/logout`, { method: 'POST', headers: { apikey: c.key, Authorization: `Bearer ${c.access_token}` } }).catch(() => {});
  }
  schrijf(null);
}

async function toegangsToken(forceer = false) {
  const c = lees();
  const bijna = (Number(c.expires_at) || 0) * 1000 - Date.now() < BIJNA_VERLOPEN_MS;
  if (!forceer && !bijna) return c.access_token;
  let j;
  try {
    j = await authAanroep(c, 'refresh_token', { refresh_token: c.refresh_token });
  } catch (e) {
    if (e instanceof TypeError) throw e; // netwerk: later opnieuw
    schrijf({ ...c, verlopen: true, fout: 'Sessie verlopen, log opnieuw in.' });
    throw new Error('Sessie verlopen, log opnieuw in.');
  }
  schrijf({ ...c, access_token: j.access_token, refresh_token: j.refresh_token ?? c.refresh_token, expires_at: j.expires_at });
  return j.access_token;
}

// ---- REST ----
async function rest(pad, { method = 'GET', body, headers = {} } = {}, opnieuw = true) {
  const c = lees();
  const t = await toegangsToken();
  const r = await fetch(`${c.url}/rest/v1/${pad}`, {
    method,
    headers: { apikey: c.key, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 401 && opnieuw) {
    await toegangsToken(true);
    return rest(pad, { method, body, headers }, false);
  }
  const tekst = await r.text();
  if (!r.ok) {
    let j = {};
    try { j = JSON.parse(tekst); } catch { /* geen json */ }
    throw new Error(j.message ?? j.hint ?? `Sync mislukt (${r.status})`);
  }
  return tekst ? JSON.parse(tekst) : null;
}

// ---- sync ----
/**
 * Push + pull. Geeft `{ ok, gepusht, toegevoegd, bijgewerkt, fout }`; gooit zelf niets, zodat de
 * achtergrondsync stil kan falen (geen verbinding) en het later gewoon opnieuw probeert.
 */
export function sync() {
  if (bezig) return bezig;
  const c = lees();
  if (!c?.refresh_token || c.verlopen) return Promise.resolve(null);
  if (globalThis.navigator?.onLine === false) return Promise.resolve(null);
  bezig = (async () => {
    const uitkomst = { ok: false, gepusht: 0, toegevoegd: 0, bijgewerkt: 0, fout: null };
    try {
      // 1. Push: de eerste keer alles, daarna alleen wat sinds de vorige push is gewijzigd (`vuil`).
      //    De lijst wordt nu vastgepakt; wat tijdens het pushen wordt afgevinkt komt erbij en gaat de
      //    volgende keer mee.
      const gepakt = c.volledigGepusht ? (c.vuil ?? []) : null;
      const uit = gepakt
        ? gepakt.map((s) => {
          const k = s.indexOf('/');
          const store = s.slice(0, k);
          return { store, record: recordVan(store, s.slice(k + 1)) };
        }).filter((x) => x.record)
        : alleRecords();
      for (let i = 0; i < uit.length; i += BATCH) {
        const rijen = uit.slice(i, i + BATCH).map(({ store, record }) =>
          ({ store, id: record.id, updated_at: record.updated_at, data: record }));
        await rest('records?on_conflict=user_id,store,id', {
          method: 'POST',
          body: rijen,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        });
        uitkomst.gepusht += rijen.length;
      }
      const na = lees();
      const klaar = new Set(gepakt ?? []);
      schrijf({ ...na, volledigGepusht: true, vuil: gepakt ? (na.vuil ?? []).filter((s) => !klaar.has(s)) : (na.vuil ?? []) });

      // 2. Pull: alles dat op de server is bijgewerkt sinds de vorige pull (servertijd, dus ook records die
      //    een ander apparaat later met een oudere updated_at heeft gepusht).
      const sinds = lees().laatstePull || '';
      let laatste = sinds;
      for (let offset = 0; ; offset += PAGINA) {
        const q = new URLSearchParams({
          select: 'store,synced_at,data',
          order: 'synced_at.asc,store.asc,id.asc',
          limit: String(PAGINA),
          offset: String(offset),
        });
        if (sinds) q.set('synced_at', `gt.${sinds}`);
        const rijen = (await rest(`records?${q}`)) ?? [];
        const perStore = new Map();
        for (const rij of rijen) {
          if (!db.STORES.includes(rij.store) || !rij.data || typeof rij.data.id !== 'string') continue;
          if (!perStore.has(rij.store)) perStore.set(rij.store, []);
          perStore.get(rij.store).push(rij.data);
        }
        for (const [store, records] of perStore) {
          const t = await voegSamen(store, records);
          uitkomst.toegevoegd += t.toegevoegd;
          uitkomst.bijgewerkt += t.bijgewerkt;
        }
        if (rijen.length) laatste = rijen.at(-1).synced_at;
        if (rijen.length < PAGINA) break;
      }
      schrijf({ ...lees(), laatstePull: laatste, laatsteSync: nu(), fout: null });
      uitkomst.ok = true;
    } catch (e) {
      uitkomst.fout = e instanceof TypeError ? 'Geen verbinding met Supabase.' : (e?.message ?? 'Sync mislukt');
      const c2 = lees();
      if (c2) schrijf({ ...c2, fout: uitkomst.fout });
    } finally {
      bezig = null;
      meld();
    }
    return uitkomst;
  })();
  return bezig;
}

/** Plan een sync in (na een schrijfactie): kort wachten zodat een reeks sets in één keer meegaat. */
export function plan() {
  if (!actief()) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    timer = null;
    const r = await sync();
    // Tijdens het syncen nog iets gewijzigd? Dan nog een keer, maar niet als het net mislukte.
    if (r?.ok && status().wachtend) plan();
  }, WACHT_MS);
  timer.unref?.(); // in Node (tests) het proces niet openhouden; in de browser bestaat unref niet
}
