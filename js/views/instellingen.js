import { S, bewaar, nu, exportData, importData, zetStandaardSchemaTerug } from '../store.js';
import { BANK_BLOK, stapLabel } from '../progressie.js';
import { esc, getal, leesGetal, datumKort, tijdKort, toast, herteken } from '../ui.js';
import { VERSIE } from '../versie.js';
import { status as syncStatus, login as syncLogin, logout as syncLogout, sync as syncNu, isKoppelcode, leesKoppelcode } from '../sync.js';

// Koppelcode die via de link (#koppel=...) binnenkwam; alleen in het geheugen, nooit opgeslagen.
let koppel = null;
export function ontvangKoppel(s) { koppel = s; }

/** Draait de app als geïnstalleerde app (beginscherm) in plaats van in een browsertab? */
export const isBeginscherm = () =>
  navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;

export function html() {
  const i = S.inst;
  return `
  <section class="kop"><h1>Instellingen</h1></section>
  <section class="kaart formulier">
    <h2>Profiel</h2>
    <p class="sub">${syncStatus().actief ? 'Staat op deze telefoon en in je eigen cloud.' : 'Staat alleen op deze telefoon.'}</p>
    <label>1RM bankdrukken (kg)<input data-veld="oneRM" inputmode="decimal" value="${getal(i.oneRM)}"></label>
    <div class="rij2">
      <label>Lichaamsgewicht (kg)<input data-veld="lichaamsgewicht" inputmode="decimal" value="${getal(i.lichaamsgewicht)}"></label>
      <label>Lengte (cm)<input data-veld="lengte" inputmode="numeric" value="${getal(i.lengte)}"></label>
    </div>
  </section>
  <section class="kaart formulier">
    <h2>6-weekse cyclus</h2>
    <label>Huidige week
      <select data-veld="bankStap">
        ${BANK_BLOK.map((b, k) => `<option value="${k}"${k === i.bankStap ? ' selected' : ''}>${esc(stapLabel(b, k))}</option>`).join('')}
      </select>
    </label>
    <label>Lange pauze na (dagen)<input data-veld="pauzeDagen" inputmode="numeric" value="${getal(i.pauzeDagen)}"></label>
    <p class="sub">Langer niet getraind? Dan staan de gewichten één keer 10% lager.</p>
  </section>
  <section class="kaart">
    <h2>Backup</h2>
    <p class="sub">Laatste backup: ${i.laatsteExport ? datumKort(i.laatsteExport) : 'nog nooit'}. Bewaar het bestand in iCloud Drive; terugzetten voegt samen en gooit nooit iets weg.</p>
    <div class="knoprij">
      <button class="knop primair" data-actie="export">Backup maken</button>
      <button class="knop" data-actie="import">Backup terugzetten</button>
    </div>
    <input type="file" id="import-bestand" accept="application/json,.json" hidden>
    <p class="sub" id="opslag-status"></p>
  </section>
  ${syncHtml()}
  <section class="kaart">
    <h2>Schema</h2>
    <p class="sub">Zet Push, Pull en Legs terug zoals in het begin. Je gelogde trainingen blijven staan.</p>
    <button class="knop gevaar-rand" data-actie="reset-schema">Standaardschema terugzetten</button>
  </section>
  <p class="voet">BarBenja ${esc(VERSIE)}</p>`;
}

