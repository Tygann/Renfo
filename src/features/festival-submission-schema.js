// @ts-check

const SUBMISSION_MODES = Object.freeze({
  create: "create",
  edit: "edit",
  review: "review",
});

const SUBMISSION_SECTION_SCHEMA = Object.freeze([
  {
    id: "festival",
    title: "Festival",
    kind: "fields",
    fields: Object.freeze([
      { key: "name", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "abbreviation", modes: Object.freeze(["review"]) },
    ]),
  },
  {
    id: "contact",
    title: "Contact",
    kind: "fields",
    fields: Object.freeze([
      { key: "phone", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "email", modes: Object.freeze(["create", "edit", "review"]) },
    ]),
  },
  {
    id: "details",
    title: "Details",
    kind: "fields",
    fields: Object.freeze([
      { key: "dateBegin", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "dateEnd", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "timeBegin", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "timeEnd", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "attendance", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "established", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "discontinued", modes: Object.freeze(["edit", "review"]) },
    ]),
  },
  {
    id: "location",
    title: "Location",
    kind: "fields",
    fields: Object.freeze([
      { key: "address", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "city", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "state", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "zip", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "latitude", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "longitude", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "placeId", modes: Object.freeze(["create", "edit", "review"]) },
    ]),
  },
  {
    id: "resources",
    title: "Resources",
    kind: "fields",
    fields: Object.freeze([
      { key: "website", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "tickets", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "lostAndFound", modes: Object.freeze(["create", "edit", "review"]) },
    ]),
  },
  {
    id: "social",
    title: "Social",
    kind: "fields",
    fields: Object.freeze([
      { key: "facebook", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "instagram", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "x", modes: Object.freeze(["create", "edit", "review"]) },
      { key: "youtube", modes: Object.freeze(["create", "edit", "review"]) },
    ]),
  },
  {
    id: "about",
    title: "About",
    kind: "content",
    fields: Object.freeze([
      { key: "description", modes: Object.freeze(["create", "edit", "review"]) },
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

function getSubmissionSections(mode = SUBMISSION_MODES.review) {
  const normalizedMode = normalizeSubmissionMode(mode);

  return SUBMISSION_SECTION_SCHEMA.map((section) => ({
    ...section,
    fields: section.fields
      .filter((field) => field.modes.includes(normalizedMode))
      .map((field) => field.key),
  })).filter((section) => section.fields.length > 0);
}

function getSubmissionFieldKeys(mode = SUBMISSION_MODES.review) {
  return getSubmissionSections(mode).flatMap((section) => section.fields);
}

export { SUBMISSION_MODES, getSubmissionFieldKeys, getSubmissionSections };
