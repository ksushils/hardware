# Launch a new marketplace

All marketplaces run the **same code** (the `marketplace-core` branch). A new marketplace is a new *site*: its own
folder, database, uploads, port and domain on the server, and its own brand and settings in Admin. No code changes.

## 15-minute launch

1. **Pick a site name and domain.** For example `SITE=homeware`, `DOMAIN=shop.example.com`.
2. **Point DNS at the server.** Add an `A` record for the domain to the VPS IP address. Wait until it resolves.
3. **Check the server** (from any existing site folder, or a fresh copy of `deploy/new-site.sh`):
   ```bash
   SITE=homeware DOMAIN=shop.example.com SEED_PACK=empty bash deploy/new-site.sh
   ```
   It checks the name, DNS, port, nginx, certbot and GitHub access, then prints the launch command.
4. **Launch:**
   ```bash
   SITE=homeware DOMAIN=shop.example.com SEED_PACK=empty bash deploy.sh
   ```
   This installs the code into `/var/www/homeware`, creates `/var/www/homeware-data` (database, uploads, private files,
   `.env` with random secrets), picks a free port, applies the migrations, seeds the starter pack, builds, starts the PM2
   process `homeware`, adds the scheduled jobs, the nginx site and HTTPS. At the end it prints the admin login.
5. **Log in** at `https://shop.example.com/admin` and set up the marketplace in **Admin → Settings**:
   - General: store name (English and Arabic), legal name, TRN, contact details, logo.
   - Theme: brand colours, homepage hero text and video, announcement bar.
   - Modules: switch on only what this marketplace needs (condition grading, PC builder, trade-in, Care+, compare,
     blog, gift cards, product Q&A).
   - Wording: adjust any storefront text for this marketplace.
   - Checkout, shipping, tax, languages, notifications, staff.
6. **Add the catalogue:** categories in Admin → Products, then products one by one or with **Import / export** (Excel or
   CSV). For a multi-seller marketplace, approve sellers and their offers in Admin → Marketplace.
7. **Before real trading:** connect Stripe (or set `DISABLE_DEMO_PAYMENTS=1` in the site's `.env`), set up email
   (`RESEND_API_KEY`), and work through `docs/launch-readiness.md`.

### Starter packs (`SEED_PACK`, first install only)
| Pack | What you get |
|---|---|
| `empty` | Admin account, core pages (Terms, Privacy, Returns), shipping rates. **Use this for real marketplaces.** |
| `general` | A small neutral demo shop (home, fashion, beauty, sports) to try the platform. |
| `electronics` | The full TechRevive demo: PC hardware, demo sellers, offers, PC builder and trade-in switched on. |

Demo packs create demo accounts with known passwords. Don't use them on a public marketplace.

## How improvements reach every marketplace

1. Improvements are made **once**, in `marketplace-core`, and must pass CI (type-check, tests, build, every starter pack,
   migration check).
2. **Deploy to a staging site first** (for example `SITE=staging` with `SEED_PACK=general`) and check it.
3. Update each live marketplace:
   ```bash
   SITE=homeware bash /var/www/homeware/deploy/deploy.sh
   SITE=techrevive bash /var/www/techrevive/deploy/deploy.sh
   ```
   Each run pulls the latest core, applies new migrations to that site's database, rebuilds and restarts only that site.
   Its data, uploads, settings and secrets are never touched.

### Rules that keep 100% reuse working
- **Never edit code on a server or in a per-marketplace copy.** It will be overwritten on the next deploy, and that
  marketplace stops getting clean updates.
- **One-off needs become optional modules** in the core (off by default), switched on in that marketplace's settings.
- **Brand, wording and content live in each site's database** (Admin), never in code.
- **Schema changes always come with a migration** (see `docs/migrations.md`); CI blocks those without one.

## Several marketplaces on one server
Each site has its own folder, data folder, port, PM2 process, nginx site and cron line, all named after `SITE`:

```bash
pm2 ls                              # all marketplaces
pm2 logs homeware                   # one marketplace's logs
ls /var/www/*-data                  # each marketplace's data
crontab -l                          # one line per marketplace, tagged with its name
```

Back up each `/var/www/<SITE>-data` folder (database, uploads, private files, `.env`).

## Moving the original TechRevive site onto the core (optional, later)
The live TechRevive site deploys the older `claude/stoic-goodall-x035q0` branch and is left as it is. To move it onto the
core later, test on a copy first:
1. Copy its data folder to a staging site and deploy the core there with `BRANCH=marketplace-core`.
2. deploy.sh baselines the existing database automatically (see `docs/migrations.md`).
3. Apply the electronics settings (brand, colours, modules, wording) without touching its data:
   `SEED_PACK=electronics npx tsx scripts/apply-pack-settings.ts` (run inside the site folder, with its `.env` loaded).
4. When it looks right, run the same deploy against the live site with `BRANCH=marketplace-core`.
