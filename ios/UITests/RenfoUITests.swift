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
    private func scrollTo(_ element: XCUIElement) {
        for _ in 0..<8 {
            if element.exists && element.isHittable {
                let top = app.navigationBars.firstMatch.frame.maxY
                let bottom = app.staticTexts["ui.fixture-transport"].frame.minY
                // A partly visible card can be hittable while its tap center is
                // covered by the fixture marker. Bring the whole control into view.
                if element.frame.minY >= top && element.frame.maxY <= bottom { return }
            }
            app.swipeUp()
        }
        XCTAssertTrue(element.exists && element.isHittable, "Could not reach \(element.identifier)")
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
        scrollTo(date)
        XCTAssertTrue(date.exists)
    }
}