function syncHtml() {
  const st = syncStatus();
  if (st.actief && !st.verlopen) {
    return `
  <section class="kaart">
    <h2>Cloud-sync</h2>
    <p class="sub">Ingelogd als ${esc(st.email)} bij ${esc(String(st.url).replace('https://', ''))}. Elke set gaat ook naar de cloud en komt terug op elk apparaat.</p>
    <p class="sub" id="sync-status"></p>
    <div class="knoprij">
      <button class="knop primair" data-actie="sync-nu">Nu synchroniseren</button>
      <button class="knop" data-actie="sync-uit">Uitloggen</button>
    </div>
  </section>`;
  }
  return `
  <section class="kaart formulier">
    <h2>Cloud-sync</h2>
    <p class="sub">Koppel je eigen Supabase-project: dan staat elke set ook in de cloud en komt alles terug op een nieuwe telefoon. Opzetten: zie supabase/README.md in de repo.</p>
    ${st.verlopen ? `<p class="sub fout">${esc(st.fout)}</p>` : ''}
    ${koppelHtml()}
    <label>Project-URL<input id="sync-url" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="https://xxxx.supabase.co of koppelcode" value="${esc(st.url ?? '')}"></label>
    <label>Publieke sleutel<input id="sync-key" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="sb_publishable_… of eyJ…" value="${esc(st.key ?? '')}"></label>
    <label>E-mail<input id="sync-email" type="email" autocapitalize="none" autocomplete="username" value="${esc(st.email ?? '')}"></label>
    <label>Wachtwoord<input id="sync-ww" type="password" autocomplete="current-password"></label>
    <div class="knoprij">
      <button class="knop primair" data-actie="sync-login">Inloggen en synchroniseren</button>
      <button class="knop" data-actie="sync-plak">Plak koppelcode</button>
    </div>
  </section>`;
}

function koppelHtml() {
  if (!koppel) return '';
  if (isBeginscherm()) {
    return `<div class="melding"><b>Koppelcode ontvangen.</b> Alles staat erin; één tik en je bent gekoppeld.
      <div class="knoprij"><button class="knop primair" data-actie="koppel-login">Inloggen met koppelcode</button></div></div>`;
  }
  return `<div class="melding"><b>Koppelcode ontvangen.</b> Kopieer hem, zet de app op je beginscherm (Deel → Zet op beginscherm),
      open hem daar en tik bij Cloud-sync op <b>Plak koppelcode</b>. Gebruik je de app liever hier in de browser, log dan hier in.
      <div class="knoprij">
        <button class="knop primair" data-actie="koppel-kopieer">Kopieer koppelcode</button>
        <button class="knop" data-actie="koppel-login">Hier inloggen</button>
      </div></div>`;
}

async function loginMetKoppelcode(code) {
  const r = await syncLogin(leesKoppelcode(code));
  koppel = null;
  toast(r?.ok ? `Gekoppeld en gesynct: ${syncSamenvatting(r)}` : `Gekoppeld. ${r?.fout ?? 'Sync volgt zodra er verbinding is.'}`);
}

/** Zet de sync-stand in een element; wordt ook door app.js aangeroepen als de stand verandert. */
export function toonSyncStatus(el, st) {
  el.classList.remove('fout', 'ok');
  if (!st.actief) { el.textContent = ''; return; }
  const wacht = st.wachtend ? (st.wachtend === 1 ? '1 wijziging wacht.' : `${st.wachtend} wijzigingen wachten.`) : '';
  if (st.bezig) { el.textContent = 'Synchroniseren…'; return; }
  if (st.fout) { el.classList.add('fout'); el.textContent = `${st.fout} ${wacht}`.trim(); return; }
  if (!st.laatsteSync) { el.textContent = `Nog niet gesynct. ${wacht}`.trim(); return; }
  if (!st.wachtend) el.classList.add('ok');
  el.textContent = `Laatste sync ${datumKort(st.laatsteSync)} ${tijdKort(st.laatsteSync)}. ${wacht || 'Alles staat in de cloud.'}`;
}

const syncSamenvatting = (r) => `${r.gepusht} verstuurd, ${r.toegevoegd + r.bijgewerkt} opgehaald`;

export function na(main) {
  const s = main.querySelector('#sync-status');
  if (s) toonSyncStatus(s, syncStatus());
  const el = main.querySelector('#opslag-status');
  navigator.storage?.persisted?.().then((vast) => {
    el.textContent = vast
      ? 'Opslag staat op blijvend.'
      : (isBeginscherm()
        ? 'Je gebruikt de app vanaf je beginscherm, dan ruimt iOS de data niet op.'
        : 'Zet de app op je beginscherm (Deel → Zet op beginscherm): dan ruimt de browser de data niet op.');
  }).catch(() => {});
}

