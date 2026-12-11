/**
 * TEST OTOMATIS — pemisahan kanal & failover pengingat Baileys <-> Cloud API (20 Nov 2026).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BAILEYS_REMINDER_MARKER,
  BAILEYS_STRICT_MARKER,
  BAILEYS_FALLBACK_KE_CLOUD_MS,
  CLOUD_FALLBACK_KE_BAILEYS_MS,
  META_CLOUD_24H_WINDOW_MS,
  BAILEYS_REPLY_WINDOW_MS,
  BAILEYS_NUDGE_LEAD_MS,
  CATATAN_JENDELA_24_JAM_PENGINGAT,
  tandaiPengingatBaileys,
  tandaiPengingatBaileysEksklusif,
  adalahPengingatBaileys,
  adalahPengingatBaileysEksklusif,
  bersihkanTeksPengingat,
  bolehProsesKanalPengingat,
  evaluasiJendelaBaileys,
  resetGerbangJendelaBaileysUntukTest,
  tandaiNagPengingat,
  adalahNagPengingat,
  sudahBatasNagAtauDibalas,
} from '../src/remind.js';
import { deteksiPengulangan, NAG_INTERVAL_MINUTES, NAG_MAX_COUNT } from '../src/reminder-repeat.js';
import { kemiripanPesan } from '../src/reminder-dedup.js';

const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('marker Baileys: idempoten, terdeteksi, dan bisa dibersihkan bersih', () => {
  const m1 = tandaiPengingatBaileys('ON');
  assert.equal(adalahPengingatBaileys(m1), true);
  assert.equal(tandaiPengingatBaileys(m1), m1, 'tanda tidak boleh digandakan');
  assert.equal(bersihkanTeksPengingat(m1), 'ON');
  assert.equal(adalahPengingatBaileys('ON'), false);
  assert.ok(m1.includes(BAILEYS_REMINDER_MARKER));
});

test('dedup: kata pendek bertanda Baileys ("ON") tetap cocok 100% dengan polos ("ON")', () => {
  assert.equal(kemiripanPesan('ON', tandaiPengingatBaileys('ON')), 1);
  assert.equal(kemiripanPesan(tandaiPengingatBaileys('tes'), 'tes'), 1);
});

test('routing normal: pengingat Baileys tepat waktu hanya diproses Baileys, bukan Cloud', () => {
  const now = Date.UTC(2026, 10, 20, 6, 0, 10);
  const due = new Date(now - 5_000).toISOString();
  const item = { message: tandaiPengingatBaileys('tes'), due_at: due, platform: 'whatsapp' };

  assert.equal(bolehProsesKanalPengingat(item, { channelFilter: 'baileys_only', nowMs: now }), true);
  assert.equal(bolehProsesKanalPengingat(item, { channelFilter: 'cloud_only', nowMs: now }), false);
});

test('failover VPS mati: pengingat Baileys telat > 60 detik diambil alih Cloud API', () => {
  const now = Date.UTC(2026, 10, 20, 6, 2, 0);
  const due = new Date(now - (BAILEYS_FALLBACK_KE_CLOUD_MS + 1_000)).toISOString();
  const item = { message: tandaiPengingatBaileys('tes'), due_at: due, platform: 'whatsapp' };

  assert.equal(bolehProsesKanalPengingat(item, { channelFilter: 'cloud_only', nowMs: now }), true);
});

test('routing normal: pengingat Cloud API tidak dicuri Baileys saat baru jatuh tempo atau telat <= 180s', () => {
  const now = Date.UTC(2026, 10, 20, 6, 1, 0);
  const item5s = { message: 'bangun', due_at: new Date(now - 5_000).toISOString(), platform: 'whatsapp' };
  const item60s = { message: 'bangun', due_at: new Date(now - 60_000).toISOString(), platform: 'whatsapp' };

  assert.equal(bolehProsesKanalPengingat(item5s, { channelFilter: 'cloud_only', nowMs: now }), true);
  assert.equal(bolehProsesKanalPengingat(item5s, { channelFilter: 'baileys_only', nowMs: now }), false);
  assert.equal(bolehProsesKanalPengingat(item60s, { channelFilter: 'cloud_only', nowMs: now }), true);
  assert.equal(bolehProsesKanalPengingat(item60s, { channelFilter: 'baileys_only', nowMs: now }), false);
});

test('failover gangguan senyap: pengingat Cloud telat > 180 detik diambil alih Baileys', () => {
  const now = Date.UTC(2026, 10, 20, 6, 5, 0);
  const due = new Date(now - (CLOUD_FALLBACK_KE_BAILEYS_MS + 1_000)).toISOString();
  const item = { message: 'minum obat', due_at: due, platform: 'whatsapp' };

  assert.equal(bolehProsesKanalPengingat(item, { channelFilter: 'baileys_only', nowMs: now }), true);
});

test('failover maintenance Cloud API: Baileys langsung ambil semua WA, Cloud tunda WA tapi tetap proses Telegram', () => {
  const now = Date.UTC(2026, 10, 20, 6, 0, 5);
  const due = new Date(now - 2_000).toISOString();
  const itemWa = { message: 'rapat', due_at: due, platform: 'whatsapp' };
  const itemTg = { message: 'tidur', due_at: due, platform: 'telegram' };

  assert.equal(
    bolehProsesKanalPengingat(itemWa, { channelFilter: 'baileys_only', nowMs: now, cloudMaintenance: true }),
    true,
  );
  assert.equal(
    bolehProsesKanalPengingat(itemWa, { channelFilter: 'cloud_only', nowMs: now, cloudMaintenance: true }),
    false,
  );
  assert.equal(
    bolehProsesKanalPengingat(itemTg, { channelFilter: 'cloud_only', nowMs: now, cloudMaintenance: true }),
    true,
  );
  assert.equal(
    bolehProsesKanalPengingat(itemTg, { channelFilter: 'baileys_only', nowMs: now, cloudMaintenance: true }),
    false,
  );
});

test('wiring: Baileys, Cloud, Cron, dan Multi-Hari terpasang konsisten tanpa kebocoran', () => {
  const BAILEYS = baca('src/whatsapp_baileys.ts');
  const CLOUD = baca('src/whatsapp_cloud.ts');
  const CRON = baca('src/api-handlers/cron/reminders.ts');
  const NOTES = baca('src/notes.ts');

  assert.match(BAILEYS, /startBaileysReminderWorker/);
  assert.match(BAILEYS, /stopBaileysReminderWorker/);
  assert.match(BAILEYS, /channel:\s*'baileys'/);
  assert.match(BAILEYS, /tandaiPengingatBaileys\(/);
  assert.match(BAILEYS, /channelFilter:\s*'baileys_only'/);
  assert.ok(!BAILEYS.includes('sendWhatsAppCloudMessageSafe'), 'Baileys tidak boleh mengirim pengingat lewat Cloud API');

  assert.match(CLOUD, /channelFilter:\s*'cloud_only'/);
  assert.match(CRON, /channelFilter:\s*'cloud_only'/);
  assert.match(NOTES, /opts\.channel === 'baileys' \? tandaiPengingatBaileys\(item\.pesan\)/);
});

test('marker Baileys eksklusif: idempoten, terdeteksi sebagai Baileys & eksklusif, bersih saat di-strip', () => {
  const m = tandaiPengingatBaileysEksklusif('ON');
  assert.ok(m.includes(BAILEYS_REMINDER_MARKER));
  assert.ok(m.includes(BAILEYS_STRICT_MARKER));
  assert.equal(tandaiPengingatBaileysEksklusif(m), m);
  assert.equal(adalahPengingatBaileys(m), true);
  assert.equal(adalahPengingatBaileysEksklusif(m), true);
  assert.equal(bersihkanTeksPengingat(m), 'ON');
  assert.equal(kemiripanPesan('ON', m), 1);
  assert.equal(adalahPengingatBaileysEksklusif(tandaiPengingatBaileys('ON')), false);
});

test('eksklusif Baileys: telat 1 jam pun TETAP hanya diproses Baileys dan ditolak Cloud API', () => {
  const now = Date.UTC(2026, 10, 20, 12, 0, 0);
  const due = new Date(now - (BAILEYS_FALLBACK_KE_CLOUD_MS + 3_600_000)).toISOString();
  const item = { message: tandaiPengingatBaileysEksklusif('ON'), due_at: due, platform: 'whatsapp' };

  assert.equal(bolehProsesKanalPengingat(item, { channelFilter: 'baileys_only', nowMs: now }), true);
  assert.equal(bolehProsesKanalPengingat(item, { channelFilter: 'cloud_only', nowMs: now }), false);
});

test('jendela 24 jam Meta habis: Cloud API lewati (cegah sukses palsu 131047) dan Baileys langsung ambil alih tepat waktu', () => {
  assert.equal(META_CLOUD_24H_WINDOW_MS, (23 * 60 + 30) * 60 * 1000, 'margin aman harus 23 jam 30 menit');

  const now = Date.UTC(2026, 10, 26, 23, 0, 5);
  const due = new Date(now - 5_000).toISOString(); // baru telat 5 detik (belum lewat 180 detik)
  const itemWa = { chat_id: 'wa_628991333323', message: 'bangun', due_at: due, platform: 'whatsapp' };
  const itemTg = { chat_id: 'wa_1073504871', message: 'bangun', due_at: due, platform: 'telegram' };

  // Saat jendela 24 jam Meta sudah habis -> Cloud skip, Baileys langsung ambil (tanpa tunggu 180s)
  assert.equal(
    bolehProsesKanalPengingat(itemWa, { channelFilter: 'cloud_only', nowMs: now, cloudWindowExpired: true }),
    false,
  );
  assert.equal(
    bolehProsesKanalPengingat(itemWa, { channelFilter: 'baileys_only', nowMs: now, cloudWindowExpired: true }),
    true,
  );

  // Saat jendela 24 jam Meta masih terbuka -> tetap rute normal ke Cloud
  assert.equal(
    bolehProsesKanalPengingat(itemWa, { channelFilter: 'cloud_only', nowMs: now, cloudWindowExpired: false }),
    true,
  );
  assert.equal(
    bolehProsesKanalPengingat(itemWa, { channelFilter: 'baileys_only', nowMs: now, cloudWindowExpired: false }),
    false,
  );

  // Telegram tidak terpengaruh jendela 24 jam Meta
  assert.equal(
    bolehProsesKanalPengingat(itemTg, { channelFilter: 'cloud_only', nowMs: now, cloudWindowExpired: true }),
    true,
  );
  assert.equal(
    bolehProsesKanalPengingat(itemTg, { channelFilter: 'baileys_only', nowMs: now, cloudWindowExpired: true }),
    false,
  );

  // Wiring check: src/remind.ts wajib mengecek jendela 24 jam di checkDueReminders
  const REMIND = baca('src/remind.ts');
  assert.match(REMIND, /cekJendelaCloud24JamKadaluarsa/);
  assert.match(REMIND, /META_CLOUD_24H_WINDOW_MS/);
});

test('evaluasiJendelaBaileys menahan nomor >23,5 jam tanpa chat dan memicu nudge sebelum jendela habis', () => {
  resetGerbangJendelaBaileysUntukTest();
  const now = Date.UTC(2026, 11, 5, 10, 0, 0);

  // Tidak pernah chat / null -> fail-closed (open: false, tidak kirim dingin)
  const belumPernah = evaluasiJendelaBaileys(null, now + 60_000, now);
  assert.equal(belumPernah.open, false);
  assert.equal(belumPernah.needsNudge, false);

  // Chat terakhir 24 jam lalu (> 23,5 jam) -> jendela tertutup
  const lewat = evaluasiJendelaBaileys(now - 24 * 3600_000, now + 60_000, now);
  assert.equal(lewat.open, false);
  assert.equal(lewat.needsNudge, false);

  // Chat terakhir 2 jam lalu, pengingat 1 jam lagi -> jendela terbuka, belum perlu nudge
  const aman = evaluasiJendelaBaileys(now - 2 * 3600_000, now + 3600_000, now);
  assert.equal(aman.open, true);
  assert.equal(aman.needsNudge, false);

  // Chat terakhir 21 jam lalu (sisa jendela 2,5 jam <= 4 jam), pengingat 5 jam lagi (sesudah jendela habis) -> nudge!
  const hampirHabis = evaluasiJendelaBaileys(
    now - (BAILEYS_REPLY_WINDOW_MS - 2.5 * 3600_000),
    now + 5 * 3600_000,
    now,
  );
  assert.equal(hampirHabis.open, true);
  assert.equal(hampirHabis.needsNudge, true);
  assert.ok(BAILEYS_NUDGE_LEAD_MS > 0);
  assert.ok(CATATAN_JENDELA_24_JAM_PENGINGAT.includes('24 jam'));
  assert.ok(CATATAN_JENDELA_24_JAM_PENGINGAT.includes('hey'));

  // Wiring check: gerbang Baileys & nudge terpasang di remind.ts dan whatsapp_baileys.ts
  const REMIND = baca('src/remind.ts');
  const BAILEYS = baca('src/whatsapp_baileys.ts');
  assert.match(REMIND, /terapkanGerbangJendelaBaileys/);
  assert.match(REMIND, /tambahCatatanJendela/);
  assert.doesNotMatch(
    REMIND.slice(REMIND.indexOf('export async function cekNudgeJendelaBaileys')),
    /adalahPengingatBaileys\(/,
    'cekNudgeJendelaBaileys tidak boleh menyaring keluar pengingat tanpa marker Baileys',
  );
  assert.match(BAILEYS, /cekNudgeJendelaBaileys/);
});

test('nag-reminder aman mendeteksi spam/bangunkan sampai dibalas dan berhenti otomatis saat user membalas atau batas 6x', () => {
  const u = deteksiPengulangan('tolong spam chat aku nnti di jam 4 subuh jangan berhenti smp aku bales');
  assert.ok(u);
  assert.equal(u.kind, 'interval_minutes');
  assert.equal(u.value, String(NAG_INTERVAL_MINUTES));
  assert.equal(u.nagUntilReply, true);

  const marked = tandaiNagPengingat('bangun jam 4 subuh');
  assert.equal(adalahNagPengingat(marked), true);
  assert.equal(bersihkanTeksPengingat(marked), 'bangun jam 4 subuh');

  const t0 = Date.UTC(2026, 11, 6, 21, 0, 0);
  // Kiriman pertama -> lanjut
  assert.equal(sudahBatasNagAtauDibalas({ repeatCount: 0, firstNagSentAtMs: null, lastInboundMs: null }), false);
  // Kiriman kedua, belum ada balasan setelah t0 -> lanjut
  assert.equal(sudahBatasNagAtauDibalas({ repeatCount: 1, firstNagSentAtMs: t0, lastInboundMs: t0 - 60_000 }), false);
  // User membalas setelah t0 -> BERHENTI
  assert.equal(sudahBatasNagAtauDibalas({ repeatCount: 1, firstNagSentAtMs: t0, lastInboundMs: t0 + 30_000 }), true);
  // Sudah mencapai 6x -> BERHENTI
  assert.equal(sudahBatasNagAtauDibalas({ repeatCount: NAG_MAX_COUNT, firstNagSentAtMs: t0, lastInboundMs: null }), true);
});
