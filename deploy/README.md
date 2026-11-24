# BlocNova — hospital deployment

**Installing for real (after the defence): follow [GUIDE_INSTALLATION.md](GUIDE_INSTALLATION.md)**,
in French, step by step, with no demo data. This README describes the stack.

One machine on the hospital LAN runs everything. Staff PCs open a URL; staff
phones install an APK from the same address. Nothing is exposed to the
internet except the WireGuard port, and only if remote access is wanted.

## What runs here

| Container | Role |
|---|---|
| `db` | PostgreSQL — the whole clinical record |
| `auth` (GoTrue) | Sign-in, and the hook that puts the staff role in the token |
| `rest` (PostgREST) | The API the app talks to |
| `realtime` | Live alerts and the supervision board |
| `functions` (edge runtime) | `admin-users`: Personnel creates and manages accounts |
| `kong` | API gateway on `:8000` |
| `nginx` | The web build on `:80`, and `app.apk` |
| `pg-backup` | Nightly dump, verified and rotated |
| `wireguard` | Optional: reaches the server from mobile data |

## First install

1. **Prepare the machine.** Any PC with ~4 GB RAM and Docker installed. It must
   stay powered on: surgery happens at night.

2. **Configure.**
   ```bash
   cp deploy/.env.example deploy/.env
   # Change every secret. Set SITE_URL and API_EXTERNAL_URL to this machine's
   # LAN address — the phones and PCs use exactly this to find the server.
   ```
   Give the machine a **static IP or a DHCP reservation**. If it moves, every
   phone must be repointed by hand.

3. **Start.**
   ```bash
   cd deploy && docker compose up -d
   ```
   Every service is `restart: unless-stopped`, so a power cut or a reboot
   brings the system back without anyone logging in.

4. **Create the schema.**
   ```bash
   npx supabase db push --db-url "postgresql://postgres:<POSTGRES_PASSWORD>@<server-ip>:5432/postgres"
   psql "postgresql://postgres:<POSTGRES_PASSWORD>@<server-ip>:5432/postgres" -f supabase/seed.sql
   # The instrument catalogue (108 common + 462 from the Holtex catalogue, 570 in all), then the
   # prints the AI recognises before anyone teaches it (open datasets, see their README):
   psql "postgresql://postgres:<POSTGRES_PASSWORD>@<server-ip>:5432/postgres" -f supabase/reference/instruments_catalogue.sql
   psql "postgresql://postgres:<POSTGRES_PASSWORD>@<server-ip>:5432/postgres" -f supabase/reference/instruments_holtex.sql
   psql "postgresql://postgres:<POSTGRES_PASSWORD>@<server-ip>:5432/postgres" -f supabase/reference/instruments_reference.sql
   ```
   The seed creates the catalogues and the demonstration accounts. **Delete the
   seeded staff before real use** — they all share a published password.
   **For real use, do not run the seed at all**: `scripts/installer-base.sh` builds
   the base without it and `scripts/premier-chef.sh` creates the first account
   (see the guide).

5. **Publish the app.**
   ```bash
   npx expo export --platform web --clear   # --clear: Metro caches EXPO_PUBLIC_* values
   cp -r dist/* deploy/www/
   npx eas-cli build -p android --profile preview   # builds on Expo's servers
   # then download the APK from the build page to deploy/www/app.apk
   ```
   The APK is built with EAS rather than locally: `expo run:android --variant
   release` fails on Windows inside the React Native Gradle plugin (see
   CLAUDE.md). The build number increments on every build, so a new APK installs
   over the one already on a phone. Put this server's address and publishable
   key in the `preview` profile of `eas.json` first. The address is only a
   default (staff can change it on the phone), but the key is fixed at build
   time, so a server with its own key needs its own APK.

## Day-to-day

| Task | Command |
|---|---|
| Health | `docker compose ps` |
| Logs | `docker compose logs -f auth rest` |
| Manual backup | `docker compose exec pg-backup /scripts/backup.sh` |
| Restore | `gunzip -c backups/blocnova-<stamp>.sql.gz \| docker compose exec -T db psql -U postgres` |

**Run a restore drill once.** A backup nobody has ever restored is a hope, not
a recovery plan — and the moment to discover it does not work is not the
morning after a disk failure.

## Known limits, stated plainly

- **One machine is a single point of failure.** Acceptable for a prototype. A
  real deployment wants a spare that can take the dump and the compose file.
- **On-site traffic is cleartext HTTP** on the hospital LAN, because a private
  network has no publicly trusted certificate authority. Android is restricted
  to this host by `networkSecurityConfig`. Production should issue certificates
  from an internal CA; off-site traffic already travels inside WireGuard.
- **This is not a CE-marked medical device.** It is decision support: nothing
  diagnoses, doses, or overrides a human count. Clinical deployment would
  require conformity assessment under MDR 2017/745.

## Why on-premise

Patient data never leaves the hospital, which makes INPDP compliance a property
of the architecture rather than a policy promise. There is no licence, no
subscription, and no vendor that can pause the system or change its terms. The
cost of adding a second hospital is one `docker compose up`.
