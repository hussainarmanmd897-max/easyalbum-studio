import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { AccessUserPublic, AccessUserStatus } from '../shared/types';
import { getDataRoot } from './paths';

interface StoredUserRecord {
  id: string;
  name: string;
  role: 'member';
  status: AccessUserStatus;
  passwordHash: string;
  note?: string;
  tokenVersion: number;
  createdAt: string;
  lastLoginAt?: string;
}

interface AuthStoreData {
  sessionSecret: string;
  adminPasswordHash: string | null;
  adminTokenVersion: number;
  requireOnLocalhost: boolean;
  users: StoredUserRecord[];
}

export interface SessionPayload {
  sub: string; // 'admin' or user.id
  role: 'admin' | 'member';
  tv: number;
  exp: number;
}

/**
 * PRE-SET ONLINE ACCESS PASSWORD
 * Change this string (or set EASYALBUM_ADMIN_PASSWORD in Render Environment Variables).
 * Online visitors MUST enter this password (or a user/password you explicitly created).
 * Visitors cannot self-register or set an owner password online.
 */
export const PRESET_ACCESS_PASSWORD =
  process.env.EASYALBUM_ADMIN_PASSWORD?.trim() || 'EasyAlbum@2026';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getAuthStorePath(): string {
  return path.join(getDataRoot(), 'auth.json');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, hex] = storedHash.split(':');
  if (!salt || !hex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function readAuthStore(): AuthStoreData {
  const filePath = getAuthStorePath();
  const root = path.dirname(filePath);
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }

  let data: AuthStoreData | null = null;
  if (fs.existsSync(filePath)) {
    try {
      data = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as AuthStoreData;
    } catch {
      data = null;
    }
  }

  let dirty = false;
  if (!data) {
    data = {
      sessionSecret: process.env.EASYALBUM_SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
      adminPasswordHash: null,
      adminTokenVersion: 1,
      requireOnLocalhost: false,
      users: [],
    };
    dirty = true;
  }

  if (!data.sessionSecret) {
    data.sessionSecret = process.env.EASYALBUM_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
    dirty = true;
  }

  const envPass = process.env.EASYALBUM_ADMIN_PASSWORD?.trim();
  const desiredPreset = envPass || PRESET_ACCESS_PASSWORD;
  if (!data.adminPasswordHash) {
    data.adminPasswordHash = hashPassword(desiredPreset);
    dirty = true;
  } else if (envPass && !verifyPassword(envPass, data.adminPasswordHash)) {
    data.adminPasswordHash = hashPassword(envPass);
    data.adminTokenVersion = (data.adminTokenVersion || 1) + 1;
    dirty = true;
  }

  if (!Array.isArray(data.users)) {
    data.users = [];
    dirty = true;
  }

  if (dirty) {
    writeAuthStore(data);
  }
  return data;
}

function writeAuthStore(data: AuthStoreData): void {
  const filePath = getAuthStorePath();
  const root = path.dirname(filePath);
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

export function isAdminConfigured(): boolean {
  return !!readAuthStore().adminPasswordHash;
}

export function getAuthSettingsSummary(): {
  adminConfigured: boolean;
  requireOnLocalhost: boolean;
  pendingCount: number;
} {
  const data = readAuthStore();
  return {
    adminConfigured: !!data.adminPasswordHash,
    requireOnLocalhost: !!data.requireOnLocalhost,
    pendingCount: data.users.filter((u) => u.status === 'pending').length,
  };
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const data = readAuthStore();
  const secret = process.env.EASYALBUM_SESSION_SECRET || data.sessionSecret;
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(full), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null
): { sub: string; role: 'admin' | 'member'; userName: string } | null {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;

  const data = readAuthStore();
  const secret = process.env.EASYALBUM_SESSION_SECRET || data.sessionSecret;
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  let parsed: SessionPayload;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as SessionPayload;
  } catch {
    return null;
  }

  if (!parsed || parsed.exp < Date.now()) return null;

  if (parsed.role === 'admin' && parsed.sub === 'admin') {
    if (!data.adminPasswordHash || parsed.tv !== data.adminTokenVersion) return null;
    return { sub: 'admin', role: 'admin', userName: 'Owner (Admin)' };
  }

  if (parsed.role === 'member') {
    const user = data.users.find((u) => u.id === parsed.sub);
    if (!user || user.status !== 'active' || parsed.tv !== user.tokenVersion) {
      return null;
    }
    return { sub: user.id, role: 'member', userName: user.name };
  }

  return null;
}

