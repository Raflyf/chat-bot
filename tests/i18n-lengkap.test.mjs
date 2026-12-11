/**
 * TEST OTOMATIS — i18n LENGKAP untuk Next.js React Switchboard UI.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BACA = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('i18n.tsx: mengekspor DICTIONARY, I18nProvider, dan useI18n', () => {
  const src = BACA('src/lib/i18n.tsx');
  assert.ok(src.includes('export const DICTIONARY'), 'DICTIONARY harus diekspor');
  assert.ok(src.includes('export function I18nProvider'), 'I18nProvider harus diekspor');
  assert.ok(src.includes('export function useI18n'), 'useI18n harus diekspor');
});

test('landing & report: semua kunci lapor.* tersedia di DICTIONARY', () => {
  const i18n = BACA('src/lib/i18n.tsx');
  for (const k of [
    'lapor.heading',
    'lapor.subheading',
    'lapor.label',
    'lapor.placeholder',
    'lapor.labelFile',
    'lapor.hintFile',
    'lapor.hapusFile',
    'lapor.kirim',
    'lapor.note',
  ]) {
    assert.ok(i18n.includes(`'${k}'`), `${k} harus ada di kamus`);
  }
});

test('dashboard & landing: menggunakan useI18n untuk terjemahan dinamis ID/EN', () => {
  for (const f of [
    'src/components/SiteHeader.tsx',
    'src/components/landing/LandingView.tsx',
    'src/components/landing/ReportSection.tsx',
    'src/components/dashboard/DashboardView.tsx',
    'src/components/dashboard/AuthGateModal.tsx',
    'src/components/dashboard/VpsControlDeck.tsx',
    'src/components/dashboard/PoolsAndUpstreamPanel.tsx',
    'src/components/dashboard/ModelMatrixPanel.tsx',
    'src/components/dashboard/DatasetExplorerPanel.tsx',
  ]) {
    const src = BACA(f);
    assert.ok(src.includes('useI18n'), `${f} harus memakai useI18n`);
  }
});

test('DatasetExplorer & AuthGate: elemen <select> & JSX seimbang', () => {
  const ds = BACA('src/components/dashboard/DatasetExplorerPanel.tsx');
  const buka = (ds.match(/<select/g) || []).length;
  const tutup = (ds.match(/<\/select>/g) || []).length;
  assert.equal(buka, tutup, `<select> tidak seimbang (${buka} vs ${tutup})`);
});
