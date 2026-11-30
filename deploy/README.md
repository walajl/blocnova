# BlocNova — hospital deployment

**Installing for real: follow [GUIDE_INSTALLATION.md](GUIDE_INSTALLATION.md)** (French, step
by step). On a fresh Ubuntu server it comes down to:

```bash
git clone <BlocNova repository> blocnova && cd blocnova && sudo bash deploy/installer.sh
```

This README describes the stack. One machine on the hospital LAN runs everything; staff PCs
open `https://<server>` (or http without the webcam), staff phones install the APK from the same address. Nothing is
exposed to the internet, and after installation the server needs none.

## What runs here

| Container | Role |
|---|---|
| `db` | PostgreSQL: the whole clinical record. Port 5432 on the server itself only |
| `auth` (GoTrue) | Sign-in, and the hook that puts the staff role in the token |
| `rest` (PostgREST) | The API the app talks to |
| `realtime` | Live alerts and the supervision board (called as `realtime-dev.supabase-realtime`: its tenant) |
| `functions` (edge runtime) | `admin-users`: Personnel creates and manages accounts. Module cache in the `deno-cache` volume |
| `kong` | API gateway on `:8000`; re-resolves services every 10 s, so a restarted one is found again |
| `nginx` | The web build and `blocnova.json` on `:80`, and `app.apk` |
| `pg-backup` | Nightly dump at 02:00 Tunis, verified, recorded, rotated |

Every service is `restart: unless-stopped`: a power cut or a reboot brings the system back
without anyone logging in.

## One build for every hospital

The web build and the APK carry no server address and no key. Each server writes its own
into `http://<server>/blocnova.json` (`installer.sh`); the app reads it at start, and a phone
asks for the server's address once. Build them once:

```bash
npx expo export --platform web --clear            # without EXPO_PUBLIC_SUPABASE_* set
npx eas-cli build -p android --profile hopital    # plain http allowed on the LAN; no key
```

The `preview` profile is the cloud demonstration's APK (https, its own key).

## Day-to-day (in `deploy/`)

| Task | Command |
|---|---|
| Health | `docker compose ps`, and the « Santé du système » screen |
| Logs | `docker compose logs -f auth rest functions` |
| Manual backup | `docker compose exec pg-backup sh /scripts/backup.sh` |
| Restore | the guide, « Restaurer sur un serveur neuf » |
| Restore drill (test machine: wipes the base) | `bash scripts/essai-restauration.sh` |
| Live alerts check | `node scripts/demo/realtime-check.mjs` from a workstation |

## Known limits, stated plainly

- **One machine is a single point of failure.** The guide asks for a second disk, a UPS, and
  `deploy/.env` plus the backups kept off the server; a replacement takes about an hour.
- **HTTPS on the LAN comes from a local authority** made at install (`deploy/certs/`): a
  private network has no publicly trusted one. Each PC installs `blocnova-ca.crt` once and
  gets the webcam over https; a PC without it uses http and a USB 2D reader. Phones use the
  APK over http on the hospital Wi-Fi, with their own camera.
- **This is not a CE-marked medical device.** It is decision support: nothing diagnoses,
  doses, or overrides a human count.

## Why on-premise

Patient data never leaves the hospital, which makes INPDP compliance a property of the
architecture rather than a policy promise. There is no licence, no subscription, and no
vendor that can pause the system or change its terms.
