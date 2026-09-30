import { updateSegmentedSelection } from "./segmented-selection.js";

export function createAccountForm({ buttons, displayNameRow, password, submit, helper }) {
  let mode = "signIn";
  return {
    get mode() {
      return mode;
    },
    setMode(nextMode) {
      mode = nextMode === "signUp" ? "signUp" : "signIn";
      if (displayNameRow) displayNameRow.hidden = mode !== "signUp";
      if (password)
        password.autocomplete = mode === "signUp" ? "new-password" : "current-password";
      if (submit) submit.textContent = mode === "signUp" ? "Create Account" : "Sign In";
      if (helper) {
        helper.hidden = true;
        helper.textContent = "";
      }
      updateSegmentedSelection(buttons, mode);
    },
  };
}
