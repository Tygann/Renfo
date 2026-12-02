const PREFIX = "ops/festival-monitor/discovery-runs/";

export async function saveDiscoveryRun(bucket, discovery, startedAt) {
  if (!bucket) return null;
  const id = crypto.randomUUID();
  const finishedAt = new Date().toISOString();
  // R2 lists keys lexically. Invert the timestamp so the newest five come first.
  const order = String(9999999999999 - Date.parse(finishedAt)).padStart(13, "0");
  const run = { id, startedAt, finishedAt, discovery };
  await bucket.put(`${PREFIX}${order}-${id}.json`, JSON.stringify(run), {
    httpMetadata: { contentType: "application/json" },
  });
  return run;
}

export async function readDiscoveryRuns(bucket) {
  if (!bucket) return [];
  const { objects } = await bucket.list({ prefix: PREFIX, limit: 5 });
  const runs = await Promise.all(objects.map(async ({ key }) => {
    const object = await bucket.get(key);
    return object?.json();
  }));
  return runs.filter(Boolean);
}
