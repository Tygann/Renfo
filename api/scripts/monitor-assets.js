const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const types = new Set(["logo", "map", "camp"]);
const contentTypes = new Map([[".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".webp", "image/webp"]]);

function readManifest(file) {
  if (fs.statSync(file).size > 16 * 1024) throw new Error("Asset manifest too large.");
  const value = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Asset manifest must be an object.");
  return value;
}

async function prepareAssetEdit(file, readEndpoint) {
  const { festivalId, sourceUrl, organizerClaim, assets } = readManifest(file);
  if (!Number.isSafeInteger(festivalId) || festivalId <= 0 || typeof organizerClaim !== "string" || !organizerClaim.trim())
    throw new Error("A festival ID and specific organizer claim are required.");
  let url;
  try { url = new URL(sourceUrl); } catch { throw new Error("A direct organizer source URL is required."); }
  if (url.protocol !== "https:" || url.username || url.password || url.hash)
    throw new Error("A direct organizer HTTPS source URL is required.");
  if (!Array.isArray(assets) || !assets.length || assets.length > types.size ||
      new Set(assets.map(asset => asset?.assetType)).size !== assets.length)
    throw new Error("List each replacement image and its reuse evidence once.");
  const evidence = assets.map(asset => {
    if (!types.has(asset?.assetType) || !/^[a-f0-9]{64}$/.test(asset.sha256 ?? "") ||
        typeof asset.permissionClaim !== "string" || !asset.permissionClaim.trim())
      throw new Error("Each replacement needs a type, SHA-256 digest, and specific permission claim.");
    let permissionUrl;
    try { permissionUrl = new URL(asset.permissionUrl); } catch { throw new Error("A reuse permission URL is required."); }
    if (permissionUrl.protocol !== "https:" || permissionUrl.username || permissionUrl.password)
      throw new Error("A direct HTTPS reuse permission URL is required.");
    return `Replacement ${asset.assetType} SHA-256 ${asset.sha256}\nReuse evidence: ${permissionUrl.href}\n${asset.permissionClaim.trim().replace(/\s+/g, " ")}`;
  });
  const submissionNotes = [`Asset replacement evidence: ${url.href}`, organizerClaim.trim().replace(/\s+/g, " "), ...evidence].join("\n");
  if (submissionNotes.length > 2000) throw new Error("Asset proposal notes exceed the submission limit.");
  const festivals = await readEndpoint("/api/festivals");
  if (!Array.isArray(festivals) || !festivals.some(festival => festival.id === festivalId))
    throw new Error("Festival is missing from the live catalog.");
  return { festivalId, proposedChanges: {}, hasAssetUploads: true, submissionNotes };
}

function prepareAssetUpload(file, submissionNotes) {
  const { assetType, candidateFile, currentFile } = readManifest(file);
  if (!types.has(assetType) || typeof candidateFile !== "string" || !path.isAbsolute(candidateFile))
    throw new Error("Specify logo, map, or camp and an absolute candidate image path.");
  const contentType = contentTypes.get(path.extname(candidateFile).toLowerCase());
  if (!contentType) throw new Error("Expected a PNG, JPEG, or WebP candidate.");
  const size = fs.statSync(candidateFile).size;
  if (!size || size > 4 * 1024 * 1024) throw new Error("Candidate must be nonempty and at most 4 MiB for durable staging.");
  const content = fs.readFileSync(candidateFile);
  if (content.length !== size) throw new Error("Candidate size changed while staging; retry with a stable file.");
  const matchesType = contentType === "image/png" ? content.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" :
    contentType === "image/jpeg" ? content.subarray(0, 3).toString("hex") === "ffd8ff" :
    content.subarray(0, 4).toString("ascii") === "RIFF" && content.subarray(8, 12).toString("ascii") === "WEBP";
  if (!matchesType) throw new Error("Candidate content does not match the image format.");
  if (submissionNotes !== undefined) {
    const hash = createHash("sha256").update(content).digest("hex");
    if (!submissionNotes.split("\n").includes(`Replacement ${assetType} SHA-256 ${hash}`))
      throw new Error("The image does not match the replacement and reuse evidence in the submitted edit.");
  }
  if (currentFile != null) {
    if (typeof currentFile !== "string" || !path.isAbsolute(currentFile)) throw new Error("Use an absolute current image path.");
    if (fs.statSync(currentFile).size === size && content.equals(fs.readFileSync(currentFile)))
      throw new Error("Candidate and current asset are identical.");
  }
  return { assetType, filename: path.basename(candidateFile), contentType, contentBase64: content.toString("base64") };
}

module.exports = { prepareAssetEdit, prepareAssetUpload };
