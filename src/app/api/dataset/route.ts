import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import datasetHandler from '@/api-handlers/dataset';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, datasetHandler);
}
