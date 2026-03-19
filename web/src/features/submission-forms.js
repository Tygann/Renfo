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
import {
  SUBMISSION_MODES,
  getSubmissionFieldKeys,
} from "./festival-submission-schema.js";
import { syncStateSelectDisplay } from "./state-select.js";
import { normalizeUsStateCode } from "../lib/us-states.js";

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

function createFestivalEditFieldByKey(key, elements, options = {}) {
  const { isFestivalDiscontinued } = options;

  switch (key) {
    case "name":
      return createFestivalEditField("name", "festival name", elements.name);
    case "dateBegin":
      return createFestivalEditField("dateBegin", "start date", elements.dateBegin, {
        getFestivalValue: (festival) => festival?.dateBegin ?? festival?.startDate,
        normalizeInputValue: normalizeEditDateInput,
      });
    case "dateEnd":
      return createFestivalEditField("dateEnd", "end date", elements.dateEnd, {
        getFestivalValue: (festival) => festival?.dateEnd ?? festival?.endDate,
        normalizeInputValue: normalizeEditDateInput,
      });
    case "timeBegin":
      return createFestivalEditField("timeBegin", "start time", elements.timeBegin, {
        normalizeInputValue: normalizeEditTimeInput,
        serializeValue: serializeEditTimeValue,
      });
    case "timeEnd":
      return createFestivalEditField("timeEnd", "end time", elements.timeEnd, {
        normalizeInputValue: normalizeEditTimeInput,
        serializeValue: serializeEditTimeValue,
      });
    case "attendance":
      return createFestivalEditField("attendance", "attendance", elements.attendance, {
        normalizeInputValue: normalizeEditIntegerInput,
      });
    case "established":
      return createFestivalEditField(
        "established",
        "established year",
        elements.established,
        {
          normalizeInputValue: normalizeEditIntegerInput,
        },
      );
    case "discontinued":
      return createCheckboxFestivalEditField(
        "discontinued",
        "discontinued status",
        elements.discontinued,
        isFestivalDiscontinued,
      );
    case "address":
      return createFestivalEditField("address", "street address", elements.address);
    case "city":
      return createFestivalEditField("city", "city", elements.city);
    case "state":
      return createFestivalEditField("state", "state", elements.state, {
        normalizeInputValue: normalizeEditStateInput,
      });
    case "zip":
      return createFestivalEditField("zip", "zip code", elements.zip);
    case "latitude":
      return createFestivalEditField("latitude", "latitude", elements.latitude, {
        getFestivalValue: (festival) => festival?.latitude ?? festival?.lat,
      });
    case "longitude":
      return createFestivalEditField("longitude", "longitude", elements.longitude, {
        getFestivalValue: (festival) => festival?.longitude ?? festival?.lng,
      });
    case "placeId":
      return createFestivalEditField("placeId", "apple place id", elements.placeId, {
        getFestivalValue: (festival) => festival?.placeId ?? festival?.placeID,
      });
    case "website":
      return createFestivalEditField("website", "website", elements.website);
    case "tickets":
      return createFestivalEditField("tickets", "tickets link", elements.tickets);
    case "lostAndFound":
      return createFestivalEditField(
        "lostAndFound",
        "lost and found link",
        elements.lostAndFound,
      );
    case "email":
      return createFestivalEditField("email", "email", elements.email);
    case "phone":
      return createFestivalEditField("phone", "phone", elements.phone);
    case "facebook":
      return createFestivalEditField("facebook", "facebook", elements.facebook);
    case "instagram":
      return createFestivalEditField("instagram", "instagram", elements.instagram);
    case "x":
      return createFestivalEditField("x", "x profile", elements.x);
    case "youtube":
      return createFestivalEditField("youtube", "youtube", elements.youtube);
    case "description":
      return createFestivalEditField("description", "description", elements.description, {
        normalizeInputValue: normalizeEditTextareaValue,
      });
    default:
      throw new Error(`Unsupported edit submission field: ${key}`);
  }
}

