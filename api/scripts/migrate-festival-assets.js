const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} = require("@aws-sdk/client-s3");

const LEGACY_ASSET_KEY_PATTERN =
  /^([a-z0-9]+)-([a-z0-9]+)-(logo|map|camp)\.([a-z0-9]+)$/i;
const DEFAULT_R2_REGION = "auto";
const DEFAULT_SUPABASE_VIEW = "public_festivals_feed";
const DEFAULT_IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
const SUPPORTED_ASSET_TYPES = new Set(["logo", "map", "camp"]);

function printUsage() {
  console.log(`Festival asset migration

Usage:
  npm run migrate:festival-assets -- [--apply] [--overwrite] [--prefix legacy/] [--limit 50] [--sql-output backfill.sql] [--report-output report.json]

Required environment:
  R2_BUCKET_NAME           R2 bucket name that holds the published assets
  R2_S3_ENDPOINT           R2 S3 endpoint, for example https://<accountid>.r2.cloudflarestorage.com
  R2_ACCESS_KEY_ID         R2 access key id
  R2_SECRET_ACCESS_KEY     R2 secret access key

Optional environment:
  R2_REGION                Defaults to "auto"
  SUPABASE_URL             Falls back to config.js when available
  SUPABASE_PUBLISHABLE_KEY Falls back to config.js when available
  SUPABASE_FESTIVALS_VIEW  Defaults to public_festivals_feed

Behavior:
  Dry run is the default. The script lists matching legacy keys, maps them to festivals,
  computes hashed destination keys, and emits SQL updates. Use --apply to upload copies
  into the new festivals/{festivalId}/{assetType}.{hash}.{ext} structure.
`);
}

function parseArguments(argv) {
  const options = {
    apply: false,
    overwrite: false,
    prefix: "",
    limit: null,
    sqlOutput: "",
    reportOutput: "",
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--apply") {
      options.apply = true;
      continue;
    }
    if (token === "--overwrite") {
      options.overwrite = true;
      continue;
    }
    if (token === "--help" || token === "-h") {
      options.help = true;
      continue;
    }
    if (token === "--prefix") {
      options.prefix = String(argv[index + 1] ?? "");
      index += 1;
      continue;
    }
    if (token === "--limit") {
      const rawLimit = Number(argv[index + 1] ?? "");
      if (!Number.isFinite(rawLimit) || rawLimit <= 0) {
        throw new Error("`--limit` must be a positive integer.");
      }
      options.limit = Math.floor(rawLimit);
      index += 1;
      continue;
    }
    if (token === "--sql-output") {
      options.sqlOutput = String(argv[index + 1] ?? "").trim();
      if (!options.sqlOutput) {
        throw new Error("`--sql-output` requires a file path.");
      }
      index += 1;
      continue;
    }
    if (token === "--report-output") {
      options.reportOutput = String(argv[index + 1] ?? "").trim();
      if (!options.reportOutput) {
        throw new Error("`--report-output` requires a file path.");
      }
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${token}`);
  }

  return options;
}

function normalizeLegacyAssetToken(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function parseLegacyAssetKey(key) {
  const normalized = String(key ?? "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  if (!normalized || normalized.includes("/")) return null;

  const match = normalized.match(LEGACY_ASSET_KEY_PATTERN);
  if (!match) return null;

  return {
    key: normalized,
    state: normalizeLegacyAssetToken(match[1]),
    abbreviation: normalizeLegacyAssetToken(match[2]),
    assetType: normalizeLegacyAssetToken(match[3]),
    extension: normalizeLegacyAssetToken(match[4]),
  };
}

function buildFestivalMatchKey(state, abbreviation) {
  return `${normalizeLegacyAssetToken(state)}::${normalizeLegacyAssetToken(abbreviation)}`;
}

function buildPublishedAssetKey(festivalId, assetType, hash, extension) {
  const normalizedFestivalId = String(festivalId ?? "").trim();
  const normalizedAssetType = normalizeLegacyAssetToken(assetType);
  const normalizedHash = normalizeLegacyAssetToken(hash).slice(0, 64);
  const normalizedExtension = normalizeLegacyAssetToken(extension);

  if (!normalizedFestivalId) throw new Error("Missing festival id for asset key.");
  if (!SUPPORTED_ASSET_TYPES.has(normalizedAssetType)) {
    throw new Error(`Unsupported asset type: ${assetType}`);
  }
  if (!normalizedHash) throw new Error("Missing content hash for asset key.");
  if (!normalizedExtension) throw new Error("Missing file extension for asset key.");

  return `festivals/${normalizedFestivalId}/${normalizedAssetType}.${normalizedHash}.${normalizedExtension}`;
}

function buildSha256Hex(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function escapeSqlLiteral(value) {
  return String(value ?? "").replace(/'/g, "''");
}

function buildFestivalAssetUpdateStatements(migrations) {
  const updatesByFestivalId = new Map();

  for (const migration of migrations) {
    if (!migration?.festivalId || !migration?.assetType || !migration?.targetKey)
      continue;
    if (!updatesByFestivalId.has(migration.festivalId)) {
      updatesByFestivalId.set(migration.festivalId, {});
    }
    updatesByFestivalId.get(migration.festivalId)[`${migration.assetType}Key`] =
      migration.targetKey;
  }

  const statements = [];
  const festivalIds = [...updatesByFestivalId.keys()].sort(
    (a, b) => Number(a) - Number(b),
  );
  for (const festivalId of festivalIds) {
    const assignments = Object.entries(updatesByFestivalId.get(festivalId))
      .sort(([fieldA], [fieldB]) => fieldA.localeCompare(fieldB))
      .map(
        ([fieldName, fieldValue]) => `"${fieldName}" = '${escapeSqlLiteral(fieldValue)}'`,
      )
      .join(",\n  ");
    if (!assignments) continue;

    statements.push(`update public.festivals
set
  ${assignments}
where id = ${Number(festivalId)};`);
  }

  return statements.join("\n\n");
}

async function readBodyToBuffer(body) {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (typeof body.transformToByteArray === "function") {
    const bytes = await body.transformToByteArray();
    return Buffer.from(bytes);
  }

  const chunks = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function loadConfigJs() {
  const candidatePaths = [
    path.resolve(process.cwd(), "config.js"),
    path.resolve(process.cwd(), "web", "config.js"),
    path.resolve(__dirname, "..", "..", "web", "config.js"),
  ];

  for (const configPath of candidatePaths) {
    try {
      return await fs.readFile(configPath, "utf8");
    } catch {}
  }

  return "";
}

function readConfigJsValue(source, key) {
  const pattern = new RegExp(`${key}:\\s*"([^"]*)"`);
  const match = String(source ?? "").match(pattern);
  return match ? String(match[1]).trim() : "";
}

