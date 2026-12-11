import fs from 'node:fs';
import path from 'node:path';
import { LandingView } from '@/components/landing/LandingView';

function readPackageVersion(): string {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version || '0.93.0';
  } catch {
    return '0.93.0';
  }
}

export default function HomePage() {
  const version = readPackageVersion();
  return <LandingView appVersion={version} />;
}
