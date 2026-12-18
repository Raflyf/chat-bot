import { config } from './env.js';

export type Mem0Transport = 'direct' | 'bridge';

export interface Mem0MemoryItem {
  id: string;
  memory: string;
  hash?: string | null;
  user_id?: string | null;
  agent_id?: string | null;
  run_id?: string | null;
  actor_id?: string | null;
  role?: string | null;
  attributed_to?: string | null;
  score?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface Mem0HealthInfo {
  status: string;
  keys?: number;
  models?: string[];
  backend?: string;
  version?: string;
}

export interface Mem0Facet {
  id: string;
  count: number;
}

export interface Mem0ServerStats {
  total: number;
  sampled?: number;
  users: Mem0Facet[];
  agents: Mem0Facet[];
  runs: Mem0Facet[];
  latest_at?: string | null;
  models?: string[];
  keys?: number;
  backend?: string;
  version?: string;
  collection?: string;
  embedder?: string;
  embedding_dims?: number;
}

export interface Mem0HistoryItem {
  id: string;
  memory_id: string;
  old_memory?: string | null;
  new_memory?: string | null;
  event: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Mem0ListResult {
  count: number;
  total?: number;
  results: Mem0MemoryItem[];
}

export interface Mem0SearchResult {
  results: Mem0MemoryItem[];
}

export interface Mem0AddResult {
  event_id?: string;
  status?: string;
  model_used?: string;
  results?: Array<Record<string, unknown>>;
}

export type Mem0ErrorCode = 'unconfigured' | 'unreachable' | 'upstream' | 'invalid_response' | 'bridge_failed';

export class Mem0ApiError extends Error {
  readonly status: number;
  readonly code: Mem0ErrorCode;
  readonly detail?: unknown;
  readonly transport?: Mem0Transport;
  readonly canFallback: boolean;

  constructor(
    message: string,
    opts: {
      status?: number;
      code?: Mem0ErrorCode;
      detail?: unknown;
      transport?: Mem0Transport;
      canFallback?: boolean;
    } = {},
  ) {
    super(message);
    this.name = 'Mem0ApiError';
    this.status = opts.status ?? 502;
    this.code = opts.code ?? 'upstream';
    this.detail = opts.detail;
    this.transport = opts.transport;
    this.canFallback = Boolean(opts.canFallback);
  }
}

export interface Mem0ClientOptions {
  baseUrl?: string;
  apiKey?: string;
  instaboxApiKey?: string;
  instaboxMachineId?: string;
  instaboxMachineName?: string;
  instaboxApiBase?: string;
  bridgePython?: string;
  bridgePath?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  directCooldownMs?: number;
}

export interface Mem0ScopeInput {
  userId?: string;
  agentId?: string;
  runId?: string;
  limit?: number;
}

export interface Mem0AddInput extends Mem0ScopeInput {
  text: string;
  metadata?: Record<string, unknown>;
  infer?: boolean;
}

const MEMORY_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

function extractErrorMessage(payload: unknown, status: number): string {
  if (typeof payload === 'string' && payload.trim()) return payload.trim().slice(0, 300);
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const detail = obj.detail ?? obj.error ?? obj.message;
    if (typeof detail === 'string' && detail.trim()) return detail.trim().slice(0, 300);
    if (Array.isArray(detail)) {
      const parts = detail
        .map((item) => {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object') {
            const m = (item as Record<string, unknown>).msg ?? (item as Record<string, unknown>).message;
            return typeof m === 'string' ? m : '';
          }
          return '';
        })
        .filter(Boolean);
      if (parts.length > 0) return parts.join('; ').slice(0, 300);
    }
    if (detail !== undefined) {
      try {
        return JSON.stringify(detail).slice(0, 300);
      } catch {
        // abaikan
      }
    }
  }
  return `HTTP ${status}`;
}

