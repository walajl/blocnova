# Production checklist

BlocNova has two distinct operating modes:

- **Demo**: seeded accounts and `scripts/demo/reset.sql` are allowed.
- **Production**: real hospital data, no seed, no scheduled reset, and accounts are provisioned by an administrator.

## Before the first production deployment

1. Create a dedicated Supabase project for production. Do not reuse the demo project.
2. Apply `supabase/migrations` only. Do not run `supabase/seed.sql`.
3. Configure the production Vercel project with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from the production project.
4. Create the first `chef_service` account through a controlled database/bootstrap procedure, then change its initial password.
5. Configure the GitHub repository variable `BLOCNOVA_ENVIRONMENT` as `demo` only for the demo project. Leave it unset for production; the guarded demo workflow then cannot reset production data.
6. Configure GitHub secrets `SUPABASE_URL` and `SUPABASE_ANON_KEY` for the read-only health workflow. Never place a service-role key in the Expo or Vercel client environment.
7. Configure `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF` only if the repository should deploy the `admin-users` Edge Function.
8. Set the Edge Function secret `ALLOWED_ORIGINS` to the comma-separated production origins when the hospital uses a custom domain. The default is `https://blocnova.vercel.app`.
9. In Supabase Auth settings, disable public sign-up, use a strong password policy, enable secure password change, and configure SMTP before enabling email confirmation.
10. Rotate every demo credential before showing the production environment to hospital staff.
11. MFA is intentionally out of scope for this deployment. Compensate with managed devices, unique staff credentials, administrator-only provisioning, short session limits where the Supabase plan supports them, and immediate deactivation through Personnel when a staff member leaves the service.

## Release gate

The `quality` workflow must pass `typecheck`, Jest, and the Expo web export. The `production-health` workflow checks the deployed app, Supabase Auth, and security headers without changing data. A green health check proves availability, not clinical correctness; run the demo rehearsal or the hospital acceptance test separately after each schema or workflow change.

## Operational boundary

The Vercel deployment is a static Expo web client. Supabase provides authentication, Postgres, row-level security, realtime, and the `admin-users` Edge Function. Android and iOS builds use the same Supabase URL and anon key but must be rebuilt when the public URL changes.

## Sensitive-data controls

- Clinical query data is memory-only and is cleared on logout or server change. It is not persisted to `AsyncStorage`, browser `localStorage`, or the web cache.
- Browser auth is memory-only by design. Refreshing or closing the browser tab requires a new login; this prevents a bearer token from remaining on a shared workstation.
- Mobile auth is stored through Expo SecureStore, backed by the platform keychain/keystore. Hospital devices should still be managed with screen lock, encryption, remote wipe, and an MDM policy.
- RLS is the authority for patient visibility. UI role checks are convenience only; run the SQL RLS/security tests against the production schema before onboarding real patients.
- Do not place names, MRNs, allergies, operative notes, access tokens, or database keys in issue reports, screenshots, analytics, Vercel logs, GitHub Actions output, or support chat.
- Without MFA, password compromise remains a material residual risk. This configuration should be approved by the hospital security/data-protection owner before any real patient record is entered.
