# Renfo native marketing capture adapter

This is **debug simulator test code only**. It never renders or publishes images.
Use the Portfolio renderer to read the versioned `capture.json` and original
Apple PNGs. Native iPhone, open/closed Duo, and iPad use corresponding devices
on iOS 27.3. The five scene IDs are `explore,list,details,sort,cards`; the Duo
union includes the same five. The current Unified navigation and Standard map
render in the real app. Frozen public festival data and real published crests
are loaded into an isolated fixture account. The only live app surface the
simulator needs is Apple Maps; Renfo does not use an account or publish a card.

## Private inputs

Supply a SHA-256-pinned ZIP of only `marketing-*.dataset/{Contents.json,data.*}`
at the ZIP root, from the privately retained approved Renfo capture recipe.
The prepared input can be refreshed *separately* from exact public venue
metadata, published logos, Texas season/opening-days and published weather.
Don't commit prepared assets, credentials, artwork, app archives, screenshots,
or test results. The adapter stages them transiently into the asset catalog
of an isolated build. The source checkout intended for public commit must
contain no staged datasets. This captures the actual native UI rather than
simulating it in Portfolio.

## Mac test and export

In an isolated app checkout, run the unit gates in this directory with
`python3 -m unittest test_capture.py`. Then export
`RENFO_CAPTURE_FIXTURE_SHA256=<digest>` and run
`python3 stage_fixture.py ../../Renfo/Resources/Assets.xcassets --file /private/input.zip`.
Create and boot the exact simulator, then from the `ios` directory:

```bash
export TEST_RUNNER_RENFO_CAPTURE_MARKETING=1
export TEST_RUNNER_RENFO_CAPTURE_PROFILE=iphone # or ipad, duo-inner, duo-outer
export TEST_RUNNER_RENFO_CAPTURE_THEME=dark
xcodebuild -project Renfo.xcodeproj -scheme Renfo -configuration Debug \
  -destination "platform=iOS Simulator,id=$SIMULATOR_UUID" -parallel-testing-enabled NO \
  -only-testing:RenfoUITests/RenfoUITests/testPrivateMarketingCapture \
  -resultBundlePath /private/renfo.xcresult test
```

For iPad and open Duo start
`python3 scripts/marketing-capture/framebuffer.py "$TEST_RUNNER_RENFO_CAPTURE_PROFILE" "$SIMULATOR_UUID"`
on the test host before the test, and stop it afterward. It captures directly
from the known native display and sends bytes via the XCTest runner container.
The same handset can be tested twice: the UI test sets and verifies hinge
angle for each lane. Keep the simulator present until running `evidence.py`
with the result bundle, fresh output directory, exact app commit, fixture hash, and
`--simulator-id`. Export native PNGs only after XCTest reports the exact scene set.

## Apple Xcode Cloud

Use the existing Renfo repository and these **manual test-only** workflows,
each limited to branch `arc/renfo-marketing-capture`, Debug, one exact simulator
and only the marketing XCTest. Keep the exact workflow names and profile/theme
variables in sync; the hook rejects a known name with mismatched selectors.

| Workflow | `RENFO_CAPTURE_PROFILE` | `RENFO_CAPTURE_THEME` |
| --- | --- | --- |
| `Marketing Matrix iPhone Light (Private)` | `iphone` | `light` |
| `Marketing Matrix iPhone Dark (Private)` | `iphone` | `dark` |
| `Marketing Matrix iPad (Private)` | `ipad` | `dark` |
| `Marketing Matrix Duo Folded (Private)` | `duo-outer` | `dark` |
| `Marketing Matrix Duo Unfolded (Private)` | `duo-inner` | `dark` |

The existing indexed Renfo scheme on this exact branch
is test-only; do not merge its override into main. No Archive, distribution, TestFlight, website
publish, or GitHub Actions artifact transfer. A branch push alone must not
trigger an Apple release. Set `RENFO_CAPTURE_MARKETING=1` plus the exact
`RENFO_CAPTURE_PROFILE` and `RENFO_CAPTURE_THEME` in the table as runtime
workflow variables. App Store Connect reserves `TEST_RUNNER_` names; use plain
workflow variables only. The authenticated pre-test hook writes an owner-only
configuration file to the nominated simulator’s XCTest runner sandbox. Apple
only stages `ci_scripts` on the separate test host, so the standalone capture
bridge lives there and has no checkout imports. The config contains only
profile, appearance, and a freshness timestamp. For local runs the existing explicit
`TEST_RUNNER_` exports remain supported. Never give the XCTest or the app the
fixture URL. Keep `RENFO_CAPTURE_FIXTURE_URL` as a secret containing the scoped
short-lived signed HTTPS URL from an **approved private source**, plus
`RENFO_CAPTURE_FIXTURE_SHA256`. The hook does not follow redirects, and never
logs URLs or fixture contents. Other workflows are unchanged.

Download the original private `.xcresult` from the verified Apple test
action. Supply its Apple action ID to `evidence.py --verified-apple-action`
only once the selected action, branch, commit, exact device, and successful
test are known. A hosted result is distinct from local evidence; do not
label a local screenshot as Apple Cloud. If the exact simulator, scoped
fixture delivery, or private artifact is unavailable, stop rather than use
an approximation. Do not use this workflow for app or site publication.

### Permanent private fixture access

Use the `marketing-fixtures` private R2 bucket for the test-only workflow.
Apple's separate, redacted `MARKETING_R2_ACCESS_KEY_ID` and
`MARKETING_R2_SECRET_ACCESS_KEY` are object-read-only and scoped to that
bucket. `RENFO_CAPTURE_FIXTURE_SHA256` pins
`approved/renfo/<sha256>.zip`. The downloader verifies the compressed bytes
and existing ZIP schema before staging. Do not set the credentials in
release workflows or forward them to the simulator runner. The historical
signed-URL input remains an explicit fallback; it is not necessary for routine
captures. Portfolio owns the writer tool and content-addressed handoff.
