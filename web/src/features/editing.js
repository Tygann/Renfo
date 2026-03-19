function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] ?? char,
  );
}

function normalizeEditTextInput(value) {
  return String(value ?? "").trim();
}

function normalizeEditTextareaValue(value) {
  return String(value ?? "").trim();
}

function normalizeEditIntegerInput(value) {
  const normalized = String(value ?? "").trim();
  return /^\d+$/.test(normalized) ? normalized : "";
}

function normalizeEditDateInput(value) {
  const normalized = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : "";
}

function normalizeEditTimeInput(value) {
  const match = String(value ?? "")
    .trim()
    .match(/^(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : "";
}

function serializeEditTimeValue(value) {
  const normalized = normalizeEditTimeInput(value);
  return normalized ? `${normalized}:00` : "";
}

function normalizeEditStateInput(value) {
  return normalizeUsStateCode(value);
}

export {
  escapeHtml,
  normalizeEditDateInput,
  normalizeEditIntegerInput,
  normalizeEditStateInput,
  normalizeEditTextareaValue,
  normalizeEditTextInput,
  normalizeEditTimeInput,
  serializeEditTimeValue,
};
import { normalizeUsStateCode } from "../lib/us-states.js";
