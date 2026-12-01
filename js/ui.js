// Kleine UI-hulpjes: escapen, getallen, toast, rusttimer. Raakt de DOM alleen binnen functies.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const getal = (n) => {
  if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '';
  return String(Math.round(Number(n) * 100) / 100).replace('.', ',');
};
export const kg = (n) => `${getal(n)} kg`;
export const leesGetal = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export const datumKort = (iso) =>
  new Date(iso).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
export const tijdKort = (iso) => new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });

export function sindsTekst(dagen) {
  if (dagen === null) return '';
  if (dagen <= 0) return 'vandaag';
  if (dagen === 1) return 'gisteren';
  return `${dagen} dagen geleden`;
}

// ---- opnieuw tekenen (gezet door app.js) ----
let renderFn = null;
export const zetRender = (f) => { renderFn = f; };
export const herteken = () => renderFn?.();

// ---- toast ----
let toastTimer;
export function toast(tekst) {
  const el = document.getElementById('toast');
  el.textContent = tekst;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

// ---- rusttimer ----
let eind = 0;
let interval = null;
let audio = null;

function ontgrendelAudio() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch { audio = null; }
}

function piep() {
  if (!audio) return;
  const t = audio.currentTime;
  for (const start of [0, 0.25]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, t + start);
    gain.gain.exponentialRampToValueAtTime(0.001, t + start + 0.18);
    osc.connect(gain).connect(audio.destination);
    osc.start(t + start);
    osc.stop(t + start + 0.2);
  }
}

function tik() {
  const el = document.getElementById('timer');
  const tijd = document.getElementById('timer-tijd');
  const rest = Math.ceil((eind - Date.now()) / 1000);
  if (rest <= 0) {
    clearInterval(interval);
    interval = null;
    tijd.textContent = 'Rust voorbij';
    el.classList.add('klaar');
    piep();
    navigator.vibrate?.([200, 100, 200]);
    setTimeout(() => { if (!interval) el.hidden = true; }, 4000);
    return;
  }
  const m = Math.floor(rest / 60);
  const s = String(rest % 60).padStart(2, '0');
  tijd.textContent = `Rust ${m}:${s}`;
}

export function startTimer(seconden) {
  if (!seconden) return;
  ontgrendelAudio();
  eind = Date.now() + seconden * 1000;
  const el = document.getElementById('timer');
  el.hidden = false;
  el.classList.remove('klaar');
  clearInterval(interval);
  interval = setInterval(tik, 250);
  tik();
}

export function pasTimerAan(seconden) {
  if (!interval) return;
  eind += seconden * 1000;
  tik();
}

export function stopTimer() {
  clearInterval(interval);
  interval = null;
  const el = document.getElementById('timer');
  if (el) el.hidden = true;
}
