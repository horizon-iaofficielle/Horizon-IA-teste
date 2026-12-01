import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AUTH_DIR = path.resolve(__dirname, '..', '.work-env');
const USERS_PATH = path.resolve(AUTH_DIR, 'auth-users.json');
const WEBHOOK_KEY_PATH = path.resolve(AUTH_DIR, 'webhook-key.txt');

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_SECRET: Buffer = (() => {
  const envSecret = (process.env.AUTH_SESSION_SECRET || '').trim();
  if (envSecret) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return crypto.randomBytes(32);
})();

export interface AuthUserPublic {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

interface StoredUserRecord extends AuthUserPublic {
  passwordHash: string;
  salt: string;
  createdAt: number;
}

interface SessionPayload {
  jti: string;
  sub: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUserPublic;
  authTokenJti?: string;
}

const revokedTokenIds = new Set<string>();
const loginAttemptBuckets = new Map<string, { count: number; resetAt: number }>();

function ensureAuthDir(): void {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
}

function readStoredUsers(): StoredUserRecord[] {
  ensureAuthDir();
  if (!fs.existsSync(USERS_PATH)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(USERS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredUserRecord[]) : [];
  } catch {
    return [];
  }
}

function writeStoredUsers(users: StoredUserRecord[]): void {
  ensureAuthDir();
  fs.writeFileSync(USERS_PATH, JSON.stringify(users, null, 2), 'utf8');
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPasswordHash(password: string, saltHex: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getEnvAdminPasscode(): string {
  return (process.env.AUTH_ADMIN_PASSCODE || '').trim();
}

export function getAuthStatusSnapshot(req: Request): {
  needsSetup: boolean;
  adminConfiguredViaEnv: boolean;
  authenticated: boolean;
  user: AuthUserPublic | null;
} {
  const envPasscode = getEnvAdminPasscode();
  const users = readStoredUsers();
  const needsSetup = !envPasscode && users.length === 0;
  const verified = verifyRequestBearer(req);

  return {
    needsSetup,
    adminConfiguredViaEnv: Boolean(envPasscode),
    authenticated: Boolean(verified),
    user: verified ? verified.user : null,
  };
}

function issueSessionToken(user: AuthUserPublic): string {
  const now = Date.now();
  const payload: SessionPayload = {
    jti: crypto.randomBytes(12).toString('hex'),
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): { user: AuthUserPublic; jti: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  if (!timingSafeCompareStrings(sig, expectedSig)) {
    return null;
  }

  try {
    const raw = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    const payload = JSON.parse(raw) as SessionPayload;
    if (!payload?.sub || !payload?.jti || typeof payload.exp !== 'number') {
      return null;
    }
    if (Date.now() > payload.exp) {
      return null;
    }
    if (revokedTokenIds.has(payload.jti)) {
      return null;
    }
    return {
      jti: payload.jti,
      user: {
        id: payload.sub,
        name: payload.name,
        email: payload.email,
        role: payload.role === 'admin' ? 'admin' : 'user',
      },
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function verifyRequestBearer(req: Request): { user: AuthUserPublic; jti: string } | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  return verifySessionToken(token);
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const verified = verifyRequestBearer(req);
  if (!verified) {
    res.status(401).json({ error: 'Authentification requise. Veuillez vous connecter.' });
    return;
  }
  req.authUser = verified.user;
  req.authTokenJti = verified.jti;
  next();
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const bucket = loginAttemptBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    loginAttemptBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 15) {
    return false;
  }
  bucket.count += 1;
  return true;
}

export function setupInitialAdmin(input: {
  name?: string;
  email?: string;
  password?: string;
}):
  | { ok: true; token: string; user: AuthUserPublic }
  | { ok: false; status: number; error: string } {
  const envPasscode = getEnvAdminPasscode();
  const users = readStoredUsers();

  if (envPasscode || users.length > 0) {
    return {
      ok: false,
      status: 409,
      error: 'La configuration initiale est déjà verrouillée. Veuillez vous connecter.',
    };
  }

  const name = (input.name || '').trim().slice(0, 60);
  const email = normalizeEmail(input.email || '');
  const password = input.password || '';

  if (!name) {
    return { ok: false, status: 400, error: 'Veuillez renseigner votre nom.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, status: 400, error: 'Adresse e-mail invalide.' };
  }
  if (password.length < 8) {
    return {
      ok: false,
      status: 400,
      error: 'Le mot de passe doit contenir au moins 8 caractères.',
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const adminUser: StoredUserRecord = {
    id: `usr_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    name,
    email,
    role: 'admin',
    passwordHash,
    salt,
    createdAt: Date.now(),
  };

  writeStoredUsers([adminUser]);

  const publicUser: AuthUserPublic = {
    id: adminUser.id,
    name: adminUser.name,
    email: adminUser.email,
    role: adminUser.role,
  };
  return { ok: true, token: issueSessionToken(publicUser), user: publicUser };
}

export function registerStandardUser(input: {
  name?: string;
  email?: string;
  password?: string;
}):
  | { ok: true; token: string; user: AuthUserPublic }
  | { ok: false; status: number; error: string } {
  const envPasscode = getEnvAdminPasscode();
  const users = readStoredUsers();

  if (!envPasscode && users.length === 0) {
    return {
      ok: false,
      status: 409,
      error: 'Veuillez d’abord terminer la configuration initiale administrateur.',
    };
  }

  const name = (input.name || '').trim().slice(0, 60);
  const email = normalizeEmail(input.email || '');
  const password = input.password || '';

  if (!name) {
    return { ok: false, status: 400, error: 'Veuillez renseigner votre nom.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, status: 400, error: 'Adresse e-mail invalide.' };
  }
  if (password.length < 8) {
    return {
      ok: false,
      status: 400,
      error: 'Le mot de passe doit contenir au moins 8 caractères.',
    };
  }
  if (users.some((u) => u.email === email)) {
    return { ok: false, status: 409, error: 'Un compte existe déjà avec cette adresse e-mail.' };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const newUser: StoredUserRecord = {
    id: `usr_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    name,
    email,
    role: 'user',
    passwordHash,
    salt,
    createdAt: Date.now(),
  };

  writeStoredUsers([...users, newUser]);

  const publicUser: AuthUserPublic = {
    id: newUser.id,
    name: newUser.name,
    email: newUser.email,
    role: newUser.role,
  };
  return { ok: true, token: issueSessionToken(publicUser), user: publicUser };
}

export function loginUser(
  req: Request,
  input: { email?: string; password?: string },
):
  | { ok: true; token: string; user: AuthUserPublic }
  | { ok: false; status: number; error: string } {
  const clientKey = req.ip || 'default';
  if (!checkRateLimit(clientKey)) {
    return {
      ok: false,
      status: 429,
      error: 'Trop de tentatives. Veuillez patienter une minute.',
    };
  }

  const email = normalizeEmail(input.email || '');
  const password = input.password || '';
  if (!password) {
    return { ok: false, status: 400, error: 'Identifiants invalides.' };
  }

  // Configured environment admin passcode overrides any first-run claimed fallback hash
  const envPasscode = getEnvAdminPasscode();
  if (envPasscode && timingSafeCompareStrings(password, envPasscode)) {
    const users = readStoredUsers();
    const existingAdmin = users.find((u) => u.role === 'admin');
    const adminUser: AuthUserPublic = {
      id: existingAdmin?.id || 'env_admin',
      name: existingAdmin?.name || 'Administrateur',
      email: email || existingAdmin?.email || 'admin@horizon.local',
      role: 'admin',
    };
    return { ok: true, token: issueSessionToken(adminUser), user: adminUser };
  }

  if (!isValidEmail(email)) {
    return { ok: false, status: 401, error: 'E-mail ou mot de passe incorrect.' };
  }

  const users = readStoredUsers();
  const matched = users.find((u) => u.email === email);
  if (!matched || !verifyPasswordHash(password, matched.salt, matched.passwordHash)) {
    return { ok: false, status: 401, error: 'E-mail ou mot de passe incorrect.' };
  }

  const publicUser: AuthUserPublic = {
    id: matched.id,
    name: matched.name,
    email: matched.email,
    role: matched.role,
  };
  return { ok: true, token: issueSessionToken(publicUser), user: publicUser };
}

export function logoutRequest(req: Request): void {
  const verified = verifyRequestBearer(req);
  if (verified?.jti) {
    revokedTokenIds.add(verified.jti);
  }
}

export function getWorkWebhookKey(): string {
  ensureAuthDir();
  if (fs.existsSync(WEBHOOK_KEY_PATH)) {
    const existing = fs.readFileSync(WEBHOOK_KEY_PATH, 'utf8').trim();
    if (existing.length >= 16) {
      return existing;
    }
  }
  const created = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(WEBHOOK_KEY_PATH, created, 'utf8');
  return created;
}

export function isAuthorizedWebhookOrUser(req: Request): boolean {
  if (verifyRequestBearer(req)) {
    return true;
  }
  const providedKey =
    (typeof req.query.key === 'string' ? req.query.key : '') ||
    (typeof req.headers['x-webhook-token'] === 'string' ? req.headers['x-webhook-token'] : '');
  const trimmed = providedKey.trim();
  if (!trimmed) return false;
  return timingSafeCompareStrings(trimmed, getWorkWebhookKey());
}
