// Krikbuzz Live — auth edge function
// POST /api/auth/signup  { email, password, display_name }
// POST /api/auth/login   { email, password }
// Routes are prefixed with /auth (the platform strips /functions/v1/auth).

import { serviceClient, json, err, readJson, corsHeaders } from '../_shared/db.ts';
import { hashPassword, verifyPassword, signJwt, resolveJwtSecret } from '../_shared/crypto.ts';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  role: 'fan' | 'admin';
}

function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const url = new URL(req.url);
  const route = url.pathname.replace(/\/+$/, '').replace(/.*\/auth/, '');
  if (req.method !== 'POST') return err('method not allowed', 405);

  try {
    const body = await readJson(req);
    const admin = serviceClient();

    if (route === '/signup') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      const displayName = String(body.display_name ?? '').trim();

      if (!validEmail(email)) return err('A valid email is required', 422);
      if (password.length < 8) return err('Password must be at least 8 characters', 422);
      if (displayName.length < 2 || displayName.length > 40)
        return err('Display name must be 2-40 characters', 422);

      const { data: existing } = await admin
        .from('users')
        .select('id')
        .eq('email', email)
        .maybeSingle();
      if (existing) return err('An account with this email already exists', 409);

      const password_hash = await hashPassword(password);
      // First ever account becomes admin; everyone else is a fan.
      const { data: anyUser } = await admin.from('users').select('id').limit(1).maybeSingle();
      const role: 'fan' | 'admin' = anyUser ? 'fan' : 'admin';

      const { data: user, error } = await admin
        .from('users')
        .insert({ email, password_hash, display_name: displayName, role })
        .select('id, email, display_name, role')
        .single();
      if (error) {
        if (error.code === '23505') return err('An account with this email already exists', 409);
        throw error;
      }

      const secret = await resolveJwtSecret();
      const now = Math.floor(Date.now() / 1000);
      const token = await signJwt(
        { sub: user.id, email: user.email, role: user.role, iat: now, exp: now + 7 * 24 * 3600 },
        secret
      );
      return json({ token, user: { id: user.id, email: user.email, display_name: user.display_name, role: user.role } }, 201);
    }

    if (route === '/login') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      if (!email || !password) return err('Email and password are required', 422);

      const { data: user, error } = await admin
        .from('users')
        .select('id, email, password_hash, display_name, role')
        .eq('email', email)
        .maybeSingle();
      if (error) throw error;
      if (!user) return err('Invalid email or password', 401);

      const ok = await verifyPassword(password, (user as UserRow).password_hash);
      if (!ok) return err('Invalid email or password', 401);

      const secret = await resolveJwtSecret();
      const now = Math.floor(Date.now() / 1000);
      const token = await signJwt(
        {
          sub: (user as UserRow).id,
          email: (user as UserRow).email,
          role: (user as UserRow).role,
          iat: now,
          exp: now + 7 * 24 * 3600,
        },
        secret
      );
      const u = user as UserRow;
      return json({
        token,
        user: { id: u.id, email: u.email, display_name: u.display_name, role: u.role },
      });
    }

    return err('not found', 404);
  } catch (e) {
    return err(e instanceof Error ? e.message : 'internal error', 500);
  }
});
