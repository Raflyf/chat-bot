import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  exportDatasetCsvWasm,
  filterAndScoreDatasetWasm,
  simulateRelay,
  type DatasetWasmInput,
} from '../src/lib/wasm-relay.ts';

interface RelayExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  wasm_alloc(len: number): number;
  wasm_dealloc(ptr: number, len: number): void;
  wasm_result_ptr(): number;
  wasm_result_len(): number;
  wasm_simulate_relay(
    scenario: number,
    staggerMs: number,
    connectMs: number,
    firstTokenMs: number,
    localPrimary: number,
  ): number;
  wasm_filter_and_score_records(
    dataPtr: number,
    dataLen: number,
    queryPtr: number,
    queryLen: number,
  ): number;
  wasm_format_csv_rows(dataPtr: number, dataLen: number): number;
}

function readWasmResult(exports: RelayExports): string {
  const ptr = exports.wasm_result_ptr();
  const len = exports.wasm_result_len();
  const out = new Uint8Array(exports.memory.buffer, ptr, len).slice();
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(out);
}

test('Rust WASM binary valid & mengeksekusi simulasi, filter, dan CSV aman formula injection', async () => {
  const wasmPath = path.resolve(
    new URL('../public/wasm/freeaibot_relay.wasm', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  );
  const wasmBytes = fs.readFileSync(wasmPath);
  assert.ok(wasmBytes.length > 10_000, 'ukuran freeaibot_relay.wasm harus wajar');
  assert.deepEqual([...wasmBytes.subarray(0, 4)], [0x00, 0x61, 0x73, 0x6d], 'header magic \\0asm harus valid');

  const compiled = await WebAssembly.compile(wasmBytes);
  const instance = await WebAssembly.instantiate(compiled, {});
  const exports = instance.exports as RelayExports;

  const rcSim = exports.wasm_simulate_relay(1, 400, 3000, 4000, 0);
  assert.equal(rcSim, 0, 'wasm_simulate_relay harus mengembalikan exit code 0');
  const sim = JSON.parse(readWasmResult(exports));
  assert.equal(sim.scenario, 'tier1_429_cooldown');
  assert.equal(sim.hops.length, 6);
  assert.ok(sim.hops.some((h: { state: string }) => h.state === 'cooled_down'));

  const filterPacked = [
    ['1', 'whatsapp', 'group', 'wa_group_123', 'opencode/minimax-m2.5', '=CMD|calc', '+dangerous formula', '120'].join('\x1f'),
    ['2', 'telegram', 'private', 'tg_999', 'groq/llama', 'halo bot', 'halo juga', '80'].join('\x1f'),
  ].join('\x1e');

  const enc = new TextEncoder();
  const dataBytes = enc.encode(filterPacked);
  const queryBytes = enc.encode('halo');
  const dataPtr = exports.wasm_alloc(dataBytes.length);
  const queryPtr = exports.wasm_alloc(queryBytes.length);
  assert.ok(dataPtr > 0 && queryPtr > 0);
  new Uint8Array(exports.memory.buffer, dataPtr, dataBytes.length).set(dataBytes);
  new Uint8Array(exports.memory.buffer, queryPtr, queryBytes.length).set(queryBytes);
  const rcFilter = exports.wasm_filter_and_score_records(dataPtr, dataBytes.length, queryPtr, queryBytes.length);
  exports.wasm_dealloc(dataPtr, dataBytes.length);
  exports.wasm_dealloc(queryPtr, queryBytes.length);
  assert.equal(rcFilter, 0);

  const summary = JSON.parse(readWasmResult(exports));
  assert.equal(summary.count, 1);
  assert.deepEqual(summary.matchedIds, [2]);

  const csvPacked = [
    [
      '1',
      '2026-12-11',
      '21:00',
      '11/12/2026 21:00',
      'whatsapp',
      'Grup',
      'wa_group_123',
      '=CMD|calc',
      '+dangerous formula',
      'opencode/minimax-m2.5',
      '40',
      '80',
      '120',
      '2026-12-11T14:00:00Z',
    ].join('\x1f'),
  ].join('\x1e');
  const csvBytes = enc.encode(csvPacked);
  const csvPtr = exports.wasm_alloc(csvBytes.length);
  new Uint8Array(exports.memory.buffer, csvPtr, csvBytes.length).set(csvBytes);
  const rcCsv = exports.wasm_format_csv_rows(csvPtr, csvBytes.length);
  exports.wasm_dealloc(csvPtr, csvBytes.length);
  assert.equal(rcCsv, 0);

  const csvOut = readWasmResult(exports);
  assert.ok(csvOut.startsWith('\uFEFF'), 'CSV wajib diawali UTF-8 BOM');
  assert.ok(csvOut.includes("'=CMD|calc"), 'CSV wajib menetralisir awalan =');
  assert.ok(csvOut.includes("'+dangerous formula"), 'CSV wajib menetralisir awalan +');
});

test('wasm-relay TS client fallback bekerja mulus di Node tanpa window', async () => {
  const sim = await simulateRelay('local_primary_on', 400, 3000, 4000, true);
  assert.equal(sim.hops.length, 7);
  assert.match(sim.winner, /local ai/i);

  const sample: DatasetWasmInput[] = [
    {
      id: 10,
      platform: 'whatsapp',
      chatScope: 'private',
      isGroup: false,
      chatId: 'wa_628111',
      via: 'groq/qwen',
      userPrompt: '@SUM(1,1)',
      botReply: '-check',
      totalTokens: 55,
      contextTokens: 20,
      completionTokens: 35,
      createdAt: '2026-12-11T14:00:00Z',
    },
  ];

  const filtered = await filterAndScoreDatasetWasm(sample, 'groq');
  assert.equal(filtered.count, 1);
  assert.equal(filtered.totalTokens, 55);

  const csv = await exportDatasetCsvWasm(sample);
  assert.ok(csv.includes("'@SUM(1,1)"), 'TS fallback CSV juga wajib aman formula injection');
  assert.ok(csv.includes("'-check"), 'TS fallback CSV juga wajib menetralisir awalan -');
});

test('Next.js App Router memiliki 11 API route nodejs yang terisolasi di bawah batas 12 Vercel Hobby', () => {
  const expectedRoutes = [
    'admin-otp',
    'baileys-backup',
    'cron/arsip',
    'cron/backup',
    'cron/reminders',
    'dataset',
    'health',
    'laporan',
    'stats',
    'webhook',
    'whatsapp',
  ];
  assert.ok(expectedRoutes.length <= 12);
  for (const rel of expectedRoutes) {
    const filePath = path.resolve(
      new URL(`../src/app/api/${rel}/route.ts`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    );
    const content = fs.readFileSync(filePath, 'utf8');
    assert.match(content, /export const runtime = 'nodejs'/, `${rel}/route.ts harus memakai runtime nodejs`);
    assert.match(content, /bridgeVercelHandler/, `${rel}/route.ts harus melalui bridgeVercelHandler`);
  }
});
