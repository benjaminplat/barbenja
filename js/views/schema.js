import { S, dagenGesorteerd, oefening, bewaar, verwijder, nieuwId, actief } from '../store.js';
import { TYPES } from '../schema.js';
import { esc, getal, leesGetal, herteken, toast } from '../ui.js';

export function html() {
  const dagen = dagenGesorteerd();
  return `
  <section class="kop">
    <h1>Schema</h1>
    <p class="sub">De dagen draaien als wachtrij in deze volgorde. Mis je een training, dan schuift alles op.</p>
  </section>
  ${dagen.map((d, i) => dagHtml(d, i, dagen.length)).join('')}
  <button class="knop" data-actie="dag-nieuw">+ Trainingsdag</button>`;
}

function samenvatting(o) {
  if (o.type === 'tijd') return `${getal(o.minuten ?? 15)} min`;
  if (o.type === 'bankblok') return 'Bankdrukblok, % van je 1RM';
  const r = `${o.sets}×${o.repMin}–${o.repMax}`;
  if (o.type === 'elastiek') return `${r} met elastiek`;
  return o.stap > 0 ? `${r} · stap ${getal(o.stap)} kg` : r;
}

function oefIds(d) {
  return d.oefeningen.filter((id) => oefening(id));
}

function dagHtml(d, i, n) {
  const ids = oefIds(d);
  const dag = esc(d.id);
  return `<section class="kaart">
    <header class="kaart-kop">
      <h2>${esc(d.naam)}</h2>
      <span class="knoppen">
        <button class="icoon" data-actie="dag-schuif" data-dag="${dag}" data-r="-1" ${i === 0 ? 'disabled' : ''} aria-label="Dag eerder">↑</button>
        <button class="icoon" data-actie="dag-schuif" data-dag="${dag}" data-r="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Dag later">↓</button>
        <button class="icoon" data-actie="dag-hernoem" data-dag="${dag}" aria-label="Dag hernoemen">✎</button>
        <button class="icoon gevaar" data-actie="dag-weg" data-dag="${dag}" aria-label="Dag verwijderen">✕</button>
      </span>
    </header>
    <ol class="oeflijst">
      ${ids.map((id, j) => {
        const o = oefening(id);
        const oef = esc(o.id);
        return `<li>
          <div class="oef-info">
            <div class="regel"><span class="naam">${esc(o.naam)}</span>${o.optioneel ? '<span class="tag">optioneel</span>' : ''}</div>
            <small>${esc(samenvatting(o))}</small>
          </div>
          <span class="knoppen">
            <button class="icoon" data-actie="oef-schuif" data-dag="${dag}" data-oef="${oef}" data-r="-1" ${j === 0 ? 'disabled' : ''} aria-label="Eerder">↑</button>
            <button class="icoon" data-actie="oef-schuif" data-dag="${dag}" data-oef="${oef}" data-r="1" ${j === ids.length - 1 ? 'disabled' : ''} aria-label="Later">↓</button>
            <button class="icoon" data-actie="oef-bewerk" data-dag="${dag}" data-oef="${oef}" aria-label="Bewerken">✎</button>
            <button class="icoon gevaar" data-actie="oef-weg" data-dag="${dag}" data-oef="${oef}" aria-label="Uit deze dag halen">✕</button>
          </span>
        </li>`;
      }).join('')}
    </ol>
    <button class="knop klein" data-actie="oef-nieuw" data-dag="${dag}">+ Oefening</button>
  </section>`;
}

const zoekDag = (id) => S.dagen.find((d) => d.id === id);

function verschuif(lijst, i, r) {
  const j = i + r;
  if (i < 0 || j < 0 || j >= lijst.length) return lijst;
  const kopie = [...lijst];
  [kopie[i], kopie[j]] = [kopie[j], kopie[i]];
  return kopie;
}

export const acties = {
  'dag-schuif': async (el) => {
    const dagen = dagenGesorteerd();
    const i = dagen.findIndex((d) => d.id === el.dataset.dag);
    const nieuw = verschuif(dagen, i, Number(el.dataset.r));
    nieuw.forEach((d, k) => { d.volgorde = k; });
    await bewaar('schema_dagen', ...nieuw);
  },

  'dag-hernoem': async (el) => {
    const d = zoekDag(el.dataset.dag);
    const naam = prompt('Naam van de dag', d.naam)?.trim();
    if (!naam) return false;
    d.naam = naam.slice(0, 40);
    await bewaar('schema_dagen', d);
  },

  'dag-weg': async (el) => {
    const d = zoekDag(el.dataset.dag);
    if (!confirm(`Dag "${d.naam}" verwijderen? Je gelogde trainingen blijven bewaard.`)) return false;
    await verwijder('schema_dagen', d);
  },

  'dag-nieuw': async () => {
    const naam = prompt('Naam van de nieuwe dag')?.trim();
    if (!naam) return false;
    const max = Math.max(-1, ...dagenGesorteerd().map((d) => d.volgorde));
    await bewaar('schema_dagen', { id: nieuwId(), naam: naam.slice(0, 40), volgorde: max + 1, oefeningen: [], verwijderd: false });
  },

  'oef-schuif': async (el) => {
    const d = zoekDag(el.dataset.dag);
    const ids = oefIds(d);
    d.oefeningen = verschuif(ids, ids.indexOf(el.dataset.oef), Number(el.dataset.r));
    await bewaar('schema_dagen', d);
  },

  'oef-weg': async (el) => {
    const d = zoekDag(el.dataset.dag);
    const o = oefening(el.dataset.oef);
    if (!confirm(`"${o.naam}" uit ${d.naam} halen? De historie blijft bewaard.`)) return false;
    d.oefeningen = d.oefeningen.filter((id) => id !== o.id);
    await bewaar('schema_dagen', d);
  },

  'oef-bewerk': (el) => { openDialoog(oefening(el.dataset.oef), zoekDag(el.dataset.dag)); return false; },
  'oef-nieuw': (el) => { openDialoog(null, zoekDag(el.dataset.dag)); return false; },
};