function buildScopeQuery(input: Mem0ScopeInput): string {
  const qs = new URLSearchParams();
  if (input.userId) qs.set('user_id', input.userId);
  if (input.agentId) qs.set('agent_id', input.agentId);
  if (input.runId) qs.set('run_id', input.runId);
  if (typeof input.limit === 'number' && Number.isFinite(input.limit)) {
    qs.set('limit', String(Math.max(1, Math.min(1000, Math.floor(input.limit)))));
  }
  return qs.toString();
}

function scopeBody(input: Mem0ScopeInput): Record<string, string> {
  const out: Record<string, string> = {};
  if (input.userId) out.user_id = input.userId;
  if (input.agentId) out.agent_id = input.agentId;
  if (input.runId) out.run_id = input.runId;
  return out;
}

function assertMemoryId(id: string): string {
  const clean = String(id || '').trim();
  if (!MEMORY_ID_RE.test(clean)) {
    throw new Mem0ApiError('ID memori tidak valid.', { status: 400, code: 'upstream', transport: undefined });
  }
  return clean;
}

export function createMem0Client(overrides: Mem0ClientOptions = {}) {
  const baseUrl = (
    overrides.baseUrl !== undefined ? overrides.baseUrl : config.mem0VpsUrl
  ).replace(/\/+$/, '');
  const apiKey = overrides.apiKey !== undefined ? overrides.apiKey : config.mem0ApiKey;
  const instaboxApiKey =
    overrides.instaboxApiKey !== undefined ? overrides.instaboxApiKey : config.mem0InstaboxApiKey;
  const instaboxApiBase = (
    overrides.instaboxApiBase !== undefined ? overrides.instaboxApiBase : config.instaboxApiBase
  ).replace(/\/+$/, '');
  const bridgePython =
    overrides.bridgePython !== undefined ? overrides.bridgePython : config.mem0BridgePython;
  const bridgePath = overrides.bridgePath !== undefined ? overrides.bridgePath : config.mem0BridgePath;
  const machineCandidates = [
    ...new Set(
      [
        overrides.instaboxMachineName !== undefined
          ? overrides.instaboxMachineName
          : config.mem0InstaboxMachineName,
        overrides.instaboxMachineId !== undefined
          ? overrides.instaboxMachineId
          : config.mem0InstaboxMachineId,
      ].filter((v): v is string => Boolean(v && v.trim())),
    ),
  ];
  const fetchImpl = overrides.fetchImpl ?? fetch;
  const now = overrides.now ?? (() => Date.now());
  const directCooldownMs = overrides.directCooldownMs ?? 60_000;
  const canBridge = Boolean(instaboxApiKey && instaboxApiBase && machineCandidates.length > 0);

  let directDownUntil = 0;

  async function directRequest(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: unknown }> {
    if (!baseUrl || !apiKey) {
      throw new Mem0ApiError(
        'Kredensial Mem0 VPS belum dikonfigurasi (MEM0_VPS_URL / MEM0_SERVER_API_KEY).',
        { status: 503, code: 'unconfigured', transport: 'direct', canFallback: true },
      );
    }
    let res: Response;
    try {
      res = await fetchImpl(baseUrl + path, {
        method,
        headers: {
          Authorization: `Token ${apiKey}`,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(12_000),
        cache: 'no-store',
      });
    } catch (err) {
      throw new Mem0ApiError(
        `Tidak dapat terhubung ke Mem0 VPS: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300),
        { status: 502, code: 'unreachable', transport: 'direct', canFallback: true },
      );
    }
    const text = await res.text().catch(() => '');
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    if (!res.ok) {
      const plain = typeof parsed === 'string' ? parsed : '';
      const unpublished = res.status === 404 && /not published/i.test(plain);
      const transient = unpublished || res.status === 502 || res.status === 503 || res.status === 504;
      const message = unpublished
        ? 'URL publik Mem0 VPS sedang tidak dipublikasikan.'
        : extractErrorMessage(parsed, res.status);
      throw new Mem0ApiError(message, {
        status: res.status,
        code: unpublished ? 'unreachable' : 'upstream',
        detail: parsed,
        transport: 'direct',
        canFallback: transient,
      });
    }
    return { status: res.status, body: parsed };
  }

  async function bridgeRequest(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: unknown }> {
    if (!canBridge) {
      throw new Mem0ApiError('InstaBox exec bridge belum dikonfigurasi.', {
        status: 503,
        code: 'unconfigured',
        transport: 'bridge',
      });
    }
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const argv = [bridgePython, bridgePath, method, path];
    if (payload !== undefined) argv.push(payload);

    let lastErr: Mem0ApiError | null = null;
    for (const machine of machineCandidates) {
      let res: Response;
      try {
        res = await fetchImpl(`${instaboxApiBase}/v1/machines/${encodeURIComponent(machine)}/exec`, {
          method: 'POST',
          headers: {
            'X-API-Key': instaboxApiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ argv, timeoutSeconds: 40 }),
          signal: AbortSignal.timeout(45_000),
          cache: 'no-store',
        });
      } catch (err) {
        lastErr = new Mem0ApiError(
          `InstaBox exec gagal dihubungi: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300),
          { status: 502, code: 'bridge_failed', transport: 'bridge' },
        );
        continue;
      }
      const text = await res.text().catch(() => '');
      let json: Record<string, unknown> | null = null;
      try {
        const parsed = text ? (JSON.parse(text) as unknown) : null;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          json = parsed as Record<string, unknown>;
        }
      } catch {
        json = null;
      }
      if (!res.ok) {
        const msg = extractErrorMessage(json, res.status);
        lastErr = new Mem0ApiError(`InstaBox exec gagal: ${msg}`, {
          status: res.status === 404 ? 502 : res.status,
          code: 'bridge_failed',
          detail: json,
          transport: 'bridge',
        });
        if (res.status === 404) continue;
        throw lastErr;
      }
      const stdout = typeof json?.stdout === 'string' ? json.stdout.trim() : '';
      if (!stdout) {
        const stderr = typeof json?.stderr === 'string' ? json.stderr.trim().slice(0, 200) : '';
        lastErr = new Mem0ApiError(
          `Bridge exec tidak mengembalikan output${stderr ? `: ${stderr}` : ''}`,
          { status: 502, code: 'invalid_response', transport: 'bridge' },
        );
        continue;
      }
      let envelope: Record<string, unknown>;
      try {
        const parsed = JSON.parse(stdout) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object');
        envelope = parsed as Record<string, unknown>;
      } catch {
        lastErr = new Mem0ApiError('Output bridge exec bukan JSON envelope yang valid.', {
          status: 502,
          code: 'invalid_response',
          transport: 'bridge',
        });
        continue;
      }
      const status = Number(envelope.status) || 502;
      const envBody = envelope.body;
      if (status < 200 || status >= 300) {
        throw new Mem0ApiError(extractErrorMessage(envBody, status), {
          status,
          code: status >= 500 ? 'unreachable' : 'upstream',
          detail: envBody,
          transport: 'bridge',
        });
      }
      return { status, body: envBody };
    }
    throw (
      lastErr ??
      new Mem0ApiError('InstaBox exec gagal.', { status: 502, code: 'bridge_failed', transport: 'bridge' })
    );
  }

  async function request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ data: T; via: Mem0Transport; status: number }> {
    let directErr: Mem0ApiError | null = null;
    if (now() >= directDownUntil || !canBridge) {
      try {
        const res = await directRequest(method, path, body);
        return { data: res.body as T, via: 'direct', status: res.status };
      } catch (err) {
        const apiErr =
          err instanceof Mem0ApiError
            ? err
            : new Mem0ApiError(err instanceof Error ? err.message : 'Permintaan langsung gagal.', {
                status: 502,
                code: 'unreachable',
                transport: 'direct',
                canFallback: true,
              });
        if (!apiErr.canFallback || !canBridge) throw apiErr;
        directDownUntil = now() + directCooldownMs;
        directErr = apiErr;
      }
    }
    if (canBridge) {
      const res = await bridgeRequest(method, path, body);
      return { data: res.body as T, via: 'bridge', status: res.status };
    }
    throw (
      directErr ??
      new Mem0ApiError('Mem0 VPS tidak dapat dihubungi.', { status: 502, code: 'unreachable' })
    );
  }

  return {
    async getHealth() {
      return request<Mem0HealthInfo>('GET', '/health');
    },

    async getStats() {
      const res = await request<Mem0ServerStats>('GET', '/v1/stats/');
      const data = res.data || ({} as Mem0ServerStats);
      return {
        ...res,
        data: {
          total: Number(data.total || 0),
          sampled: Number(data.sampled || 0),
          users: Array.isArray(data.users) ? data.users : [],
          agents: Array.isArray(data.agents) ? data.agents : [],
          runs: Array.isArray(data.runs) ? data.runs : [],
          latest_at: data.latest_at ?? null,
          models: Array.isArray(data.models) ? data.models : [],
          keys: Number(data.keys || 0),
          backend: data.backend,
          version: data.version,
          collection: data.collection,
          embedder: data.embedder,
          embedding_dims: data.embedding_dims,
        } satisfies Mem0ServerStats,
      };
    },

    async getHistory(limit = 20) {
      const safe = Math.max(1, Math.min(100, Math.floor(limit)));
      const res = await request<{ count: number; results: Mem0HistoryItem[] }>(
        'GET',
        `/v1/history/?limit=${safe}`,
      );
      const results = Array.isArray(res.data?.results) ? res.data.results : [];
      return { ...res, data: { count: results.length, results } };
    },

    async listMemories(input: Mem0ScopeInput = {}) {
      const qs = buildScopeQuery({ ...input, limit: input.limit ?? 500 });
      const res = await request<Mem0ListResult>('GET', `/v1/memories/?${qs}`);
      const results = Array.isArray(res.data?.results) ? res.data.results : [];
      return {
        ...res,
        data: {
          count: results.length,
          total: Number(res.data?.total ?? results.length),
          results,
        } satisfies Mem0ListResult,
      };
    },

    async searchMemories(input: Mem0ScopeInput & { query: string }) {
      const body: Record<string, unknown> = {
        query: input.query,
        top_k: Math.max(1, Math.min(100, Math.floor(input.limit ?? 20))),
        ...scopeBody(input),
      };
      const res = await request<Mem0SearchResult>('POST', '/v3/memories/search/', body);
      const results = Array.isArray(res.data?.results) ? res.data.results : [];
      return { ...res, data: { results } satisfies Mem0SearchResult };
    },

    async getMemory(id: string) {
      const safeId = assertMemoryId(id);
      return request<Mem0MemoryItem>('GET', `/v1/memories/${encodeURIComponent(safeId)}/`);
    },

    async addMemory(input: Mem0AddInput) {
      const body: Record<string, unknown> = {
        messages: [{ role: 'user', content: input.text }],
        infer: input.infer !== false,
        ...scopeBody(input),
      };
      if (input.metadata && Object.keys(input.metadata).length > 0) {
        body.metadata = input.metadata;
      }
      return request<Mem0AddResult>('POST', '/v3/memories/add/', body);
    },

    async updateMemory(id: string, text: string) {
      const safeId = assertMemoryId(id);
      return request<unknown>('PUT', `/v1/memories/${encodeURIComponent(safeId)}/`, { text });
    },

    async deleteMemory(id: string) {
      const safeId = assertMemoryId(id);
      return request<{ message?: string }>(
        'DELETE',
        `/v1/memories/${encodeURIComponent(safeId)}/`,
      );
    },
  };
}

export type Mem0Client = ReturnType<typeof createMem0Client>;

export const mem0Client = createMem0Client();
