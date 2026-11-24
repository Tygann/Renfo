import fs from "node:fs";
import { expect, test } from "vitest";
import { MonitorJournal } from "../scripts/monitor-journal.js";
import { withCloudJournal } from "../scripts/monitor-cloud-journal.js";

test("a fresh command retries an interrupted send using its durable request ID", async () => {
  let snapshot;
  let revision = 0;
  const fetcher = async (_url, options) => {
    if (!options.method) return snapshot
      ? Response.json(snapshot, { headers: { ETag: `W/"${revision}"`, "X-Renfo-Journal-ETag": `"${revision}"` } })
      : Response.json({ error: "journal_not_initialized" }, { status: 404 });
    expect(options.headers[revision ? "If-Match" : "If-None-Match"]).toBe(revision ? `"${revision}"` : "*");
    snapshot = JSON.parse(options.body);
    revision++;
    return new Response(null, { status: 204 });
  };
  const runCommand = execute => withCloudJournal("https://www.renfo.app", "fixture", directory => execute(new MonitorJournal(directory)), fetcher);
  const run = await runCommand(journal => journal.begin("full"));
  const entry = await runCommand(journal => journal.stage(run.id, "/api/festival-edits", { festivalId: 1 }));
  let temporaryDirectory;
  await expect(runCommand(journal => {
    temporaryDirectory = journal.directory;
    return journal.send(run.id, entry.key, async (_endpoint, _body, key) => {
      expect(key).toBe(entry.key);
      throw new Error("Connection interrupted");
    });
  })).rejects.toThrow("Connection interrupted");
  expect(fs.existsSync(temporaryDirectory)).toBe(false);
  const sent = await runCommand(journal => journal.send(run.id, entry.key, async (_endpoint, _body, key) => {
    expect(key).toBe(entry.key);
    return { status: 200, body: { id: "proposal" } };
  }));
  expect(sent.state).toBe("completed");
  expect(await runCommand(journal => journal.entries())).toEqual([sent]);
});
