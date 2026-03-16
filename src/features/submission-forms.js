// @ts-check

import {
  normalizeEditDateInput,
  normalizeEditIntegerInput,
  normalizeEditStateInput,
  normalizeEditTextareaValue,
  normalizeEditTextInput,
  normalizeEditTimeInput,
  serializeEditTimeValue,
} from "./editing.js";

const CLEARABLE_DETAIL_EDIT_FIELD_KEYS = new Set([
  "description",
  "email",
  "facebook",
  "instagram",
  "lostAndFound",
  "phone",
  "tickets",
  "website",
  "x",
  "youtube",
]);

function createSubmissionField({
  key,
  label,
  input,
  required = false,
  normalizeInputValue = normalizeEditTextInput,
  serializeValue = normalizeInputValue,
  getFestivalValue = null,
}) {
  const field = {
    key,
    label,
    input,
    required,
    readInputValue: () => normalizeInputValue(input?.value),
    serializeValue: () => serializeValue(input?.value),
  };

  if (typeof getFestivalValue === "function") {
    field.readFestivalValue = (festival) =>
      normalizeInputValue(getFestivalValue(festival));
  }

  return field;
}

function createFestivalEditField(key, label, input, options = {}) {
  const {
    getFestivalValue = (festival) => festival?.[key],
    normalizeInputValue = normalizeEditTextInput,
    serializeValue = normalizeInputValue,
  } = options;

  return createSubmissionField({
    key,
    label,
    input,
    normalizeInputValue,
    serializeValue,
    getFestivalValue,
  });
}

function createFestivalCreateField(key, label, input, options = {}) {
  const {
    required = false,
    normalizeInputValue = normalizeEditTextInput,
    serializeValue = normalizeInputValue,
  } = options;

  return createSubmissionField({
    key,
    label,
    input,
    required,
    normalizeInputValue,
    serializeValue,
  });
}

function createCheckboxFestivalEditField(key, label, input, isChecked) {
  return {
    key,
    label,
    input,
    readFestivalValue: (festival) => (isChecked(festival) ? "true" : "false"),
    readInputValue: () => (input?.checked ? "true" : "false"),
    serializeValue: () => Boolean(input?.checked),
  };
}

function createDetailEditFields(elements, options = {}) {
  const { isFestivalDiscontinued } = options;
  return [
    createFestivalEditField("dateBegin", "start date", elements.dateBegin, {
      getFestivalValue: (festival) => festival?.dateBegin ?? festival?.startDate,
      normalizeInputValue: normalizeEditDateInput,
    }),
    createFestivalEditField("dateEnd", "end date", elements.dateEnd, {
      getFestivalValue: (festival) => festival?.dateEnd ?? festival?.endDate,
      normalizeInputValue: normalizeEditDateInput,
    }),
    createFestivalEditField("timeBegin", "start time", elements.timeBegin, {
      normalizeInputValue: normalizeEditTimeInput,
      serializeValue: serializeEditTimeValue,
    }),
    createFestivalEditField("timeEnd", "end time", elements.timeEnd, {
      normalizeInputValue: normalizeEditTimeInput,
      serializeValue: serializeEditTimeValue,
    }),
    createFestivalEditField("attendance", "attendance", elements.attendance, {
      normalizeInputValue: normalizeEditIntegerInput,
    }),
    createFestivalEditField("established", "established year", elements.established, {
      normalizeInputValue: normalizeEditIntegerInput,
    }),
    createFestivalEditField("latitude", "latitude", elements.latitude, {
      getFestivalValue: (festival) => festival?.latitude ?? festival?.lat,
    }),
    createFestivalEditField("longitude", "longitude", elements.longitude, {
      getFestivalValue: (festival) => festival?.longitude ?? festival?.lng,
    }),
    createCheckboxFestivalEditField(
      "discontinued",
      "discontinued status",
      elements.discontinued,
      isFestivalDiscontinued,
    ),
    createFestivalEditField("address", "street address", elements.address),
    createFestivalEditField("city", "city", elements.city),
    createFestivalEditField("state", "state", elements.state, {
      normalizeInputValue: normalizeEditStateInput,
    }),
    createFestivalEditField("zip", "zip code", elements.zip),
    createFestivalEditField("website", "website", elements.website),
    createFestivalEditField("tickets", "tickets link", elements.tickets),
    createFestivalEditField("placeId", "apple place id", elements.placeId, {
      getFestivalValue: (festival) => festival?.placeId ?? festival?.placeID,
    }),
    createFestivalEditField("email", "email", elements.email),
    createFestivalEditField("phone", "phone", elements.phone),
    createFestivalEditField("lostAndFound", "lost and found link", elements.lostAndFound),
    createFestivalEditField("facebook", "facebook", elements.facebook),
    createFestivalEditField("instagram", "instagram", elements.instagram),
    createFestivalEditField("x", "x profile", elements.x),
    createFestivalEditField("youtube", "youtube", elements.youtube),
    createFestivalEditField("description", "description", elements.description, {
      normalizeInputValue: normalizeEditTextareaValue,
    }),
  ];
}

