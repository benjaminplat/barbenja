// Cloud-sync: pusht alleen wat gewijzigd is, haalt op met "nieuwste wint", ververst de sessie, en kan
// nooit iets wissen. De Supabase-API wordt nagebootst met een nep-fetch.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { S, gebruikOpslag, laad, bewaar, zetNaBewaar, alleRecords, afgerondeSessies, dagenGesorteerd } from '../js/store.js';
import { startSessie, rondAf } from '../js/progressie.js';
import { gebruikConfigOpslag, login, logout, sync, markeer, status, recentGesynct, valideerUrl, maakKoppelcode, leesKoppelcode, isKoppelcode } from '../js/sync.js';

const URL_ = 'https://abcdefghijklmnopqrst.supabase.co';
const KEY = 'sb_publishable_testsleutel';

function geheugenOpslag() {
  const data = {};
  return {
    alles: async (s) => Object.values(data[s] ?? {}),
    schrijf: async (s, recs) => { data[s] ??= {}; for (const r of recs) data[s][r.id] = structuredClone(r); },
  };
}

// Nep-Supabase: houdt een tabel `records` bij, telt aanroepen, en kan 401 of fouten simuleren.
function nepServer() {
  const server = {
    rijen: new Map(), // sleutel store/id -> { store, id, updated_at, synced_at, data }
    aanroepen: [],
    verlopenTokens: new Set(),
    faalPush: false,
    tick: 0,
    toegang: 'token-1',
  };
  const json = (status, body) => ({ status, ok: status >= 200 && status < 300, text: async () => (body === undefined ? '' : JSON.stringify(body)), json: async () => body });
  server.fetch = async (url, opt = {}) => {
    const u = new URL(url);
    const h = opt.headers ?? {};
    const body = opt.body ? JSON.parse(opt.body) : undefined;
    server.aanroepen.push({ pad: u.pathname + u.search, method: opt.method ?? 'GET', headers: h, body });
    assert.equal(h.apikey, KEY, 'apikey-header ontbreekt');
    if (u.pathname === '/auth/v1/token') {
      const grant = u.searchParams.get('grant_type');
      if (grant === 'password') {
        if (body.password !== 'geheim') return json(400, { error_description: 'Invalid login credentials' });
        return json(200, { access_token: server.toegang, refresh_token: 'refresh-1', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'user-1', email: body.email } });
      }
      if (grant === 'refresh_token') {
        server.toegang = `token-${server.aanroepen.length}`;
        return json(200, { access_token: server.toegang, refresh_token: 'refresh-2', expires_at: Math.floor(Date.now() / 1000) + 3600 });
      }
    }
    if (u.pathname === '/auth/v1/logout') return json(204);
    if (u.pathname === '/rest/v1/records') {
      const bearer = h.Authorization?.replace('Bearer ', '');
      if (bearer !== server.toegang || server.verlopenTokens.has(bearer)) return json(401, { message: 'JWT expired' });
      if (opt.method === 'POST') {
        if (server.faalPush) return json(500, { message: 'Server kapot' });
        assert.equal(u.searchParams.get('on_conflict'), 'user_id,store,id');
        assert.match(h.Prefer, /merge-duplicates/);
        for (const r of body) {
          const k = `${r.store}/${r.id}`;
          const oud = server.rijen.get(k);
          if (oud && r.updated_at <= oud.updated_at) continue; // trigger: oudere versie weigeren
          server.rijen.set(k, { ...r, synced_at: `2026-12-02T10:00:${String(++server.tick).padStart(2, '0')}.000000+00:00` });
        }
        return json(201);
      }
      const sinds = u.searchParams.get('synced_at')?.replace(/^gt\./, '') ?? '';
      const limit = Number(u.searchParams.get('limit'));
      const offset = Number(u.searchParams.get('offset'));
      const alle = [...server.rijen.values()].filter((r) => r.synced_at > sinds).sort((a, b) => a.synced_at.localeCompare(b.synced_at));
      return json(200, alle.slice(offset, offset + limit).map((r) => ({ store: r.store, synced_at: r.synced_at, data: r.data })));
    }
    return json(404, { message: `onbekend pad ${u.pathname}` });
  };
  return server;
}

let server;
const T0 = Date.parse('2026-12-01T18:00:00Z');

async function trainPush(nuMs) {
  const dag = dagenGesorteerd().find((d) => d.id === 'dag-push');
  const s = await startSessie(dag, nuMs);
  for (const x of S.sets.filter((y) => y.sessieId === s.id)) { x.klaar = true; await bewaar('sets', x); }
  await rondAf(s);
  return s;
}

