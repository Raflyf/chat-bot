export type RelayScenarioId =
  | 'text_normal'
  | 'tier1_429_cooldown'
  | 'vision_image'
  | 'pdf_document'
  | 'voice_note_whisper'
  | 'local_primary_on';

export interface RelayHop {
  tier: number;
  provider: string;
  model: string;
  capability: string;
  state: 'winner' | 'raced_lost' | 'cooled_down' | 'standby' | 'bypassed';
  startMs: number;
  endMs: number;
  note: string;
}

export interface RelaySimulationResult {
  scenario: string;
  mode: string;
  raceActive: boolean;
  staggerMs: number;
  connectBudgetMs: number;
  firstTokenBudgetMs: number;
  winner: string;
  simulatedLatencyMs: number;
  hops: RelayHop[];
  engine: 'rust-wasm' | 'ts-fallback';
  computeMicros: number;
}

export interface DatasetWasmInput {
  id: number;
  platform: string;
  chatScope?: 'group' | 'private';
  isGroup?: boolean;
  chatId: string;
  via: string;
  userPrompt: string;
  botReply: string;
  totalTokens: number;
  dateStr?: string;
  timeStr?: string;
  fullLocalStr?: string;
  contextTokens: number;
  completionTokens: number;
  createdAt: string;
}

export interface DatasetFilterSummary {
  count: number;
  totalTokens: number;
  avgTokens: number;
  waCount: number;
  tgCount: number;
  groupCount: number;
  matchedIds: number[];
  engine: 'rust-wasm' | 'ts-fallback';
  computeMicros: number;
}

interface RelayWasmExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  wasm_alloc: (len: number) => number;
  wasm_dealloc: (ptr: number, len: number) => void;
  wasm_result_ptr: () => number;
  wasm_result_len: () => number;
  wasm_simulate_relay: (
    scenario: number,
    staggerMs: number,
    connectMs: number,
    firstTokenMs: number,
    localPrimary: number,
  ) => number;
  wasm_filter_and_score_records: (
    dataPtr: number,
    dataLen: number,
    queryPtr: number,
    queryLen: number,
  ) => number;
  wasm_format_csv_rows: (dataPtr: number, dataLen: number) => number;
}

const SCENARIO_CODE: Record<RelayScenarioId, number> = {
  text_normal: 0,
  tier1_429_cooldown: 1,
  vision_image: 2,
  pdf_document: 3,
  voice_note_whisper: 4,
  local_primary_on: 5,
};

let wasmPromise: Promise<RelayWasmExports | null> | null = null;
const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const textDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { ignoreBOM: true }) : null;

async function loadRelayWasm(): Promise<RelayWasmExports | null> {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') {
    return null;
  }
  if (!wasmPromise) {
    wasmPromise = (async () => {
      try {
        const res = await fetch('/wasm/freeaibot_relay.wasm', { cache: 'force-cache' });
        if (!res.ok) return null;
        let instance: WebAssembly.Instance;
        if (typeof WebAssembly.instantiateStreaming === 'function') {
          try {
            const out = await WebAssembly.instantiateStreaming(res, {});
            instance = out.instance;
          } catch {
            const bytes = await (await fetch('/wasm/freeaibot_relay.wasm')).arrayBuffer();
            const out = await WebAssembly.instantiate(bytes, {});
            instance = out.instance;
          }
        } else {
          const bytes = await res.arrayBuffer();
          const out = await WebAssembly.instantiate(bytes, {});
          instance = out.instance;
        }
        return instance.exports as RelayWasmExports;
      } catch {
        return null;
      }
    })();
  }
  return wasmPromise;
}

function readResultString(exportsObj: RelayWasmExports): string {
  const ptr = exportsObj.wasm_result_ptr();
  const len = exportsObj.wasm_result_len();
  if (!len || !textDecoder) return '';
  const view = new Uint8Array(exportsObj.memory.buffer, ptr, len);
  return textDecoder.decode(view);
}

function cleanSep(value: unknown): string {
  return String(value ?? '').replace(/[\x1e\x1f]/g, ' ');
}

