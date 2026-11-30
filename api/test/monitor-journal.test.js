import { afterEach, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import journalModule from "../scripts/monitor-journal.js";
import monitorModule from "../scripts/renfo-monitor.js";
import { prepareAssetEdit, prepareAssetUpload } from "../scripts/monitor-assets.js";

const directories = [];
afterEach(() => { for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true }); });
function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "renfo-journal-test-"));
  directories.push(directory);
  const journal = new journalModule.MonitorJournal(directory);
  return { directory, journal, run: journal.begin().id };
}

test("asset retries retain the exact upload and discard bytes once acknowledged", async () => {
  const { journal, directory, run } = fixture();
  const candidateFile = path.join(directory, "candidate.png");
  const manifest = path.join(directory, "manifest.json");
  fs.writeFileSync(candidateFile, Buffer.from("89504e470d0a1a0a0001", "hex"));
  fs.writeFileSync(manifest, JSON.stringify({ assetType: "map", candidateFile }));
  const body = prepareAssetUpload(manifest);
  const entry = journal.stage(run, "/api/festival-edits/10000000-0000-4000-8000-000000000003/assets", body);
  await expect(journal.send(run, entry.key, async () => { throw new Error("timeout"); })).rejects.toThrow("timeout");
  expect(journal.entries()[0].body).toEqual(body);
  const completed = await journal.send(run, entry.key, async (_endpoint, staged, key) => {
    expect(staged).toEqual(body);
    expect(key).toBe(entry.key);
    return { status: 201, body: { assetType: "map" } };
  });
  expect(completed.body).not.toHaveProperty("contentBase64");
  expect(journal.stage(run, entry.endpoint, body).key).toBe(entry.key);
  fs.writeFileSync(manifest, JSON.stringify({ assetType: "map", candidateFile, currentFile: candidateFile }));
  expect(() => prepareAssetUpload(manifest)).toThrow("identical");
});

test("asset staging requires reuse evidence and rejects a different image after staging the edit", async () => {
  const { directory } = fixture();
  const candidateFile = path.join(directory, "candidate.png");
  const editFile = path.join(directory, "edit.json");
  const uploadFile = path.join(directory, "upload.json");
  const png = Buffer.from("89504e470d0a1a0a0001", "hex");
  const sha256 = createHash("sha256").update(png).digest("hex");
  const read = async () => [{ id: 1 }];
  const edit = { festivalId: 1, sourceUrl: "https://faire.example/map", organizerClaim: "This is the current season map." };
  fs.writeFileSync(editFile, JSON.stringify(edit));
  await expect(prepareAssetEdit(editFile, read)).rejects.toThrow("reuse evidence");
  fs.writeFileSync(editFile, JSON.stringify({ ...edit, assets: [{ assetType: "map", sha256,
    permissionUrl: "https://faire.example/media", permissionClaim: "The organizer permits reuse of this map with attribution." }] }));
  const { submissionNotes } = await prepareAssetEdit(editFile, read);
  fs.writeFileSync(uploadFile, JSON.stringify({ assetType: "map", candidateFile }));
  fs.writeFileSync(candidateFile, png);
  expect(prepareAssetUpload(uploadFile, submissionNotes).assetType).toBe("map");
  fs.appendFileSync(candidateFile, "extra");
  expect(() => prepareAssetUpload(uploadFile, submissionNotes)).toThrow("does not match");
});
test("uncertain writes retain the exact key and payload across restarts", async () => {
  const { journal, directory, run } = fixture();
  const body = { festivalId: 1, notes: "evidence" };
  const entry = journal.stage(run, "/api/v1/schedule-submissions", body);
  await expect(journal.send(run, entry.key, async () => { throw new Error("timeout"); })).rejects.toThrow("timeout");
  const reopened = new journalModule.MonitorJournal(directory);
  expect(reopened.stage(run, entry.endpoint, body).key).toBe(entry.key);
  expect(() => reopened.stage(run, entry.endpoint, { ...body, notes: "changed" })).toThrow("pending request");
  let calls = 0;
  const request = async (endpoint, sent, key) => {
    calls++;
    expect({ endpoint, sent, key }).toEqual({ endpoint: entry.endpoint, sent: body, key: entry.key });
    return { status: 200, body: { id: "submission-id" } };
  };
  expect((await reopened.send(run, entry.key, request)).state).toBe("completed");
  await reopened.send(run, entry.key, request);
  expect(calls).toBe(1);
});
test("only one run and one write can hold the journal", async () => {
  const { journal, run } = fixture();
  expect(() => journal.begin()).toThrow("already active");
  expect(() => journal.end("wrong-run")).toThrow("Invalid");
  expect(() => journal.file("../session.dpapi")).toThrow("Invalid");
  const entry = journal.stage(run, "/api/v1/monitoring/checks", { festivalId: 1 });
  let release;
  const pending = journal.send(run, entry.key, () => new Promise(resolve => { release = resolve; }));
  await expect(journal.send(run, entry.key, async () => ({ status: 200 }))).rejects.toThrow();
  release({ status: 409 });
  expect((await pending).state).toBe("blocked");
  let called = false;
  await journal.send(run, entry.key, async () => { called = true; });
  expect(called).toBe(false);
  journal.end(run);
  expect(journal.begin().id).not.toBe(run);
});

