import { Fragment } from "react";
import {
  getSubmissionFormModel,
  type SubmissionField,
} from "../../features/submission-form-renderer.js";

function Field({ field }: { field: SubmissionField }) {
  const { id, name, label, kind, attributes: attrs } = field;
  const required = attrs.required !== undefined;
  if (kind === "textarea")
    return (
      <section className="panelSurface detailCard detailEditSectionCard detailEditSectionCard--textarea">
        <label className="detailEditStackedField" htmlFor={id}>
          <textarea
            id={id}
            name={name}
            aria-label={label}
            rows={attrs.rows ? Number(attrs.rows) : undefined}
            maxLength={attrs.maxlength ? Number(attrs.maxlength) : undefined}
            placeholder={attrs.placeholder}
            required={required}
          />
        </label>
      </section>
    );
  if (kind === "select")
    return (
      <label className="detailEditRow detailEditRow--state" htmlFor={id}>
        <span className="detailEditRowLabel">{label}</span>
        <span
          className="detailEditStateSelectValue"
          data-state-select-value=""
          aria-hidden="true"
        />
        <select
          id={id}
          className="detailEditStateSelect"
          data-state-code-select=""
          name={name}
          required={required}
          defaultValue=""
        >
          <option value="" />
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <label
      className={"detailEditRow" + (kind === "checkbox" ? " detailEditRow--toggle" : "")}
      htmlFor={id}
    >
      <span className="detailEditRowLabel">{label}</span>
      <input
        id={id}
        name={name}
        type={attrs.type}
        className={attrs.class}
        maxLength={attrs.maxlength ? Number(attrs.maxlength) : undefined}
        min={attrs.min}
        max={attrs.max}
        step={attrs.step}
        required={required}
      />
    </label>
  );
}
/** Uncontrolled form fields intentionally retain browser validation, focus,
 * autofill and draft edits. Existing verified submission adapters own the
 * serialisation, pending mutation and receipt lifecycle.
 */
const dateNames = new Set(["dateBegin", "dateEnd", "timeBegin", "timeEnd"]);
function InlineScheduleFields({ fields }: { fields: SubmissionField[] }) {
  return (
    <div id="detailScheduleEditor" data-react-inline-schedule="">
      <div data-schedule-restore style={{ display: "contents" }} />
      <div data-react-schedule-date-section className="detailEditSection" hidden>
        <p className="panelSectionTitle detailEditSectionTitle">Dates &amp; Hours</p>
        <section className="panelSurface detailCard sectionList" data-season-extra>
          {fields.map((field) => (
            <Field key={field.id} field={field} />
          ))}
          <div data-schedule-extra-controls style={{ display: "contents" }} />
        </section>
        <p className="sectionRowMeta">
          Usual hours apply to matching general-admission days. Different daily hours are
          preserved.
        </p>
      </div>
      <div data-schedule-content style={{ display: "contents" }} />
    </div>
  );
}
export function SubmissionFields({
  mode,
  placement = "",
}: {
  mode: "create" | "edit";
  placement?: "" | "basic" | "advanced";
}) {
  return (
    <>
      {getSubmissionFormModel(mode, placement).map((section) => {
        const inlineDates =
          mode === "edit" && section.id === "details"
            ? section.fields.filter((field) => dateNames.has(field.name))
            : [];
        const fields = section.fields
          .filter((field) => !inlineDates.includes(field))
          .map((field) => <Field key={field.id} field={field} />);
        return (
          <Fragment key={section.id}>
            {inlineDates.length > 0 && <InlineScheduleFields fields={inlineDates} />}
            <div className="detailEditSection">
              <p className="panelSectionTitle detailEditSectionTitle">{section.title}</p>
              {section.kind === "content" ? (
                fields
              ) : (
                <section className="panelSurface detailCard detailEditSectionCard">
                  {fields}
                </section>
              )}
            </div>
          </Fragment>
        );
      })}
    </>
  );
}
