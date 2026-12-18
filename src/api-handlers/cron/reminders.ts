import crypto from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { config } from '../../env.js';
import { getTelegramBot } from '../../telegram.js';
import { checkDueReminders, nomorWhatsApp } from '../../remind.js';
import { sendWhatsAppCloudMessageSafe } from '../../whatsapp_cloud.js';
import { cekLifecycleVps } from '../../vps_monitor.js';
import {
  cobaAutoResumeDariCron,
  fetchLiveInstaboxMachine,
  getVpsDepsForKind,
} from '../../baileys_backup_web.js';
import { jalankanKeepaliveVps } from '../../vps_keepalive.js';

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  // Security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');

  // Verifikasi Cron Secret: wajib fail-closed di semua mode runtime
  if (!config.cronSecret) {
    if (process.env.NODE_ENV !== 'test') {
      res.status(403).json({ error: 'CRON_SECRET wajib dikonfigurasi untuk menjalankan endpoint cron.' });
      return;
    }
  } else {
    const authHeader = req.headers['authorization'] || '';
    const expected = `Bearer ${config.cronSecret}`;
    if (!timingSafeMatch(authHeader, expected)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
  }

  try {
    const bot = getTelegramBot();
    const processed = await checkDueReminders(async (chatId, text, platform) => {
      // ── WAJIB MENGEMBALIKAN STATUS (temuan nyata 08 Okt 2026) ──
      // LAPORAN: pengingat "bangun" tidak terkirim hari ini, tapi jadwal tetap
      // dimajukan (hilang permanen). AKAR: callback ini dulu tidak mengembalikan
      // apa pun, sehingga checkDueReminders menganggap SELALU sukses.
      // SEKARANG: kembalikan true bila terkirim, false bila gagal.
      //
      // Prioritas 1: Platform eksplisit dari database
      //
      // ── PENTING (perbaikan 09 Okt 2026) ──
      // Setelah normalisasi chat_id, WhatsApp memakai prefix "wa_"
      // ("wa_628991333323") agar KONSISTEN dengan tabel `messages`. Prefix itu
      // HARUS DIBUANG sebelum dikirim ke Meta — kalau tidak, Meta MENOLAK dan
      // pengingat GAGAL TERKIRIM.
      // Nomor juga dibersihkan dari "+", "@s.whatsapp.net", dan ":device".
      if (platform === 'whatsapp') {
        return await sendWhatsAppCloudMessageSafe(nomorWhatsApp(chatId), text);
      }
      if (platform === 'telegram') {
        try {
          await bot.sendMessage(Number(String(chatId).replace(/^(?:wa_|tg_)/, '')), text);
          return true;
        } catch (e) {
          console.error('[cron/reminders] gagal kirim telegram:', e);
          return false;
        }
      }

      // Fallback: Routing berbasis struktur chatId jika platform belum tercatat
      if (
        !/^(?:wa_|tg_)?-\d+$/.test(chatId) &&
        (chatId.includes('@') || chatId.startsWith('wa_') || (chatId.length >= 10 && /^(62|1|\+)/.test(chatId)))
      ) {
        return await sendWhatsAppCloudMessageSafe(nomorWhatsApp(chatId), text);
      }
      try {
        await bot.sendMessage(Number(String(chatId).replace(/^(?:wa_|tg_)/, '')), text);
        return true;
      } catch (e) {
        console.error('[cron/reminders] gagal kirim telegram (fallback):', e);
        return false;
      }
    }, undefined, { channelFilter: 'cloud_only' });

    let vpsMonitor: { checked: boolean; state: string | null; events: string[]; skipped?: string } = {
      checked: false,
      state: null,
      events: [],
    };
    const vpsMachineRef: {
      value: { state: string; autoSuspendAfterSeconds: number | null; runStartedAt: string | null } | null;
    } = { value: null };
    try {
      vpsMonitor = await cekLifecycleVps({
        onMachine: (machine) => {
          vpsMachineRef.value = {
            state: machine.state,
            autoSuspendAfterSeconds: machine.autoSuspendAfterSeconds,
            runStartedAt: machine.runStartedAt,
          };
        },
      });
    } catch (err) {
      console.warn('[cron/reminders] cekLifecycleVps error:', String((err as Error)?.message ?? err).slice(0, 120));
    }

    let vpsKeepalive: {
      attempted: boolean;
      ok?: boolean;
      reason?: string;
      httpStatus?: number;
      message?: string;
    } = { attempted: false, reason: 'status_unknown' };
    const vpsMachine = vpsMachineRef.value;
    if (vpsMachine) {
      try {
        vpsKeepalive = await jalankanKeepaliveVps({
          trigger: 'cron',
          observedState: vpsMachine.state,
          autoSuspendSeconds: vpsMachine.autoSuspendAfterSeconds,
          runStartedAt: vpsMachine.runStartedAt,
        });
      } catch (err) {
        console.warn(
          '[cron/reminders] jalankanKeepaliveVps error:',
          String((err as Error)?.message ?? err).slice(0, 120),
        );
        vpsKeepalive = { attempted: false, reason: 'error' };
      }
    }

    let baileysAutoResume: {
      attempted: boolean;
      ok?: boolean;
      reason?: string;
      actionUsed?: string;
      retryAfterSecs?: number;
      message?: string;
    } = { attempted: false };
    try {
      baileysAutoResume = await cobaAutoResumeDariCron(vpsMonitor.state);
    } catch (err) {
      console.warn(
        '[cron/reminders] cobaAutoResumeDariCron error:',
        String((err as Error)?.message ?? err).slice(0, 120),
      );
    }

    let mem0Keepalive: { attempted: boolean; ok?: boolean; reason?: string } = { attempted: false };
    let mem0AutoResume: { attempted: boolean; ok?: boolean; reason?: string } = { attempted: false };
    try {
      const mDeps = getVpsDepsForKind('mem0');
      const mLive = await fetchLiveInstaboxMachine(mDeps);
      if (mLive.configured && mLive.ok && mLive.machine) {
        mem0Keepalive = await jalankanKeepaliveVps({
          trigger: 'cron',
          observedState: mLive.machine.state,
          autoSuspendSeconds: mLive.machine.autoSuspendAfterSeconds,
          runStartedAt: mLive.machine.runStartedAt,
          apiKey: mDeps.apiKey,
          machineId: mDeps.machineId,
          apiBase: mDeps.apiBase,
          leaseId: mDeps.leaseId,
          readState: mDeps.readKeepaliveState,
          writeState: mDeps.writeKeepaliveState,
        });
        mem0AutoResume = await cobaAutoResumeDariCron(mLive.machine.state, mDeps);
      }
    } catch (err) {
      console.warn('[cron/reminders] mem0 VPS error:', String((err as Error)?.message ?? err).slice(0, 120));
    }

    res.status(200).json({
      ok: true,
      processed,
      vps_monitor: vpsMonitor,
      vps_keepalive: vpsKeepalive,
      baileys_auto_resume: baileysAutoResume,
      mem0_keepalive: mem0Keepalive,
      mem0_auto_resume: mem0AutoResume,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[cron/reminders] Error running reminder cron:', err);
    res.status(500).json({ error: 'Internal Error' });
  }
}