function fallbackSimulation(
  scenario: RelayScenarioId,
  staggerMs: number,
  connectMs: number,
  firstTokenMs: number,
  localPrimary: boolean,
): Omit<RelaySimulationResult, 'engine' | 'computeMicros'> {
  const baseNodes = [
    { tier: 1, provider: 'OpenCode', model: 'deepseek-v4.1-flash-free', capability: 'Text · Vision' },
    { tier: 2, provider: 'Cloudflare', model: '@cf/qwen/qwen3.8-27b', capability: 'Text · Vision · Whisper' },
    { tier: 3, provider: 'Groq', model: 'qwen/qwen3.8-27b', capability: 'Text · Vision · Whisper' },
    { tier: 4, provider: 'DreamPrompting', model: 'groq/qwen/qwen3.8-27b', capability: 'Text' },
    { tier: 5, provider: 'OpenRouter', model: 'nvidia/nemotron-3.5-super-vl:free', capability: 'Text · Vision · PDF Parser' },
    { tier: 6, provider: 'Gemini', model: 'gemini-2.5-flash', capability: 'Text · Vision · Audio/PDF/Video' },
  ];
  const shift = localPrimary || scenario === 'local_primary_on' ? 1 : 0;
  const hops: RelayHop[] = [];
  if (shift === 1) {
    hops.push({
      tier: 1,
      provider: 'Local AI VPS',
      model: 'ternary-bonsai-2-9b',
      capability: 'Text (16K ctx)',
      state: scenario === 'local_primary_on' ? 'winner' : 'bypassed',
      startMs: 0,
      endMs: scenario === 'local_primary_on' ? 420 : connectMs,
      note: scenario === 'local_primary_on' ? 'Ternary-Bonsai-2 menjawab sebagai Tier 1' : 'VPS AI cadangan',
    });
  }
  for (let i = 0; i < baseNodes.length; i++) {
    const n = baseNodes[i];
    let state: RelayHop['state'] = 'standby';
    let startMs = 0;
    let endMs = 0;
    let note = 'Siaga';
    if (scenario === 'text_normal' && i === 0) {
      state = 'raced_lost';
      endMs = 690;
      note = 'Balapan utama; lebih lambat dari cadangan';
    } else if (scenario === 'text_normal' && i === 1) {
      state = 'winner';
      startMs = staggerMs;
      endMs = staggerMs + 340;
      note = 'Respon pertama lolos validasi SSE';
    } else if (scenario === 'tier1_429_cooldown' && i === 0) {
      state = 'cooled_down';
      endMs = 140;
      note = 'HTTP 429 -> provider_cooldown';
    } else if (scenario === 'tier1_429_cooldown' && i === 2) {
      state = 'winner';
      startMs = 140 + staggerMs;
      endMs = 140 + staggerMs + 280;
      note = 'Groq menjawab cepat';
    } else if (scenario === 'vision_image' && i === 2) {
      state = 'winner';
      endMs = 760;
      note = 'Prioritas Vision';
    } else if (scenario === 'pdf_document' && i === 5) {
      state = 'winner';
      endMs = 1180;
      note = 'Gemini PDF native';
    } else if (scenario === 'voice_note_whisper' && i === 2) {
      state = 'winner';
      endMs = 520;
      note = 'Whisper transkripsi Ogg/Opus';
    }
    hops.push({
      tier: n.tier + shift,
      provider: n.provider,
      model: n.model,
      capability: n.capability,
      state,
      startMs,
      endMs,
      note,
    });
  }
  const winHop = hops.find((h) => h.state === 'winner');
  return {
    scenario,
    mode: scenario === 'vision_image' ? 'vision-serial-chain' : 'text-race',
    raceActive: scenario === 'text_normal' || scenario === 'tier1_429_cooldown',
    staggerMs,
    connectBudgetMs: connectMs,
    firstTokenBudgetMs: firstTokenMs,
    winner: winHop?.provider || 'Cloudflare',
    simulatedLatencyMs: winHop?.endMs || 420,
    hops,
  };
}

export async function simulateRelay(
  scenario: RelayScenarioId,
  staggerMs = 400,
  connectMs = 3000,
  firstTokenMs = 4000,
  localPrimary = false,
): Promise<RelaySimulationResult> {
  const t0 = performance.now();
  const wasm = await loadRelayWasm();
  if (wasm) {
    try {
      const code = SCENARIO_CODE[scenario] ?? 0;
      const rc = wasm.wasm_simulate_relay(
        code,
        staggerMs,
        connectMs,
        firstTokenMs,
        localPrimary ? 1 : 0,
      );
      if (rc === 0) {
        const parsed = JSON.parse(readResultString(wasm)) as Omit<
          RelaySimulationResult,
          'engine' | 'computeMicros'
        >;
        return {
          ...parsed,
          engine: 'rust-wasm',
          computeMicros: Math.max(1, Math.round((performance.now() - t0) * 1000)),
        };
      }
    } catch {
      // Fall back cleanly if WASM invocation fails
    }
  }
  return {
    ...fallbackSimulation(scenario, staggerMs, connectMs, firstTokenMs, localPrimary),
    engine: 'ts-fallback',
    computeMicros: Math.max(1, Math.round((performance.now() - t0) * 1000)),
  };
}

