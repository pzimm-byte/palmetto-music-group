import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookieSecret } from '@/lib/auth/mode';

/** Signed links for STORAGE_MODE=local, standing in for S3 presigned URLs. */
export function signFileToken(op: 'get' | 'put', key: string, seconds: number, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + seconds;
  return `${exp}.${mac(op, key, exp)}`;
}

export function checkFileToken(op: 'get' | 'put', key: string, token: string | null, now = Date.now()): boolean {
  const [exp, sig] = (token ?? '').split('.');
  if (!exp || !sig || Number(exp) * 1000 < now) return false;
  const want = Buffer.from(mac(op, key, Number(exp)));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

function mac(op: string, key: string, exp: number): string {
  return createHmac('sha256', cookieSecret()).update(`file:${op}:${key}:${exp}`).digest('base64url');
}
