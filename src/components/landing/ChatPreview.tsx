'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { RelayMark } from '@/components/icons/SwitchboardIcons';
import { useI18n } from '@/lib/i18n';

interface ChatScenario {
  id: 'voice' | 'vision' | 'doc' | 'remind';
  labelId: string;
  labelEn: string;
  userTime: string;
  botTime: string;
  userTextId: string;
  userTextEn: string;
  botTextId: string;
  botTextEn: string;
  stickerFile?: string;
  stickerAlt?: string;
}

const CHAT_SCENARIOS: ChatScenario[] = [
  {
    id: 'voice',
    labelId: 'Pesan Suara',
    labelEn: 'Voice Note',
    userTime: '19:02',
    botTime: '19:02',
    userTextId: '[Pesan Suara 0:07] Tolong ingetin jam 7 malam minum vitamin ya, sama cek prakiraan cuaca Bandung besok.',
    userTextEn: '[Voice Note 0:07] Remind me to take vitamins at 7 PM tonight, and check tomorrow weather in Bandung.',
    botTextId: 'Siap, pengingat minum vitamin jam 19.00 WIB sudah dicatat. Besok Bandung cenderung berawan cerah sekitar 20-27 C, aman untuk aktivitas luar.',
    botTextEn: 'Got it, vitamin reminder set for 7:00 PM WIB. Tomorrow in Bandung looks partly cloudy around 20-27 C.',
    stickerFile: '/stickers/stk_099.webp',
    stickerAlt: 'Stiker konfirmasi XIAP',
  },
  {
    id: 'vision',
    labelId: 'Foto & Stiker',
    labelEn: 'Photo & Sticker',
    userTime: '20:14',
    botTime: '20:14',
    userTextId: '[Foto tangkapan layar error deploy] Kenapa build ini gagal di port 3000?',
    userTextEn: '[Deploy error screenshot] Why is this build failing on port 3000?',
    botTextId: 'Dari tangkapan layarnya, proses Node sebelumnya masih memegang port 3000 (EADDRINUSE). Hentikan proses aktif dulu sebelum menyalakan server ulang.',
    botTextEn: 'The screenshot shows an earlier Node process still binding port 3000 (EADDRINUSE). Stop that active process before restarting.',
    stickerFile: '/stickers/stk_094.webp',
    stickerAlt: 'Stiker Let Him Kuk',
  },
  {
    id: 'doc',
    labelId: 'Dokumen PDF',
    labelEn: 'PDF File',
    userTime: '09:40',
    botTime: '09:40',
    userTextId: '[Laporan_Q3.pdf · 14 halaman] Rangkum poin utama pengeluarannya dong.',
    userTextEn: '[Report_Q3.pdf · 14 pages] Summarize the key spending items.',
    botTextId: 'Total pengeluaran Q3 fokus di infrastruktur cloud (42%) dan operasional distribusi (31%). Rincian tabel halaman 6 mencatat penghematan 18% dibanding kuartal lalu.',
    botTextEn: 'Q3 expenses center on cloud infrastructure (42%) and distribution operations (31%). Page 6 shows an 18% reduction versus last quarter.',
  },
  {
    id: 'remind',
    labelId: 'Jadwal & Kas',
    labelEn: 'Schedule & Cashflow',
    userTime: '08:15',
    botTime: '08:15',
    userTextId: 'Catat tadi beli kopi 28rb, sama ingetin besok jam 9 pagi meeting tim.',
    userTextEn: 'Log coffee expense 28k, and remind me tomorrow at 9 AM for team meeting.',
    botTextId: 'Pengeluaran kopi Rp 28.000 masuk ke rekap hari ini, dan pengingat meeting tim besok jam 09.00 WIB sudah tersimpan.',
    botTextEn: 'Logged 28,000 expense under today recap and scheduled your team meeting reminder for tomorrow at 9:00 AM.',
    stickerFile: '/stickers/stk_124.webp',
    stickerAlt: 'Stiker CATAT GUYS',
  },
];

export function ChatPreview() {
  const { lang, t } = useI18n();
  const isEn = lang === 'en';
  const [activeId, setActiveId] = useState<ChatScenario['id']>('voice');
  const current = CHAT_SCENARIOS.find((s) => s.id === activeId) ?? CHAT_SCENARIOS[0];

  return (
    <div className="rounded-2xl bg-[var(--surface)] p-4 sm:p-5" aria-label={t('chat.title')}>
      <div className="pb-3">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[var(--ink)]">
          {t('chat.title')}
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">{t('chat.sub')}</p>
      </div>

      {/* Interactive chat canvas frame */}
      <div className="overflow-hidden rounded-xl bg-[var(--surface-sunken)]">
        <img
          src="/assets/bg-hd.webp"
          alt="Latar atmosfer obrolan FreeAIBot"
          className="h-36 w-full object-cover"
        />
        <div data-ui="chat-preview" className="bg-[var(--bg)]/95 p-4">
          {/* Scenario selector pills */}
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t('chat.title')}>
            {CHAT_SCENARIOS.map((item) => {
              const selected = item.id === activeId;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveId(item.id)}
                  className={`min-h-10 rounded-md px-3 text-[13px] font-semibold transition-colors duration-150 ${
                    selected
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-sunken)]'
                  }`}
                >
                  {isEn ? item.labelEn : item.labelId}
                </button>
              );
            })}
          </div>

          {/* Animated conversation bubbles */}
          <motion.div
            key={current.id}
            initial={{ opacity: 0.5, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="mt-4 space-y-3"
          >
            {/* User bubble (right) */}
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--carrier-wa)] px-4 py-2.5 text-[15px] leading-relaxed text-[var(--carrier-wa-ink)]">
                <p>{isEn ? current.userTextEn : current.userTextId}</p>
                <div className="mt-1 text-right text-[13px] opacity-85 tabular-nums">
                  {current.userTime}
                </div>
              </div>
            </div>

            {/* Bot bubble (left) */}
            <div className="flex items-start gap-2.5">
              <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--surface)] text-[var(--ink)]">
                <RelayMark className="h-5 w-5" />
              </span>
              <div className="max-w-[86%] space-y-2">
                <div className="rounded-2xl rounded-bl-sm bg-[var(--surface)] px-4 py-3 text-[15px] leading-relaxed text-[var(--ink)]">
                  <p>{isEn ? current.botTextEn : current.botTextId}</p>
                  <div className="mt-1 text-right text-[13px] text-[var(--ink-muted)] tabular-nums">
                    {current.botTime}
                  </div>
                </div>

                {current.stickerFile && (
                  <div className="inline-flex items-center gap-3 rounded-xl bg-[var(--surface)] p-2.5">
                    <img
                      src={current.stickerFile}
                      alt={current.stickerAlt || 'Stiker respons bot'}
                      className="h-16 w-16 object-contain"
                    />
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
