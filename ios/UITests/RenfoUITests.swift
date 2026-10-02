import XCTest

@MainActor
final class RenfoUITests: XCTestCase {
    private var app: XCUIApplication!
    private let festival = "Fixture Renaissance Festival with a Long Name"

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
    }
    override func tearDown() {
        if let app, app.state == .runningForeground {
            if testRun?.hasSucceeded == false, app.staticTexts["ui.fixture-transport"].exists {
                let tree = XCTAttachment(string: app.debugDescription)
                tree.name = "Fixture accessibility tree"
                tree.lifetime = .keepAlways
                add(tree)
            }
            XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String, "0", "An unhandled request was blocked by the fixture transport")
            app.terminate()
        }
        super.tearDown()
    }
    private func launch(_ scenario: String, largeText: Bool = false, light: Bool = false) {
        app = XCUIApplication()
        app.launchArguments = ["--renfo-ui-tests", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if largeText { app.launchArguments.append("--renfo-ui-large-text") }
        if light { app.launchArguments.append("--renfo-ui-light") }
        app.launchEnvironment["RENFO_UI_TEST_SCENARIO"] = scenario
        app.launchEnvironment["RENFO_UI_TEST_RUN_ID"] = UUID().uuidString
        app.launch()
        XCTAssertTrue(app.staticTexts["ui.fixture-transport"].waitForExistence(timeout: 10), "The isolated test entry point did not launch")
    }
    private func openAccount(signedIn: Bool = true) {
        let button = app.buttons["settings.account"]
        XCTAssertTrue(button.waitForExistence(timeout: 10))
        if signedIn {
            let loaded = NSPredicate(format: "label CONTAINS 'Fixture User'")
            expectation(for: loaded, evaluatedWith: button)
            waitForExpectations(timeout: 10)
        }
        button.tap()
    }
    private func scrollTo(_ element: XCUIElement, requiresFullVisibility: Bool = true) {
        func fullyVisible() -> Bool {
            guard element.exists, element.isHittable else { return false }
            if !requiresFullVisibility { return true }
            let top = app.navigationBars.firstMatch.frame.maxY
            let editorMarker = app.staticTexts["ui.editor-transport"]
            let rootMarker = app.staticTexts["ui.fixture-transport"]
            let bottom = editorMarker.exists ? editorMarker.frame.minY : rootMarker.exists ? rootMarker.frame.minY : app.frame.maxY - 34
            return element.frame.minY >= top && element.frame.maxY <= bottom
        }
        for _ in 0..<10 {
            if fullyVisible() { return }
            if element.exists && element.frame.minY < app.navigationBars.firstMatch.frame.maxY {
                app.swipeDown()
            } else { app.swipeUp() }
        }
        XCTAssertTrue(fullyVisible(), "Could not bring \(element.identifier) fully into view")
    }
    private func signIn() {
        let submit = app.buttons["account.sign-in"]
        XCTAssertFalse(submit.isEnabled)
        let email = app.textFields["account.sign-in-email"]
        email.tap()
        email.typeText("fixture@example.invalid\n")
        // Return must move focus to Password; success below verifies that the
        // password reached the secure input instead of being appended to Email.
        app.typeText("fixture-password")
        app.buttons["Done"].tap()
        XCTAssertEqual(email.value as? String, "fixture@example.invalid")
        XCTAssertTrue(submit.isEnabled)
        submit.tap()
    }

    func testEmailSignInAndSignOut() {
        launch("guest")
        openAccount(signedIn: false)
        signIn()
        XCTAssertTrue(app.buttons["Edit"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Fixture User"].exists)
        let signOut = app.buttons["Sign Out"]
        scrollTo(signOut)
        signOut.tap()
        XCTAssertTrue(app.buttons["account.sign-in"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["account.sign-in"].isEnabled)
        XCTAssertEqual(app.secureTextFields["account.sign-in-password"].value as? String, "Required")
    }

    func testProfileFailureKeepsSessionAndRetryLoadsAccount() {
        launch("profile-retry")
        openAccount(signedIn: false)
        signIn()
        XCTAssertTrue(app.alerts["Account Error"].waitForExistence(timeout: 10))
        app.alerts.buttons["OK"].tap()
        XCTAssertTrue(app.staticTexts["Your account profile is unavailable."].exists)
        XCTAssertFalse(app.buttons["Edit"].isEnabled)
        XCTAssertTrue(app.buttons["Sign Out"].exists)
        app.buttons["Retry"].tap()
        XCTAssertTrue(app.staticTexts["Fixture User"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Edit"].isEnabled)
        XCTAssertFalse(app.staticTexts["Your account profile is unavailable."].exists)
    }

    func testAccountNextDoneAndCancelPreserveSavedProfile() {
        launch("member", light: true)
        openAccount()
        app.buttons["Edit"].tap()
        let username = app.textFields["Username"]
        XCTAssertFalse(app.buttons["Done"].exists)
        username.tap()
        app.typeText("\nkeyboard-probe")
        XCTAssertTrue((app.textFields["Email"].value as? String)?.contains("keyboard-probe") == true)
        XCTAssertGreaterThanOrEqual(app.buttons["Done"].frame.height, 44)
        let accountKeyboard = XCTAttachment(screenshot: app.screenshot())
        accountKeyboard.name = "Account keyboard dismissal bar"
        accountKeyboard.lifetime = .keepAlways
        add(accountKeyboard)
        app.buttons["Done"].tap()
        XCTAssertFalse(app.keyboards.firstMatch.exists)
        XCTAssertFalse(app.buttons["Done"].exists)
        app.buttons["Cancel"].tap()
        XCTAssertTrue(app.staticTexts["fixture@example.invalid"].exists)
        XCTAssertFalse(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'keyboard-probe'")).firstMatch.exists)
    }

    func testSubmissionLoadingNavigationAndMemberAccess() {
        launch("slow-history")
        let account = app.buttons["settings.account"]
        expectation(for: NSPredicate(format: "label CONTAINS 'Fixture User'"), evaluatedWith: account)
        waitForExpectations(timeout: 10)
        XCTAssertFalse(app.buttons["settings.review-submissions"].exists)
        app.buttons["settings.my-submissions"].tap()
        XCTAssertTrue(app.staticTexts["Loading submissions…"].waitForExistence(timeout: 3))
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        XCTAssertTrue(app.navigationBars["Submission"].exists)
        XCTAssertTrue(app.staticTexts["Fixture proposal notes"].exists)
        XCTAssertFalse(app.buttons["Approve & Publish"].exists)
    }

    func testReviewerQueueComparisonAndNotesDismissal() {
        launch("reviewer")
        let queue = app.buttons["settings.review-submissions"]
        XCTAssertTrue(queue.waitForExistence(timeout: 10))
        queue.tap()
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        row.tap()
        XCTAssertTrue(app.navigationBars["Review Submission"].exists)
        let comparison = app.buttons["Website"]
        XCTAssertTrue(comparison.waitForExistence(timeout: 10))
        comparison.tap()
        XCTAssertTrue(app.staticTexts["Published"].exists)
        XCTAssertTrue(app.staticTexts["Proposed"].exists)
        let notes = app.textViews["Reviewer notes"].exists ? app.textViews["Reviewer notes"] : app.textFields["Reviewer notes"]
        scrollTo(notes)
        XCTAssertFalse(app.buttons["Done"].exists)
        notes.tap()
        app.typeText("Fixture reviewer draft")
        XCTAssertGreaterThanOrEqual(app.buttons["Done"].frame.height, 44)
        let reviewerKeyboard = XCTAttachment(screenshot: app.screenshot())
        reviewerKeyboard.name = "Reviewer keyboard dismissal bar"
        reviewerKeyboard.lifetime = .keepAlways
        add(reviewerKeyboard)
        app.buttons["Done"].tap()
        XCTAssertFalse(app.keyboards.firstMatch.exists)
        XCTAssertFalse(app.buttons["Done"].exists)
        XCTAssertTrue(app.buttons["Approve & Publish"].exists)
        // Never tap review actions. Unexpected POSTs fail the transport assertion.
    }

    func testLargeTextAccountRowsAndBadgeNavigation() {
        launch("member", largeText: true)
        openAccount()
        app.buttons["Edit"].tap()
        let email = app.textFields["Email"].exists ? app.textFields["Email"] : app.textViews["Email"]
        scrollTo(email)
        XCTAssertGreaterThan(email.frame.width, app.frame.width * 0.7, "Large text input should use the full row width")
        XCTAssertEqual(email.value as? String, "fixture@example.invalid")
        app.buttons["Cancel"].tap()
        let badge = app.buttons["\(festival), attended 2026, 2025"]
        scrollTo(badge)
        XCTAssertGreaterThan(badge.frame.width, app.frame.width * 0.7, "Badge names should have a single full-width column")
        badge.tap()
        XCTAssertTrue(app.navigationBars["Festival Badge"].waitForExistence(timeout: 5))
        let year = app.buttons["View 2025 check-in date"]
        scrollTo(year)
        XCTAssertGreaterThanOrEqual(year.frame.height, 44)
        year.tap()
        let date = app.staticTexts["Checked in Oct 10, 2025"]
        // This read-only label may wrap below the viewport at accessibility5;
        // tappable controls still require their entire frame above the footer.
        scrollTo(date, requiresFullVisibility: false)
        XCTAssertTrue(date.exists)
    }

    private func openFestivalEditor() {
        XCTAssertTrue(app.staticTexts["ui.fixture-ready"].waitForExistence(timeout: 10))
        app.buttons["ui.edit-festival"].tap()
        XCTAssertTrue(app.navigationBars["Edit Festival"].waitForExistence(timeout: 10))
    }
    private func input(_ id: String) -> XCUIElement {
        app.textFields[id].exists ? app.textFields[id] : app.textViews[id]
    }
    private func enter(_ id: String, _ text: String, dismiss: String = "Done") {
        let field = input(id)
        scrollTo(field)
        field.tap(); field.typeText(text)
        XCTAssertTrue(app.buttons[dismiss].waitForExistence(timeout: 5))
        app.buttons[dismiss].tap()
        XCTAssertFalse(app.keyboards.firstMatch.exists)
    }
    private func closeChangedEditor() {
        app.navigationBars["Edit Festival"].buttons["Cancel"].tap()
        XCTAssertTrue(app.buttons["Discard Changes"].waitForExistence(timeout: 5))
        app.buttons["Discard Changes"].tap()
        XCTAssertTrue(app.buttons["ui.edit-festival"].waitForExistence(timeout: 5))
    }
    private func finishEdit() {
        XCTAssertTrue(app.alerts["Edit Submitted"].waitForExistence(timeout: 10))
        app.alerts["Edit Submitted"].buttons["OK"].tap()
        XCTAssertTrue(app.buttons["ui.edit-festival"].waitForExistence(timeout: 5))
        expectation(for: NSPredicate(format: "value == '0'"), evaluatedWith: app.staticTexts["ui.journal-state"])
        waitForExpectations(timeout: 5)
    }
    private func relaunchContribution() {
        // Reuse the test run ID: a new app process must read the isolated disk
        // journal, while production Keychain and contribution folders stay untouched.
        app.terminate(); app.launch()
        XCTAssertTrue(app.staticTexts["ui.fixture-transport"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["ui.fixture-ready"].waitForExistence(timeout: 10))
    }

    func testFestivalEditCancelKeepsDraftThenDiscardsWithoutSubmitting() {
        launch("contribution-cancel")
        openFestivalEditor()
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        enter("Website", "https://organizer.example.invalid", dismiss: "Dismiss")
        XCTAssertTrue(app.buttons["Submit"].isEnabled)
        app.navigationBars["Edit Festival"].buttons["Cancel"].tap()
        XCTAssertTrue(app.buttons["Discard Changes"].waitForExistence(timeout: 5))
        if app.buttons["Keep Editing"].exists { app.buttons["Keep Editing"].tap() }
        else { app.otherElements["PopoverDismissRegion"].tap() } // Native popovers omit the cancel action.
        XCTAssertEqual(input("Website").value as? String, "https://organizer.example.invalid")
        closeChangedEditor()
        XCTAssertEqual(app.staticTexts["ui.contribution-requests"].value as? String, "0:0:0:0")
        openFestivalEditor()
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        XCTAssertEqual(input("Website").value as? String, "")
        app.navigationBars["Edit Festival"].buttons["Cancel"].tap()
        XCTAssertTrue(app.buttons["ui.edit-festival"].waitForExistence(timeout: 5))
        XCTAssertEqual(app.staticTexts["ui.journal-state"].value as? String, "0")
    }

    func testScheduleProposalRequiresEvidenceAndPreservesDatesAndUnknownHours() {
        launch("contribution-schedule")
        openFestivalEditor()
        let schedule = app.buttons["festival.edit-schedule"]
        scrollTo(schedule); schedule.tap()
        XCTAssertTrue(app.navigationBars["Schedule"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.textFields["schedule.input.Name"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["Use Changes"].isEnabled)
        enter("schedule.input.Name", "Fixture 2027 Season")
        enter("schedule.input.Year", "2027")
        enter("schedule.input.Timezone", "America/Chicago")
        let add = app.buttons["Add Opening"]
        scrollTo(add); add.tap()
        let opening = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'schedule.opening.'")).firstMatch
        scrollTo(opening); opening.tap()
        XCTAssertTrue(app.navigationBars["Opening"].waitForExistence(timeout: 5))
        app.buttons["Set Opening date"].tap()
        app.buttons["Set Closing date"].tap()
        app.buttons["Set Opens"].tap()
        app.buttons["Set Closes"].tap()
        app.buttons["Clear Closes"].tap()
        XCTAssertTrue(app.buttons["Set Closes"].exists)
        XCTAssertTrue(app.buttons["Clear Opens"].exists)
        app.navigationBars["Opening"].buttons["Schedule"].tap()
        XCTAssertFalse(app.buttons["Use Changes"].isEnabled)
        enter("schedule.input.Source URL", "https://organizer.example.invalid/dates")
        XCTAssertFalse(app.buttons["Use Changes"].isEnabled)
        enter("schedule.evidence-excerpt", "Fixture announcement.")
        XCTAssertTrue(app.buttons["Use Changes"].isEnabled)
        app.buttons["Use Changes"].tap()
        XCTAssertTrue(app.navigationBars["Edit Festival"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["festival.edit-schedule"].label.contains("Changes ready"))
        app.buttons["Submit"].tap()
        finishEdit()
        // The intercepted transport decoded and checked the final API payload,
        // including date/time strings, null unknown closing time, and version.
        XCTAssertEqual(app.staticTexts["ui.contribution-requests"].value as? String, "1:0:0:1")
    }

    func testInterruptedEditRelaunchRetriesTheOriginalReceipt() {
        launch("contribution-edit-retry")
        openFestivalEditor()
        enter("Website", "https://organizer.example.invalid", dismiss: "Dismiss")
        app.buttons["Submit"].tap()
        XCTAssertTrue(app.buttons["Retry Original Submission"].waitForExistence(timeout: 10))
        XCTAssertFalse(input("Website").isEnabled)
        closeChangedEditor()
        let key = app.staticTexts["ui.contribution-key"].value as? String
        XCTAssertNotNil(key.flatMap(UUID.init(uuidString:)))
        XCTAssertEqual(app.staticTexts["ui.journal-state"].value as? String, "1")
        XCTAssertEqual(app.staticTexts["ui.contribution-requests"].value as? String, "1:0:0:0")
        relaunchContribution()
        XCTAssertEqual(app.staticTexts["ui.contribution-key"].value as? String, key)
        openFestivalEditor()
        XCTAssertTrue(app.buttons["Retry Original Submission"].waitForExistence(timeout: 10))
        app.buttons["Retry Original Submission"].tap()
        finishEdit()
        XCTAssertEqual(app.staticTexts["ui.contribution-key"].value as? String, key)
        XCTAssertEqual(app.staticTexts["ui.contribution-requests"].value as? String, "1:0:0:0")
    }

    func testUploadRecoveryAfterRelaunchSendsOnlyTheRemainingFile() {
        launch("contribution-upload-retry")
        XCTAssertTrue(app.staticTexts["ui.fixture-ready"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts["ui.contribution-requests"].value as? String, "1:1:1:0")
        let key = app.staticTexts["ui.contribution-key"].value as? String
        openFestivalEditor()
        XCTAssertTrue(app.buttons["Retry Remaining Uploads"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Your proposal was submitted. 1 file(s) still need to be attached."].exists)
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        closeChangedEditor()
        relaunchContribution()
        XCTAssertEqual(app.staticTexts["ui.contribution-key"].value as? String, key)
        openFestivalEditor()
        XCTAssertTrue(app.buttons["Retry Remaining Uploads"].waitForExistence(timeout: 10))
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = "Upload recovery after relaunch"; image.lifetime = .keepAlways; add(image)
        app.buttons["Retry Remaining Uploads"].tap()
        finishEdit()
        // A new process sent one map, no new proposal, and no already-saved logo.
        XCTAssertEqual(app.staticTexts["ui.contribution-requests"].value as? String, "0:0:1:0")
    }

}
