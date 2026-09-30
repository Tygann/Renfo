# Browser and device verification

`npm run test:browser --workspace web` runs the application-flow suite in Chromium and WebKit. Fixtures cover desktop and mobile layouts, keyboard navigation, reduced motion, settings containment, nearby check-in dismissal, disclosures, selection, attachment previews, and uncertain submission retries. WebKit coverage caught and verifies the Settings opener fix: clicking a button may not focus it, so return focus must use the actual activating element.

Playwright's WebKit build is Safari-engine coverage, not a real iPhone or VoiceOver session. This Windows workspace has no connected physical iPhone or macOS Safari session. The following checks remain **unverified on a real device**; record OS/browser versions and results when a device is available.

1. In iPhone Safari, drag list/detail sheets, open Settings, focus search, show/hide the software keyboard, rotate, and revisit browser history. Check that controls remain visible and scrollable at each sheet height.
2. With VoiceOver, navigate festival buttons, search, status tabs, menus, Settings routes and Nearby Check In. Confirm names, selected/expanded state, logical reading order, containment and return focus. Confirm errors and earned-badge toasts are announced once.
3. Enable Reduce Motion and verify camera changes and sheet transitions. Test a hardware keyboard's Tab/Shift+Tab, arrows, Enter, Space and Escape where available.
4. Add Renfo to the Home Screen. After a first complete online load and service-worker installation, go offline and reopen without previously visiting account/review screens. Confirm the cached shell and festival list; reconnect and verify recovery and the stale-data indication.
5. Reopen after a deployment. Confirm module revalidation and repeat offline startup. Test with an older existing cache as well as a fresh installation.
6. Use a designated test account for sign-in, username editing, attachment preview and proposal submission. Use disposable proposals to test reviewer actions; record request counts and confirm retries do not create duplicate submissions.

Keep real-device observations separate from automated fixture results. No production account or review write was performed as part of the browser-engine checks.