function geheugenConfig() {
  let c = null;
  return { lees: () => structuredClone(c), schrijf: (x) => { c = structuredClone(x); } };
}

beforeEach(async () => {
  server = nepServer();
  globalThis.fetch = server.fetch;
  gebruikOpslag(geheugenOpslag());
  gebruikConfigOpslag(geheugenConfig());
  zetNaBewaar(markeer);
  await laad();
});

test('inloggen pusht de eerste keer alles en daarna alleen wat gewijzigd is', async () => {
  await trainPush(T0);
  const r = await login({ url: `${URL_}/`, key: KEY, email: 'ik@voorbeeld.nl', wachtwoord: 'geheim' });
  assert.equal(r.ok, true);
  assert.equal(r.gepusht, alleRecords().length);
  assert.equal(server.rijen.size, alleRecords().length);
  assert.equal(status().wachtend, 0);
  assert.ok(recentGesynct());

  // Eén set aanpassen: alleen die ene gaat mee.
  server.aanroepen.length = 0;
  const set = S.sets[0];
  set.gewicht = 60;
  await bewaar('sets', set);
  assert.equal(status().wachtend, 1);
  const r2 = await sync();
  assert.equal(r2.gepusht, 1);
  assert.equal(server.rijen.get(`sets/${set.id}`).data.gewicht, 60);
  assert.equal(status().wachtend, 0);
  const posts = server.aanroepen.filter((a) => a.method === 'POST');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body[0].store, 'sets');
});

test('ophalen voegt samen met nieuwste wint en vraagt alleen wat nieuw is', async () => {
  await login({ url: URL_, key: KEY, email: 'ik@voorbeeld.nl', wachtwoord: 'geheim' });
  // Ander apparaat zet een oudere én een nieuwere versie van het profiel plus een nieuwe sessie op de server.
  const oud = { ...S.inst, oneRM: 50, updated_at: '1999-01-01T00:00:00.000Z' };
  const nieuw = { ...S.inst, oneRM: 90, updated_at: new Date(Date.now() + 60_000).toISOString() };
  const sessie = { id: 'sessie-ander', dagId: 'dag-pull', dagNaam: 'Pull', datum: '2026-12-03T10:00:00.000Z', status: 'klaar', updated_at: '2026-12-03T10:30:00.000Z' };
  await server.fetch(`${URL_}/rest/v1/records?on_conflict=user_id,store,id`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${server.toegang}`, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([
    { store: 'instellingen', id: 'profiel', updated_at: oud.updated_at, data: oud },
    { store: 'sessies', id: sessie.id, updated_at: sessie.updated_at, data: sessie },
  ]) });
  // De oudere profielversie wordt door de "trigger" geweigerd; nu de nieuwere.
  await server.fetch(`${URL_}/rest/v1/records?on_conflict=user_id,store,id`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${server.toegang}`, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([
    { store: 'instellingen', id: 'profiel', updated_at: nieuw.updated_at, data: nieuw },
  ]) });

  server.aanroepen.length = 0;
  const r = await sync();
  assert.equal(r.ok, true);
  assert.equal(r.toegevoegd, 1, 'sessie van het andere apparaat is toegevoegd');
  assert.equal(r.bijgewerkt, 1, 'nieuwer profiel is overgenomen');
  assert.equal(S.inst.oneRM, 90);
  assert.equal(afgerondeSessies().length, 1);
  assert.equal(status().wachtend, 0, 'opgehaalde records gaan niet opnieuw terug');
  const get = server.aanroepen.find((a) => a.method === 'GET');
  assert.match(get.pad, /synced_at=gt\./, 'alleen ophalen wat sinds de vorige pull is bijgewerkt');
  assert.match(get.pad, /order=synced_at\.asc/);

  // Volgende keer: niets nieuws, dus niets opgehaald.
  const r2 = await sync();
  assert.equal(r2.toegevoegd + r2.bijgewerkt, 0);
});

test('verlopen token wordt ververst; 401 leidt tot verversen en opnieuw proberen', async () => {
  await login({ url: URL_, key: KEY, email: 'ik@voorbeeld.nl', wachtwoord: 'geheim' });
  // Server verklaart het huidige token ongeldig.
  server.verlopenTokens.add(server.toegang);
  server.aanroepen.length = 0;
  const r = await sync();
  assert.equal(r.ok, true);
  const refresh = server.aanroepen.filter((a) => a.pad.includes('grant_type=refresh_token'));
  assert.equal(refresh.length, 1);
  assert.equal(status().fout, null);
});

