import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import mem0Handler from '@/api-handlers/mem0';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 45;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, mem0Handler);
}

export async function POST(request: Request) {
  return bridgeVercelHandler(request, mem0Handler);
}