function createS3Client() {
  const bucketName =
    process.env.R2_BUCKET_NAME ||
    process.env.R2_BUCKET ||
    process.env.CLOUDFLARE_R2_BUCKET ||
    "";
  const endpoint =
    process.env.R2_S3_ENDPOINT ||
    process.env.R2_ENDPOINT ||
    process.env.CLOUDFLARE_R2_ENDPOINT ||
    "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || "";
  const secretAccessKey =
    process.env.R2_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || "";
  const region = process.env.R2_REGION || DEFAULT_R2_REGION;

  if (!bucketName) {
    throw new Error("Missing R2 bucket name. Set R2_BUCKET_NAME.");
  }
  if (!endpoint) {
    throw new Error("Missing R2 endpoint. Set R2_S3_ENDPOINT.");
  }
  if (!accessKeyId || !secretAccessKey) {
    throw new Error(
      "Missing R2 credentials. Set R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY.",
    );
  }

  return {
    bucketName,
    client: new S3Client({
      region,
      endpoint,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    }),
  };
}

async function fetchFestivalRows() {
  const configJs = await loadConfigJs();
  const supabaseUrl =
    process.env.SUPABASE_URL || readConfigJsValue(configJs, "SUPABASE_URL");
  const publishableKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    readConfigJsValue(configJs, "SUPABASE_PUBLISHABLE_KEY");
  const viewName = process.env.SUPABASE_FESTIVALS_VIEW || DEFAULT_SUPABASE_VIEW;

  if (!supabaseUrl) {
    throw new Error("Missing SUPABASE_URL. Set it in the environment or config.js.");
  }
  if (!publishableKey) {
    throw new Error(
      "Missing SUPABASE_PUBLISHABLE_KEY. Set it in the environment or config.js.",
    );
  }

  const url = new URL(`/rest/v1/${encodeURIComponent(viewName)}`, supabaseUrl);
  url.searchParams.set("select", "id,name,state,abbreviation,logoKey,mapKey,campKey");
  url.searchParams.set("order", "id.asc");

  const response = await fetch(url, {
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${publishableKey}`,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch festivals from Supabase (${response.status} ${response.statusText}).`,
    );
  }

  const rows = await response.json();
  if (!Array.isArray(rows)) {
    throw new Error("Supabase festivals response was not an array.");
  }
  return rows;
}