function createNewFestivalFields(elements) {
  return [
    createFestivalCreateField("name", "festival name", elements.name, {
      required: true,
    }),
    createFestivalCreateField("address", "street address", elements.address, {
      required: true,
    }),
    createFestivalCreateField("city", "city", elements.city, {
      required: true,
    }),
    createFestivalCreateField("state", "state", elements.state, {
      required: true,
      normalizeInputValue: normalizeEditStateInput,
    }),
    createFestivalCreateField("zip", "zip code", elements.zip, {
      required: true,
    }),
    createFestivalCreateField("phone", "phone", elements.phone),
    createFestivalCreateField("email", "email", elements.email),
    createFestivalCreateField("dateBegin", "start date", elements.dateBegin, {
      normalizeInputValue: normalizeEditDateInput,
    }),
    createFestivalCreateField("dateEnd", "end date", elements.dateEnd, {
      normalizeInputValue: normalizeEditDateInput,
    }),
    createFestivalCreateField("timeBegin", "start time", elements.timeBegin, {
      normalizeInputValue: normalizeEditTimeInput,
      serializeValue: serializeEditTimeValue,
    }),
    createFestivalCreateField("timeEnd", "end time", elements.timeEnd, {
      normalizeInputValue: normalizeEditTimeInput,
      serializeValue: serializeEditTimeValue,
    }),
    createFestivalCreateField("attendance", "attendance", elements.attendance, {
      normalizeInputValue: normalizeEditIntegerInput,
    }),
    createFestivalCreateField("established", "established year", elements.established, {
      normalizeInputValue: normalizeEditIntegerInput,
    }),
    createFestivalCreateField("latitude", "latitude", elements.latitude),
    createFestivalCreateField("longitude", "longitude", elements.longitude),
    createFestivalCreateField("website", "website", elements.website),
    createFestivalCreateField("tickets", "tickets link", elements.tickets),
    createFestivalCreateField(
      "lostAndFound",
      "lost and found link",
      elements.lostAndFound,
    ),
    createFestivalCreateField("placeId", "apple place id", elements.placeId),
    createFestivalCreateField("facebook", "facebook", elements.facebook),
    createFestivalCreateField("instagram", "instagram", elements.instagram),
    createFestivalCreateField("x", "x profile", elements.x),
    createFestivalCreateField("youtube", "youtube", elements.youtube),
    createFestivalCreateField("description", "description", elements.description, {
      normalizeInputValue: normalizeEditTextareaValue,
    }),
  ];
}

function setSubmissionFieldsBusy(fields, nextBusy) {
  for (const field of fields) {
    field.input?.toggleAttribute("disabled", nextBusy);
  }
}

