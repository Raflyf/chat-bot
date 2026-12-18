import type { VercelRequest, VercelResponse } from '@vercel/node';
import { extractSessionToken, getClientIp, verifySessionToken } from '../admin_auth.js';
import { cekRateLimit } from '../rate_limit.js';
import {
  Mem0ApiError,
  mem0Client,
  type Mem0Client,
  type Mem0Facet,
  type Mem0HistoryItem,
  type Mem0HealthInfo,
  type Mem0MemoryItem,
  type Mem0ServerStats,
  type Mem0Transport,
} from '../mem0_vps.js';

export interface Mem0HandlerDeps {
  verifyToken?: (token: string) => Promise<boolean>;
  extractToken?: (req: VercelRequest) => string | null;
  getIp?: (req: VercelRequest) => string;
  rateLimit?: typeof cekRateLimit;
  client?: Mem0Client;
}

class Mem0InputError extends Error {}

const MEM0_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

function firstStr(value: unknown): string {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

function parsePlainObjectBody(rawBody: unknown): Record<string, unknown> | null {
  if (rawBody === undefined || rawBody === null) return null;
  if (typeof rawBody === 'string') {
    const trimmed = rawBody.trim();
    if (!trimmed) return null;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  }
  if (typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    return rawBody as Record<string, unknown>;
  }
  return null;
}

function parseLimit(raw: unknown, fallback: number, min = 1, max = 500): number {
  const n = Number(firstStr(raw) || raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function parseOptionalScope(raw: unknown, field: string): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') throw new Mem0InputError(`${field} harus berupa teks.`);
  const s = raw.trim();
  if (!s) return undefined;
  if (s.length > 120 || /[\u0000-\u001f\u007f]/.test(s)) {
    throw new Mem0InputError(`${field} tidak valid (maks 120 karakter).`);
  }
  return s;
}

function parseMemoryId(raw: unknown): string {
  const id = typeof raw === 'string' ? raw.trim() : '';
  if (!MEM0_ID_RE.test(id)) throw new Mem0InputError('ID memori tidak valid.');
  return id;
}

function parseText(raw: unknown): string {
  if (typeof raw !== 'string') throw new Mem0InputError('Isi memori wajib berupa teks.');
  const text = raw.trim();
  if (!text) throw new Mem0InputError('Isi memori wajib diisi.');
  if (text.length > 8000) throw new Mem0InputError('Isi memori maksimal 8000 karakter.');
  return text;
}

function parseMetadata(raw: unknown): Record<string, unknown> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Mem0InputError('Metadata harus berupa objek JSON.');
  }
  const obj = raw as Record<string, unknown>;
  if (Object.keys(obj).length === 0) return undefined;
  let serialized = '';
  try {
    serialized = JSON.stringify(obj);
  } catch {
    throw new Mem0InputError('Metadata tidak dapat diserialisasi.');
  }
  if (serialized.length > 8000) throw new Mem0InputError('Metadata maksimal 8000 karakter.');
  return obj;
}