function buildFestivalIndex(rows) {
  const festivalsByMatchKey = new Map();
  for (const row of rows) {
    const matchKey = buildFestivalMatchKey(row?.state, row?.abbreviation);
    if (!matchKey || matchKey === "::") continue;
    if (!festivalsByMatchKey.has(matchKey)) {
      festivalsByMatchKey.set(matchKey, []);
    }
    festivalsByMatchKey.get(matchKey).push(row);
  }
  return festivalsByMatchKey;
}

async function listBucketObjects(client, bucketName, { prefix = "", limit = null } = {}) {
  const objects = [];
  let continuationToken = undefined;

  do {
    const response = await client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix || undefined,
        ContinuationToken: continuationToken,
      }),
    );

    for (const item of response.Contents ?? []) {
      objects.push(item);
      if (limit != null && objects.length >= limit) {
        return objects;
      }
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);

  return objects;
}

async function objectExists(client, bucketName, key) {
  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: bucketName,
        Key: key,
      }),
    );
    return true;
  } catch (error) {
    const statusCode = Number(error?.$metadata?.httpStatusCode ?? 0);
    if (statusCode === 404 || error?.name === "NotFound") {
      return false;
    }
    throw error;
  }
}

async function fetchObject(client, bucketName, key) {
  const response = await client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    }),
  );

  return {
    body: await readBodyToBuffer(response.Body),
    contentType: String(response.ContentType ?? "").trim(),
  };
}

function guessContentType(extension) {
  const normalized = normalizeLegacyAssetToken(extension);
  if (normalized === "png") return "image/png";
  if (normalized === "jpg" || normalized === "jpeg") return "image/jpeg";
  if (normalized === "webp") return "image/webp";
  if (normalized === "svg") return "image/svg+xml";
  if (normalized === "gif") return "image/gif";
  return "application/octet-stream";
}

function summarizeFestival(festival) {
  return {
    id: festival?.id ?? null,
    name: festival?.name ?? "",
    state: festival?.state ?? "",
    abbreviation: festival?.abbreviation ?? "",
    logoKey: festival?.logoKey ?? null,
    mapKey: festival?.mapKey ?? null,
    campKey: festival?.campKey ?? null,
  };
}

