import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { Bricolage_Grotesque, Host_Grotesk, Spline_Sans_Mono } from 'next/font/google';
import Script from 'next/script';
import { Providers } from '@/components/Providers';
import './globals.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-bricolage',
  display: 'swap',
});

const hostGrotesk = Host_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-host',
  display: 'swap',
});

const splineMono = Spline_Sans_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-spline-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FreeAIBot - Asisten AI Multimodal WhatsApp & Telegram',
  description:
    'Asisten AI multimodal untuk WhatsApp dan Telegram dengan router failover enam tier, Voice Note Whisper, audit dokumen PDF/Word, 221 stiker kontekstual, dan memori Supabase PostgreSQL.',
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
    apple: '/favicon.svg',
  },
};

export const viewport: Viewport = {
  themeColor: '#111315',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      data-theme="dark"
      suppressHydrationWarning
      className={`${bricolage.variable} ${hostGrotesk.variable} ${splineMono.variable}`}
    >
      <body className="min-h-dvh flex flex-col bg-ground text-ink font-sans antialiased">
        <Script src="/js/theme-init.js" strategy="beforeInteractive" />
        <Providers>{children}</Providers>
        <Analytics />
      </body>
    </html>
  );
}
