# Native form and accessibility polish

The account, festival contribution and schedule text rows share `LabeledInputRow`.
Standard text sizes keep secondary labels on the left and trailing inputs on the
right. Accessibility sizes stack the label above the input. `AnyLayout` preserves
the control's identity when the layout changes. Account email fields can wrap at
accessibility sizes; password fields remain secure. Visible field labels are
hidden from the accessibility tree because each input has its own explicit label.

Account editing uses Next between username, email and password fields, with Done
for confirmation and a keyboard dismissal button. Schedule number fields and
individual/bulk reviewer notes also have keyboard dismissal controls. These
controls do not submit changes. Account and review operations dismiss focus when
an explicit save/review action begins. Existing validation and API contracts are
unchanged.

Earned badge names and attendance years use a single column at accessibility
sizes. The badge detail's year controls have at least a 44-point height, and its
artwork fits the available width. Decorative artwork is hidden from accessibility;
badge buttons retain festival/attendance labels. Account names and role chips,
submission summaries, and status rows stack at accessibility sizes. Status rows
retain their full-width inset dividers and expose a combined label and status.
The 44-point camera overlay keeps a fixed-size symbol instead of overflowing at
large text sizes. The original festival badge fallback remains unchanged.

## Verification on 2026-10-02

- Normally signed iPhone 17 / iOS 26.5 simulator build passed without warnings.
- Account, individual-review and badge contract suites passed: 30 grouped checks.
- Read-only simulator checks exercised the largest accessibility text size for
  account inputs, badge gallery/detail, submission history and submission detail.
  Standard-size light-mode checks confirmed account labels/inputs and status-row
  divider/spacing. Account Next and Done, reviewer-notes Done, and schedule Year
  keyboard dismissal were exercised without entering credentials or saving data.
- Retained authentication, festival list/detail loading, logo and festival-map
  images, map rendering/controls, and live weather were verified. Simulator text
  size and appearance were restored to their original extra-small/dark values.

Accessibility labels were checked through the simulator accessibility tree;
spoken VoiceOver navigation was not tested. Signed-out forms use the same tested
row component, but the authenticated simulator was not signed out for visual QA.
Error, retry and account-race behavior remains covered by intercepted request
fixtures; live account writes, check-ins and approvals were not performed. Bulk
result UI and physical-device checks remain unverified in this pass.

SwiftUI layout references: Apple's [Dynamic Type environment](https://developer.apple.com/documentation/swiftui/environmentvalues/dynamictypesize)
and [accessibility size detection](https://developer.apple.com/documentation/swiftui/dynamictypesize/isaccessibilitysize).
