// Live alerts on a hospital server: signs in, subscribes to `alertes` like the app,
// then has the server insert an alert and waits for it to arrive over the socket.
//   VM_URL=http://<ip> VM_ANON=<ANON_KEY> VM_CHEF=BN-00001 VM_CODE=<code> node scripts/demo/realtime-check.mjs
import { createClient } from '@supabase/supabase-js';

const api = process.env.VM_API ?? `${process.env.VM_URL}:8000`;
const client = createClient(api, process.env.VM_ANON, { auth: { persistSession: false } });
const { data: session, error } = await client.auth.signInWithPassword({
  email: `${process.env.VM_CHEF.toLowerCase()}@blocnova.local`,
  password: process.env.VM_CODE,
});
if (error) throw error;
client.realtime.setAuth(session.session.access_token);

const recu = new Promise((ok) => {
  client
    .channel('essai')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'alertes' }, (p) => ok(p.new))
    .subscribe((statut, err) => console.log('abonnement :', statut, err?.message ?? ''));
});
await new Promise((r) => setTimeout(r, 4000));
// An alert to the chef's own role, as a colleague would send it.
const { error: e2 } = await client.from('alertes').insert({ message: 'essai temps réel', destinataire_role: 'chef_service', severite: 'info' });
if (e2) console.log('insertion :', e2.message);
const resultat = await Promise.race([recu, new Promise((r) => setTimeout(() => r(null), 15000))]);
console.log(resultat ? `ALERTE REÇUE EN DIRECT : ${resultat.message}` : 'AUCUNE ALERTE REÇUE en 15 s');
process.exit(resultat ? 0 : 1);
