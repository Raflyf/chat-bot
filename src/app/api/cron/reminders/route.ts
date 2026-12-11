import { bridgeVercelHandler } from '@/lib/vercel-bridge';
import remindersCronHandler from '@/api-handlers/cron/reminders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: Request) {
  return bridgeVercelHandler(request, remindersCronHandler);
}

export async function POST(request: Request) {
  return bridgeVercelHandler(request, remindersCronHandler);
}
