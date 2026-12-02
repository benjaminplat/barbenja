import { laad, lopendeSessie, zetNaBewaar } from './store.js';
import * as sync from './sync.js';
import { esc, toast, zetRender, pasTimerAan, stopTimer } from './ui.js';
import * as vandaag from './views/vandaag.js';
import * as schema from './views/schema.js';
import * as voortgang from './views/voortgang.js';
import * as instellingen from './views/instellingen.js';

const VIEWS = { vandaag, schema, voortgang, instellingen };
const main = document.getElementById('main');

const huidige = () => {
  const h = location.hash.slice(1);
  return Object.hasOwn(VIEWS, h) ? h : 'vandaag';
};

function render() {
  const naam = huidige();
  const v = VIEWS[naam];
  main.innerHTML = v.html();
  v.na?.(main);
  for (const a of document.querySelectorAll('.nav a')) {
    a.classList.toggle('actief', a.dataset.view === naam);
    if (a.dataset.view === naam) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.querySelector('.nav a[data-view="vandaag"]').classList.toggle('bezig', !!lopendeSessie());
}

function fout(e) {
  console.error(e);
  toast(e?.message ?? 'Er ging iets mis');
}

main.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-actie]');
  if (!el || !main.contains(el)) return;
  const f = VIEWS[huidige()].acties?.[el.dataset.actie];
  if (!f) return;
  e.preventDefault();
  try {
    if ((await f(el, e)) !== false) render();
  } catch (err) {
    fout(err);
  }
});

main.addEventListener('change', async (e) => {
  const v = VIEWS[huidige()];
  if (!v.wijzig) return;
  try {
    if ((await v.wijzig(e.target, e)) === true) render();
  } catch (err) {
    fout(err);
  }
});

document.getElementById('timer').addEventListener('click', (e) => {
  const k = e.target.closest('[data-timer]')?.dataset.timer;
  if (k === 'stop') stopTimer();
  else if (k) pasTimerAan(Number(k));
});

// Ververs de weergave als de app terugkomt uit de achtergrond (datum, pauzes).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]') && !main.contains(document.activeElement)) render();
});

function registreerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let wilVerversen = false;
  const balk = document.getElementById('update');
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const toon = () => { balk.hidden = false; };
    if (reg.waiting && navigator.serviceWorker.controller) toon();
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toon();
      });
    });
    document.getElementById('update-knop').addEventListener('click', () => {
      wilVerversen = true;
      if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
      else location.reload();
    });
    // iOS haalt bij heropenen zelf geen nieuwe versie op; daarom bij elke terugkeer checken.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('Service worker niet geregistreerd', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (wilVerversen) location.reload();
  });
}

// Cloud-sync: na elke schrijfactie inplannen, bij terugkeer en bij weer online meteen draaien, en na
// een sync die iets ophaalde de weergave verversen (niet midden in een invoer of dialoog).
function koppelSync() {
  zetNaBewaar((store, recs) => sync.markeer(store, recs));
  const rustig = () => !document.querySelector('dialog[open]') && !main.contains(document.activeElement);
  sync.bijStatus((st) => {
    const el = document.getElementById('sync-status');
    if (el) instellingen.toonSyncStatus(el, st);
  });
  const draai = () => sync.sync().then((r) => { if (r?.ok && (r.toegevoegd || r.bijgewerkt) && rustig()) render(); });
  window.addEventListener('online', draai);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') draai(); });
  draai();
}

async function start() {
  // Niet in een frame van een andere site draaien (GitHub Pages kan geen frame-ancestors-header zetten).
  if (window.top !== window.self) {
    main.textContent = 'Open BarBenja direct, niet in een frame.';
    return;
  }
  try {
    await laad();
  } catch (e) {
    main.innerHTML = `<section class="leeg"><p>De opslag op deze telefoon kon niet geopend worden.</p><p class="sub">${esc(e?.message)}</p></section>`;
    return;
  }
  navigator.storage?.persist?.().catch(() => {});
  // Geopend via een koppelcode-link (QR)? Code aan Instellingen geven en uit de adresbalk halen.
  const koppel = location.hash.match(/^#koppel=(.+)$/);
  if (koppel) {
    instellingen.ontvangKoppel(koppel[1]);
    history.replaceState(null, '', `${location.pathname}#instellingen`);
  }
  zetRender(render);
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  render();
  registreerServiceWorker();
  koppelSync();
}

start();
