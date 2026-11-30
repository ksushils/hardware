# Sites (marketplaces)

Every marketplace runs the **same code** from the `marketplace-core` branch. What makes one marketplace different from
another is only:

| What | Where it lives | Example |
|---|---|---|
| Site name (`SITE`) | the deploy command | `homeware` → `/var/www/homeware`, PM2 process `homeware`, nginx site `homeware` |
| Domain | the deploy command (`DOMAIN`) and DNS | `shop.example.com` |
| Port | picked automatically, recorded in the site's `.env` | `3101` |
| Starter pack (first install only) | the deploy command (`SEED_PACK`) | `empty`, `general`, `electronics` |
| Secrets and environment | `/var/www/<SITE>-data/.env` on the server (see `example.env`) | Stripe keys, email key |
| Brand, colours, logo, modules, wording, menus, shipping, tax, commission | the site's database: **Admin → Settings** | name, primary colour, PC builder on/off |
| Catalogue, pages, blog, sellers | the site's database: Admin | products, categories |

**Never change code for one marketplace.** If a marketplace needs something new, build it into the core as an optional
module (switched off by default in `src/lib/settings.ts` → `modules`), so every marketplace can use it and keeps getting
updates.

To add a marketplace: see [docs/new-marketplace.md](../docs/new-marketplace.md).
