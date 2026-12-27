import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SubmissionFields } from "../../src/ui/submissions/SubmissionFields";
import { getSubmissionFormModel } from "../../src/features/submission-form-renderer.js";
it("preserves exactly the shared schema field IDs and browser validation", () => {
  const markup = renderToStaticMarkup(
    <SubmissionFields mode="create" placement="basic" />,
  );
  const ids = [...markup.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  expect(ids).toEqual(
    getSubmissionFormModel("create", "basic").flatMap((s) => s.fields.map((f) => f.id)),
  );
  expect(markup).toMatch(/id="newFestivalName"[^>]*required=""/);
  expect(markup).toContain('id="newFestivalState"');
  expect(markup).toContain('value="TX"');
});
