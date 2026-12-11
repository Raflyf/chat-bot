import type { Metadata } from 'next';
import { DashboardView } from '@/components/dashboard/DashboardView';

export const metadata: Metadata = {
  title: 'Konsol Admin - FreeAIBot',
  description:
    'Dashboard pemantauan kuota API, failover VPS Baileys & Local AI, matriks model, dan riwayat percakapan FreeAIBot.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardPage() {
  return <DashboardView />;
}
