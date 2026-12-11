/**
 * TEST: Kelengkapan kamus i18n Next.js (`src/lib/i18n.tsx`) — anti-regresi.
 * Memastikan setiap kunci t('...') di React TSX/TS tersedia di DICTIONARY.id & DICTIONARY.en.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AKAR = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const I18N = fs.readFileSync(new URL('../src/lib/i18n.tsx', import.meta.url), 'utf8');

function ekstrakKunciBlok(sectionName) {
  const marker = `${sectionName}: {`;
  const i = I18N.indexOf(marker);
  assert.ok(i >= 0, `blok "${marker}" harus ada di src/lib/i18n.tsx`);
  const j = I18N.indexOf('{', i);
  let depth = 0;
  let k = j;
  while (k < I18N.length) {
    if (I18N[k] === '{') depth++;
    else if (I18N[k] === '}') {
      depth--;
      if (depth === 0) break;
    }
    k++;
  }
  const isi = I18N.slice(j + 1, k);
  return new Set([...isi.matchAll(/'([^']+)'\s*:/g)].map((m) => m[1]));
}

function kunciDipakai() {
  const hasil = new Set();
  const telusuri = (dir) => {
    for (const entri of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entri.isDirectory()) {
        telusuri(path.join(dir, entri.name));
        continue;
      }
      if (!/\.(?:tsx|ts)$/.test(entri.name)) continue;
      if (entri.name === 'i18n.tsx') continue;
      const teks = fs.readFileSync(path.join(dir, entri.name), 'utf8');
      for (const m of teks.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) hasil.add(m[1]);
    }
  };
  telusuri(path.join(AKAR, 'src', 'components'));
  telusuri(path.join(AKAR, 'src', 'app'));
  return hasil;
}

test('i18n: kamus EN dan ID lengkap dan simetris', () => {
  const idKeys = ekstrakKunciBlok('id');
  const enKeys = ekstrakKunciBlok('en');
  assert.ok(idKeys.size > 100, `kamus ID harus berisi >100 kunci (dapat ${idKeys.size})`);
  assert.ok(enKeys.size > 100, `kamus EN harus berisi >100 kunci (dapat ${enKeys.size})`);

  const missingInEn = [...idKeys].filter((k) => !enKeys.has(k));
  const missingInId = [...enKeys].filter((k) => !idKeys.has(k));
  assert.deepEqual(missingInEn, [], `kunci ID tanpa EN: ${missingInEn.join(', ')}`);
  assert.deepEqual(missingInId, [], `kunci EN tanpa ID: ${missingInId.join(', ')}`);
});

test('i18n: SETIAP kunci t(...) di src/components & src/app ADA di kamus EN & ID', () => {
  const idKeys = ekstrakKunciBlok('id');
  const enKeys = ekstrakKunciBlok('en');
  const dipakai = kunciDipakai();
  const hilangEn = [...dipakai].filter((k) => !enKeys.has(k)).sort();
  const hilangId = [...dipakai].filter((k) => !idKeys.has(k)).sort();
  assert.deepEqual(hilangEn, [], `kunci tanpa terjemahan EN: ${hilangEn.join(', ')}`);
  assert.deepEqual(hilangId, [], `kunci tanpa terjemahan ID: ${hilangId.join(', ')}`);
});

test('i18n: kunci dinamis dash.* tersedia lengkap', () => {
  const enKeys = ekstrakKunciBlok('en');
  const dinamis = [...enKeys].filter((k) => k.startsWith('dash.'));
  assert.ok(dinamis.length > 40, `kunci dash.* harus tersedia lengkap (dapat ${dinamis.length})`);
});

test('i18n: helper t() mengembalikan fallback, bukan kunci mentah bila fallback disediakan', () => {
  assert.match(I18N, /DICTIONARY\[lang\]\[key\] \?\? DICTIONARY\.id\[key\] \?\? fallback \?\? key/, 't() harus punya fallback aman');
});
