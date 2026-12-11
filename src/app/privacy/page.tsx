'use client';

import React from 'react';
import Link from 'next/link';
import { SiteHeader } from '@/components/SiteHeader';
import { useI18n } from '@/lib/i18n';

export default function PrivacyPage() {
  const { lang } = useI18n();
  const isEn = lang === 'en';

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader compact />

      <main className="mx-auto w-full max-w-[74ch] flex-1 px-4 py-12 sm:px-6 lg:py-16">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent)] hover:underline underline-offset-4"
        >
          <span>&larr;</span>
          <span>{isEn ? 'Back to home' : 'Kembali ke halaman utama'}</span>
        </Link>

        <h1 className="mt-4 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-tight text-[var(--ink)] sm:text-4xl">
          {isEn ? 'Privacy Policy' : 'Kebijakan Privasi'}
        </h1>
        <p className="mt-2 text-xs font-medium text-[var(--ink-muted)] tabular-nums">
          {isEn ? 'Last updated: 10 September 2026' : 'Terakhir diperbarui: 10 September 2026'}
        </p>

        <article className="mt-8 space-y-8 text-[15px] leading-relaxed text-[var(--ink-muted)]">
          <section className="space-y-2.5">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-[var(--ink)]">
              {isEn ? '1. Summary' : '1. Ringkasan'}
            </h2>
            <p>
              {isEn
                ? 'FreeAIBot is an automated AI assistant accessible via Telegram and WhatsApp. This policy explains how messages and user identifiers are handled when interacting with the bot.'
                : 'FreeAIBot adalah asisten AI otomatis yang diakses lewat Telegram dan WhatsApp. Kebijakan ini menjelaskan bagaimana pesan dan data pengguna diperlakukan saat berinteraksi dengan bot.'}
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-[var(--ink)]">
              {isEn ? '2. Data Processed' : '2. Data yang Diproses'}
            </h2>
            <p>
              {isEn
                ? 'When you send a message to FreeAIBot, the system processes:'
                : 'Saat kamu mengirim pesan ke FreeAIBot, sistem memproses:'}
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong className="font-semibold text-[var(--ink)]">
                  {isEn ? 'Message content.' : 'Isi pesan.'}
                </strong>{' '}
                {isEn
                  ? 'Text, voice notes, images, or documents you send in order to compose a response.'
                  : 'Teks dan media yang kamu kirim, dipakai untuk menyusun jawaban.'}
              </li>
              <li>
                <strong className="font-semibold text-[var(--ink)]">
                  {isEn ? 'Platform identity.' : 'Identitas platform.'}
                </strong>{' '}
                {isEn
                  ? 'Telegram user ID or WhatsApp number/group ID used to maintain conversation context and reminders.'
                  : 'ID pengguna Telegram atau nomor WhatsApp, dipakai untuk menjaga sesi dan ingatan percakapan.'}
              </li>
              <li>
                <strong className="font-semibold text-[var(--ink)]">
                  {isEn ? 'Interaction timestamps.' : 'Waktu interaksi.'}
                </strong>{' '}
                {isEn
                  ? 'Used for rate limiting, timezone alignment, and reliable delivery.'
                  : 'Dipakai untuk membatasi laju permintaan dan menjaga kestabilan layanan.'}
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-[var(--ink)]">
              {isEn ? '3. How Data Is Used' : '3. Cara Data Dipakai'}
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                {isEn
                  ? 'Generating answers to your questions and commands using configured AI models.'
                  : 'Menyusun jawaban atas pertanyaanmu memakai model AI terkonfigurasi.'}
              </li>
              <li>
                {isEn
                  ? 'Preserving conversational continuity, reminders, notes, and user corrections (/salah).'
                  : 'Menjaga konteks percakapan, pengingat, catatan, dan preferensi pengguna.'}
              </li>
              <li>
                {isEn
                  ? 'Preventing abuse, spam, and quota exhaustion across carrier channels.'
                  : 'Mencegah spam dan penyalahgunaan, serta menjaga keamanan layanan.'}
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-[var(--ink)]">
              {isEn ? '4. Storage & Isolation' : '4. Penyimpanan & Pemisahan Data'}
            </h2>
            <p>
              {isEn
                ? 'Personal data is never sold or traded. Requests run through Vercel Serverless Functions and upstream AI inference gateways strictly to fulfill your prompt. Conversation history persists in Supabase PostgreSQL guarded by Row Level Security, with group tables separated from private chats.'
                : 'Data pribadimu tidak dijual, disewakan, atau diperdagangkan. Data diproses lewat fungsi serverless dan penyedia model AI semata-mata untuk menjalankan permintaanmu. Riwayat percakapan disimpan di Supabase PostgreSQL dengan Row Level Security serta tabel grup yang terisolasi dari chat pribadi.'}
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-[var(--ink)]">
              {isEn ? '5. User Rights & Data Deletion' : '5. Hak Pengguna & Penghapusan Data'}
            </h2>
            <p>
              {isEn
                ? 'You can clear active session history anytime via the /reset command or contact the bot maintainer to purge stored records.'
                : 'Kamu berhak meminta penghapusan riwayat percakapan dan data sesi kapan saja, baik lewat perintah /reset di percakapan maupun menghubungi pengelola bot.'}
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-[var(--ink)]">
              {isEn ? '6. Contact' : '6. Kontak'}
            </h2>
            <p>
              {isEn
                ? 'Questions or bug reports can be submitted through the direct report form on the home page.'
                : 'Pertanyaan atau laporan gangguan terkait layanan dapat dikirim langsung melalui formulir laporan di halaman utama.'}
            </p>
          </section>
        </article>

        <p className="mt-12 pt-4 text-xs text-[var(--ink-muted)]">
          FreeAIBot · Next.js App Router + Vercel Serverless + Supabase PostgreSQL
        </p>
      </main>
    </div>
  );
}