export async function exporteer() {
  const data = JSON.stringify(exportData());
  const naam = `barbenja-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const bestand = new File([data], naam, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [bestand] })) {
      await navigator.share({ files: [bestand], title: 'BarBenja-backup' });
    } else {
      const url = URL.createObjectURL(bestand);
      const a = document.createElement('a');
      a.href = url;
      a.download = naam;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
    throw e;
  }
  await bewaar('instellingen', { ...S.inst, laatsteExport: nu() });
  toast('Backup gemaakt');
  herteken();
}

async function importeer(bestand) {
  let obj;
  try {
    obj = JSON.parse(await bestand.text());
  } catch {
    throw new Error('Dit bestand is geen geldige JSON.');
  }
  if (!confirm('Backup samenvoegen met wat op deze telefoon staat? Nieuwere gegevens blijven altijd bewaard.')) return;
  const t = await importData(obj);
  toast(`Backup samengevoegd: ${t.toegevoegd} toegevoegd, ${t.bijgewerkt} bijgewerkt, ${t.overgeslagen} al actueel`);
  herteken();
}

export const acties = {
  export: async () => { await exporteer(); return false; },
  import: () => { document.getElementById('import-bestand').click(); return false; },
  'sync-login': async () => {
    const v = (id) => document.getElementById(id)?.value ?? '';
    // Koppelcode in het URL-veld geplakt? Dan die gebruiken.
    if (isKoppelcode(v('sync-url'))) { await loginMetKoppelcode(v('sync-url')); return; }
    const r = await syncLogin({ url: v('sync-url'), key: v('sync-key'), email: v('sync-email'), wachtwoord: v('sync-ww') });
    toast(r?.ok ? `Ingelogd en gesynct: ${syncSamenvatting(r)}` : `Ingelogd. ${r?.fout ?? 'Sync volgt zodra er verbinding is.'}`);
  },
  'sync-plak': async () => {
    let t = '';
    try { t = await navigator.clipboard.readText(); } catch { /* geweigerd of niet beschikbaar */ }
    if (!isKoppelcode(t)) throw new Error('Geen koppelcode op het klembord. Je kunt hem ook in het veld Project-URL plakken.');
    await loginMetKoppelcode(t);
  },
  'koppel-kopieer': async () => {
    await navigator.clipboard.writeText(koppel);
    toast('Gekopieerd. Open nu de app op je beginscherm en tik op Plak koppelcode.');
    return false;
  },
  'koppel-login': async () => { await loginMetKoppelcode(koppel); },
  'sync-nu': async () => {
    const r = await syncNu();
    if (!r) { toast('Geen verbinding'); return false; }
    toast(r.ok ? `Gesynct: ${syncSamenvatting(r)}` : r.fout);
    return r.ok && (r.toegevoegd + r.bijgewerkt) > 0;
  },
  'sync-uit': async () => {
    if (!confirm('Uitloggen bij de cloud-sync? Je data blijft op deze telefoon én in de cloud staan.')) return false;
    await syncLogout();
    toast('Uitgelogd');
  },
  'reset-schema': async () => {
    if (!confirm('Standaardschema terugzetten? Eigen aanpassingen aan het schema gaan verloren.')) return false;
    await zetStandaardSchemaTerug();
    toast('Standaardschema teruggezet');
  },
};

const GRENZEN = {
  oneRM: [20, 400],
  lichaamsgewicht: [30, 250],
  lengte: [100, 250],
  pauzeDagen: [3, 60],
};

export async function wijzig(el) {
  if (el.id === 'import-bestand') {
    const f = el.files?.[0];
    el.value = '';
    if (f) await importeer(f);
    return;
  }
  const veld = el.dataset.veld;
  const inst = { ...S.inst };
  if (veld === 'bankStap') {
    const k = Number(el.value);
    if (!Number.isInteger(k) || k < 0 || k >= BANK_BLOK.length) return;
    inst.bankStap = k;
  } else if (GRENZEN[veld]) {
    const n = leesGetal(el.value);
    const [min, max] = GRENZEN[veld];
    if (n === null) {
      if (veld === 'oneRM' || veld === 'pauzeDagen') { el.value = getal(inst[veld]); return; }
      inst[veld] = null;
    } else {
      inst[veld] = Math.min(max, Math.max(min, veld === 'pauzeDagen' ? Math.round(n) : n));
    }
    el.value = getal(inst[veld]);
  } else {
    return;
  }
  await bewaar('instellingen', inst);
  toast('Opgeslagen');
}
