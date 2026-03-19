# Festival Asset Migration

When migrating legacy public asset keys such as `tx-af-logo.png` into the hashed R2 structure used by `logoKey`, `mapKey`, and `campKey`, run:

```bash
cd api
npm run migrate:festival-assets -- --sql-output festival-asset-backfill.sql --report-output festival-asset-report.json
```

Dry run is the default. Re-run with `--apply` after reviewing the generated report:

```bash
cd api
npm run migrate:festival-assets -- --apply --sql-output festival-asset-backfill.sql --report-output festival-asset-report.json
```

The script reads the existing web config for asset URL assumptions, but it is backend-owned and should stay under `api/scripts/`.