function populateFestivalEditForm(fields, festival, options = {}) {
  const { titleEl = null, submissionNotesInput = null } = options;
  const originalValues = Object.create(null);

  if (titleEl) {
    titleEl.textContent = festival?.name ?? "Festival";
  }

  for (const field of fields) {
    const normalizedValue = field.readFestivalValue(festival);
    originalValues[field.key] = normalizedValue;
    if (!field.input) continue;

    if (field.input instanceof HTMLInputElement && field.input.type === "checkbox") {
      field.input.checked = String(normalizedValue) === "true";
    } else {
      field.input.value = normalizedValue;
    }
  }

  if (submissionNotesInput) {
    submissionNotesInput.value = "";
  }

  return originalValues;
}

function clearFestivalEditForm(fields, options = {}) {
  const { titleEl = null, submissionNotesInput = null } = options;

  if (titleEl) {
    titleEl.textContent = "";
  }

  for (const field of fields) {
    if (!field.input) continue;
    if (field.input instanceof HTMLInputElement && field.input.type === "checkbox") {
      field.input.checked = false;
    } else {
      field.input.value = "";
    }
  }

  if (submissionNotesInput) {
    submissionNotesInput.value = "";
  }
}

function buildFestivalEditPayload({
  fields,
  originalValues,
  selectedFestivalId,
  submissionNotes,
  allowEmptyChanges = false,
  hasAssetUploads = false,
}) {
  const proposedChanges = {};

  for (const field of fields) {
    const originalValue = String(originalValues?.[field.key] ?? "");
    const inputValue = field.readInputValue();

    if (!inputValue) {
      if (originalValue) {
        if (CLEARABLE_DETAIL_EDIT_FIELD_KEYS.has(field.key)) {
          proposedChanges[field.key] = null;
          continue;
        }
        return {
          error: `Clearing the ${field.label} is not supported. Leave it unchanged or provide a replacement value.`,
        };
      }
      continue;
    }

    if (inputValue === originalValue) continue;
    proposedChanges[field.key] = field.serializeValue();
  }

  if (Object.keys(proposedChanges).length === 0) {
    if (allowEmptyChanges) {
      return {
        payload: {
          festivalId: Number(selectedFestivalId),
          proposedChanges,
          submissionNotes: normalizeEditTextareaValue(submissionNotes),
          ...(hasAssetUploads ? { hasAssetUploads: true } : {}),
        },
      };
    }
    return { error: "Change at least one field before submitting." };
  }

  return {
    payload: {
      festivalId: Number(selectedFestivalId),
      proposedChanges,
      submissionNotes: normalizeEditTextareaValue(submissionNotes),
      ...(hasAssetUploads ? { hasAssetUploads: true } : {}),
    },
  };
}

function buildFestivalCreatePayload({ fields, submissionNotes }) {
  const proposedFestival = {};

  for (const field of fields) {
    const inputValue = field.readInputValue();
    if (!inputValue) {
      if (field.required) {
        return { error: `Provide a ${field.label} before submitting.` };
      }
      continue;
    }
    proposedFestival[field.key] = field.serializeValue();
  }

  if (String(proposedFestival.state ?? "").length !== 2) {
    return { error: "State must be a two-letter code." };
  }

  const hasLatitude = Object.hasOwn(proposedFestival, "latitude");
  const hasLongitude = Object.hasOwn(proposedFestival, "longitude");

  if (hasLatitude !== hasLongitude) {
    return { error: "Provide both latitude and longitude, or leave both blank." };
  }

  if (hasLatitude && hasLongitude) {
    const latitude = Number(proposedFestival.latitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      return { error: "Latitude must be between -90 and 90." };
    }

    const longitude = Number(proposedFestival.longitude);
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return { error: "Longitude must be between -180 and 180." };
    }
  }

  return {
    payload: {
      proposedFestival,
      submissionNotes: normalizeEditTextareaValue(submissionNotes),
    },
  };
}

export {
  CLEARABLE_DETAIL_EDIT_FIELD_KEYS,
  buildFestivalCreatePayload,
  buildFestivalEditPayload,
  clearFestivalEditForm,
  createDetailEditFields,
  createNewFestivalFields,
  populateFestivalEditForm,
  setSubmissionFieldsBusy,
};
