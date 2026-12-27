export interface SubmissionField {
  id: string;
  name: string;
  label: string;
  kind: "input" | "checkbox" | "select" | "textarea";
  attributes: {
    type?: string;
    maxlength?: string;
    required?: string;
    min?: string;
    max?: string;
    step?: string;
    class?: string;
    rows?: string;
    placeholder?: string;
  };
  options?: { value: string; label: string }[];
}
export interface SubmissionSection {
  id: string;
  title: string;
  kind: "fields" | "content";
  fields: SubmissionField[];
}
export function getSubmissionFormModel(
  mode: "edit" | "create",
  createPlacement?: "" | "basic" | "advanced",
): SubmissionSection[];
