import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  extractSessionToken,
  getClientIp,
  verifySessionToken,
} from '../admin_auth.js';
import {
  getBaileysBackupSnapshot,
  getVpsDepsForKind,
  runManualVpsCheck,
  runManualVpsKeepalive,
  runManualVpsResume,
  setAutoResumeMode,
  setKeepaliveMode,
  type BaileysBackupDeps,
  type VpsKind,
} from '../baileys_backup_web.js';
import { cekRateLimit } from '../rate_limit.js';

export interface BaileysBackupHandlerDeps {
  verifyToken?: (token: string) => Promise<boolean>;
  extractToken?: (req: VercelRequest) => string | null;
  getIp?: (req: VercelRequest) => string;
  rateLimit?: typeof cekRateLimit;
  getSnapshot?: () => ReturnType<typeof getBaileysBackupSnapshot>;
  manualCheck?: () => ReturnType<typeof runManualVpsCheck>;
  manualResume?: () => ReturnType<typeof runManualVpsResume>;
  manualKeepalive?: (force?: boolean) => ReturnType<typeof runManualVpsKeepalive>;
  setAutoMode?: (enabled: boolean) => ReturnType<typeof setAutoResumeMode>;
  setKeepalive?: (enabled: boolean) => ReturnType<typeof setKeepaliveMode>;
  serviceDeps?: BaileysBackupDeps;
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

function resolveKind(req: VercelRequest, body: Record<string, unknown> | null): VpsKind {
  const fromQuery = typeof req.query?.kind === 'string' ? req.query.kind.trim().toLowerCase() : '';
  const fromBody = typeof body?.kind === 'string' ? body.kind.trim().toLowerCase() : '';
  const raw = fromBody || fromQuery;
  return raw === 'mem0' ? 'mem0' : 'baileys';
}

export function createBaileysBackupHandler(deps: BaileysBackupHandlerDeps = {}) {
  const verifyToken = deps.verifyToken ?? verifySessionToken;
  const extractToken = deps.extractToken ?? extractSessionToken;
  const getIp = deps.getIp ?? getClientIp;
  const rateLimit = deps.rateLimit ?? cekRateLimit;
  const svcDeps = deps.serviceDeps ?? {};
  const depsFor = (kind: VpsKind): BaileysBackupDeps =>
    kind === 'mem0' ? { ...getVpsDepsForKind('mem0'), ...svcDeps } : svcDeps;
  const getSnapshot = deps.getSnapshot ?? ((kind: VpsKind = 'baileys') => getBaileysBackupSnapshot(depsFor(kind)));
  const manualCheck = deps.manualCheck ?? ((kind: VpsKind = 'baileys') => runManualVpsCheck(depsFor(kind)));
  const manualResume = deps.manualResume ?? ((kind: VpsKind = 'baileys') => runManualVpsResume(depsFor(kind)));
  const manualKeepalive =
    deps.manualKeepalive ?? ((force?: boolean, kind: VpsKind = 'baileys') => runManualVpsKeepalive(depsFor(kind), force));
  const setAutoMode = deps.setAutoMode ?? ((enabled: boolean, kind: VpsKind = 'baileys') => setAutoResumeMode(enabled, depsFor(kind)));
  const setKeepalive =
    deps.setKeepalive ?? ((enabled: boolean, kind: VpsKind = 'baileys') => setKeepaliveMode(enabled, depsFor(kind)));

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
        const rl = rateLimit(`bb:get:${clientIp}`, 60, 60_000);
        if (!rl.boleh) {
          res.setHeader('Retry-After', String(rl.resetDalamDetik));
          res.status(429).json({
            ok: false,
            error: `Terlalu banyak permintaan. Coba lagi dalam ${rl.resetDalamDetik} detik.`,
          });
          return;
        }

        const kind = resolveKind(req, null);
        const result = await (getSnapshot as (k?: VpsKind) => ReturnType<typeof getBaileysBackupSnapshot>)(kind);
        res.status(200).json(result);
        return;
      }

      const rlPost = rateLimit(`bb:post:${clientIp}`, 20, 60_000);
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

      const kind = resolveKind(req, body);
      const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
      if (
        action !== 'check' &&
        action !== 'resume' &&
        action !== 'set_mode' &&
        action !== 'keepalive' &&
        action !== 'set_keepalive'
      ) {
        res.status(400).json({
          ok: false,
          error: 'Parameter action harus check, resume, set_mode, keepalive, atau set_keepalive.',
        });
        return;
      }

      if (action === 'check') {
        const result = await (manualCheck as (k?: VpsKind) => ReturnType<typeof runManualVpsCheck>)(kind);
        res.status(200).json(result);
        return;
      }

      if (action === 'keepalive') {
        const rlPing = rateLimit(`bb:keepalive:${clientIp}`, 12, 60_000);
        if (!rlPing.boleh) {
          res.setHeader('Retry-After', String(rlPing.resetDalamDetik));
          res.status(429).json({
            ok: false,
            error: `Terlalu sering ping VPS. Tunggu ${rlPing.resetDalamDetik} detik.`,
          });
          return;
        }

        const result = await (manualKeepalive as (f?: boolean, k?: VpsKind) => ReturnType<typeof runManualVpsKeepalive>)(body.auto !== true, kind);
        res.status(result.httpStatus).json({
          ok: result.ok,
          attempted: result.attempted,
          ...(result.reason ? { reason: result.reason } : {}),
          message: result.message,
          data: result.data,
        });
        return;
      }

      if (action === 'set_keepalive') {
        if (typeof body.keepaliveEnabled !== 'boolean') {
          res.status(400).json({
            ok: false,
            error: 'Parameter keepaliveEnabled harus bernilai boolean.',
          });
          return;
        }

        const result = await (setKeepalive as (e: boolean, k?: VpsKind) => ReturnType<typeof setKeepaliveMode>)(body.keepaliveEnabled, kind);
        res.status(200).json(result);
        return;
      }

      if (action === 'resume') {
        const rlResume = rateLimit(`bb:resume:${clientIp}`, 6, 60_000);
        if (!rlResume.boleh) {
          res.setHeader('Retry-After', String(rlResume.resetDalamDetik));
          res.status(429).json({
            ok: false,
            error: `Terlalu sering mengirim perintah resume. Tunggu ${rlResume.resetDalamDetik} detik.`,
          });
          return;
        }

        const result = await (manualResume as (k?: VpsKind) => ReturnType<typeof runManualVpsResume>)(kind);
        res.status(result.httpStatus).json({
          ok: result.ok,
          status: result.status,
          message: result.message,
          ...(result.retryAfterSecs !== undefined && result.retryAfterSecs !== null
            ? { retryAfterSecs: result.retryAfterSecs }
            : {}),
          data: result.data,
        });
        return;
      }

      if (typeof body.autoResumeEnabled !== 'boolean') {
        res.status(400).json({
          ok: false,
          error: 'Parameter autoResumeEnabled harus bernilai boolean.',
        });
        return;
      }

      const result = await (setAutoMode as (e: boolean, k?: VpsKind) => ReturnType<typeof setAutoResumeMode>)(body.autoResumeEnabled, kind);
      res.status(200).json(result);
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Gagal memproses permintaan Baileys Backup.',
      });
    }
  };
}

export default createBaileysBackupHandler();
