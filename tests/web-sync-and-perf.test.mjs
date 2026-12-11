/**
 * TEST: Sinkronisasi web & optimasi performa UI/scroll (Next.js App Router + Rust WASM).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (rel) => fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('stats handler: allTimeAssistantMsgs mengambil created_at & inisialisasi dreamprompting', () => {
  const src = read('src/api-handlers/stats.ts');
  assert.match(src, /\.select\('via, created_at'\)/, 'allTimeAssistantMsgs harus memilih via dan created_at');
  assert.match(src, /providerTokenStats[\s\S]{0,160}dreamprompting:/, 'dreamprompting harus diinisialisasi di providerTokenStats');
  assert.match(src, /wa_baileys_/, 'waMonthlyMsgs harus mengecualikan wa_baileys_ dari kuota sesi Meta Cloud');
});

test('dataset handler & DatasetExplorerPanel: mendukung prefix wa_baileys_ dan pemisahan Grup vs Privat', () => {
  const api = read('src/api-handlers/dataset.ts');
  const dsPanel = read('src/components/dashboard/DatasetExplorerPanel.tsx');
  assert.match(api, /wa_baileys_\|wa_\|tg_/, 'dataset searchDigits harus menstrip wa_baileys_');
  assert.match(api, /wa_baileys_\|wa_/, 'dataset matchChat harus menstrip wa_baileys_');
  assert.match(api, /wa_baileys_group_/, 'dataset harus mendukung prefix wa_baileys_group_');
  assert.match(api, /isGroupChatKey/, 'dataset harus menandai isGroup lewat isGroupChatKey');
  assert.match(api, /scope === 'group'/, 'dataset harus mendukung filter scope=group/private');
  assert.match(dsPanel, /pair\.isGroup/, 'DatasetExplorerPanel harus menampilkan badge Grup/Privat');
  assert.match(dsPanel, /setScope\(/, 'DatasetExplorerPanel harus mendukung filter ruang grup/privat');
  assert.match(dsPanel, /filterAndScoreDatasetWasm/, 'DatasetExplorerPanel harus memakai Rust WASM engine');
});

test('DashboardView & VpsControlDeck: auto-refresh & auto-ping pause saat document.hidden', () => {
  const dash = read('src/components/dashboard/DashboardView.tsx');
  const deck = read('src/components/dashboard/VpsControlDeck.tsx');
  assert.match(dash, /document\.hidden/, 'auto-refresh dashboard harus pause saat tab tersembunyi');
  assert.match(deck, /document\.hidden/, 'auto-ping VPS harus pause saat tab tersembunyi');
});

test('privacy page: komponen React murni bebas inline script', () => {
  const priv = read('src/app/privacy/page.tsx');
  assert.ok(!/<script/i.test(priv), 'privacy/page.tsx tidak boleh punya raw tag <script>');
});

test('performa scroll & animasi: Lenis lerp 0.13, overflow-x: clip, & token warna switchboard lengkap', () => {
  const css = read('src/app/globals.css');
  const landing = read('src/components/landing/LandingView.tsx');

  for (const p of ['opencode', 'cloudflare', 'groq', 'dreamprompting', 'openrouter', 'gemini', 'localai']) {
    assert.ok(css.includes(`--p-${p}:`), `globals.css harus mendefinisikan token warna --p-${p}`);
  }
  assert.match(css, /overflow-x:\s*clip/, 'globals.css body harus memakai overflow-x: clip');
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)/, 'globals.css harus menghormati prefers-reduced-motion');
  assert.match(landing, /lerp:\s*0\.13/, 'LandingView Lenis harus memakai lerp 0.13');
  assert.match(landing, /wheelMultiplier:\s*1\.15/, 'LandingView Lenis harus memakai wheelMultiplier 1.15');
  assert.match(landing, /deltaMode\s*===\s*1/, 'LandingView harus menangani deltaMode === 1');
  assert.ok(!/lenis\.on\s*\(/.test(landing), 'LandingView tidak boleh memasang lenis.on scroll loop');
});