export function setupInitialAdminPassword(password: string): { ok: boolean; error?: string; token?: string } {
  const clean = (password || '').trim();
  if (clean.length < 4) {
    return { ok: false, error: 'Password must be at least 4 characters long.' };
  }
  const data = readAuthStore();
  if (data.adminPasswordHash) {
    return { ok: false, error: 'Admin password is already configured.' };
  }
  data.adminPasswordHash = hashPassword(clean);
  data.adminTokenVersion = (data.adminTokenVersion || 1) + 1;
  writeAuthStore(data);
  const token = signSessionToken({ sub: 'admin', role: 'admin', tv: data.adminTokenVersion });
  return { ok: true, token };
}

export function loginWithCredentials(
  nameOrRole: string,
  password: string
): {
  ok: boolean;
  token?: string;
  role?: 'admin' | 'member';
  userName?: string;
  error?: string;
} {
  const data = readAuthStore();
  const ident = (nameOrRole || '').trim().toLowerCase();
  const cleanPass = password || '';

  if (!data.adminPasswordHash) {
    return { ok: false, error: 'Owner password is not set yet. Complete initial setup first.' };
  }

  // Admin match: explicit 'admin'/'owner'/blank identifier OR password matches admin password when no conflicting member name
  const isExplicitAdmin = ident === '' || ident === 'admin' || ident === 'owner';
  if (isExplicitAdmin) {
    if (verifyPassword(cleanPass, data.adminPasswordHash)) {
      const token = signSessionToken({ sub: 'admin', role: 'admin', tv: data.adminTokenVersion });
      return { ok: true, token, role: 'admin', userName: 'Owner (Admin)' };
    }
    if (ident === 'admin' || ident === 'owner') {
      return { ok: false, error: 'Incorrect owner password.' };
    }
  }

  // Approved member lookup by exact name (case-insensitive)
  if (ident) {
    const matched = data.users.find((u) => u.name.trim().toLowerCase() === ident);
    if (matched) {
      if (!verifyPassword(cleanPass, matched.passwordHash)) {
        return { ok: false, error: 'Incorrect password.' };
      }
      if (matched.status === 'pending') {
        return {
          ok: false,
          error: 'Your access request is still waiting for the studio owner to approve it.',
        };
      }
      if (matched.status === 'rejected' || matched.status === 'revoked') {
        return {
          ok: false,
          error: 'Access for this account has been revoked or denied by the owner.',
        };
      }
      matched.lastLoginAt = new Date().toISOString();
      writeAuthStore(data);
      const token = signSessionToken({ sub: matched.id, role: 'member', tv: matched.tokenVersion });
      return { ok: true, token, role: 'member', userName: matched.name };
    }
  }

  // Convenience fallback: allow owner to log in just by typing the Admin password even with blank name
  if (!ident && verifyPassword(cleanPass, data.adminPasswordHash)) {
    const token = signSessionToken({ sub: 'admin', role: 'admin', tv: data.adminTokenVersion });
    return { ok: true, token, role: 'admin', userName: 'Owner (Admin)' };
  }

  return { ok: false, error: 'Invalid name or password, or access not yet approved.' };
}

