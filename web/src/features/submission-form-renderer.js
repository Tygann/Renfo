// @ts-check

import { escapeHtml } from "./editing.js";
import { SUBMISSION_MODES, getSubmissionSections } from "./festival-submission-schema.js";
import { formatUsStateOptionLabel, US_STATE_OPTIONS } from "../lib/us-states.js";

const FIELD_PREFIX_BY_MODE = Object.freeze({
  [SUBMISSION_MODES.create]: "newFestival",
  [SUBMISSION_MODES.edit]: "detailEdit",
});

const FORM_FIELD_DEFINITIONS = Object.freeze({
  name: {
    label: "Name",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "200",
    },
    requiredModes: [SUBMISSION_MODES.create],
  },
  phone: {
    label: "Phone",
    kind: "input",
    attributesByMode: {
      [SUBMISSION_MODES.create]: {
        type: "tel",
        maxlength: "40",
      },
      [SUBMISSION_MODES.edit]: {
        type: "text",
        maxlength: "40",
      },
    },
  },
  email: {
    label: "Email",
    kind: "input",
    attributes: {
      type: "email",
      maxlength: "320",
    },
  },
  website: {
    label: "Website",
    kind: "input",
    attributesByMode: {
      [SUBMISSION_MODES.create]: {
        type: "url",
        maxlength: "500",
      },
      [SUBMISSION_MODES.edit]: {
        type: "text",
        maxlength: "500",
      },
    },
  },
  dateBegin: {
    label: "Start Date",
    kind: "input",
    attributes: {
      type: "date",
    },
  },
  dateEnd: {
    label: "End Date",
    kind: "input",
    attributes: {
      type: "date",
    },
  },
  timeBegin: {
    label: "Start Time",
    kind: "input",
    attributes: {
      type: "time",
    },
  },
  timeEnd: {
    label: "End Time",
    kind: "input",
    attributes: {
      type: "time",
    },
  },
  attendance: {
    label: "Attendance",
    kind: "input",
    attributes: {
      type: "number",
      min: "0",
      step: "1",
    },
  },
  established: {
    label: "Established",
    kind: "input",
    attributes: {
      type: "number",
      min: "1000",
      max: "2500",
      step: "1",
    },
  },
  discontinued: {
    label: "Discontinued",
    kind: "checkbox",
    attributes: {
      type: "checkbox",
      class: "detailEditToggleInput",
    },
  },
  address: {
    label: "Street",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "220",
    },
    requiredModes: [SUBMISSION_MODES.create],
  },
  city: {
    label: "City",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "120",
    },
    requiredModes: [SUBMISSION_MODES.create],
  },
  state: {
    label: "State",
    kind: "select",
    requiredModes: [SUBMISSION_MODES.create],
  },
  zip: {
    label: "ZIP",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "12",
    },
    requiredModes: [SUBMISSION_MODES.create],
  },
  latitude: {
    label: "Latitude",
    kind: "input",
    attributes: {
      type: "number",
      step: "0.0000001",
      min: "-90",
      max: "90",
    },
  },
  longitude: {
    label: "Longitude",
    kind: "input",
    attributes: {
      type: "number",
      step: "0.0000001",
      min: "-180",
      max: "180",
    },
  },
  placeId: {
    label: "Apple Place ID",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "255",
    },
  },
  tickets: {
    label: "Tickets",
    kind: "input",
    attributesByMode: {
      [SUBMISSION_MODES.create]: {
        type: "url",
        maxlength: "500",
      },
      [SUBMISSION_MODES.edit]: {
        type: "text",
        maxlength: "500",
      },
    },
  },
  lostAndFound: {
    label: "Lost & Found",
    kind: "input",
    attributesByMode: {
      [SUBMISSION_MODES.create]: {
        type: "url",
        maxlength: "500",
      },
      [SUBMISSION_MODES.edit]: {
        type: "text",
        maxlength: "500",
      },
    },
  },
  facebook: {
    label: "Facebook",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "255",
    },
  },
  instagram: {
    label: "Instagram",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "255",
    },
  },
  x: {
    label: "X",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "255",
    },
  },
  youtube: {
    label: "YouTube",
    kind: "input",
    attributes: {
      type: "text",
      maxlength: "255",
    },
  },
  description: {
    label: "Description",
    kind: "textarea",
    attributesByMode: {
      [SUBMISSION_MODES.create]: {
        rows: "4",
        maxlength: "2000",
        placeholder: "Add a festival description",
      },
      [SUBMISSION_MODES.edit]: {
        rows: "6",
        maxlength: "2000",
        placeholder: "Add updated festival details",
      },
    },
  },
});

function toFieldIdFragment(fieldKey) {
  return fieldKey.charAt(0).toUpperCase() + fieldKey.slice(1);
}

function getFieldId(mode, fieldKey) {
  const prefix = FIELD_PREFIX_BY_MODE[mode];
  if (!prefix) {
    throw new Error(`Unsupported form render mode: ${mode}`);
  }
  return `${prefix}${toFieldIdFragment(fieldKey)}`;
}

function getFieldDefinition(fieldKey) {
  const definition = FORM_FIELD_DEFINITIONS[fieldKey];
  if (!definition) {
    throw new Error(`Missing form field definition for: ${fieldKey}`);
  }
  return definition;
}

