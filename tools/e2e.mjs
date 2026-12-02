// Rookttest via Chrome DevTools Protocol: doorloopt de app en maakt screenshots.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const UIT = process.argv[2];
const URL0 = 'http://127.0.0.1:8765/';
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
mkdirSync(join(UIT, 'shots'), { recursive: true });

const proc = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${join(UIT, 'profiel')}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=402,874', 'about:blank',
], { stdio: 'ignore' });

const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 40; i++) {
  try { targets = await (await fetch('http://127.0.0.1:9333/json')).json(); break; } catch { await wacht(250); }
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const fouten = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') fouten.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) fouten.push(`console.${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') fouten.push(`log: ${m.params.entry.text} ${m.params.entry.url ?? ''}`);
});
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (expr) => {
  const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(`${expr}\n${JSON.stringify(r.result.exceptionDetails)}`);
  return r.result?.result?.value;
};
const shot = async (naam) => {
  await wacht(350);
  const r = await cdp('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(UIT, 'shots', `${naam}.png`), Buffer.from(r.result.data, 'base64'));
};
const klik = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('niet gevonden: ' + ${JSON.stringify(sel)}); e.click(); return true; })()`);
const zet = (sel, v) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const ga = async (hash) => { await js(`location.hash = '${hash}'`); await wacht(300); };

await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 3, mobile: true });
await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await cdp('Page.navigate', { url: URL0 });
await wacht(1500);
await js('window.confirm = () => true; true');
await shot('01-vandaag');
const hint = await js(`!!document.querySelector('[data-actie="hint-weg"]')`);
if (hint) { await klik('[data-actie="hint-weg"]'); await shot('01a-hint-weg'); }
await klik('[data-actie="bekijk-week"][data-week="1"]'); await shot('01b-week2');
await klik('[data-actie="bekijk-week"][data-week="5"]'); await shot('01c-week6');
await klik('[data-actie="bekijk-week"][data-week="0"]');

// Push starten en loggen
await klik('[data-actie="start"]'); await wacht(300);
await shot('02-push-gestart');
await klik('[data-actie="stap"][data-veld="reps"][data-d="1"]');
const bankSets = await js(`[...document.querySelectorAll('.oef')][0].querySelectorAll('[data-actie="vink"]').length`);
for (let i = 0; i < bankSets; i++) await js(`[...document.querySelectorAll('.oef')][0].querySelectorAll('[data-actie="vink"]')[${i}].click()`), await wacht(150);
for (let i = 0; i < 3; i++) {
  await js(`(() => { const k = [...document.querySelectorAll('.oef')][1]; const inp = k.querySelectorAll('input[data-veld="gewicht"]')[${i}]; inp.value = '20'; inp.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await wacht(100);
  await js(`(() => { const k = [...document.querySelectorAll('.oef')][1]; const inp = k.querySelectorAll('input[data-veld="reps"]')[${i}]; inp.value = '12'; inp.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await wacht(100);
  await js(`[...document.querySelectorAll('.oef')][1].querySelectorAll('[data-actie="vink"]')[${i}].click()`); await wacht(150);
}
await shot('03-push-gelogd-timer');
const timerZichtbaar = await js(`!document.getElementById('timer').hidden`);
await klik('[data-actie="afronden"]'); await wacht(400);
await shot('04-na-afronden');
const volgende = await js(`document.querySelector('.kop h1')?.textContent`);

// Pull en nog een Push, zodat er een lijn in de grafiek komt
await klik('[data-actie="start"]'); await wacht(300);
await js(`document.querySelectorAll('.oef')[0].querySelectorAll('[data-actie="vink"]').forEach((b) => b.click())`); await wacht(300);
await shot('05-pull-elastiek');
await klik('[data-actie="afronden"]'); await wacht(400);
await klik('[data-actie="kies-dag"][data-dag="dag-push"]'); await wacht(300);
await shot('06-push-preview-progressie');
await klik('[data-actie="start"]'); await wacht(300);
await js(`document.querySelectorAll('.oef')[0].querySelectorAll('[data-actie="vink"]').forEach((b) => b.click())`); await wacht(200);
await klik('[data-actie="afronden"]'); await wacht(400);

await ga('#voortgang');
await shot('07-voortgang');
await ga('#schema');
await shot('08-schema');
await klik('[data-actie="oef-bewerk"]'); await wacht(300);
await shot('09-oefening-bewerken');
await js(`document.getElementById('dlg').close('annuleer')`);
await ga('#instellingen');
await shot('10-instellingen');
await js(`document.getElementById('sync-url').closest('.kaart').scrollIntoView()`);
await shot('10a-sync-uitgelogd');

// Service worker + offline
await cdp('Page.reload'); await wacht(1500);
const sw = await js(`(async () => ({ controller: !!navigator.serviceWorker.controller, caches: await caches.keys() }))()`);
await cdp('Network.enable');
await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await cdp('Page.reload'); await wacht(1500);
const offlineTitel = await js(`document.querySelector('.kop h1')?.textContent ?? document.body.innerText.slice(0, 80)`);
await shot('11-offline');

// Ingelogde sync-stand (nep-sessie; offline, dus er wordt niets aangeroepen)
await js(`localStorage.setItem('barbenja.sync', JSON.stringify({ url: 'https://xxxx.supabase.co', key: 'k', email: 'ik@voorbeeld.nl', user_id: 'u', access_token: 'a', refresh_token: 'r', expires_at: ${Math.floor(Date.now() / 1000) + 3600}, volledigGepusht: true, vuil: ['sets/x'], laatstePull: '', laatsteSync: new Date(Date.now() - 3600e3).toISOString(), fout: null }))`);
await cdp('Page.reload'); await wacht(1200);
await js(`document.getElementById('sync-status').closest('.kaart').scrollIntoView()`);
await shot('12-sync-ingelogd');
const syncTekst = await js(`document.getElementById('sync-status').textContent`);
await ga('#vandaag');
const backupMelding = await js(`!!document.querySelector('.melding.backup')`);
await js(`localStorage.removeItem('barbenja.sync')`);

// Koppelcode via de link: melding bij Cloud-sync, hash uit de adresbalk
await js(`location.href = location.pathname + '#koppel=bb1~https://xxxx.supabase.co~sleutel~ik@voorbeeld.nl~geheim'`);
await cdp('Page.reload'); await wacht(1200);
const koppel = {
  hash: await js(`location.hash`),
  melding: await js(`document.querySelector('[data-actie="koppel-kopieer"]')?.textContent ?? null`),
  plakKnop: await js(`!!document.querySelector('[data-actie="sync-plak"]')`),
};
await js(`document.querySelector('[data-actie="koppel-kopieer"]').closest('.kaart').scrollIntoView()`);
await shot('13-koppelcode');

console.log(JSON.stringify({ volgende, timerZichtbaar, sw, offlineTitel, syncTekst, backupMelding, koppel, fouten }, null, 2));
ws.close();
proc.kill();
process.exit(0);
