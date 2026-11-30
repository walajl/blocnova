import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.112.4';

const defaultOrigin = 'https://blocnova.vercel.app';
const allowedOrigins = new Set(
  (Deno.env.get('ALLOWED_ORIGINS') ?? defaultOrigin)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

const roles = new Set([
  'chef_service',
  'surveillant',
  'chirurgien',
  'instrumentiste',
  'panseur',
  'agent_sterilisation',
  'resident',
  'administrateur',
]);

// Les rôles de direction ne se donnent, ne se retirent et ne se gèrent que par un
// chef de service ou un administrateur ; la base applique la même règle (2.3).
const direction = new Set(['chef_service', 'administrateur']);
const gestionnaires = new Set(['chef_service', 'surveillant', 'administrateur']);

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? serviceRoleKey;

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': allowedOrigins.has(origin) ? origin : defaultOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(body: unknown, status = 200, origin = defaultOrigin): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' },
  });
}

function temporaryPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => alphabet[value % alphabet.length]).join('');
}

function matriculeToEmail(matricule: string): string {
  return `${matricule.trim().toLowerCase()}@blocnova.local`;
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

async function audit(actorId: string, action: string, recordId: string, data: unknown): Promise<void> {
  await admin.from('audit_logs').insert({
    actor_id: actorId,
    action,
    table_name: 'profiles',
    record_id: recordId,
    new_data: data,
  });
}

Deno.serve(async (request) => {
  const requestOrigin = request.headers.get('Origin') ?? defaultOrigin;
  const responseOrigin = allowedOrigins.has(requestOrigin) ? requestOrigin : defaultOrigin;
  const respond = (body: unknown, status = 200): Response => json(body, status, responseOrigin);

  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(responseOrigin) });
  if (request.method !== 'POST') return respond({ message: 'Méthode non autorisée.' }, 405);

  try {
    const authorization = request.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) {
      return respond({ message: 'Session requise.' }, 401);
    }

    const caller = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userError } = await caller.auth.getUser();
    if (userError || !userData.user) return respond({ message: 'Session invalide.' }, 401);

    const { data: actor, error: actorError } = await admin
      .from('profiles')
      .select('id, role, actif')
      .eq('id', userData.user.id)
      .single();
    if (actorError || !actor?.actif || !gestionnaires.has(actor.role)) {
      return respond({ message: 'Droits administrateur requis.' }, 403);
    }

    const body = await request.json() as Record<string, unknown>;
    const action = body.action;
    const peutDiriger = direction.has(actor.role);

    // Le compte visé par une action, pour ne pas laisser une surveillante gérer la direction.
    async function cibleAutorisee(userId: string): Promise<boolean> {
      const { data } = await admin.from('profiles').select('role').eq('id', userId).single();
      return !!data && (peutDiriger || !direction.has(data.role));
    }

    if (action === 'create') {
      const matricule = cleanText(body.matricule, 32).toUpperCase();
      const nom = cleanText(body.nom, 80);
      const prenom = cleanText(body.prenom, 80);
      const role = cleanText(body.role, 32);
      const serviceId = cleanText(body.service_id, 64) || null;

      if (!/^[A-Z0-9-]{2,32}$/.test(matricule) || !nom || !prenom || !roles.has(role)) {
        return respond({ message: 'Matricule, nom, prénom et rôle sont obligatoires.' }, 400);
      }
      if (direction.has(role) && !peutDiriger) {
        return respond({ message: "Seuls le chef de service et l'administrateur créent un compte de direction." }, 403);
      }

      const password = temporaryPassword();
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: matriculeToEmail(matricule),
        password,
        email_confirm: true,
        user_metadata: { matricule, nom, prenom, role },
      });
      if (createError || !created.user) {
        // GoTrue answers in English; staff read French.
        const existe = /already|registered|exists/i.test(createError?.message ?? '');
        return respond({ message: existe ? `Le matricule ${matricule} a déjà un compte.` : 'Création du compte impossible.' }, 409);
      }

      const { data: profile, error: profileError } = await admin
        .from('profiles')
        .insert({
          id: created.user.id,
          matricule,
          nom,
          prenom,
          role,
          service_id: serviceId,
          actif: true,
        })
        .select('id, matricule, nom, prenom, role, service_id, actif')
        .single();

      if (profileError || !profile) {
        await admin.auth.admin.deleteUser(created.user.id);
        return respond({ message: profileError?.message ?? 'Profil impossible à créer.' }, 409);
      }

      await audit(userData.user.id, 'ADMIN_CREATE', profile.id, profile);
      return respond({ profile, temporary_password: password });
    }

    if (action === 'set_active') {
      const userId = cleanText(body.user_id, 64);
      const active = body.active === true;
      if (!userId || userId === userData.user.id || !(await cibleAutorisee(userId))) {
        return respond({ message: 'Action impossible sur ce compte.' }, 400);
      }

      const { error: authError } = await admin.auth.admin.updateUserById(userId, {
        ban_duration: active ? 'none' : '876000h',
      });
      if (authError) return respond({ message: authError.message }, 409);

      const { data: profile, error: profileError } = await admin
        .from('profiles')
        .update({ actif: active })
        .eq('id', userId)
        .select('id, matricule, nom, prenom, role, service_id, actif')
        .single();
      if (profileError || !profile) {
        await admin.auth.admin.updateUserById(userId, { ban_duration: active ? '876000h' : 'none' });
        return respond({ message: profileError?.message ?? 'Mise à jour impossible.' }, 409);
      }

      await audit(userData.user.id, active ? 'ADMIN_ACTIVATE' : 'ADMIN_DEACTIVATE', userId, profile);
      return respond({ profile });
    }

    if (action === 'reset_password') {
      const userId = cleanText(body.user_id, 64);
      if (!userId) return respond({ message: 'Compte manquant.' }, 400);
      if (!(await cibleAutorisee(userId))) return respond({ message: 'Action impossible sur ce compte.' }, 403);
      const password = temporaryPassword();
      const { error } = await admin.auth.admin.updateUserById(userId, { password });
      if (error) return respond({ message: error.message }, 409);
      await audit(userData.user.id, 'ADMIN_RESET_PASSWORD', userId, { id: userId });
      return respond({ temporary_password: password });
    }

    if (action === 'set_role') {
      const userId = cleanText(body.user_id, 64);
      const role = cleanText(body.role, 32);
      if (!userId || userId === userData.user.id || !roles.has(role)) {
        return respond({ message: 'Action impossible sur ce compte.' }, 400);
      }
      if (!(await cibleAutorisee(userId)) || (direction.has(role) && !peutDiriger)) {
        return respond({ message: 'Seuls le chef de service et l\x27administrateur attribuent les rôles de direction.' }, 403);
      }
      const { data: profile, error } = await admin
        .from('profiles')
        .update({ role })
        .eq('id', userId)
        .select('id, matricule, nom, prenom, role, service_id, actif')
        .single();
      if (error || !profile) return respond({ message: error?.message ?? 'Mise à jour impossible.' }, 409);
      await audit(userData.user.id, 'ADMIN_SET_ROLE', userId, profile);
      return respond({ profile });
    }

    return respond({ message: 'Action inconnue.' }, 400);
  } catch (error) {
    return respond({ message: error instanceof Error ? error.message : 'Erreur serveur.' }, 500);
  }
});
