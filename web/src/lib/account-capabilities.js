// Deployment readiness only, independent of public service credentials.
// Apple web provider and exact callbacks are verified. Account deletion
// remains disabled until the authenticated backend is verified live.
export const accountCapabilities = Object.freeze({
  appleWebSignInEnabled: true,
  accountDeletionEnabled: false,
});