function openDialoog(oef, dag) {
  const dlg = document.getElementById('dlg');
  const o = oef ?? { naam: '', type: 'dubbel', sets: 3, repMin: 8, repMax: 12, stap: 2.5, rust: 90, startGewicht: 0, minuten: 15, optioneel: false, notitie: '' };
  const bestaande = oef ? [] : actief(S.oefeningen).filter((x) => !dag.oefeningen.includes(x.id));
  dlg.innerHTML = `<form method="dialog" class="formulier">
    <h2>${oef ? 'Oefening bewerken' : `Oefening toevoegen aan ${esc(dag.naam)}`}</h2>
    ${bestaande.length ? `<label>Bestaande oefening
      <select name="bestaand"><option value="">Nieuwe oefening</option>
      ${bestaande.map((x) => `<option value="${esc(x.id)}">${esc(x.naam)}</option>`).join('')}</select></label>` : ''}
    <label>Naam<input name="naam" value="${esc(o.naam)}" maxlength="60" autocomplete="off"></label>
    <label>Soort<select name="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}"${k === o.type ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="rij3">
      <label data-soort="dubbel elastiek">Sets<input name="sets" inputmode="numeric" value="${getal(o.sets)}"></label>
      <label data-soort="dubbel elastiek">Reps min<input name="repMin" inputmode="numeric" value="${getal(o.repMin)}"></label>
      <label data-soort="dubbel elastiek">Reps max<input name="repMax" inputmode="numeric" value="${getal(o.repMax)}"></label>
    </div>
    <div class="rij3">
      <label data-soort="dubbel bankblok">Stap kg<input name="stap" inputmode="decimal" value="${getal(o.stap)}"></label>
      <label data-soort="dubbel">Start kg<input name="startGewicht" inputmode="decimal" value="${getal(o.startGewicht)}"></label>
      <label data-soort="dubbel bankblok elastiek">Rust s<input name="rust" inputmode="numeric" value="${getal(o.rust)}"></label>
    </div>
    <label data-soort="tijd">Minuten<input name="minuten" inputmode="numeric" value="${getal(o.minuten ?? 15)}"></label>
    <label class="check"><input type="checkbox" name="optioneel"${o.optioneel ? ' checked' : ''}> Optioneel</label>
    <label>Notitie<input name="notitie" value="${esc(o.notitie)}" maxlength="120" autocomplete="off"></label>
    <div class="dlg-knoppen">
      <button class="knop" value="annuleer" formnovalidate>Annuleren</button>
      <button class="knop primair" value="ok">Opslaan</button>
    </div>
  </form>`;
  const form = dlg.querySelector('form');
  const typeKeuze = form.elements.type;
  const toonVelden = () => {
    for (const el of form.querySelectorAll('[data-soort]')) el.hidden = !el.dataset.soort.split(' ').includes(typeKeuze.value);
  };
  typeKeuze.addEventListener('change', toonVelden);
  toonVelden();
  dlg.addEventListener('close', async () => {
    if (dlg.returnValue !== 'ok') return;
    try {
      await slaOp(new FormData(form), oef, dag);
      herteken();
    } catch (e) {
      toast(e.message);
    }
  }, { once: true });
  dlg.returnValue = '';
  dlg.showModal();
}

async function slaOp(f, oef, dag) {
  const bestaand = f.get('bestaand');
  if (bestaand && oefening(bestaand)) {
    dag.oefeningen = [...dag.oefeningen, bestaand];
    await bewaar('schema_dagen', dag);
    return;
  }
  const naam = String(f.get('naam') ?? '').trim();
  if (!naam) throw new Error('Geef de oefening een naam.');
  const num = (k, standaard, min = 0) => {
    const n = leesGetal(f.get(k));
    return n === null ? standaard : Math.max(min, n);
  };
  const type = Object.hasOwn(TYPES, f.get('type')) ? f.get('type') : 'dubbel';
  const rec = oef ?? { id: nieuwId(), verwijderd: false };
  Object.assign(rec, {
    naam: naam.slice(0, 60),
    type,
    sets: Math.round(num('sets', 3, 1)),
    repMin: Math.round(num('repMin', 8, 1)),
    repMax: Math.round(num('repMax', 12, 1)),
    stap: num('stap', 2.5),
    startGewicht: num('startGewicht', 0),
    rust: Math.round(num('rust', 90)),
    minuten: num('minuten', 15, 1),
    optioneel: f.get('optioneel') === 'on',
    notitie: String(f.get('notitie') ?? '').trim().slice(0, 120),
  });
  if (rec.repMax < rec.repMin) rec.repMax = rec.repMin;
  await bewaar('oefeningen', rec);
  if (!oef) {
    dag.oefeningen = [...dag.oefeningen, rec.id];
    await bewaar('schema_dagen', dag);
  }
}
