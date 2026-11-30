# Festival asset replacements

Compare Renfo's current logo, festival map, and campground map with the
organizer's current versions. Verify that the event, venue, and applicable
season match. A missing source or a different encoding of the same artwork is
a review note. Use the published asset's documented usage permissions and flag
uncertain permission or provenance for a reviewer instead of submitting a file.

Use `status` before starting `begin-assets`. Leave any existing run intact.
For each confirmed replacement, save an asset edit manifest outside the
repository with `festivalId`, `sourceUrl`, `organizerClaim`, and an `assets`
array. For each image provide `assetType`, `sha256` for the exact candidate
file, `permissionUrl`, and `permissionClaim` quoting or describing the actual
authorization to reuse the artwork. The organizer claim explains what changed,
why the replacement applies, and its provenance. Verify that the license or
permission applies to the specific artwork and Renfo's use before staging. Call
`stage-asset-edit RUN_ID FILE`, then `send RUN_ID REQUEST_KEY`.

Use the returned edit ID to attach the verified PNG, JPEG, or WebP. Save an
upload manifest with `assetType` (`logo`, `map`, or `camp`), absolute
`candidateFile`, and optional absolute `currentFile`. Use
`stage-asset-upload RUN_ID EDIT_ID FILE` and `send RUN_ID REQUEST_KEY` for each
asset. Only use files obtained from verified organizer sources. Report any
candidate too large to stage or otherwise requiring manual review. Include the
proposal ID if the metadata was submitted before an upload failed. Finish
with `end RUN_ID` after resolving pending writes. Never approve the proposal.
