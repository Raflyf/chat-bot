import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import baileysBackupHandler from '@/api-handlers/baileys-backup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, baileysBackupHandler);
}

export async function POST(request: Request) {
  return bridgeVercelHandler(request, baileysBackupHandler);
}
