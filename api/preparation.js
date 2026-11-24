// Vercel Cron, 17:00 UTC = 18:00 à Tunis (pas d'heure d'été) : chaque intervention
// de demain dont les boîtes ne suffisent pas alerte la surveillante et
// l'instrumentiste du cas. public.alerter_preparation_demain() ne crée qu'une
// alerte par jour et par intervention, quel que soit le nombre d'appels.
module.exports = async function preparation(_req, res) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(500).json({ ok: false, error: 'Supabase URL or key missing' });

  const reponse = await fetch(`${url}/rest/v1/rpc/alerter_preparation_demain`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: '{}',
  });
  res.status(reponse.ok ? 200 : 502).json({ ok: reponse.ok, alertes: await reponse.json().catch(() => null) });
};
