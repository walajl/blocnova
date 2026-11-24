// Vercel Cron, once a day (vercel.json): one request to the database, so a Free
// Supabase project never counts as inactive (paused after a week without).
// public.ping() reads no table. Delete this and the cron on a paid plan.
module.exports = async function keepalive(_req, res) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(500).json({ ok: false, error: 'Supabase URL or key missing' });

  // A publishable key (sb_publishable_…) goes in apikey only: it is not a JWT.
  const reponse = await fetch(`${url}/rest/v1/rpc/ping`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: '{}',
  });
  res.status(reponse.ok ? 200 : 502).json({ ok: reponse.ok, status: reponse.status, at: await reponse.json().catch(() => null) });
};
