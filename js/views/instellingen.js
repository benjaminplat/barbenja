import { S, bewaar, nu, exportData, importData, zetStandaardSchemaTerug } from '../store.js';
import { BANK_BLOK, stapLabel } from '../progressie.js';
import { esc, getal, leesGetal, datumKort, toast, herteken } from '../ui.js';
import { VERSIE } from '../versie.js';

/** Draait de app als geïnstalleerde app (beginscherm) in plaats van in een browsertab? */
export const isBeginscherm = () =>
  navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;

export function html() {
  const i = S.inst;
  return `
  <section class="kop"><h1>Instellingen</h1></section>
  <section class="kaart formulier">
    <h2>Profiel</h2>
    <p class="sub">Staat alleen op deze telefoon.</p>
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
  <section class="kaart">
    <h2>Schema</h2>
    <p class="sub">Zet Push, Pull en Legs terug zoals in het begin. Je gelogde trainingen blijven staan.</p>
    <button class="knop gevaar-rand" data-actie="reset-schema">Standaardschema terugzetten</button>
  </section>
  <p class="voet">BarBenja ${esc(VERSIE)}</p>`;
}

export function na(main) {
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