async function migrateLegacyAssets(options = {}) {
  const { client, bucketName } = createS3Client();
  const festivals = await fetchFestivalRows();
  const festivalsByMatchKey = buildFestivalIndex(festivals);
  const listedObjects = await listBucketObjects(client, bucketName, options);

  const report = {
    options: {
      apply: !!options.apply,
      overwrite: !!options.overwrite,
      prefix: options.prefix || "",
      limit: options.limit ?? null,
    },
    scannedObjectCount: listedObjects.length,
    legacyCandidateCount: 0,
    migrated: [],
    skipped: [],
    unmatched: [],
    ambiguous: [],
    duplicateAssetTypes: [],
  };

  const plannedMigrations = [];
  const seenFestivalAssetTypes = new Set();

  for (const object of listedObjects) {
    const parsedKey = parseLegacyAssetKey(object?.Key);
    if (!parsedKey) continue;
    report.legacyCandidateCount += 1;

    const matchKey = buildFestivalMatchKey(parsedKey.state, parsedKey.abbreviation);
    const matches = festivalsByMatchKey.get(matchKey) ?? [];

    if (matches.length === 0) {
      report.unmatched.push({
        key: parsedKey.key,
        matchKey,
      });
      continue;
    }

    if (matches.length > 1) {
      report.ambiguous.push({
        key: parsedKey.key,
        matchKey,
        festivals: matches.map((festival) => summarizeFestival(festival)),
      });
      continue;
    }

    const festival = matches[0];
    const dbField = `${parsedKey.assetType}Key`;
    const existingDbKey = String(festival?.[dbField] ?? "").trim();
    if (existingDbKey && !options.overwrite) {
      report.skipped.push({
        key: parsedKey.key,
        reason: "db_key_already_present",
        festival: summarizeFestival(festival),
        existingDbKey,
      });
      continue;
    }

    const seenKey = `${festival.id}:${parsedKey.assetType}`;
    if (seenFestivalAssetTypes.has(seenKey)) {
      report.duplicateAssetTypes.push({
        key: parsedKey.key,
        festival: summarizeFestival(festival),
        assetType: parsedKey.assetType,
      });
      continue;
    }

    const fetchedObject = await fetchObject(client, bucketName, parsedKey.key);
    const hash = buildSha256Hex(fetchedObject.body).slice(0, 12);
    const targetKey = buildPublishedAssetKey(
      festival.id,
      parsedKey.assetType,
      hash,
      parsedKey.extension,
    );
    const targetExists = await objectExists(client, bucketName, targetKey);

    const migrationRecord = {
      sourceKey: parsedKey.key,
      targetKey,
      assetType: parsedKey.assetType,
      festivalId: Number(festival.id),
      hash,
      extension: parsedKey.extension,
      targetExists,
      contentType: fetchedObject.contentType || guessContentType(parsedKey.extension),
      festival: summarizeFestival(festival),
    };

    if (options.apply && !targetExists) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: targetKey,
          Body: fetchedObject.body,
          ContentType: migrationRecord.contentType,
          CacheControl: DEFAULT_IMMUTABLE_CACHE_CONTROL,
        }),
      );
      migrationRecord.uploaded = true;
    } else {
      migrationRecord.uploaded = false;
    }

    plannedMigrations.push(migrationRecord);
    report.migrated.push(migrationRecord);
    seenFestivalAssetTypes.add(seenKey);
  }

  report.sql = buildFestivalAssetUpdateStatements(plannedMigrations);
  return report;
}

async function maybeWriteFile(filePath, content) {
  if (!filePath) return;
  const absolutePath = path.resolve(process.cwd(), filePath);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, content, "utf8");
  console.log(`Wrote ${absolutePath}`);
}

function printSummary(report) {
  console.log(`Scanned objects: ${report.scannedObjectCount}`);
  console.log(`Legacy candidates: ${report.legacyCandidateCount}`);
  console.log(`Planned migrations: ${report.migrated.length}`);
  console.log(`Skipped: ${report.skipped.length}`);
  console.log(`Unmatched: ${report.unmatched.length}`);
  console.log(`Ambiguous: ${report.ambiguous.length}`);
  console.log(`Duplicate asset-type matches: ${report.duplicateAssetTypes.length}`);

  if (report.unmatched.length > 0) {
    console.log("\nUnmatched legacy keys:");
    for (const item of report.unmatched.slice(0, 10)) {
      console.log(`  - ${item.key}`);
    }
  }

  if (report.ambiguous.length > 0) {
    console.log("\nAmbiguous legacy keys:");
    for (const item of report.ambiguous.slice(0, 10)) {
      const festivalSummary = item.festivals
        .map((festival) => `${festival.id}:${festival.name}`)
        .join(", ");
      console.log(`  - ${item.key} -> ${festivalSummary}`);
    }
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  const report = await migrateLegacyAssets(options);
  printSummary(report);

  if (options.sqlOutput) {
    await maybeWriteFile(options.sqlOutput, `${report.sql}\n`);
  } else if (report.sql) {
    console.log("\nSQL preview:\n");
    console.log(report.sql);
  }

  if (options.reportOutput) {
    await maybeWriteFile(options.reportOutput, `${JSON.stringify(report, null, 2)}\n`);
  }

  if (!options.apply) {
    console.log(
      "\nDry run only. Re-run with --apply after reviewing the SQL and migration report.",
    );
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(String(error?.stack ?? error?.message ?? error));
    process.exitCode = 1;
  });
}

module.exports = {
  buildFestivalAssetUpdateStatements,
  buildFestivalMatchKey,
  buildPublishedAssetKey,
  buildSha256Hex,
  normalizeLegacyAssetToken,
  parseArguments,
  parseLegacyAssetKey,
};
