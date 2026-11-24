const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const JOURNAL_FILE = new RegExp(`^(?:active-run|${ID}|queue(?:-details)?-${ID}|audit-${ID}-[1-9][0-9]*)\\.json$`, "i");

async function withCloudJournal(origin, credential, execute, fetcher = fetch) {
  const url = `${origin}/api/v1/monitoring/journal`;
  const headers = { Authorization: `Bearer ${credential}` };
  const options = { redirect: "error" };
  const current = await fetcher(url, { ...options, headers, signal: AbortSignal.timeout(30000) });
  // The HTTP ETag can be rewritten by the edge when compressing the response.
  const etag = current.headers.get("X-Renfo-Journal-ETag") ?? current.headers.get("ETag");
  let files;
  if (current.ok && etag) files = await current.json();
  else if (current.status === 404 && (await current.json()).error === "journal_not_initialized") files = {};
  else throw new Error(`Cloud monitor journal unavailable (HTTP ${current.status}).`);
  if (!files || Array.isArray(files) || typeof files !== "object" ||
      Object.entries(files).some(([name, contents]) => !JOURNAL_FILE.test(name) || typeof contents !== "string"))
    throw new Error("Invalid Cloud monitor journal.");

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "renfo-monitor-"));
  try {
    for (const [name, contents] of Object.entries(files)) {
      fs.writeFileSync(path.join(directory, name), contents, { mode: 0o600 });
    }
    const result = await execute(directory);
    const updated = Object.fromEntries(fs.readdirSync(directory).filter(name => JOURNAL_FILE.test(name))
      .map(name => [name, fs.readFileSync(path.join(directory, name), "utf8")]));
    if (Object.keys(files).length === Object.keys(updated).length &&
        Object.entries(updated).every(([name, contents]) => files[name] === contents)) return result;

    const condition = etag ? { "If-Match": etag } : { "If-None-Match": "*" };
    const saved = await fetcher(url, {
      ...options, method: "PUT", headers: { ...headers, ...condition, "Content-Type": "application/json" },
      body: JSON.stringify(updated), signal: AbortSignal.timeout(30000),
    });
    if (!saved.ok) throw new Error(`Cloud monitor journal save failed (HTTP ${saved.status}); check status before retrying.`);
    return result;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

module.exports = { withCloudJournal };
