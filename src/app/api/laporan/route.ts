import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import laporanHandler from '@/api-handlers/laporan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(request: Request) {
  return bridgeVercelHandler(request, laporanHandler);
}