function getFieldAttributes(mode, fieldKey, definition) {
  const attributes = {
    ...(definition.attributes || {}),
    ...((definition.attributesByMode && definition.attributesByMode[mode]) || {}),
  };

  if (definition.requiredModes?.includes(mode)) {
    attributes.required = "";
  }

  return attributes;
}

function formatAttributes(attributes) {
  return Object.entries(attributes)
    .map(([name, value]) => {
      if (value === false || value == null) return "";
      if (value === "") return ` ${name}`;
      return ` ${name}="${escapeHtml(String(value))}"`;
    })
    .join("");
}

function buildFieldMarkup(mode, fieldKey) {
  const definition = getFieldDefinition(fieldKey);
  const fieldId = getFieldId(mode, fieldKey);
  const attributes = getFieldAttributes(mode, fieldKey, definition);
  const label = escapeHtml(definition.label ?? "");

  if (definition.kind === "checkbox") {
    return `
      <label class="detailEditRow detailEditRow--toggle" for="${escapeHtml(fieldId)}">
        <span class="detailEditRowLabel">${label}</span>
        <input
          id="${escapeHtml(fieldId)}"
          name="${escapeHtml(fieldKey)}"${formatAttributes(attributes)}
        />
      </label>
    `;
  }

  if (definition.kind === "textarea") {
    return `
      <section
        class="panelSurface detailCard detailEditSectionCard detailEditSectionCard--textarea"
      >
        <label class="detailEditStackedField" for="${escapeHtml(fieldId)}">
          <textarea
            id="${escapeHtml(fieldId)}"
            name="${escapeHtml(fieldKey)}" aria-label="${label}"${formatAttributes(attributes)}
          ></textarea>
        </label>
      </section>
    `;
  }

  if (definition.kind === "select") {
    const optionsMarkup = [
      '<option value=""></option>',
      ...US_STATE_OPTIONS.map(
        (option) =>
          `<option value="${escapeHtml(option.code)}">${escapeHtml(formatUsStateOptionLabel(option.code))}</option>`,
      ),
    ].join("");

    return `
      <label class="detailEditRow detailEditRow--state" for="${escapeHtml(fieldId)}">
        <span class="detailEditRowLabel">${label}</span>
        <span class="detailEditStateSelectValue" data-state-select-value aria-hidden="true"></span>
        <select
          id="${escapeHtml(fieldId)}"
          class="detailEditStateSelect"
          data-state-code-select
          name="${escapeHtml(fieldKey)}"${formatAttributes(attributes)}
        >${optionsMarkup}</select>
      </label>
    `;
  }

  return `
    <label class="detailEditRow" for="${escapeHtml(fieldId)}">
      <span class="detailEditRowLabel">${label}</span>
      <input
        id="${escapeHtml(fieldId)}"
        name="${escapeHtml(fieldKey)}"${formatAttributes(attributes)}
      />
    </label>
  `;
}

function buildSectionMarkup(mode, section) {
  const fieldsMarkup = section.fields
    .map((fieldKey) => buildFieldMarkup(mode, fieldKey))
    .join("");

  if (section.kind === "content") {
    return `
      <div class="detailEditSection">
        <p class="panelSectionTitle detailEditSectionTitle">${escapeHtml(section.title)}</p>
        ${fieldsMarkup}
      </div>
    `;
  }

  return `
    <div class="detailEditSection">
      <p class="panelSectionTitle detailEditSectionTitle">${escapeHtml(section.title)}</p>
      <section class="panelSurface detailCard detailEditSectionCard">
        ${fieldsMarkup}
      </section>
    </div>
  `;
}

function buildSubmissionFieldSectionsMarkup(mode, options = {}) {
  const sections = getSubmissionSections(mode, {
    createPlacement:
      mode === SUBMISSION_MODES.create ? (options.createPlacement ?? "") : "",
  });

  return sections.map((section) => buildSectionMarkup(mode, section)).join("");
}

function renderSubmissionFieldSections({ container, mode, createPlacement = "" }) {
  if (!container) return;
  container.innerHTML = buildSubmissionFieldSectionsMarkup(mode, { createPlacement });
}

// The React form and legacy fixture renderer share the exact field definitions.
function getSubmissionFormModel(mode, createPlacement = "") {
  return getSubmissionSections(mode, {
    createPlacement: mode === SUBMISSION_MODES.create ? createPlacement : "",
  }).map((section) => ({
    id: section.id,
    title: section.title,
    kind: section.kind,
    fields: section.fields.map((fieldKey) => {
      const definition = getFieldDefinition(fieldKey);
      return {
        id: getFieldId(mode, fieldKey),
        name: fieldKey,
        label: definition.label,
        kind: definition.kind,
        attributes: getFieldAttributes(mode, fieldKey, definition),
        options:
          definition.kind === "select"
            ? US_STATE_OPTIONS.map((option) => ({
                value: option.code,
                label: formatUsStateOptionLabel(option.code),
              }))
            : undefined,
      };
    }),
  }));
}
export {
  buildSubmissionFieldSectionsMarkup,
  renderSubmissionFieldSections,
  getSubmissionFormModel,
};
