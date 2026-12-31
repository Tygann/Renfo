// Deployment readiness only, independent of public service credentials.
// Apple web provider, exact callbacks, and authenticated deletion backend
// are independently verified before this candidate is deployed.
export const accountCapabilities = Object.freeze({
  appleWebSignInEnabled: true,
  accountDeletionEnabled: true,
});
