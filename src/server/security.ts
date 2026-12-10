import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { verifyMessage } from 'viem';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const RECEIPT_SECRET = process.env.RECEIPT_HMAC_SECRET || crypto.randomBytes(32).toString('hex');
const WEBHOOK_SECRET = process.env.RELAYER_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashToken(token: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(token).digest('hex');
}

export function signEscrowReceipt(payload: Record<string, unknown>): string {
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  return '0x' + crypto.createHmac('sha256', RECEIPT_SECRET).update(canonical).digest('hex');
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  if (!signatureHeader) return false;
  const expected = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
  const cleanHeader = signatureHeader.replace(/^sha256=/, '');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(cleanHeader, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function verifyWalletSignature(params: {
  address: string;
  message: string;
  signature: string;
}): Promise<boolean> {
  try {
    const valid = await verifyMessage({
      address: params.address as `0x${string}`,
      message: params.message,
      signature: params.signature as `0x${string}`,
    });
    return valid;
  } catch {
    return false;
  }
}

export function generateHashId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function generateTrackingCode(chainSlug: string): string {
  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `KC-${chainSlug.slice(0, 3).toUpperCase()}-${code}`;
}

// Sliding-window in-memory rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function apiRateLimiter(maxRequests = 180, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before retrying.',
        retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000),
      });
    }
    next();
  };
}