test("a full sweep stores its mode and does not reuse an older identical check", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "renfo-journal-test-"));
  directories.push(directory);
  const journal = new journalModule.MonitorJournal(directory);
  const first = journal.begin("full");
  expect(journal.requireRun(first.id).mode).toBe("full");
  const body = { festivalId: 1, scope: "details", nextCheckAt: "2026-10-13T16:00:00Z" };
  const entry = journal.stage(first.id, "/api/v1/monitoring/checks", body);
  await journal.send(first.id, entry.key, async () => ({ status: 200, body: { id: entry.key } }));
  journal.end(first.id);
  const second = journal.begin("full");
  expect(() => journal.stage(second.id, "/api/v1/monitoring/checks", body)).toThrow("older run");
});
test("only approved read routes can receive credentials", () => {
  for (const endpoint of ["https://evil.example/api/festivals", "//evil.example/api/festivals", "/api/v1/admin/schedule-submissions", "/api/v1/festivals/0/seasons", "/api/v1/festivals/86/admin", "/api/festivals/../admin"]) expect(monitorModule.permittedRead(endpoint)).toBe(false);
  expect(monitorModule.permittedRead("/api/v1/festivals/77/seasons?limit=100&offset=0")).toBe(true);
  expect(monitorModule.permittedRead("/api/v1/festivals/86/seasons?limit=100&offset=0")).toBe(true);
  expect(monitorModule.permittedRead("/api/v1/monitoring/state?festivalId=1")).toBe(true);
  expect(monitorModule.permittedRead("/api/festival-edits?festivalId=1&limit=100&offset=0")).toBe(true);
});

test.skipIf(process.platform !== "win32")("Windows vault encrypts and round-trips a fake session without plaintext on disk", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "renfo-vault-test-"));
  directories.push(directory);
  const script = path.resolve("scripts/monitor-vault.ps1");
  const fake = { access_token: "fake-access-not-a-credential", refresh_token: "fake-refresh-not-a-credential", expires_at: 1 };
  const invoke = (action, input) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", script, "-Action", action], { env: { ...process.env, LOCALAPPDATA: directory }, input, encoding: "utf8", windowsHide: true });
  const written = invoke("write", JSON.stringify(fake));
  expect(written.status).toBe(0);
  expect(written.stdout.trim()).toBe("");
  const encrypted = fs.readFileSync(path.join(directory, "Renfo", "monitor", "session.dpapi"));
  expect(encrypted.includes(Buffer.from(fake.refresh_token))).toBe(false);
  const read = invoke("read");
  expect(read.status).toBe(0);
  expect(JSON.parse(read.stdout)).toEqual(fake);
  const rotated = { ...fake, refresh_token: "rotated-fake-token" };
  expect(invoke("write", JSON.stringify(rotated)).status).toBe(0);
  expect(JSON.parse(invoke("read").stdout)).toEqual(rotated);
}, 20000);
