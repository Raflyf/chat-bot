import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import adminOtpHandler from '@/api-handlers/admin-otp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 15;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, adminOtpHandler);
}

export async function POST(request: Request) {
  return bridgeVercelHandler(request, adminOtpHandler);
}

export async function OPTIONS(request: Request) {
  return bridgeVercelHandler(request, adminOtpHandler);
}