test('mislukte push houdt de wachtrij vast en lukt daarna alsnog', async () => {
  await trainPush(T0);
  await login({ url: URL_, key: KEY, email: 'ik@voorbeeld.nl', wachtwoord: 'geheim' });
  server.faalPush = true;
  const set = S.sets[0];
  set.reps = 9;
  await bewaar('sets', set);
  const r = await sync();
  assert.equal(r.ok, false);
  assert.match(r.fout, /Server kapot/);
  assert.equal(status().wachtend, 1);
  assert.match(status().fout, /Server kapot/);

  server.faalPush = false;
  const r2 = await sync();
  assert.equal(r2.ok, true);
  assert.equal(status().wachtend, 0);
  assert.equal(status().fout, null);
  assert.equal(server.rijen.get(`sets/${set.id}`).data.reps, 9);
});

test('geen verbinding is geen fout voor de gebruiker, en uitloggen laat data staan', async () => {
  await trainPush(T0);
  await login({ url: URL_, key: KEY, email: 'ik@voorbeeld.nl', wachtwoord: 'geheim' });
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  const set = S.sets[0];
  set.reps = 7;
  await bewaar('sets', set);
  const r = await sync();
  assert.equal(r.ok, false);
  assert.equal(r.fout, 'Geen verbinding met Supabase.');
  assert.equal(status().wachtend, 1);

  await logout();
  assert.equal(status().actief, false);
  assert.equal(afgerondeSessies().length, 1, 'lokale data blijft na uitloggen');
});

test('fout wachtwoord en foute URL geven een duidelijke melding', async () => {
  await assert.rejects(login({ url: URL_, key: KEY, email: 'ik@voorbeeld.nl', wachtwoord: 'fout' }), /Invalid login credentials/);
  assert.equal(status().actief, false);
  assert.throws(() => valideerUrl('http://abc.supabase.co'), /project-URL/);
  assert.throws(() => valideerUrl('https://evil.example.com'), /project-URL/);
  assert.equal(valideerUrl(` ${URL_}// `), URL_);
});

test('koppelcode: heen en terug, ook percent-gecodeerd, en rommel wordt geweigerd', async () => {
  const g = { url: URL_, key: KEY, email: 'ik@voorbeeld.nl', wachtwoord: 'geheim' };
  const code = maakKoppelcode(g);
  assert.ok(isKoppelcode(code));
  assert.deepEqual(leesKoppelcode(code), g);
  assert.deepEqual(leesKoppelcode(encodeURIComponent(code)), g);
  assert.deepEqual(leesKoppelcode(`  ${code}\n`), g);
  assert.throws(() => leesKoppelcode('bb1~alleen~drie~velden'), /niet compleet/);
  assert.throws(() => leesKoppelcode(`${code}~extra`), /niet compleet/);
  assert.throws(() => leesKoppelcode('https://evil.example.com'), /geen BarBenja-koppelcode/);
  assert.throws(() => maakKoppelcode({ ...g, wachtwoord: 'met~tilde' }), /~/);
  assert.throws(() => leesKoppelcode(maakKoppelcode(g).replace(URL_, 'https://evil.example.com')), /project-URL/);
  // Inloggen met een koppelcode werkt zoals gewoon inloggen.
  const r = await login(leesKoppelcode(code));
  assert.equal(r.ok, true);
  assert.equal(status().email, 'ik@voorbeeld.nl');
});

test('geen sleutels of project-URL in de code, en de sync kan niets wissen', () => {
  const bestanden = ['js', 'js/views', 'tests', '.'].flatMap((d) =>
    readdirSync(new URL(`../${d}`, import.meta.url)).filter((f) => /\.(m?js|html|json|webmanifest)$/.test(f)).map((f) => `${d}/${f}`));
  for (const b of bestanden) {
    const t = readFileSync(new URL(`../${b}`, import.meta.url), 'utf8');
    if (b !== 'tests/sync.test.mjs') assert.doesNotMatch(t, /https:\/\/[a-z0-9]{20}\.supabase\.co/, `${b} bevat een echte project-URL`);
    assert.doesNotMatch(t, /eyJ[A-Za-z0-9_-]{30,}/, `${b} bevat een JWT`);
    assert.doesNotMatch(t, /sb_(publishable|secret)_[A-Za-z0-9]{20,}/, `${b} bevat een Supabase-sleutel`);
  }
  const syncCode = readFileSync(new URL('../js/sync.js', import.meta.url), 'utf8');
  assert.doesNotMatch(syncCode, /DELETE/, 'sync.js verwijdert niets');
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  assert.doesNotMatch(sql, /for delete/i, 'geen delete-policy');
  assert.match(sql, /enable row level security/);
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /connect-src 'self' https:\/\/\*\.supabase\.co/);
});
