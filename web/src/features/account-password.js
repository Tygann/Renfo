export function createAccountPasswordForm({
  details,
  form,
  password,
  confirmation,
  status,
  getUserId,
  updatePassword,
  isBusy,
  setBusy,
}) {
  let ownerId = null;
  function showStatus(message = "", error = false) {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle("is-error", error);
    status.classList.toggle("is-success", Boolean(message) && !error);
  }
  function reset() {
    form.reset();
    details.open = false;
    showStatus();
  }
  details.addEventListener("toggle", () => {
    if (!details.open) {
      form.reset();
      showStatus();
    }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const userId = getUserId();
    if (isBusy() || !userId || !form.reportValidity()) return;
    if (password.value !== confirmation.value) {
      showStatus("Passwords do not match.", true);
      confirmation.focus();
      return;
    }
    showStatus();
    setBusy(true);
    try {
      await updatePassword(password.value, userId);
      if (getUserId() !== userId) return;
      form.reset();
      showStatus(
        "Password saved. You can now sign in with your account email and password.",
      );
    } catch (error) {
      if (getUserId() === userId) {
        showStatus(
          String(error?.message ?? "Could not save your password. Try again."),
          true,
        );
      }
    } finally {
      setBusy(false);
    }
  });
  return {
    reset,
    syncUser(userId) {
      if (ownerId !== userId) reset();
      ownerId = userId;
    },
  };
}
