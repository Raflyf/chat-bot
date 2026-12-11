import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import backupCronHandler from '@/api-handlers/cron/backup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, backupCronHandler);
}

export async function POST(request: Request) {
  return bridgeVercelHandler(request, backupCronHandler);
}
