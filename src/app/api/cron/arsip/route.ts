import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import arsipCronHandler from '@/api-handlers/cron/arsip';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, arsipCronHandler);
}

export async function POST(request: Request) {
  return bridgeVercelHandler(request, arsipCronHandler);
}
