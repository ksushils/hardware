# Database migrations

Every marketplace has its own database, and all of them must upgrade the same way when the code changes. So schema
changes ship as **versioned migrations** in `prisma/migrations/` and are applied by `prisma migrate deploy`
(deploy.sh does this on every deploy). `prisma db push` is no longer used for deployed sites.

## Changing the schema
1. Edit `prisma/schema.prisma`.
2. Create the migration against your local database:
   ```bash
   npm run db:migrate -- --name add_gift_wrap_option
   ```
   This writes `prisma/migrations/<timestamp>_add_gift_wrap_option/migration.sql` and applies it locally.
3. Read the SQL. Additive changes (new tables, new optional columns, new columns with defaults) are safe for live sites.
   Renames and drops lose data: split them into add → copy data → remove over two releases.
4. Commit the schema **and** the migration folder together. CI fails if `schema.prisma` changes without a matching migration.
5. Deploy: `SITE=<name> bash /var/www/<name>/deploy/deploy.sh` runs `prisma migrate deploy` for that site. Deploy to a
   staging site first, then to each live marketplace.

## Existing databases created with `prisma db push`
Databases created before migrations existed (for example the first TechRevive install) already have the tables in
`0_init`. They need to be told so once, otherwise `migrate deploy` stops with error **P3005**:

```bash
npx prisma migrate resolve --applied 0_init
npx prisma migrate deploy
```

deploy.sh does this automatically: `scripts/db-state.ts` reports `unmanaged` for such a database and the script records
the baseline before deploying. Do this only for a database whose tables match the current schema (deploy the matching
code first); otherwise generate a migration for the difference.

## Local development
- New clone: `npm run setup` (migrate deploy + ledger triggers + seed of `SEED_PACK`, default `general`).
- Existing local `dev.db` made with db push: run the two baseline commands above once.
- Reset a local demo database: delete `prisma/dev.db`, then `npm run setup`.

## SQLite vs Postgres
The committed migrations are written in **SQLite** SQL (`migration_lock.toml` says `provider = "sqlite"`), because every
site currently uses SQLite on the VPS. Migrations are provider-specific. To move to Postgres (recommended once a site has
heavy traffic or several app servers):

```bash
# 1. switch the datasource in prisma/schema.prisma
#      provider = "postgresql"
# 2. regenerate the baseline for Postgres
rm -rf prisma/migrations
mkdir -p prisma/migrations/0_init
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/0_init/migration.sql
printf 'provider = "postgresql"\n' > prisma/migrations/migration_lock.toml
# 3. create the database and apply
DATABASE_URL="postgresql://user:pass@host:5432/dbname" npx prisma migrate deploy
```

Data must be copied from SQLite separately (for example with `pgloader`). The ledger triggers in
`scripts/apply-ledger-triggers.ts` are SQLite triggers; the Postgres equivalent is in `docs/finance.md` ("Immutability").
Because migrations are provider-specific, all marketplaces that share this codebase should use the same database engine.
