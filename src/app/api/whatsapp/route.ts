import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import whatsappHandler from '@/api-handlers/whatsapp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, whatsappHandler);
}

export async function POST(request: Request) {
  return bridgeVercelHandler(request, whatsappHandler, { rawBodyOnly: true });
}
