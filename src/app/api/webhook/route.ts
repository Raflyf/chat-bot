import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import webhookHandler from '@/api-handlers/webhook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  return bridgeVercelHandler(request, webhookHandler);
}