export async function filterAndScoreDatasetWasm(
  records: DatasetWasmInput[],
  query: string,
): Promise<DatasetFilterSummary> {
  const t0 = performance.now();
  const wasm = await loadRelayWasm();

  if (records.length === 0) {
    return {
      count: 0,
      totalTokens: 0,
      avgTokens: 0,
      waCount: 0,
      tgCount: 0,
      groupCount: 0,
      matchedIds: [],
      engine: wasm ? 'rust-wasm' : 'ts-fallback',
      computeMicros: Math.max(1, Math.round((performance.now() - t0) * 1000)),
    };
  }

  if (wasm && textEncoder) {
    const packed = records
      .map((r) =>
        [
          r.id,
          cleanSep(r.platform),
          cleanSep(r.chatScope ?? (r.isGroup ? 'group' : 'private')),
          cleanSep(r.chatId),
          cleanSep(r.via),
          cleanSep(r.userPrompt),
          cleanSep(r.botReply),
          Math.max(0, Math.round(r.totalTokens || 0)),
        ].join('\x1f'),
      )
      .join('\x1e');

    const dataBytes = textEncoder.encode(packed);
    const queryBytes = textEncoder.encode(query || '');
    const dataPtr = dataBytes.length ? wasm.wasm_alloc(dataBytes.length) : 0;
    const queryPtr = queryBytes.length ? wasm.wasm_alloc(queryBytes.length) : 0;

    try {
      if (dataPtr) new Uint8Array(wasm.memory.buffer, dataPtr, dataBytes.length).set(dataBytes);
      if (queryPtr) new Uint8Array(wasm.memory.buffer, queryPtr, queryBytes.length).set(queryBytes);
      const rc = wasm.wasm_filter_and_score_records(
        dataPtr,
        dataBytes.length,
        queryPtr,
        queryBytes.length,
      );
      if (rc === 0) {
        const parsed = JSON.parse(readResultString(wasm)) as Omit<
          DatasetFilterSummary,
          'engine' | 'computeMicros'
        >;
        return {
          ...parsed,
          engine: 'rust-wasm',
          computeMicros: Math.max(1, Math.round((performance.now() - t0) * 1000)),
        };
      }
    } finally {
      if (dataPtr) wasm.wasm_dealloc(dataPtr, dataBytes.length);
      if (queryPtr) wasm.wasm_dealloc(queryPtr, queryBytes.length);
    }
  }

  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const scored: Array<{ id: number; score: number }> = [];
  let totalTokens = 0;
  let waCount = 0;
  let tgCount = 0;
  let groupCount = 0;

  for (const r of records) {
    const scope = r.chatScope ?? (r.isGroup ? 'group' : 'private');
    if (terms.length > 0) {
      const haystack = `${r.chatId} ${r.via} ${r.platform} ${scope} ${r.userPrompt} ${r.botReply}`.toLowerCase();
      if (!terms.every((t) => haystack.includes(t))) continue;
    }
    scored.push({ id: r.id, score: 1 });
    totalTokens += Number(r.totalTokens || 0);
    if (r.platform === 'whatsapp') waCount++;
    else if (r.platform === 'telegram') tgCount++;
    if (scope === 'group') groupCount++;
  }

  return {
    count: scored.length,
    totalTokens,
    avgTokens: scored.length ? Math.round(totalTokens / scored.length) : 0,
    waCount,
    tgCount,
    groupCount,
    matchedIds: scored.map((s) => s.id),
    engine: 'ts-fallback',
    computeMicros: Math.max(1, Math.round((performance.now() - t0) * 1000)),
  };
}

export async function exportDatasetCsvWasm(records: DatasetWasmInput[]): Promise<string> {
  const wasm = await loadRelayWasm();
  if (wasm && textEncoder && records.length > 0) {
    const packed = records
      .map((r) =>
        [
          r.id,
          cleanSep(r.dateStr || '-'),
          cleanSep(r.timeStr || '-'),
          cleanSep(r.fullLocalStr || '-'),
          cleanSep(r.platform),
          r.isGroup ? 'Grup' : 'Privat',
          cleanSep(r.chatId),
          cleanSep(r.userPrompt),
          cleanSep(r.botReply),
          cleanSep(r.via),
          Math.max(0, Math.round(r.contextTokens || 0)),
          Math.max(0, Math.round(r.completionTokens || 0)),
          Math.max(0, Math.round(r.totalTokens || 0)),
          cleanSep(r.createdAt),
        ].join('\x1f'),
      )
      .join('\x1e');

    const dataBytes = textEncoder.encode(packed);
    const dataPtr = wasm.wasm_alloc(dataBytes.length);
    try {
      if (dataPtr) {
        new Uint8Array(wasm.memory.buffer, dataPtr, dataBytes.length).set(dataBytes);
        const rc = wasm.wasm_format_csv_rows(dataPtr, dataBytes.length);
        if (rc === 0) {
          return readResultString(wasm);
        }
      }
    } finally {
      if (dataPtr) wasm.wasm_dealloc(dataPtr, dataBytes.length);
    }
  }

  const escapeCsv = (val: unknown) => {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = 'ID,Tanggal,Jam,Waktu_Lokal,Platform,Ruang,Chat_ID,Pertanyaan_User,Jawaban_Bot,Model_Via,Context_Tokens,Output_Tokens,Total_Tokens,Waktu_UTC\n';
  const rows = records
    .map((p) =>
      [
        p.id,
        escapeCsv(p.dateStr || '-'),
        escapeCsv(p.timeStr || '-'),
        escapeCsv(p.fullLocalStr || '-'),
        escapeCsv(p.platform),
        escapeCsv(p.isGroup ? 'Grup' : 'Privat'),
        escapeCsv(p.chatId),
        escapeCsv(p.userPrompt),
        escapeCsv(p.botReply),
        escapeCsv(p.via),
        p.contextTokens,
        p.completionTokens,
        p.totalTokens,
        escapeCsv(p.createdAt),
      ].join(','),
    )
    .join('\n');
  return `\uFEFF${header}${rows}`;
}
