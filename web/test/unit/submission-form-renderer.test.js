import { describe, expect, it } from "vitest";

import { buildSubmissionFieldSectionsMarkup } from "../../src/features/submission-form-renderer.js";
import {
  CREATE_SUBMISSION_PLACEMENTS,
  SUBMISSION_MODES,
} from "../../src/features/festival-submission-schema.js";

describe("submission form renderer", () => {
  it("keeps optional create location metadata in the advanced markup", () => {
    const basicMarkup = buildSubmissionFieldSectionsMarkup(SUBMISSION_MODES.create, {
      createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
    });
    const advancedMarkup = buildSubmissionFieldSectionsMarkup(SUBMISSION_MODES.create, {
      createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
    });

    expect(basicMarkup).toContain('id="newFestivalAddress"');
    expect(basicMarkup).not.toContain('id="newFestivalLatitude"');
    expect(advancedMarkup).toContain('id="newFestivalLatitude"');
    expect(advancedMarkup).toContain('id="newFestivalLongitude"');
    expect(advancedMarkup).toContain('id="newFestivalPlaceId"');
    expect(advancedMarkup.indexOf('id="newFestivalLongitude"')).toBeLessThan(
      advancedMarkup.indexOf('id="newFestivalPlaceId"'),
    );
  });

  it("renders state fields as fixed-option selects", () => {
    const basicMarkup = buildSubmissionFieldSectionsMarkup(SUBMISSION_MODES.create, {
      createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
    });
    const editMarkup = buildSubmissionFieldSectionsMarkup(SUBMISSION_MODES.edit);

    expect(basicMarkup).toContain('<select');
    expect(basicMarkup).toContain('id="newFestivalState"');
    expect(basicMarkup).toContain('data-state-code-select');
    expect(basicMarkup).toContain('<option value="NY">New York (NY)</option>');
    expect(editMarkup).toContain('id="detailEditState"');
    expect(editMarkup).toContain('data-state-select-value');
    expect(editMarkup).toContain('<option value="TX">Texas (TX)</option>');
  });
});