function countFacets(items: Mem0MemoryItem[], key: 'user_id' | 'agent_id' | 'run_id'): Mem0Facet[] {
  const map = new Map<string, number>();
  for (const item of items) {
    const value = item?.[key];
    if (typeof value !== 'string' || !value) continue;
    map.set(value, (map.get(value) || 0) + 1);
  }
  return [...map.entries()]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

function statsFromList(items: Mem0MemoryItem[], total: number): Mem0ServerStats {
  const toTime = (m: Mem0MemoryItem): number => {
    const t = Date.parse(m.updated_at || m.created_at || '');
    return Number.isFinite(t) ? t : 0;
  };
  const latest = [...items].sort((a, b) => toTime(b) - toTime(a))[0];
  return {
    total,
    sampled: items.length,
    users: countFacets(items, 'user_id'),
    agents: countFacets(items, 'agent_id'),
    runs: countFacets(items, 'run_id'),
    latest_at: latest ? latest.updated_at || latest.created_at || null : null,
  };
}

export function createMem0Handler(deps: Mem0HandlerDeps = {}) {
  const verifyToken = deps.verifyToken ?? verifySessionToken;
  const extractToken = deps.extractToken ?? extractSessionToken;
  const getIp = deps.getIp ?? getClientIp;
  const rateLimit = deps.rateLimit ?? cekRateLimit;
  const client = deps.client ?? mem0Client;

  function sendError(res: VercelResponse, err: unknown): void {
    if (err instanceof Mem0InputError) {
      res.status(400).json({ ok: false, error: err.message });
      return;
    }
    if (err instanceof Mem0ApiError) {
      let status = err.status >= 400 && err.status <= 599 ? err.status : 502;
      // Jangan pernah membalas 401/403 dari upstream Mem0 ke UI admin, karena
      // DashboardView memakai status itu untuk mengakhiri sesi admin.
      if (status === 401 || status === 403) status = 502;
      res.status(status).json({
        ok: false,
        error: err.message,
        code: err.code,
        via: err.transport,
      });
      return;
    }
    res.status(502).json({ ok: false, error: 'Gagal memproses permintaan Mem0 VPS.' });
  }

  async function handleOverview(res: VercelResponse): Promise<void> {
    const [statsRes, healthRes, historyRes] = await Promise.allSettled([
      client.getStats(),
      client.getHealth(),
      client.getHistory(24),
    ]);

    let stats: Mem0ServerStats | null = statsRes.status === 'fulfilled' ? statsRes.value.data : null;
    let via: Mem0Transport | undefined = statsRes.status === 'fulfilled' ? statsRes.value.via : undefined;

    if (!stats) {
      try {
        const listRes = await client.listMemories({ limit: 500 });
        stats = statsFromList(listRes.data.results, listRes.data.total ?? listRes.data.results.length);
        via = listRes.via;
      } catch {
        stats = null;
      }
    }

    if (!stats) {
      const reason =
        statsRes.status === 'rejected'
          ? statsRes.reason
          : new Mem0ApiError('Gagal memuat statistik Mem0 VPS.', {
              status: 502,
              code: 'unreachable',
            });
      sendError(res, reason);
      return;
    }

    const health: Mem0HealthInfo | null =
      healthRes.status === 'fulfilled' ? healthRes.value.data : null;
    if (!via && healthRes.status === 'fulfilled') via = healthRes.value.via;

    const history: Mem0HistoryItem[] =
      historyRes.status === 'fulfilled' ? historyRes.value.data.results : [];
    if (!via && historyRes.status === 'fulfilled') via = historyRes.value.via;

    res.status(200).json({
      ok: true,
      via: via ?? 'direct',
      server: {
        status: health?.status || 'ok',
        online: true,
        backend: stats.backend || health?.backend || 'oss-vps',
        version: stats.version || health?.version || null,
        keys: stats.keys ?? health?.keys ?? 0,
        models: stats.models?.length ? stats.models : health?.models || [],
        collection: stats.collection || null,
        embedder: stats.embedder || null,
        embeddingDims: stats.embedding_dims ?? null,
      },
      stats: {
        total: stats.total,
        sampled: stats.sampled ?? stats.total,
        users: stats.users,
        agents: stats.agents,
        runs: stats.runs,
        latest_at: stats.latest_at ?? null,
      },
      history,
    });
    return;
  }

  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');

    if (req.method !== 'GET' && req.method !== 'POST') {
      res.status(405).json({ ok: false, error: 'Method Not Allowed' });
      return;
    }

    const token = extractToken(req);
    const isAuthed = token ? await verifyToken(token) : false;
    if (!isAuthed) {
      res.status(401).json({
        ok: false,
        error: 'Unauthorized. Akses dashboard memerlukan Master PIN admin yang valid.',
        authRequired: true,
      });
      return;
    }

    const clientIp = getIp(req);

    try {
      if (req.method === 'GET') {
        const rl = rateLimit(`mem0:get:${clientIp}`, 120, 60_000);
        if (!rl.boleh) {
          res.setHeader('Retry-After', String(rl.resetDalamDetik));
          res.status(429).json({
            ok: false,
            error: `Terlalu banyak permintaan. Coba lagi dalam ${rl.resetDalamDetik} detik.`,
          });
          return;
        }

        const action = firstStr(req.query.action).trim().toLowerCase() || 'overview';

        if (action === 'overview') {
          await handleOverview(res);
          return;
        }

        if (action === 'get') {
          const id = parseMemoryId(firstStr(req.query.id));
          const result = await client.getMemory(id);
          res.status(200).json({ ok: true, via: result.via, memory: result.data });
          return;
        }

        if (action === 'list') {
          const q = firstStr(req.query.q).trim().slice(0, 300);
          const userId = parseOptionalScope(firstStr(req.query.user_id), 'user_id');
          const agentId = parseOptionalScope(firstStr(req.query.agent_id), 'agent_id');
          const runId = parseOptionalScope(firstStr(req.query.run_id), 'run_id');
          const limit = parseLimit(req.query.limit, 200, 1, 500);

          if (q) {
            const result = await client.searchMemories({ query: q, userId, agentId, runId, limit });
            res.status(200).json({
              ok: true,
              via: result.via,
              mode: 'search',
              query: q,
              count: result.data.results.length,
              total: result.data.results.length,
              memories: result.data.results,
            });
            return;
          }

          const result = await client.listMemories({ userId, agentId, runId, limit });
          res.status(200).json({
            ok: true,
            via: result.via,
            mode: 'list',
            query: null,
            count: result.data.results.length,
            total: result.data.total ?? result.data.results.length,
            memories: result.data.results,
          });
          return;
        }

        res.status(400).json({
          ok: false,
          error: 'Parameter action harus overview, list, atau get.',
        });
        return;
      }

      const rlPost = rateLimit(`mem0:post:${clientIp}`, 60, 60_000);
      if (!rlPost.boleh) {
        res.setHeader('Retry-After', String(rlPost.resetDalamDetik));
        res.status(429).json({
          ok: false,
          error: `Terlalu banyak permintaan. Coba lagi dalam ${rlPost.resetDalamDetik} detik.`,
        });
        return;
      }

      const body = parsePlainObjectBody(req.body);
      if (!body) {
        res.status(400).json({ ok: false, error: 'Payload JSON tidak valid.' });
        return;
      }
      const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';

      if (action === 'add') {
        const rlAdd = rateLimit(`mem0:add:${clientIp}`, 20, 60_000);
        if (!rlAdd.boleh) {
          res.setHeader('Retry-After', String(rlAdd.resetDalamDetik));
          res.status(429).json({
            ok: false,
            error: `Terlalu sering menambah memori. Coba lagi dalam ${rlAdd.resetDalamDetik} detik.`,
          });
          return;
        }
        const text = parseText(body.text ?? body.memory);
        const userId = parseOptionalScope(body.user_id, 'user_id');
        const agentId = parseOptionalScope(body.agent_id, 'agent_id');
        const runId = parseOptionalScope(body.run_id, 'run_id');
        if (!userId && !agentId && !runId) {
          throw new Mem0InputError(
            'Minimal satu scope harus diisi: user_id, agent_id, atau run_id.',
          );
        }
        const metadata = parseMetadata(body.metadata);
        const infer = body.infer === true;
        const result = await client.addMemory({
          text,
          userId,
          agentId,
          runId,
          metadata,
          infer,
        });
        res.status(200).json({ ok: true, via: result.via, result: result.data });
        return;
      }

      if (action === 'update') {
        const id = parseMemoryId(body.id);
        const text = parseText(body.text ?? body.memory);
        const result = await client.updateMemory(id, text);
        res.status(200).json({ ok: true, via: result.via, result: result.data });
        return;
      }

      if (action === 'delete') {
        const id = parseMemoryId(body.id);
        const result = await client.deleteMemory(id);
        res.status(200).json({
          ok: true,
          via: result.via,
          message: result.data?.message || 'Memory deleted successfully',
        });
        return;
      }

      if (action === 'delete_many') {
        const rlBulk = rateLimit(`mem0:delete_many:${clientIp}`, 12, 60_000);
        if (!rlBulk.boleh) {
          res.setHeader('Retry-After', String(rlBulk.resetDalamDetik));
          res.status(429).json({
            ok: false,
            error: `Terlalu sering menghapus massal. Coba lagi dalam ${rlBulk.resetDalamDetik} detik.`,
          });
          return;
        }
        if (!Array.isArray(body.ids)) {
          throw new Mem0InputError('ids harus berupa array.');
        }
        const uniqueIds = [...new Set(body.ids.map((v) => parseMemoryId(v)))];
        if (uniqueIds.length === 0) throw new Mem0InputError('Tidak ada memori yang dipilih.');
        if (uniqueIds.length > 50) throw new Mem0InputError('Maksimal 50 memori sekali hapus.');

        const deleted: string[] = [];
        const failed: Array<{ id: string; error: string }> = [];
        let via: Mem0Transport | undefined;
        for (let i = 0; i < uniqueIds.length; i += 5) {
          const batch = uniqueIds.slice(i, i + 5);
          const results = await Promise.allSettled(batch.map((id) => client.deleteMemory(id)));
          results.forEach((result, idx) => {
            if (result.status === 'fulfilled') {
              deleted.push(batch[idx]);
              via = via ?? result.value.via;
            } else {
              const reason = result.reason;
              failed.push({
                id: batch[idx],
                error: reason instanceof Error ? reason.message : 'Gagal menghapus.',
              });
            }
          });
        }
        res.status(200).json({
          ok: failed.length === 0,
          via: via ?? 'direct',
          deletedCount: deleted.length,
          deleted,
          failed,
        });
        return;
      }

      res.status(400).json({
        ok: false,
        error: 'Parameter action harus add, update, delete, atau delete_many.',
      });
    } catch (err) {
      sendError(res, err);
    }
  };
}

export default createMem0Handler();
