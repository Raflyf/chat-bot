import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import statsHandler from '@/api-handlers/stats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 45;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, statsHandler);
}
