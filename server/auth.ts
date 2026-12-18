import crypto from 'node:crypto';
import type {NextFunction, Request, Response} from 'express';
import {
  findUserById,
  findValidSession,
  toPublicUser,
} from './store.ts';
import type {User} from '../src/types.ts';

export interface AuthenticatedRequest extends Request {
  user?: User;
  tokenHash?: string;
}

export function hashPassword(password: string): {salt: string; hash: string} {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return {salt, hash};
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateSessionToken(): {token: string; tokenHash: string} {
  const token = crypto.randomBytes(32).toString('base64url');
  return {token, tokenHash: hashToken(token)};
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Authentication required. Please sign in.'});
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({error: 'Authentication token is missing.'});
    return;
  }

  const tokenHash = hashToken(token);
  const session = findValidSession(tokenHash);
  if (!session) {
    res.status(401).json({error: 'Your session has expired. Please sign in again.'});
    return;
  }

  const user = findUserById(session.userId);
  if (!user) {
    res.status(401).json({error: 'Account not found. Please sign in again.'});
    return;
  }

  req.user = toPublicUser(user);
  req.tokenHash = tokenHash;
  next();
}