export function submitAccessRequest(params: {
  name: string;
  password: string;
  note?: string;
}): { ok: boolean; error?: string; user?: AccessUserPublic } {
  const name = (params.name || '').trim();
  const password = params.password || '';
  if (name.length < 2) {
    return { ok: false, error: 'Please enter your name (at least 2 characters).' };
  }
  if (name.toLowerCase() === 'admin' || name.toLowerCase() === 'owner') {
    return { ok: false, error: 'That name is reserved.' };
  }
  if (password.length < 4) {
    return { ok: false, error: 'Please choose a password of at least 4 characters.' };
  }

  const data = readAuthStore();
  const existing = data.users.find((u) => u.name.trim().toLowerCase() === name.toLowerCase());
  if (existing) {
    if (existing.status === 'active') {
      return { ok: false, error: 'This name is already approved. Switch to Sign In.' };
    }
    if (existing.status === 'pending') {
      return { ok: false, error: 'An access request with this name is already waiting for approval.' };
    }
    // Re-open rejected/revoked request with updated password
    existing.status = 'pending';
    existing.passwordHash = hashPassword(password);
    existing.note = (params.note || '').trim() || undefined;
    existing.tokenVersion += 1;
    writeAuthStore(data);
    return { ok: true, user: toPublicUser(existing) };
  }

  const record: StoredUserRecord = {
    id: `usr-${uuidv4().slice(0, 8)}`,
    name,
    role: 'member',
    status: 'pending',
    passwordHash: hashPassword(password),
    note: (params.note || '').trim() || undefined,
    tokenVersion: 1,
    createdAt: new Date().toISOString(),
  };
  data.users.push(record);
  writeAuthStore(data);
  return { ok: true, user: toPublicUser(record) };
}

function toPublicUser(u: StoredUserRecord): AccessUserPublic {
  return {
    id: u.id,
    name: u.name,
    role: u.role,
    status: u.status,
    note: u.note,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

export function listAccessUsers(): AccessUserPublic[] {
  const data = readAuthStore();
  return [...data.users]
    .sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .map(toPublicUser);
}

export function createApprovedMember(params: {
  name: string;
  password: string;
  note?: string;
}): { ok: boolean; error?: string; user?: AccessUserPublic } {
  const name = (params.name || '').trim();
  const password = params.password || '';
  if (name.length < 2) {
    return { ok: false, error: 'Name must be at least 2 characters.' };
  }
  if (name.toLowerCase() === 'admin' || name.toLowerCase() === 'owner') {
    return { ok: false, error: 'Cannot create a user named Admin or Owner.' };
  }
  if (password.length < 4) {
    return { ok: false, error: 'Password must be at least 4 characters.' };
  }

  const data = readAuthStore();
  const existing = data.users.find((u) => u.name.trim().toLowerCase() === name.toLowerCase());
  if (existing) {
    existing.passwordHash = hashPassword(password);
    existing.status = 'active';
    existing.note = (params.note || '').trim() || existing.note;
    existing.tokenVersion += 1;
    writeAuthStore(data);
    return { ok: true, user: toPublicUser(existing) };
  }

  const record: StoredUserRecord = {
    id: `usr-${uuidv4().slice(0, 8)}`,
    name,
    role: 'member',
    status: 'active',
    passwordHash: hashPassword(password),
    note: (params.note || '').trim() || undefined,
    tokenVersion: 1,
    createdAt: new Date().toISOString(),
  };
  data.users.push(record);
  writeAuthStore(data);
  return { ok: true, user: toPublicUser(record) };
}

export function updateMemberStatus(userId: string, status: AccessUserStatus): AccessUserPublic[] {
  const data = readAuthStore();
  const user = data.users.find((u) => u.id === userId);
  if (user) {
    user.status = status;
    if (status !== 'active') {
      user.tokenVersion += 1; // Immediately invalidate active cookies on revoke/reject
    }
    writeAuthStore(data);
  }
  return listAccessUsers();
}

export function deleteMember(userId: string): AccessUserPublic[] {
  const data = readAuthStore();
  data.users = data.users.filter((u) => u.id !== userId);
  writeAuthStore(data);
  return listAccessUsers();
}

export function updateAdminPassword(newPassword: string): { ok: boolean; token?: string; error?: string } {
  const clean = (newPassword || '').trim();
  if (clean.length < 4) {
    return { ok: false, error: 'Password must be at least 4 characters.' };
  }
  const data = readAuthStore();
  data.adminPasswordHash = hashPassword(clean);
  data.adminTokenVersion = (data.adminTokenVersion || 1) + 1;
  writeAuthStore(data);
  const token = signSessionToken({ sub: 'admin', role: 'admin', tv: data.adminTokenVersion });
  return { ok: true, token };
}

export function setRequireLoginOnLocalhost(enabled: boolean): boolean {
  const data = readAuthStore();
  data.requireOnLocalhost = !!enabled;
  writeAuthStore(data);
  return data.requireOnLocalhost;
}
