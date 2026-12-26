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
        XCUIDevice.shared.orientation = .portrait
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
            let top = app.navigationBars.allElementsBoundByIndex.last?.frame.maxY ?? 0
            let editorMarker = app.staticTexts["ui.editor-transport"]
            let rootMarker = app.staticTexts["ui.fixture-transport"]
            let bottom = editorMarker.exists && editorMarker.isHittable ? editorMarker.frame.minY : rootMarker.exists && rootMarker.isHittable ? rootMarker.frame.minY : app.frame.maxY - 34
            return element.frame.minY >= top && element.frame.maxY <= bottom
        }
        for _ in 0..<10 {
            if fullyVisible() { return }
            if element.exists {
                // Short drags keep tall accessibility rows from oscillating
                // between the navigation bar and the fixture footer.
                let belowTop = element.frame.minY >= (app.navigationBars.allElementsBoundByIndex.last?.frame.maxY ?? 0)
                let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: belowTop ? 0.70 : 0.45))
                let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: belowTop ? 0.45 : 0.70))
                start.press(forDuration: 0.01, thenDragTo: end)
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

    private var festivalDetailBackButton: XCUIElement {
        // The map sheet has no visible title, so its native back button can
        // use the generic Back label instead of the previous screen title.
        app.navigationBars.buttons.matching(
            NSPredicate(format: "label IN %@ OR identifier IN %@", ["Back", "Festivals"], ["Back", "Festivals"])
        ).firstMatch
    }

    func testFloatingFestivalSheetResizesAndKeepsSelectionAfterRotation() {
        defer { XCUIDevice.shared.orientation = .portrait }
        launch("adaptive-browser")
        XCUIDevice.shared.orientation = .landscapeLeft
        let grabber = app.buttons["Sheet Grabber"]
        XCTAssertTrue(grabber.waitForExistence(timeout: 10))
        XCTAssertLessThan(grabber.frame.midX, app.frame.midX)
        let browserBar = app.navigationBars.firstMatch
        XCTAssertTrue(browserBar.waitForExistence(timeout: 10))
        XCTAssertGreaterThanOrEqual(browserBar.frame.width, 320, "The floating list must retain a readable width")
        let mediumScreenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        mediumScreenshot.name = "Festival list at medium height"
        mediumScreenshot.lifetime = .keepAlways
        add(mediumScreenshot)
        let initialY = grabber.frame.midY
        let top = app.coordinate(withNormalizedOffset: CGVector(dx: grabber.frame.midX / app.frame.width, dy: 0.05))
        grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: top)
        expectation(for: NSPredicate { _, _ in grabber.frame.midY < initialY - 30 }, evaluatedWith: grabber)
        waitForExpectations(timeout: 5)
        let expandedY = grabber.frame.midY
        let bottom = app.coordinate(withNormalizedOffset: CGVector(dx: grabber.frame.midX / app.frame.width, dy: 0.9))
        grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: bottom)
        expectation(for: NSPredicate { _, _ in grabber.frame.midY > expandedY + 70 }, evaluatedWith: grabber)
        waitForExpectations(timeout: 5)
        grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: top)
        // A drag can settle on the intermediate detent on iOS 27. Wait for
        // expansion and finish the gesture before querying offscreen rows.
        if grabber.frame.midY > expandedY + 10 {
            grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: top)
        }
        expectation(for: NSPredicate { _, _ in grabber.frame.midY <= expandedY + 10 }, evaluatedWith: grabber)
        waitForExpectations(timeout: 5)
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertGreaterThanOrEqual(browserBar.frame.width, 320)
        let listScreenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        listScreenshot.name = "Festival list at expanded height"
        listScreenshot.lifetime = .keepAlways
        add(listScreenshot)
        row.tap()
        XCTAssertTrue(festivalDetailBackButton.waitForExistence(timeout: 10))
        // Expanded details should not pass touches through to the map.
        let layers = app.buttons["festival-map.style"]
        layers.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertEqual(layers.value as? String, "Standard")
        // Smaller detents still allow exploring the map alongside details.
        grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: bottom)
        expectation(for: NSPredicate { _, _ in grabber.frame.midY > expandedY + 70 }, evaluatedWith: grabber)
        waitForExpectations(timeout: 5)
        layers.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        expectation(for: NSPredicate(format: "value == %@", "Satellite"), evaluatedWith: layers)
        waitForExpectations(timeout: 5)
        layers.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: top)
        let screenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        screenshot.name = "Floating festival sheet over the map"
        screenshot.lifetime = .keepAlways
        add(screenshot)
        XCUIDevice.shared.orientation = .portrait
        XCTAssertTrue(festivalDetailBackButton.waitForExistence(timeout: 10))
    }

    func testFestivalCatalogFailureOffersRetryAndSearchHasAnEmptyState() {
        launch("festival-catalog-retry")
        XCTAssertTrue(app.staticTexts["Unable to Load Festivals"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Let's add it!"].exists, "Do not imply that a missing listing is the reason for a feed failure")
        app.buttons["Retry"].tap()
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Unable to Load Festivals"].exists)
        let search = app.searchFields.firstMatch
        if !search.exists { app.swipeDown() }
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.tap()
        search.typeText("NoFixtureMatch")
        XCTAssertTrue(app.staticTexts["No Matching Festivals"].waitForExistence(timeout: 5))
    }

    func testCachedCatalogRemainsVisibleWhenRefreshFails() {
        launch("festival-catalog-stale")
        XCTAssertTrue(app.staticTexts["Unable to Refresh Festivals"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Showing previously loaded festivals."].exists)
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", festival)).firstMatch
        XCTAssertTrue(row.exists)
        app.buttons["Retry"].tap()
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Unable to Refresh Festivals"].exists)
    }

    func testFestivalDetailsCanBeReopenedAfterGoingBack() {
        launch("adaptive-browser")
        XCTAssertTrue(app.buttons["festival-browser.account"].waitForExistence(timeout: 5))
        let options = app.buttons["festival-browser.options"]
        if !options.waitForExistence(timeout: 2) || !options.isHittable {
            // With a side toolbar the app launches compact. Raise the native
            // sheet before asserting the browsing UI.
            let grabber = app.buttons["Sheet Grabber"]
            XCTAssertTrue(grabber.waitForExistence(timeout: 5))
            let start = grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            let end = start.withOffset(CGVector(dx: 0, dy: -app.frame.height * 0.28))
            start.press(forDuration: 0.1, thenDragTo: end)
        }
        XCTAssertTrue(options.waitForExistence(timeout: 5))
        XCTAssertTrue(options.isHittable, "Festival options must be accessible from the browsing sheet")
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        for _ in 0..<3 {
            row.tap()
            let back = festivalDetailBackButton
            XCTAssertTrue(back.waitForExistence(timeout: 10))
            back.tap()
            XCTAssertTrue(row.waitForExistence(timeout: 10), "Back must restore the festival row")
            XCTAssertTrue(row.isHittable, "Back must restore the list even while the map selection remains set")
        }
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
        XCTAssertFalse(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'keyboard-probe'")).firstMatch.exists)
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
        // The legacy Website row shares its label with a separate StaticText.
        if id == "Website" { return app.textFields[id] }
        return app.descendants(matching: .any).matching(identifier: id).firstMatch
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


    private func waitValue(_ id: String, _ value: String, timeout: TimeInterval = 10) {
        let element = app.staticTexts[id].firstMatch
        XCTAssertTrue(element.waitForExistence(timeout: timeout))
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", value), object: element)], timeout: timeout) == .completed, "Expected \(id) = \(value); got \(String(describing: element.value))")
    }
    private func tapVisible(_ title: String) {
        let button = app.buttons[title]
        scrollTo(button)
        button.tap()
    }
    private func replaceText(_ field: XCUIElement, with text: String, done: String = "Done") {
        scrollTo(field)
        let old = field.value as? String ?? ""
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.98, dy: 0.5)).tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: field.elementType == .secureTextField ? 256 : old.count) + text)
        let dismiss = app.buttons["account.keyboard-done"].exists ? app.buttons["account.keyboard-done"] : app.buttons[done]
        dismiss.tap()
    }
    private func openCreate() {
        XCTAssertTrue(app.staticTexts["ui.fixture-ready"].waitForExistence(timeout: 10))
        app.buttons["ui.create-festival"].tap()
        XCTAssertTrue(app.navigationBars["Add New Festival"].waitForExistence(timeout: 10))
    }
    private func openCheckIn(_ scenario: String) {
        launch(scenario)
        XCTAssertTrue(app.staticTexts["ui.fixture-ready"].waitForExistence(timeout: 10))
        app.buttons["Open Check-In"].tap()
        XCTAssertTrue(app.navigationBars["Festival Check-In"].waitForExistence(timeout: 10))
    }
    func testCreateRequiredFieldsCancellationAndSubmission() {
        launch("creation-form")
        openCreate()
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        let name = app.textFields["Name"]
        scrollTo(name); name.tap(); name.typeText("Unsent fixture"); app.buttons["Done"].tap()
        app.navigationBars["Add New Festival"].buttons["Cancel"].tap()
        app.buttons["Leave Form"].tap()
        waitValue("ui.action-count", "0")
        openCreate()
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        for (label, text) in [("Name", "Fixture New Festival"), ("Street", "123 Fixture Lane"), ("City", "Austin"), ("ZIP", "78701")] {
            let field = app.textFields[label]
            scrollTo(field); field.tap(); field.typeText(text); app.buttons["Done"].tap()
        }
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        tapVisible("create.state")
        tapVisible("TX")
        XCTAssertTrue(app.buttons["Submit"].isEnabled)
        app.buttons["Submit"].tap()
        XCTAssertTrue(app.alerts["Festival Submitted"].waitForExistence(timeout: 10))
        app.alerts["Festival Submitted"].buttons["OK"].tap()
        waitValue("ui.action-count", "1")
        waitValue("ui.journal-state", "0")
    }
    func testUncertainCreationRelaunchConfirmsExistingProposalBeforeUpload() {
        launch("creation-recovery")
        XCTAssertTrue(app.staticTexts["ui.fixture-ready"].waitForExistence(timeout: 10))
        waitValue("ui.action-count", "1")
        app.terminate(); app.launch()
        openCreate()
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        XCTAssertFalse(app.buttons["Retry Original Submission"].exists)
        tapVisible("Find My Submission")
        let recoveryScreen = XCTAttachment(screenshot: app.screenshot())
        recoveryScreen.name = "Creation recovery candidates"; recoveryScreen.lifetime = .keepAlways; add(recoveryScreen)
        XCTAssertTrue(app.navigationBars["Find My Submission"].waitForExistence(timeout: 5))
        let candidate = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Fixture New Festival'")).firstMatch
        XCTAssertTrue(candidate.waitForExistence(timeout: 10)); candidate.tap()
        XCTAssertTrue(app.alerts["Use this proposal?"].exists)
        app.alerts["Use this proposal?"].buttons["Cancel"].tap()
        waitValue("ui.action-count", "0")
        candidate.tap()
        app.alerts["Use this proposal?"].buttons["Attach Remaining Files"].tap()
        XCTAssertTrue(app.alerts["Festival Submitted"].waitForExistence(timeout: 10))
        app.alerts["Festival Submitted"].buttons["OK"].tap()
        waitValue("ui.action-count", "1") // Map upload only; never another create POST.
        waitValue("ui.journal-state", "0")
    }
    func testAttachmentReplacementRemovalAndInvalidImage() {
        launch("attachments"); openFestivalEditor()
        tapVisible("asset.logo"); app.buttons["Fixture Photo"].tap()
        XCTAssertTrue(app.buttons["Logo, image selected"].exists)
        tapVisible("asset.logo"); app.buttons["Fixture File"].tap()
        XCTAssertTrue(app.buttons["asset.logo"].value as? String == "File.png")
        tapVisible("asset.logo"); app.buttons["Fixture Invalid File"].tap()
        XCTAssertTrue(app.alerts["Image Error"].waitForExistence(timeout: 5))
        app.alerts["Image Error"].buttons["OK"].tap()
        XCTAssertTrue(app.buttons["asset.logo"].value as? String == "File.png")
        for chooser in ["Choose Photo", "Choose File"] {
            tapVisible("asset.logo"); app.buttons[chooser].tap()
            let pickerBar = app.navigationBars.matching(NSPredicate(format: "identifier != 'Festival UI Tests' AND identifier != 'Edit Festival'")).firstMatch
            XCTAssertTrue(pickerBar.waitForExistence(timeout: 5))
            let cancel = pickerBar.buttons["Cancel"]
            XCTAssertTrue(cancel.waitForExistence(timeout: 5))
            // System picker AX can report non-hittable during remote presentation.
            let frame = cancel.frame
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: frame.midX, dy: frame.midY)).tap()
            XCTAssertTrue(app.buttons["asset.logo"].waitForExistence(timeout: 5))
            XCTAssertEqual(app.buttons["asset.logo"].value as? String, "File.png")
        }
        tapVisible("asset.logo"); app.buttons["Remove"].tap()
        XCTAssertTrue(app.buttons["Logo, choose image"].exists)
        let assetsShot = XCTAttachment(screenshot: app.screenshot())
        assetsShot.name = "Native image chooser rows"; assetsShot.lifetime = .keepAlways; add(assetsShot)
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        app.navigationBars["Edit Festival"].buttons["Cancel"].tap()
        waitValue("ui.action-count", "0")
    }
    func testCheckInGuestRequiresSignIn() {
        openCheckIn("checkin-guest")
        XCTAssertFalse(app.buttons["Check In"].exists)
        XCTAssertTrue(app.buttons["Sign In"].exists)
        app.buttons["Sign In"].tap()
        XCTAssertTrue(app.buttons["account.sign-in"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["account.sign-in"].isEnabled)
        waitValue("ui.action-count", "0")
    }
    func testCheckInLocationDeniedAndTimeoutDoNotSubmit() {
        for (scenario, message) in [("checkin-denied", "Allow location access for Renfo in Settings to check in."), ("checkin-timeout", "Location took too long. Try again outdoors with Location Services enabled.")] {
            openCheckIn(scenario)
            app.buttons["Check In"].tap()
            XCTAssertTrue(app.staticTexts[message].waitForExistence(timeout: 5))
            XCTAssertTrue(app.buttons["Check In"].isEnabled)
            waitValue("ui.action-count", "0")
            app.terminate()
        }
    }
    func testCheckInRejectionRetryAndEarnedBadgeNavigation() {
        openCheckIn("checkin-retry")
        app.buttons["Check In"].tap()
        XCTAssertTrue(app.staticTexts["Fixture festival is not open"].waitForExistence(timeout: 5))
        app.buttons["Check In"].tap()
        XCTAssertTrue(app.staticTexts["Your festival visit was saved."].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Check In"].isEnabled)
        let badge = app.buttons.matching(NSPredicate(format: "label CONTAINS 'attendance saved'")).firstMatch
        scrollTo(badge); badge.tap()
        XCTAssertTrue(app.navigationBars["Festival Badge"].waitForExistence(timeout: 5))
        waitValue("ui.action-count", "2")
    }
    func testDuplicateCheckInDoesNotOfferAnotherSubmission() {
        openCheckIn("checkin-duplicate")
        app.buttons["Check In"].tap()
        XCTAssertTrue(app.staticTexts["You have already earned this festival's badge for this year."].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Check In"].isEnabled)
        waitValue("ui.action-count", "1")
    }
    func testAccountFailedSaveRetryAndTransientBanner() {
        launch("account-save"); openAccount(); app.buttons["Edit"].tap()
        replaceText(app.textFields["Username"], with: "")
        XCTAssertFalse(app.buttons["Save"].isEnabled)
        replaceText(app.textFields["Username"], with: "Fixture Updated")
        tapVisible("Save")
        XCTAssertTrue(app.alerts["Account Error"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Fixture save unavailable"].exists)
        app.alerts["Account Error"].buttons["OK"].tap()
        XCTAssertEqual(app.textFields["Username"].value as? String, "Fixture Updated")
        tapVisible("Save")
        XCTAssertTrue(app.staticTexts["Username saved."].waitForExistence(timeout: 5))
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: app.staticTexts["Username saved."])], timeout: 5) == .completed)
        waitValue("ui.account-state", "Fixture Updated:0")
        app.navigationBars["Account"].buttons.firstMatch.tap()
        XCTAssertTrue(app.buttons["settings.account"].label.contains("Fixture Updated"))
        waitValue("ui.action-count", "2")
    }
    func testPasswordMismatchThenSuccessfulSaveClearsInputs() {
        launch("account-password"); openAccount(); app.buttons["Edit"].tap()
        let password = app.secureTextFields["New Password"]
        scrollTo(password); password.tap(); password.typeText("fixture-new-password\n")
        app.typeText("different\n")
        tapVisible("Save")
        XCTAssertTrue(app.alerts["Account Error"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Passwords do not match."].exists)
        app.alerts["Account Error"].buttons["OK"].tap()
        waitValue("ui.action-count", "0")
        replaceText(app.secureTextFields["New Password"], with: "fixture-new-password")
        replaceText(app.secureTextFields["Confirm Password"], with: "fixture-new-password")
        tapVisible("Save")
        XCTAssertTrue(app.staticTexts["Password saved."].waitForExistence(timeout: 5))
        XCTAssertTrue(app.navigationBars["Account"].exists)
        app.buttons["Edit"].tap()
        XCTAssertEqual(app.secureTextFields["New Password"].value as? String, "Optional")
        waitValue("ui.action-count", "1")
    }
    func testAvatarCropCancelFailureRetryAndRemoval() {
        launch("account-avatar"); openAccount(); app.buttons["Edit"].tap()
        app.buttons["Add Photo"].tap()
        XCTAssertTrue(app.navigationBars["Adjust Photo"].waitForExistence(timeout: 5))
        let preview = app.descendants(matching: .any).matching(identifier: "avatar.crop-preview").firstMatch
        XCTAssertTrue(preview.exists)
        preview.pinch(withScale: 1.5, velocity: 1)
        XCTAssertTrue(app.buttons["Zoom out"].isEnabled)
        app.buttons["Reset"].tap()
        preview.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            .press(forDuration: 0.01, thenDragTo: preview.coordinate(withNormalizedOffset: CGVector(dx: 0.65, dy: 0.5)))
        XCTAssertTrue(app.buttons["Reset"].isEnabled)
        app.buttons["Reset"].tap()
        app.buttons["Zoom in"].tap()
        XCTAssertTrue(app.staticTexts["110%"].exists)
        app.buttons["Move right"].tap()
        app.buttons["Reset"].tap()
        XCTAssertTrue(app.staticTexts["100%"].exists)
        let cropShot = XCTAttachment(screenshot: app.screenshot())
        cropShot.name = "Native crop workspace and controls"; cropShot.lifetime = .keepAlways; add(cropShot)
        app.navigationBars["Adjust Photo"].buttons["Cancel"].tap(); waitValue("ui.action-count", "0")
        app.buttons["Add Photo"].tap(); app.buttons["Use Photo"].tap()
        waitValue("ui.action-count", "1")
        scrollTo(app.staticTexts["Fixture photo unavailable"], requiresFullVisibility: false)
        XCTAssertTrue(app.staticTexts["Fixture photo unavailable"].exists)
        XCTAssertTrue(app.buttons["Use Photo"].isEnabled)
        app.buttons["Use Photo"].tap()
        XCTAssertTrue(app.buttons["Change Photo"].waitForExistence(timeout: 5))
        waitValue("ui.account-state", "Fixture User:1")
        app.navigationBars["Edit Account"].buttons["Cancel"].tap()
        app.navigationBars["Account"].buttons.firstMatch.tap()
        waitValue("ui.account-state", "Fixture User:1")
        openAccount(); app.buttons["Edit"].tap(); app.buttons["Remove Photo"].tap()
        XCTAssertTrue(app.buttons["Add Photo"].waitForExistence(timeout: 5))
        waitValue("ui.account-state", "Fixture User:0")
        waitValue("ui.action-count", "3")
    }
    func testHistoryFailureRetryAndStatusFilter() {
        launch("history-retry")
        XCTAssertTrue(app.buttons["settings.my-submissions"].waitForExistence(timeout: 10)); app.buttons["settings.my-submissions"].tap()
        XCTAssertTrue(app.staticTexts["Fixture history unavailable"].waitForExistence(timeout: 5))
        app.buttons["Retry"].tap()
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        app.buttons["submission.status-filter"].tap(); app.buttons["Approved"].tap()
        XCTAssertTrue(app.staticTexts["No Approved Submissions"].waitForExistence(timeout: 5))
        app.buttons["submission.status-filter"].tap(); app.buttons["Pending"].tap()
        XCTAssertTrue(row.exists)
    }
    func testHistoryShowsReviewFeedback() {
        launch("history-feedback")
        XCTAssertTrue(app.buttons["settings.my-submissions"].waitForExistence(timeout: 10)); app.buttons["settings.my-submissions"].tap()
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10)); row.tap()
        XCTAssertTrue(app.staticTexts["Fixture reviewer feedback"].exists)
        XCTAssertFalse(app.buttons["Reject"].exists)
    }
    private func reviewDecision(_ title: String, scenario: String) {
        launch(scenario)
        let queue = app.buttons["settings.review-submissions"]
        XCTAssertTrue(queue.waitForExistence(timeout: 10)); queue.tap()
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10)); row.tap()
        let notes = input("Reviewer notes")
        scrollTo(notes); notes.tap(); notes.typeText("Fixture review decision"); app.buttons["Done"].tap()
        tapVisible(title)
        XCTAssertTrue(app.alerts["Confirm Review"].exists)
        app.alerts["Confirm Review"].buttons["Cancel"].tap(); waitValue("ui.action-count", "0")
        tapVisible(title); app.alerts["Confirm Review"].buttons[title].tap()
        waitValue("ui.action-count", "1")
        scrollTo(app.staticTexts["Fixture reviewer feedback"], requiresFullVisibility: false)
        XCTAssertTrue(app.staticTexts["Fixture reviewer feedback"].exists)
        XCTAssertFalse(app.buttons["Reject"].exists)
        app.navigationBars["Review Submission"].buttons.firstMatch.tap()
        app.navigationBars["Review Submissions"].buttons.firstMatch.tap()
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS '0 pending submissions'"), object: app.buttons["settings.review-submissions"])], timeout: 5) == .completed, "Pending count should refresh after review")
    }
    func testApproveConfirmationAndQueueCountRefresh() { reviewDecision("Approve & Publish", scenario: "review-approve") }
    func testRejectConfirmationAndQueueCountRefresh() { reviewDecision("Reject", scenario: "review-reject") }
    func testBulkSelectionPartialFailureAndQueueRefresh() {
        launch("review-bulk")
        XCTAssertTrue(app.buttons["settings.review-submissions"].waitForExistence(timeout: 10)); app.buttons["settings.review-submissions"].tap()
        XCTAssertTrue(app.buttons["Select"].waitForExistence(timeout: 10))
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true"), object: app.buttons["Select"])], timeout: 10) == .completed)
        app.buttons["Select"].tap(); app.buttons["Select All Matching"].tap()
        app.buttons["Review & Approve (2)"].tap()
        let publish = app.buttons["Approve & Publish 2"]
        XCTAssertTrue(publish.waitForExistence(timeout: 10))
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true"), object: publish)], timeout: 10) == .completed)
        let notes = input("Reviewer notes")
        scrollTo(notes); notes.tap(); notes.typeText("Fixture bulk notes"); app.buttons["bulk.keyboard-done"].tap()
        tapVisible("Approve & Publish 2")
        app.alerts["Approve & Publish?"].buttons["Cancel"].tap(); waitValue("ui.action-count", "0")
        tapVisible("Approve & Publish 2"); app.alerts["Approve & Publish?"].buttons["Publish 2 Proposals"].tap()
        XCTAssertTrue(app.navigationBars["Approval Results"].waitForExistence(timeout: 10))
        waitValue("ui.action-count", "1")
        scrollTo(app.staticTexts["Fixture version conflict"], requiresFullVisibility: false)
        XCTAssertTrue(app.staticTexts["Fixture version conflict"].exists)
        app.navigationBars["Approval Results"].buttons["Done"].tap()
        XCTAssertTrue(app.buttons["Select"].waitForExistence(timeout: 5))
        app.navigationBars["Review Submissions"].buttons.firstMatch.tap()
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS '1 pending submissions'"), object: app.buttons["settings.review-submissions"])], timeout: 5) == .completed)
    }
    func testExistingScheduleRetryCancelOpeningAndDiscard() {
        launch("schedule-existing"); openFestivalEditor(); tapVisible("festival.edit-schedule")
        XCTAssertTrue(app.staticTexts["Fixture schedule unavailable"].waitForExistence(timeout: 5)); app.buttons["Retry"].tap()
        XCTAssertTrue(app.buttons["schedule.season-picker"].waitForExistence(timeout: 10)); app.buttons["schedule.season-picker"].tap(); app.buttons["Fixture existing season"].tap()
        let opening = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'schedule.opening.'")).firstMatch
        XCTAssertTrue(opening.waitForExistence(timeout: 10)); scrollTo(opening); opening.swipeLeft()
        app.buttons["Cancel opening"].tap()
        XCTAssertTrue(app.staticTexts["Cancelled"].exists)
        XCTAssertFalse(app.buttons["Use Changes"].isEnabled)
        app.navigationBars["Schedule"].buttons["Cancel"].tap(); app.buttons["Discard Changes"].tap()
        XCTAssertFalse(app.staticTexts["Changes ready"].exists)
        waitValue("ui.action-count", "0")
    }
    func testIncomingLinksReplacementFailureRetryAndReturn() {
        launch("links")
        app.open(URL(string: "renfo://f/901")!)
        XCTAssertTrue(app.staticTexts[festival].waitForExistence(timeout: 10))
        app.open(URL(string: "renfo://f/missing-fixture")!)
        XCTAssertTrue(app.staticTexts["Unable to Load Festival"].waitForExistence(timeout: 10))
        app.buttons["Try Again"].tap()
        XCTAssertTrue(app.staticTexts["Festival Unavailable"].waitForExistence(timeout: 5))
        app.buttons["Done"].tap()
        XCTAssertTrue(app.buttons["Open Fixture Link"].waitForExistence(timeout: 5))
    }
    func testFestivalSearchSelectionAndReturn() {
        launch("festival-search")
        let search = app.searchFields.firstMatch
        if !search.exists { app.swipeDown() }
        XCTAssertTrue(search.waitForExistence(timeout: 5)); search.tap(); search.typeText("NoFixtureMatch")
        XCTAssertFalse(app.buttons[festival].exists)
        search.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: "NoFixtureMatch".count) + "Fixture")
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5)); row.tap()
        XCTAssertTrue(app.staticTexts[festival].waitForExistence(timeout: 5))
        app.navigationBars.firstMatch.buttons.firstMatch.tap()
        XCTAssertTrue(search.waitForExistence(timeout: 5))
    }
    func testPublishedScheduleShowsCancelledOpeningAndUnknownHours() {
        launch("schedule-display")
        let disclosure = app.buttons["schedule.disclosure"]
        XCTAssertTrue(disclosure.waitForExistence(timeout: 10)); disclosure.tap()
        XCTAssertTrue(app.staticTexts["Cancelled"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Closing time not announced'")).firstMatch.exists)
        waitValue("ui.schedule-reads", "1")
    }
    func testUncertainCreationWithNoMatchKeepsRetryUntilExplicitDiscard() {
        launch("creation-recovery-empty"); openCreate()
        tapVisible("Find My Submission")
        XCTAssertTrue(app.navigationBars["Find My Submission"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["No matching pending proposal was found. Check My Submissions before starting over."].waitForExistence(timeout: 10))
        app.navigationBars["Find My Submission"].buttons["Done"].tap()
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        tapVisible("Start Over…")
        XCTAssertTrue(app.buttons["Discard Local Retry"].waitForExistence(timeout: 5))
        app.otherElements["PopoverDismissRegion"].tap()
        XCTAssertTrue(app.buttons["Find My Submission"].exists)
        tapVisible("Start Over…"); app.buttons["Discard Local Retry"].tap()
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: app.buttons["Find My Submission"])], timeout: 5) == .completed)
        app.navigationBars["Add New Festival"].buttons["Cancel"].tap()
        waitValue("ui.journal-state", "0")
        waitValue("ui.action-count", "1")
    }
    func testEmptyScheduleFinishesLoadingWithoutAnEmptyCard() {
        launch("schedule-empty")
        waitValue("ui.schedule-reads", "1")
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: app.activityIndicators["Loading schedule…"])], timeout: 5) == .completed)
        for cell in app.cells.allElementsBoundByIndex { XCTAssertLessThanOrEqual(cell.frame.height, 1) }
    }
    func testSettingsRowsInLightAndDark() {
        for light in [true, false] {
            launch("reviewer", light: light)
            let themeRow = app.staticTexts["Appearance"]
            scrollTo(themeRow)
            XCTAssertTrue(themeRow.isHittable)
            let screenshot = XCTAttachment(screenshot: app.screenshot())
            screenshot.name = light ? "Renfo Settings - Light" : "Renfo Settings - Dark"
            screenshot.lifetime = .keepAlways
            add(screenshot)
            let about = app.staticTexts["About"]
            scrollTo(about, requiresFullVisibility: false)
            let appRowsScreenshot = XCTAttachment(screenshot: app.screenshot())
            appRowsScreenshot.name = light ? "Renfo App Rows - Light" : "Renfo App Rows - Dark"
            appRowsScreenshot.lifetime = .keepAlways
            add(appRowsScreenshot)
            if light {
                about.tap()
                let versionLine = app.staticTexts.matching(
                    NSPredicate(format: "label MATCHES %@", #"Version [0-9]+(\.[0-9]+)* \([0-9]+(\.[0-9]+)*\)"#)
                ).firstMatch
                XCTAssertTrue(versionLine.waitForExistence(timeout: 5))
            }
            app.terminate()
        }
    }

    func testAccountBadgeAndRolePresentation() {
        launch("reviewer")
        XCTAssertTrue(app.staticTexts["Editor"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["fixture@example.invalid"].exists)
        let settingsShot = XCTAttachment(screenshot: app.screenshot())
        settingsShot.name = "Settings role and email"; settingsShot.lifetime = .keepAlways; add(settingsShot)
        openAccount()
        XCTAssertFalse(app.staticTexts["Editor"].isHittable)
        XCTAssertTrue(app.staticTexts["Festival Badges"].exists)
        app.buttons["Edit"].tap()
        XCTAssertFalse(app.staticTexts["Account"].isHittable)
        app.buttons["Cancel"].tap()
        let badge = app.buttons["\(festival), attended 2026, 2025"]
        scrollTo(badge)
        XCTAssertTrue(app.staticTexts["2 years"].exists)
        let galleryShot = XCTAttachment(screenshot: app.screenshot())
        galleryShot.name = "Festival badge attendance count"; galleryShot.lifetime = .keepAlways; add(galleryShot)
        badge.tap()
        app.buttons["View 2025 check-in date"].tap()
        XCTAssertTrue(app.buttons["View 2025 check-in date"].isSelected)
        XCTAssertFalse(app.buttons["View 2026 check-in date"].isSelected)
        let yearShot = XCTAttachment(screenshot: app.screenshot())
        yearShot.name = "Tinted selected badge year"; yearShot.lifetime = .keepAlways; add(yearShot)
    }

    func testBadgeArtworkGalleryIsAdminOnly() {
        for scenario in ["member", "reviewer"] {
            launch(scenario)
            XCTAssertTrue(app.buttons["settings.account"].waitForExistence(timeout: 10))
            XCTAssertFalse(app.buttons["settings.badge-gallery"].exists)
            waitValue("ui.fixture-transport", "0")
            app.terminate()
        }
        launch("badge-gallery")
        let gallery = app.buttons["settings.badge-gallery"]
        XCTAssertTrue(gallery.waitForExistence(timeout: 10))
        scrollTo(gallery); gallery.tap()
        XCTAssertTrue(app.navigationBars["Badge Gallery"].waitForExistence(timeout: 5))
        app.buttons["Preview \(festival) badge"].tap()
        XCTAssertTrue(app.navigationBars["Festival Badge"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["View 2026 check-in date"].exists)
        app.navigationBars["Festival Badge"].buttons.firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Badge Gallery"].waitForExistence(timeout: 5))
    }


    func testUnfoldedSearchStaysInTheSheetHeader() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] == "iPhone Duo", "Requires the iPhone Duo simulator")
        defer { XCUIDevice.shared.orientation = .portrait }

        for (orientation, name) in [(UIDeviceOrientation.portrait, "Portrait"), (.landscapeLeft, "Landscape")] {
            launch("adaptive-browser", light: true)
            XCUIDevice.shared.orientation = orientation
            let search = app.textFields["festival-browser.wide-search"]
            let account = app.buttons["festival-browser.account"]
            let options = app.buttons["festival-browser.options"]

            func capture(_ state: String) {
                let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
                attachment.name = "Duo \(name) – \(state)"
                attachment.lifetime = .keepAlways
                add(attachment)
            }

            XCTAssertTrue(search.waitForExistence(timeout: 10), "The unfolded Search field is missing")
            XCTAssertTrue(account.isHittable)
            XCTAssertFalse(options.exists, "Cold launch should start at the compact stop")
            capture("compact")
            XCTAssertEqual(search.frame.midY, account.frame.midY, accuracy: 10)
            let compactY = account.frame.midY
            search.tap()
            app.typeText("Fixture")
            let matchingRow = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", festival)).firstMatch
            XCTAssertTrue(matchingRow.waitForExistence(timeout: 10))
            capture("search focused")
            XCTAssertEqual(search.frame.midY, account.frame.midY, accuracy: 10)
            let clear = app.buttons["Clear search"]
            XCTAssertTrue(clear.isHittable)
            clear.tap()
            XCTAssertTrue(options.waitForExistence(timeout: 10))
            capture("expanded")
            XCTAssertEqual(search.frame.midY, account.frame.midY, accuracy: 10)
            XCTAssertLessThan(account.frame.midY, compactY)
            app.terminate()
        }
    }

    func testMapAndFestivalHeaderLayoutCapture() {
        launch("adaptive-browser", light: true)
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", festival)).firstMatch
        if !row.waitForExistence(timeout: 3) {
            let grabber = app.buttons["Sheet Grabber"]
            XCTAssertTrue(grabber.waitForExistence(timeout: 5))
            let start = grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -app.frame.height * 0.28)))
        }
        XCTAssertTrue(row.waitForExistence(timeout: 10), "The fictional Renfo map browser did not render")

        let map = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        map.name = "Festival map and list (initial simulator pose)"
        map.lifetime = .keepAlways
        add(map)

        row.tap()
        let directions = app.buttons["Directions"]
        XCTAssertTrue(directions.waitForExistence(timeout: 10), "The festival details did not open")
        let detail = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        detail.name = "Festival detail header (initial simulator pose)"
        detail.lifetime = .keepAlways
        add(detail)

        let navigationBack = festivalDetailBackButton
        let back = navigationBack.exists ? navigationBack : app.buttons["BackButton"]
        XCTAssertTrue(back.waitForExistence(timeout: 10))
        back.tap()
        XCTAssertTrue(directions.waitForNonExistence(timeout: 10))
        XCTAssertTrue(row.isHittable, "Back must restore the fixture list")
    }
    private struct NativeCaptureSelectors: Decodable {
        let profile: String
        let theme: String
        let writtenAtUnix: TimeInterval
    }

    private func resolveNativeCaptureSelectors(_ env: [String: String]) throws -> NativeCaptureSelectors {
        let isCloud = env["CI"]?.lowercased() == "true"
        // Already-tested local tools pass explicit TEST_RUNNER_ overrides. Xcode exposes
        // those to this process without their prefix, and the app only sees its own fixtures.
        if !isCloud, env["RENFO_CAPTURE_MARKETING"] == "1", let profile = env["RENFO_CAPTURE_PROFILE"] {
            return NativeCaptureSelectors(profile: profile, theme: env["RENFO_CAPTURE_THEME"] ?? "dark",
                                          writtenAtUnix: Date().timeIntervalSince1970)
        }
        try XCTSkipUnless(env["RENFO_CAPTURE_EXPECT_HANDOFF"] == "1" ||
                          (isCloud && env["RENFO_CAPTURE_MARKETING"] == "1"),
                          "Only the dedicated Renfo marketing workflow runs this test")
        let path = URL(fileURLWithPath: NSHomeDirectory()).appending(path: "tmp/renfo-native-capture.config.json")
        let deadline = Date().addingTimeInterval(30)
        while !FileManager.default.fileExists(atPath: path.path), Date() < deadline {
            RunLoop.current.run(until: Date().addingTimeInterval(0.15))
        }
        let attributes = try FileManager.default.attributesOfItem(atPath: path.path)
        XCTAssertEqual(attributes[.type] as? FileAttributeType, .typeRegular)
        guard attributes[.type] as? FileAttributeType == .typeRegular,
              let size = attributes[.size] as? NSNumber, size.intValue <= 256 else {
            throw CocoaError(.fileReadCorruptFile)
        }
        defer { try? FileManager.default.removeItem(at: path) }
        let selectors = try JSONDecoder().decode(NativeCaptureSelectors.self, from: Data(contentsOf: path))
        let age = Date().timeIntervalSince1970 - selectors.writtenAtUnix
        guard (-2...90).contains(age) else { throw CocoaError(.fileReadCorruptFile) }
        return selectors
    }

    // Private native capture; normal UI tests leave this opt-in case skipped.
    func testPrivateMarketingCapture() throws {
        let env = ProcessInfo.processInfo.environment
        let selectors = try resolveNativeCaptureSelectors(env)
        let profile = selectors.profile
        let theme = selectors.theme
        continueAfterFailure = false
        XCTAssertTrue(["light", "dark"].contains(theme), "Expected an explicit supported appearance")
        let allScenes = ["explore", "list", "details", "sort", "cards"]
        let sceneIDs: [String]
        let size: (Int, Int)
        switch profile {
        case "iphone": sceneIDs = allScenes; size = (1206, 2622)
        case "ipad": sceneIDs = allScenes; size = (2752, 2064)
        case "duo-outer": sceneIDs = ["list", "sort", "cards"]; size = (1398, 2034)
        case "duo-inner": sceneIDs = ["explore", "details"]; size = (2853, 2007)
        default: return XCTFail("Unrecognized, unverified capture destination")
        }
        let requested = env["RENFO_CAPTURE_SCENE"]
        if let requested { XCTAssertTrue(sceneIDs.contains(requested)) }
        let folded = profile == "duo-outer"
        let opened = profile == "duo-inner"
        let orientation: UIDeviceOrientation = profile == "ipad" ? .landscapeLeft : .portrait
        XCUIDevice.shared.orientation = orientation
        if folded || opened {
            let hinge = try XCTUnwrap(XCUIDevice.shared.hinge, "The destination must be an iPhone Duo")
            hinge.angle = opened ? .pi : 0
            RunLoop.current.run(until: Date().addingTimeInterval(1))
            XCTAssertEqual(hinge.angle, opened ? .pi : 0, accuracy: 0.08)
        }
        let lead = "Texas Renaissance Festival"
        for scene in sceneIDs where requested == nil || scene == requested {
            if let app, app.state == .runningForeground { app.terminate() }
            app = XCUIApplication()
            app.launchArguments = ["--renfo-ui-tests", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
            if theme == "light" { app.launchArguments.append("--renfo-ui-light") }
            app.launchEnvironment["RENFO_UI_TEST_SCENARIO"] = "marketing"
            app.launchEnvironment["RENFO_UI_TEST_RUN_ID"] = UUID().uuidString
            app.launchEnvironment["RENFO_MARKETING_SCENE"] = scene
            app.launch()
            XCTAssertTrue(app.staticTexts["ui.fixture-transport"].waitForExistence(timeout: 15))
            if opened || profile == "ipad" {
                // The opened Duo's physical portrait pose gives its upright landscape interface.
                XCUIDevice.shared.orientation = orientation
                RunLoop.current.run(until: Date().addingTimeInterval(0.7))
            }
            let grabber = app.buttons["Sheet Grabber"].firstMatch
            XCTAssertTrue(grabber.waitForExistence(timeout: 15), "Unified must present the real native map/browser sheet")
            XCTAssertFalse(app.tabBars.firstMatch.exists, "No tab bar in the default Unified layout")
            func expand(_ fraction: CGFloat) {
                let start = grabber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -app.frame.height * fraction)))
            }
            if scene == "explore" {
                let style = app.buttons["festival-map.style"]
                XCTAssertTrue(style.waitForExistence(timeout: 15), "Actual Renfo map controls must be present")
                XCTAssertEqual(style.value as? String, "Standard", "Do not switch the map to Satellite")
                let account = app.buttons["festival-browser.account"]
                XCTAssertTrue(account.waitForExistence(timeout: 15))
                RunLoop.current.run(until: Date().addingTimeInterval(7))
            } else {
                let label = scene == "list" ? "Age of Chivalry" : scene == "sort" ? "Arizona Renaissance Festival" : lead
                let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
                if scene == "list" || scene == "sort" { expand(0.52) }
                if !row.waitForExistence(timeout: 3) { expand(0.27) }
                XCTAssertTrue(row.waitForExistence(timeout: 15), "The selected published directory entry must render")
                if scene == "list" {
                    XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Alabama Medieval Fantasy Festival")).firstMatch.exists)
                    try requirePublishedLogo(23)
                    try requirePublishedLogo(37)
                }

                switch scene {
                case "sort":
                    let options = app.buttons["festival-browser.options"].firstMatch
                    XCTAssertTrue(options.waitForExistence(timeout: 15))
                    options.tap()
                    XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Sort By")).firstMatch.waitForExistence(timeout: 10))
                    XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Hide Status Badges")).firstMatch.exists)
                case "details", "cards":
                    row.tap()
                    XCTAssertTrue(app.buttons["Directions"].waitForExistence(timeout: 15), "Open real Festival Details")
                    try requirePublishedLogo(1)
                    if scene == "details" {
                        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "9:00")).firstMatch.waitForExistence(timeout: 15), "Published Texas operating hours must load")
                    } else {
                        let options = app.buttons["festival-detail.options"].firstMatch
                        XCTAssertTrue(options.waitForExistence(timeout: 15))
                        options.tap()
                        let card = app.buttons["Festival Card"]
                        XCTAssertTrue(card.waitForExistence(timeout: 10))
                        card.tap()
                        XCTAssertTrue(app.buttons["Close"].firstMatch.waitForExistence(timeout: 10), "The actual card preview must be shown")
                        XCTAssertTrue(app.staticTexts[lead].firstMatch.waitForExistence(timeout: 10))
                        XCTAssertNotNil(UIImage(data: XCUIScreen.main.screenshot().pngRepresentation), "Native preview must render")
                    }
                default: break
                }
            }
            RunLoop.current.run(until: Date().addingTimeInterval(1.0))
            XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String, "0")
            if folded || opened {
                let hinge = try XCTUnwrap(XCUIDevice.shared.hinge)
                XCTAssertEqual(hinge.angle, opened ? .pi : 0, accuracy: 0.08)
            }
            XCTAssertEqual(XCUIDevice.shared.orientation, orientation)
            let pngData: Data
            if opened || profile == "ipad" {
                let nonce = UUID().uuidString
                let path = URL(fileURLWithPath: NSHomeDirectory()).appending(path: "tmp/renfo-marketing-\(nonce).png")
                let request = path.deletingLastPathComponent().appending(path: "renfo-native-capture.request")
                try Data("\(scene) \(nonce)".utf8).write(to: request, options: .atomic)
                defer { try? FileManager.default.removeItem(at: request) }
                let end = Date().addingTimeInterval(30)
                while !FileManager.default.fileExists(atPath: path.path), Date() < end {
                    RunLoop.current.run(until: Date().addingTimeInterval(0.15))
                }
                pngData = try Data(contentsOf: path)
                try FileManager.default.removeItem(at: path)
            } else {
                pngData = XCUIScreen.main.screenshot().pngRepresentation
            }
            let header = Array(pngData.prefix(24))
            XCTAssertEqual(Array(header.prefix(8)), [137, 80, 78, 71, 13, 10, 26, 10])
            XCTAssertEqual(header.count, 24)
            func uint(_ at: Int) -> Int { header[at..<(at+4)].reduce(0) { ($0 << 8) | Int($1) } }
            XCTAssertEqual(uint(16), size.0)
            XCTAssertEqual(uint(20), size.1)
            if scene == "explore" { try requireRenderedMap(pngData) }
            let png = XCTAttachment(data: pngData, uniformTypeIdentifier: "public.png")
            png.name = "renfo-marketing-\(scene)"; png.lifetime = .keepAlways; add(png)
        }
    }

    private func requirePublishedLogo(_ id: Int) throws {
        let ledger = app.staticTexts["ui.marketing-published-logos"]
        XCTAssertTrue(ledger.waitForExistence(timeout: 10))
        let until = Date().addingTimeInterval(10)
        while Date() < until {
            if (ledger.value as? String)?.split(separator: ",").contains(Substring(String(id))) == true { return }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        }
        XCTFail("Published logo \(id) never reached the rendered Image view: \(String(describing: ledger.value))")
    }

    // Guard the approved Explore scene against a screenshot of a gray map
    // loading canvas with otherwise correct controls. Both tiles and pins must draw.
    private func requireRenderedMap(_ data: Data) throws {
        let image = try XCTUnwrap(UIImage(data: data)?.cgImage)
        let w = 150, h = 110
        var pixels = [UInt8](repeating: 0, count: w * h * 4)
        try pixels.withUnsafeMutableBytes { raw in
            let ctx = try XCTUnwrap(CGContext(data: raw.baseAddress, width: w, height: h, bitsPerComponent: 8,
                bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        }
        var tile = 0, pin = 0
        for y in 12..<76 {
            for x in 11..<(w - 11) {
                let i = 4 * (y * w + x)
                let r = Int(pixels[i]), g = Int(pixels[i+1]), b = Int(pixels[i+2])
                if (b - r >= 18 && b >= 44) || (g - r >= 12 && g >= 48) { tile += 1 }
                if r >= 145 && r - g >= 46 && r - b >= 30 { pin += 1 }
            }
        }
        XCTAssertGreaterThan(tile, 240, "Public Apple map colors must have rendered")
        XCTAssertGreaterThan(pin, 9, "The public festival map pins must have rendered")
    }

}
