// @ts-check

const SUBMISSION_MODES = Object.freeze({
  create: "create",
  edit: "edit",
  review: "review",
});

const CREATE_SUBMISSION_PLACEMENTS = Object.freeze({
  basic: "basic",
  advanced: "advanced",
});

const SUBMISSION_SECTION_SCHEMA = Object.freeze([
  {
    id: "festival",
    title: "Festival",
    kind: "fields",
    fields: Object.freeze([
      {
        key: "name",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
      },
      { key: "abbreviation", modes: Object.freeze(["review"]) },
    ]),
  },
  {
    id: "contact",
    title: "Contact",
    kind: "fields",
    fields: Object.freeze([
      {
        key: "phone",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "email",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
    ]),
  },
  {
    id: "details",
    title: "Details",
    kind: "fields",
    fields: Object.freeze([
      {
        key: "dateBegin",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "dateEnd",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "timeBegin",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "timeEnd",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "attendance",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "established",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      { key: "discontinued", modes: Object.freeze(["edit", "review"]) },
    ]),
  },
  {
    id: "location",
    title: "Location",
    kind: "fields",
    fields: Object.freeze([
      {
        key: "address",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
      },
      {
        key: "city",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
      },
      {
        key: "state",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
      },
      {
        key: "zip",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.basic,
      },
      {
        key: "latitude",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "longitude",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "placeId",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
    ]),
  },
  {
    id: "resources",
    title: "Resources",
    kind: "fields",
    fields: Object.freeze([
      {
        key: "website",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "tickets",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "lostAndFound",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
    ]),
  },
  {
    id: "social",
    title: "Social",
    kind: "fields",
    fields: Object.freeze([
      {
        key: "facebook",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "instagram",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "x",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
      {
        key: "youtube",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
    ]),
  },
  {
    id: "about",
    title: "About",
    kind: "content",
    fields: Object.freeze([
      {
        key: "description",
        modes: Object.freeze(["create", "edit", "review"]),
        createPlacement: CREATE_SUBMISSION_PLACEMENTS.advanced,
      },
    ]),
  },
]);

function normalizeSubmissionMode(mode) {
  return mode === SUBMISSION_MODES.create ||
    mode === SUBMISSION_MODES.edit ||
    mode === SUBMISSION_MODES.review
    ? mode
    : SUBMISSION_MODES.review;
}

function normalizeCreateSubmissionPlacement(placement) {
  return placement === CREATE_SUBMISSION_PLACEMENTS.basic ||
    placement === CREATE_SUBMISSION_PLACEMENTS.advanced
    ? placement
    : "";
}

function getSubmissionSections(mode = SUBMISSION_MODES.review, options = {}) {
  const normalizedMode = normalizeSubmissionMode(mode);
  const createPlacement = normalizeCreateSubmissionPlacement(options.createPlacement);

  return SUBMISSION_SECTION_SCHEMA.map((section) => ({
    ...section,
    fields: section.fields
      .filter((field) => {
        if (!field.modes.includes(normalizedMode)) return false;
        if (normalizedMode !== SUBMISSION_MODES.create || !createPlacement) return true;
        return (
          (field.createPlacement ?? CREATE_SUBMISSION_PLACEMENTS.advanced) ===
          createPlacement
        );
      })
      .map((field) => field.key),
  })).filter((section) => section.fields.length > 0);
}

function getSubmissionFieldKeys(mode = SUBMISSION_MODES.review, options = {}) {
  return getSubmissionSections(mode, options).flatMap((section) => section.fields);
}

export {
  CREATE_SUBMISSION_PLACEMENTS,
  SUBMISSION_MODES,
  getSubmissionFieldKeys,
  getSubmissionSections,
};
