// Shared crypto helpers for Krikbuzz Live edge functions.
// PBKDF2-SHA256 password hashing + HS256 JWT signing/verification (Web Crypto only).

const ITERATIONS = 100_000;

function b64urlEncode(bytes: Uint8Array): string {
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(input: string): Uint8Array {
  const s = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = s + '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const te = new TextEncoder();
const td = new TextDecoder();

export function toB64Url(bytes: Uint8Array): string {
  return b64urlEncode(bytes);
}

export function fromB64Url(s: string): Uint8Array {
  return b64urlDecode(s);
}

export function randomHex(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- password hashing ----------

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return pbkdf2(password, salt, ITERATIONS).then((hash) =>
    `pbkdf2$${ITERATIONS}$${b64urlEncode(salt)}$${b64urlEncode(hash)}`
  );
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = parseInt(parts[1], 10);
  const salt = b64urlDecode(parts[2]);
  const expected = b64urlDecode(parts[3]);
  const actual = await pbkdf2WithIterations(password, salt, iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  return pbkdf2WithIterations(password, salt, iterations);
}

async function pbkdf2WithIterations(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}

// ---------- JWT (HS256) ----------

export interface JwtPayload {
  sub: string;
  email: string;
  role: 'fan' | 'admin';
  iat: number;
  exp: number;
}

export async function signJwt(payload: JwtPayload, secretHex: string): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const h = b64urlEncode(te.encode(JSON.stringify(header)));
  const p = b64urlEncode(te.encode(JSON.stringify(payload)));
  const signingInput = `${h}.${p}`;
  const key = await importSecret(secretHex);
  const sig = await crypto.subtle.sign('HMAC', key, te.encode(signingInput));
  return `${signingInput}.${b64urlEncode(new Uint8Array(sig))}`;
}

export async function verifyJwt(token: string, secretHex: string): Promise<JwtPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  const key = await importSecret(secretHex);
  const sigOk = await crypto.subtle.verify(
    'HMAC',
    key,
    b64urlDecode(s) as BufferSource,
    te.encode(`${h}.${p}`)
  );
  if (!sigOk) return null;
  let payload: JwtPayload;
  try {
    payload = JSON.parse(td.decode(b64urlDecode(p)));
  } catch {
    return null;
  }
  if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null;
  return payload;
}

async function importSecret(secretHex: string): Promise<CryptoKey> {
  const bytes = new Uint8Array(secretHex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(secretHex.slice(i * 2, i * 2 + 2), 16);
  }
  return crypto.subtle.importKey('raw', bytes as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

// JWT secret resolution: env var first, then app_config row created on first use.
export async function resolveJwtSecret(): Promise<string> {
  const envSecret = Deno.env.get('JWT_SECRET');
  if (envSecret && envSecret.length >= 32) return envSecret;
  return getOrCreateSecret();
}

async function getOrCreateSecret(): Promise<string> {
  const { createClient } = await import('npm:@supabase/supabase-js@2');
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Supabase env missing');
  const admin = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await admin.from('app_config').select('value').eq('key', 'jwt_secret').maybeSingle();
  if (error) throw error;
  if (data?.value) return data.value;
  const secret = randomHex(32);
  const { error: insErr } = await admin.from('app_config').insert({ key: 'jwt_secret', value: secret });
  if (insErr) {
    // Another instance may have inserted concurrently — read again.
    const { data: again } = await admin.from('app_config').select('value').eq('key', 'jwt_secret').maybeSingle();
    if (again?.value) return again.value;
    throw insErr;
  }
  return secret;
}
