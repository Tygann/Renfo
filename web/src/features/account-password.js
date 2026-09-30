// Security fields share the Account edit form; Supabase owns credential changes.
export function createAccountSecurityFields({
  password,
  confirmation,
  email,
  getEmail,
  updatePassword,
  updateEmail,
}) {
  let ownerId = null;
  function reset() {
    password.value = "";
    confirmation.value = "";
  }
  return {
    reset,
    populate() {
      reset();
      email.value = getEmail();
    },
    syncUser(userId) {
      if (ownerId !== userId) {
        reset();
        email.value = "";
      }
      ownerId = userId;
    },
    validate() {
      if (password.value !== confirmation.value) {
        confirmation.focus();
        throw new Error("Passwords do not match.");
      }
    },
    async save(userId) {
      let passwordChanged = false;
      if (password.value) {
        await updatePassword(password.value, userId);
        reset();
        passwordChanged = true;
      }
      const nextEmail = email.value.trim().toLowerCase();
      const emailChangeRequested = nextEmail !== getEmail().trim().toLowerCase();
      try {
        if (emailChangeRequested) await updateEmail(nextEmail, userId);
      } catch (error) {
        if (passwordChanged)
          throw new Error(`Password saved. Email change failed: ${error.message}`, {
            cause: error,
          });
        throw error;
      }
      return { passwordChanged, emailChangeRequested };
    },
  };
}
