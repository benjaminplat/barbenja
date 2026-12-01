import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { VERSIE } from '../js/versie.js';

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('versie in sw.js en js/versie.js is gelijk', () => {
  assert.match(sw, new RegExp(`const VERSIE = '${VERSIE.replace(/\./g, '\\.')}';`));
});

test('alle bestanden uit de service-worker-cache bestaan', () => {
  const lijst = [...sw.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean);
  for (const pad of lijst) assert.ok(existsSync(new URL(`../${pad}`, import.meta.url)), `ontbreekt: ${pad}`);
});

test('elke js-module staat in de service-worker-cache', async () => {
  const { readdirSync } = await import('node:fs');
  const modules = ['js', 'js/views'].flatMap((d) =>
    readdirSync(new URL(`../${d}`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`));
  for (const m of modules) assert.ok(sw.includes(`'./${m}'`), `niet gecachet: ${m}`);
});