function createFestivalCreateFieldByKey(key, elements) {
  switch (key) {
    case "name":
      return createFestivalCreateField("name", "festival name", elements.name, {
        required: true,
      });
    case "address":
      return createFestivalCreateField("address", "street address", elements.address, {
        required: true,
      });
    case "city":
      return createFestivalCreateField("city", "city", elements.city, {
        required: true,
      });
    case "state":
      return createFestivalCreateField("state", "state", elements.state, {
        required: true,
        normalizeInputValue: normalizeEditStateInput,
      });
    case "zip":
      return createFestivalCreateField("zip", "zip code", elements.zip, {
        required: true,
      });
    case "phone":
      return createFestivalCreateField("phone", "phone", elements.phone);
    case "email":
      return createFestivalCreateField("email", "email", elements.email);
    case "dateBegin":
      return createFestivalCreateField("dateBegin", "start date", elements.dateBegin, {
        normalizeInputValue: normalizeEditDateInput,
      });
    case "dateEnd":
      return createFestivalCreateField("dateEnd", "end date", elements.dateEnd, {
        normalizeInputValue: normalizeEditDateInput,
      });
    case "timeBegin":
      return createFestivalCreateField("timeBegin", "start time", elements.timeBegin, {
        normalizeInputValue: normalizeEditTimeInput,
        serializeValue: serializeEditTimeValue,
      });
    case "timeEnd":
      return createFestivalCreateField("timeEnd", "end time", elements.timeEnd, {
        normalizeInputValue: normalizeEditTimeInput,
        serializeValue: serializeEditTimeValue,
      });
    case "attendance":
      return createFestivalCreateField("attendance", "attendance", elements.attendance, {
        normalizeInputValue: normalizeEditIntegerInput,
      });
    case "established":
      return createFestivalCreateField(
        "established",
        "established year",
        elements.established,
        {
          normalizeInputValue: normalizeEditIntegerInput,
        },
      );
    case "latitude":
      return createFestivalCreateField("latitude", "latitude", elements.latitude);
    case "longitude":
      return createFestivalCreateField("longitude", "longitude", elements.longitude);
    case "placeId":
      return createFestivalCreateField("placeId", "apple place id", elements.placeId);
    case "website":
      return createFestivalCreateField("website", "website", elements.website);
    case "tickets":
      return createFestivalCreateField("tickets", "tickets link", elements.tickets);
    case "lostAndFound":
      return createFestivalCreateField(
        "lostAndFound",
        "lost and found link",
        elements.lostAndFound,
      );
    case "facebook":
      return createFestivalCreateField("facebook", "facebook", elements.facebook);
    case "instagram":
      return createFestivalCreateField("instagram", "instagram", elements.instagram);
    case "x":
      return createFestivalCreateField("x", "x profile", elements.x);
    case "youtube":
      return createFestivalCreateField("youtube", "youtube", elements.youtube);
    case "description":
      return createFestivalCreateField(
        "description",
        "description",
        elements.description,
        {
          normalizeInputValue: normalizeEditTextareaValue,
        },
      );
    default:
      throw new Error(`Unsupported create submission field: ${key}`);
  }
}

function createDetailEditFields(elements, options = {}) {
  return getSubmissionFieldKeys(SUBMISSION_MODES.edit).map((key) =>
    createFestivalEditFieldByKey(key, elements, options),
  );
}

function createNewFestivalFields(elements) {
  return getSubmissionFieldKeys(SUBMISSION_MODES.create).map((key) =>
    createFestivalCreateFieldByKey(key, elements),
  );
}

function setSubmissionFieldsBusy(fields, nextBusy) {
  for (const field of fields) {
    field.input?.toggleAttribute("disabled", nextBusy);
  }
}

function populateFestivalEditForm(fields, festival, options = {}) {
  const { submissionNotesInput = null } = options;
  const originalValues = Object.create(null);

  for (const field of fields) {
    const normalizedValue = field.readFestivalValue(festival);
    originalValues[field.key] = normalizedValue;
    if (!field.input) continue;

    if (field.input instanceof HTMLInputElement && field.input.type === "checkbox") {
      field.input.checked = String(normalizedValue) === "true";
    } else {
      field.input.value = normalizedValue;
      syncStateSelectDisplay(field.input);
    }
  }

  if (submissionNotesInput) {
    submissionNotesInput.value = "";
  }

  return originalValues;
}

function clearFestivalEditForm(fields, options = {}) {
  const { submissionNotesInput = null } = options;

  for (const field of fields) {
    if (!field.input) continue;
    if (field.input instanceof HTMLInputElement && field.input.type === "checkbox") {
      field.input.checked = false;
    } else {
      field.input.value = "";
      syncStateSelectDisplay(field.input);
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

  const normalizedStateCode = normalizeUsStateCode(proposedFestival.state);
  if (!normalizedStateCode) {
    return { error: "Select a valid state." };
  }
  proposedFestival.state = normalizedStateCode;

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
