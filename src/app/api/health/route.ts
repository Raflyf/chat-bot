import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import healthHandler from '@/api-handlers/health';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 10;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, healthHandler);
}
