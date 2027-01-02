import XCTest
import UIKit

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
    private func launch(_ scenario: String, largeText: Bool = false, light: Bool = false, eventTransitions:Bool = false, festivalMenuHeadingNoise:Bool = false, holdPrimaryRoute:Bool = false, holdFirstGuildSwitch:Bool = false, tabs:Bool = false, tabsRetry:Bool = false, tabsMapMarker:Bool = false, tabsEmptyFriends:Bool = false, tabsFriendHub:Bool = false,tabsFriendFocus:Bool = false,weatherStability:Bool=false,eventCoordination:Bool=false,guildReactions:Bool=false,socialProfile:Bool=false,guildAnnouncements:Bool=false,guildPhoto:Bool=false) {
        XCUIDevice.shared.orientation = .portrait
        app = XCUIApplication()
        app.launchArguments = ["--renfo-ui-tests", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if largeText { app.launchArguments.append("--renfo-ui-large-text") }
        if light { app.launchArguments.append("--renfo-ui-light") }
        app.launchEnvironment["RENFO_UI_TEST_SCENARIO"] = scenario
        if eventTransitions { app.launchEnvironment["RENFO_UI_GUILD_EVENTS_TRANSITIONS"] = "1" }
        if eventCoordination { app.launchEnvironment["RENFO_UI_GUILD_EVENT_COORDINATION"] = "1" }
        if holdPrimaryRoute { app.launchEnvironment["RENFO_UI_HOLD_PRIMARY_ROUTE"] = "1" }
        if holdFirstGuildSwitch { app.launchEnvironment["RENFO_UI_HOLD_FIRST_GUILD_SWITCH"] = "1" }
        if tabs { app.launchEnvironment["RENFO_UI_TEST_TABS"] = "1" }
        if tabsRetry { app.launchEnvironment["RENFO_UI_TABS_RETRY"] = "1" }
        if tabsMapMarker { app.launchEnvironment["RENFO_UI_TABS_MAP_MARKER"] = "1" }
        if tabsEmptyFriends { app.launchEnvironment["RENFO_UI_TABS_EMPTY_FRIENDS"] = "1" }
        if tabsFriendHub { app.launchEnvironment["RENFO_UI_TABS_FRIEND_HUB"] = "1" }
        if tabsFriendFocus { app.launchEnvironment["RENFO_UI_TABS_FRIEND_FOCUS"] = "1" }
        if weatherStability {app.launchEnvironment["RENFO_UI_WEATHER_STABILITY"]="1"}
        if guildReactions {app.launchEnvironment["RENFO_UI_GUILD_REACTIONS"]="1"}
        if socialProfile {app.launchEnvironment["RENFO_UI_SOCIAL_PROFILE"]="1"}
        if guildAnnouncements {app.launchEnvironment["RENFO_UI_GUILD_ANNOUNCEMENTS"]="1"}
        if guildPhoto {app.launchEnvironment["RENFO_UI_GUILD_PHOTO"]="1"}
        if festivalMenuHeadingNoise { app.launchEnvironment["RENFO_UI_FESTIVAL_MENU_HEADING_NOISE"] = "1" }
        app.launchEnvironment["RENFO_UI_TEST_RUN_ID"] = UUID().uuidString
        app.launch()
        XCTAssertTrue(app.staticTexts["ui.fixture-transport"].waitForExistence(timeout: 10), "The isolated test entry point did not launch")
    }
    private func backgroundRenfoAndResume() {
        // Duo simulator Home can leave a sheet foreground even in its folded
        // posture. Open a built-in app instead, without changing settings,
        // and explicitly prove that Renfo actually moved into the background.
        if ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"]?.contains("Duo") == true {
            XCUIApplication(bundleIdentifier: "com.apple.Preferences").activate()
        } else {
            XCUIDevice.shared.press(.home)
        }
        expectation(for: NSPredicate { _, _ in
            self.app.state == .runningBackground || self.app.state == .runningBackgroundSuspended
        }, evaluatedWith: app)
        waitForExpectations(timeout: 10)
        app.activate()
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
    // iOS 27 may publish the same UIKit alert action twice as a nested
    // Button -> Button in the automation tree. Require exactly one terminal
    // action rather than tapping an arbitrary first match. Both ordinary and
    // accessibility-size native alerts must expose a hittable actual action.
    private func tapNativeAlertAction(_ alert: XCUIElement, label: String) {
        let matching = alert.buttons.matching(NSPredicate(format: "label == %@", label))
        XCTAssertTrue(matching.firstMatch.waitForExistence(timeout: 10))
        let terminal = matching.allElementsBoundByIndex.filter {
            $0.descendants(matching: .button).matching(NSPredicate(format: "label == %@", label)).count == 0
        }
        XCTAssertEqual(terminal.count, 1, "Expected one terminal native action for \(label), not two separate actions")
        guard let action = terminal.first else { return }
        XCTAssertTrue(action.isEnabled && action.isHittable, "Native alert action must be enabled and hittable")
        action.tap()
    }

    private func closeAddFriendSheet() {
        // Search mode on iOS 27 can expose the native Close button without
        // our toolbar identifier. The actual label remains accessible.
        XCTAssertTrue(app.searchFields.firstMatch.exists, "Add Friend search must still be presented")
        let close = app.buttons.matching(NSPredicate(
            format: "identifier == %@ OR label == %@", "friends.add.close", "Close"
        ))
        XCTAssertTrue(close.firstMatch.waitForExistence(timeout: 10))
        XCTAssertEqual(close.count, 1, "The active Add Friend sheet must expose one Close action")
        let button = close.element
        XCTAssertTrue(button.isEnabled && button.isHittable)
        button.tap()
        // A native search Close can first dismiss active search, restoring the
        // sheet toolbar. In that case use the actual toolbar's Close action.
        let toolbarClose = app.buttons["friends.add.close"]
        expectation(for: NSPredicate { _, _ in
            !self.app.searchFields.firstMatch.exists || (toolbarClose.exists && toolbarClose.isHittable)
        }, evaluatedWith: nil)
        waitForExpectations(timeout: 10)
        if app.searchFields.firstMatch.exists {
            XCTAssertEqual(app.buttons.matching(identifier: "friends.add.close").count, 1)
            XCTAssertTrue(toolbarClose.isEnabled && toolbarClose.isHittable)
            toolbarClose.tap()
        }
        expectation(for: NSPredicate { _, _ in !self.app.searchFields.firstMatch.exists }, evaluatedWith: nil)
        waitForExpectations(timeout: 10)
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

    // These exercise the actual ContentView using the existing saved Tabs
    // preference, not a substitute fixture-only navigation shell.
    private func renfoTabMatches(_ title: String) -> XCUIElementQuery {
        // Regular phones export a native TabBar. Unfolded Duo exports the
        // same native Tab destinations as Buttons in its system Toolbar.
        if app.tabBars.count > 0 {
            return app.tabBars.buttons.matching(NSPredicate(format: "label == %@", title))
        }
        let nativeSymbols = ["Festivals": "crown.fill", "People": "person.2.fill", "Guilds": "shield.lefthalf.filled"]
        return app.toolbars.buttons.matching(NSPredicate(
            format: "label == %@ AND identifier == %@", title, nativeSymbols[title] ?? ""
        ))
    }

    private func renfoTab(_ title: String) -> XCUIElement {
        renfoTabMatches(title).firstMatch
    }


    // A real vertical tab bar is the native signal that the toolbar uses
    // the Duo rail; ordinary iPhones retain their horizontal toolbar.
    private func assertTabAccountPlacement(_ identifier: String = "tabs.account", openSettings: Bool = false, before actions: [String] = []) {
        let account=app.buttons[identifier]
        XCTAssertTrue(account.waitForExistence(timeout:10) && account.isHittable)
        let titles = ["Festivals", "People", "Guilds"]
        let targets = titles.map { renfoTab($0) }
        for (title, target) in zip(titles, targets) {
            XCTAssertTrue(target.waitForExistence(timeout:10) && target.isHittable, "Native tab \(title) is visible and hittable")
            XCTAssertEqual(renfoTabMatches(title).count, 1, "Exactly one native tab named \(title)")
            guard target.exists else { return }
            XCTAssertTrue(app.frame.contains(target.frame) && !target.frame.isEmpty)
        }
        let frames = targets.map(\.frame)
        let vertical=abs(frames[0].midX-frames[2].midX)<15 && abs(frames[0].midY-frames[2].midY)>40
        if app.tabBars.count == 0 {
            XCTAssertTrue(vertical,"Native system Toolbar fallback must be a vertical tab rail")
            for frame in frames { XCTAssertEqual(frame.midX,frames[0].midX,accuracy:15) }
            // Native Duo's 58pt accessible hit rectangles overlap slightly;
            // the actual target centers are separate, ordered 50pt apart.
            XCTAssertGreaterThan(frames[1].midY-frames[0].midY,40)
            XCTAssertGreaterThan(frames[2].midY-frames[1].midY,40)
        }
        if vertical {
            XCTAssertEqual(account.frame.midX,frames[1].midX,accuracy:16,"Account belongs in the system vertical rail when the tabs are vertical")
            XCTAssertLessThan(account.frame.midY,frames.map { $0.minY }.min()!,"Account belongs above the destinations within the same rail")
            for id in actions {
                let action = app.buttons[id]
                XCTAssertTrue(action.waitForExistence(timeout:10) && action.isHittable)
                XCTAssertEqual(account.frame.midX,action.frame.midX,accuracy:16,"Account and \(id) belong on the native rail")
                XCTAssertLessThan(account.frame.midY,action.frame.midY,"Account must precede \(id) in the system rail")
            }
        }
        if openSettings {
            account.tap()
            XCTAssertTrue(app.buttons["settings.account"].waitForExistence(timeout:10))
            let close=app.buttons["tabs.account.close"]
            XCTAssertTrue(close.waitForExistence(timeout:10) && close.isHittable)
            close.tap()
            XCTAssertTrue(account.waitForExistence(timeout:10) && account.isHittable)
        }
    }

    func testNativeTabsMapListAndPeopleLocateAcrossDestinations() {
        launch("people-granted-map", tabs:true)
        let festivals=renfoTab("Festivals"),people=renfoTab("People"),guilds=renfoTab("Guilds")
        for tab in [festivals,people,guilds] { XCTAssertTrue(tab.waitForExistence(timeout:15) && tab.isHittable) }
        XCTAssertTrue(festivals.isSelected)
        assertTabAccountPlacement(openSettings:true,before:["tabs.festival.list"])
        let list=app.buttons["tabs.festival.list"],map=app.buttons["tabs.festival.map"]
        XCTAssertTrue(list.waitForExistence(timeout:10)); list.tap()
        let row=app.buttons.matching(NSPredicate(format:"label CONTAINS %@",festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout:15))
        XCTAssertTrue(map.exists && map.isHittable)
        assertTabAccountPlacement("festival-browser.account",before:["festival-browser.options","tabs.festival.map"])
        row.tap()
        let back=festivalDetailBackButton
        XCTAssertTrue(back.waitForExistence(timeout:10));back.tap()
        XCTAssertTrue(row.waitForExistence(timeout:10))
        guildShot("Native Festivals tab list and toolbar")
        map.tap()
        XCTAssertTrue(app.buttons["festival-map.style"].waitForExistence(timeout:10))
        guildShot("Native Festivals tab map")
        people.tap()
        XCTAssertTrue(people.isSelected)
        XCTAssertFalse(app.buttons["people.close"].exists,"A tab is not a modal sheet")
        let person=app.buttons["people.person.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(person.waitForExistence(timeout:15))
        assertTabAccountPlacement(openSettings:true,before:["friends.add"])
        guildShot("Native People tab friends and parties")
        person.tap()
        let locate=app.buttons["people.show-on-map"]
        XCTAssertTrue(locate.waitForExistence(timeout:10))
        XCTAssertTrue(locate.isEnabled,"Only an active incoming location grant exposes map navigation")
        XCTAssertFalse(app.buttons["people.stop"].exists,"Locating a friend must not start a share")
        scrollTo(locate,requiresFullVisibility:false);locate.tap()
        XCTAssertTrue(festivals.isSelected)
        let pin=app.buttons["people.pin.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(pin.waitForExistence(timeout:15))
        XCTAssertTrue(pin.isHittable,"The authorized friend must be visible in the map tab")
        XCTAssertFalse(app.buttons["festival-map.stop-sharing"].exists)
        guilds.tap()
        XCTAssertTrue(app.staticTexts["No Guilds Yet"].waitForExistence(timeout:15))
        let joinGuild=app.buttons["guild.empty.join"]
        XCTAssertTrue(joinGuild.exists && joinGuild.isEnabled)
        XCTAssertGreaterThan(nativeBluePillHeight(joinGuild),15,"The native Guilds Join action must render its visible blue face in dark mode")
        assertTabAccountPlacement(openSettings:true,before:["guild.add"])
        assertNeutralToolbarSymbol(app.buttons["guild.add"],light:false)
        guildShot("Native Guilds tab empty join or create")
        people.tap()
        XCTAssertTrue(locate.waitForExistence(timeout:10),"The People navigation stack survives tab switches")
        XCTAssertFalse(app.buttons["people.close"].exists)
        let share=app.buttons["people.share"]
        scrollTo(share,requiresFullVisibility:false);share.tap()
        let consent=app.alerts["Share your location?"]
        XCTAssertTrue(consent.waitForExistence(timeout:10))
        tapNativeAlertAction(consent,label:"Share Location")
        XCTAssertTrue(app.buttons["people.stop"].waitForExistence(timeout:15))
        guilds.tap()
        let globalStop=app.buttons["tabs.stop-sharing"]
        XCTAssertTrue(globalStop.waitForExistence(timeout:10) && globalStop.isHittable,
                      "A foreground share has an obvious stop action across tabs")
        globalStop.tap()
        expectation(for:NSPredicate {_,_ in !globalStop.exists},evaluatedWith:nil)
        waitForExpectations(timeout:10)
        people.tap()
        XCTAssertTrue(share.waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["people.stop"].exists)
    }

    func testNativeTabsPrimaryGuildAndIndependentNavigationAtAccessibilitySize() {
        launch("guild-primary-route-known",largeText:true,tabs:true)
        let festivals=renfoTab("Festivals"),people=renfoTab("People"),guilds=renfoTab("Guilds")
        XCTAssertTrue(guilds.waitForExistence(timeout:15) && guilds.isHittable)
        guilds.tap()
        let name=guildHeader("Selected Guild")
        let feed=guildSegment("Feed")
        XCTAssertTrue(name.waitForExistence(timeout:20))
        XCTAssertTrue(feed.waitForExistence(timeout:15) && feed.isSelected)
        XCTAssertTrue(app.buttons["guild.detail.manage"].waitForExistence(timeout:20))
        XCTAssertFalse(app.buttons["BackButton"].firstMatch.exists,"Primary guild is a native tab root, not a hidden push")
        assertTabAccountPlacement()
        guildShot("Native primary Guild root accessibility")
        selectGuildSegment("Members")
        XCTAssertTrue(app.buttons["guild.members.add"].waitForExistence(timeout:15))
        guildShot("Native Guild Members tab accessibility")
        people.tap()
        XCTAssertTrue(app.staticTexts["People Unavailable"].waitForExistence(timeout:15))
        XCTAssertTrue(people.isSelected)
        festivals.tap()
        XCTAssertTrue(app.buttons["festival-map.style"].waitForExistence(timeout:10))
        XCTAssertTrue(festivals.isSelected)
        guilds.tap()
        XCTAssertTrue(name.waitForExistence(timeout:15))
        XCTAssertTrue(guildSegment("Members").isSelected,"Guild section selection survives tab navigation")
    }

    func testNativeTabsGuestEntryAndExistingUnifiedPreference() {
        launch("guest",tabs:true)
        let people=renfoTab("People"),guilds=renfoTab("Guilds"),festivals=renfoTab("Festivals")
        XCTAssertTrue(people.waitForExistence(timeout:15))
        people.tap()
        XCTAssertTrue(app.staticTexts["Sign in to use People"].waitForExistence(timeout:10))
        assertTabAccountPlacement()
        XCTAssertTrue(app.buttons["Sign In"].isEnabled)
        guilds.tap()
        XCTAssertTrue(app.staticTexts["Sign in to use Guilds"].waitForExistence(timeout:10))
        assertTabAccountPlacement()
        XCTAssertTrue(app.buttons["Sign In"].isEnabled)
        festivals.tap()
        XCTAssertTrue(app.buttons["tabs.account"].waitForExistence(timeout:10))
        app.buttons["tabs.account"].tap()
        let preference=app.descendants(matching:.any)["settings.default-view"].firstMatch
        XCTAssertTrue(preference.waitForExistence(timeout:10))
        scrollTo(preference,requiresFullVisibility:false)
        preference.tap()
        let unified=app.buttons["Unified"]
        XCTAssertTrue(unified.waitForExistence(timeout:10));unified.tap()
        let account=app.buttons["festival-browser.account"]
        XCTAssertTrue(account.waitForExistence(timeout:15),"Unified still presents its existing native map sheet")
        XCTAssertFalse(renfoTab("People").exists)
    }

    func testNativeTabsPeopleRecoveryAndWideLayout() {
        defer { XCUIDevice.shared.orientation = .portrait }
        launch("people-granted-map",light:true,tabs:true,tabsRetry:true)
        let people=renfoTab("People"),guilds=renfoTab("Guilds"),festivals=renfoTab("Festivals")
        XCTAssertTrue(people.waitForExistence(timeout:15));people.tap()
        XCTAssertTrue(app.staticTexts["Unable to Load People"].waitForExistence(timeout:15))
        XCTAssertFalse(app.buttons["people.person.22222222-2222-4222-8222-222222222222"].exists)
        guildShot("Native People tab recoverable availability error")
        let retry=app.buttons["Retry"]
        XCTAssertTrue(retry.exists && retry.isEnabled);retry.tap()
        let person=app.buttons["people.person.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(person.waitForExistence(timeout:15))
        XCUIDevice.shared.orientation = .landscapeLeft
        expectation(for:NSPredicate {_,_ in self.app.frame.width > self.app.frame.height},evaluatedWith:nil)
        waitForExpectations(timeout:10)
        XCTAssertTrue(people.isSelected && person.exists)
        assertTabAccountPlacement(before:["friends.add"])
        guildShot("Native People tab wide layout")
        festivals.tap()
        XCTAssertTrue(app.buttons["tabs.festival.list"].waitForExistence(timeout:10))
        XCTAssertTrue(app.buttons["festival-map.style"].isHittable)
        assertTabAccountPlacement(before:["tabs.festival.list"])
        let wideStyle=app.buttons["festival-map.style"]
        let wideLocation=app.buttons["festival-map.location"]
        let wideCheckIn=app.buttons["festival-map.check-in"]
        let wideSearchButton=app.buttons.matching(NSPredicate(format:"label == %@ OR label == %@","Search","Search Festivals")).firstMatch
        let wideSearchField=app.searchFields.firstMatch
        let wideSearch = wideSearchButton.exists && wideSearchButton.isHittable ? wideSearchButton : wideSearchField
        XCTAssertTrue(wideSearch.waitForExistence(timeout:10) && wideSearch.isHittable,"Native search remains accessible in wide layout")
        let nativeRail=abs(festivals.frame.midX-guilds.frame.midX)<16 && abs(festivals.frame.midY-guilds.frame.midY)>40
        if nativeRail {
            assertTabAccountPlacement(before:["tabs.festival.list","festival-map.style","festival-map.location","festival-map.check-in"])
            XCTAssertTrue(wideStyle.isHittable && wideLocation.isHittable && wideCheckIn.isHittable,"Direct map actions remain on the Duo rail")
            XCTAssertGreaterThan(abs(wideSearch.frame.midX-wideStyle.frame.midX),48,"Search remains outside the Duo rail")
        }
        for tab in [festivals,people,guilds] {
            let overlap=tab.frame.intersection(wideSearch.frame)
            XCTAssertTrue(overlap.isNull || overlap.width<=2 || overlap.height<=2,"Search must not overlap destinations")
        }
        guildShot("Native Festivals tab wide map")
        guilds.tap()
        XCTAssertTrue(app.staticTexts["No Guilds Yet"].waitForExistence(timeout:15))
        XCTAssertTrue(guilds.isSelected)
        assertTabAccountPlacement()
        XCUIDevice.shared.orientation = .portrait
        expectation(for:NSPredicate {_,_ in self.app.frame.height > self.app.frame.width},evaluatedWith:nil)
        waitForExpectations(timeout:10)
        let joinGuild=app.buttons["guild.empty.join"]
        XCTAssertTrue(joinGuild.waitForExistence(timeout:10) && joinGuild.isHittable)
        XCTAssertGreaterThan(nativeBluePillHeight(joinGuild),15,"The native Guilds Join action must render its visible blue face in light mode")
        assertNeutralToolbarSymbol(app.buttons["guild.add"],light:true)
    }


    func testFestivalAttendanceExplicitVisibilityAndInterruptedReceipt() {
        launch("attendance",tabs:true,tabsMapMarker:true)
        let list=app.buttons["tabs.festival.list"]
        XCTAssertTrue(list.waitForExistence(timeout:15));list.tap()
        let row=app.buttons.matching(NSPredicate(format:"label CONTAINS %@",festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout:15));row.tap()
        let entry=app.buttons["festival.attendance"]
        scrollTo(entry);entry.tap()
        let retry=app.buttons["attendance.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout:15))
        XCTAssertFalse(app.buttons["attendance.save"].exists)
        retry.tap()
        let save=app.buttons["attendance.save"],picker=app.buttons["attendance.visibility"]
        XCTAssertTrue(save.waitForExistence(timeout:15))
        scrollTo(picker)
        // Native SwiftUI menu rows on this runtime report the selected
        // text in the accessibility label (and visible child), not value.
        XCTAssertEqual(picker.label,"Visible To, Only Me","New plans must be Private by default")
        XCTAssertTrue(picker.staticTexts["Only Me"].exists,"The private option must also be visible in the actual row")
        XCTAssertFalse(picker.staticTexts["Friends"].exists,"A new plan must not display the shared option as selected")
        guildShot("Attendance default private and dates")
        scrollTo(save);save.tap()
        XCTAssertTrue(retry.waitForExistence(timeout:15),"Interrupted write must not display success")
        retry.tap()
        let retryWrite=app.buttons["attendance.retry-write"]
        XCTAssertTrue(retryWrite.waitForExistence(timeout:15));scrollTo(retryWrite);retryWrite.tap()
        let notice=app.descendants(matching:.any).matching(identifier:"attendance.success").firstMatch
        XCTAssertTrue(notice.waitForExistence(timeout:15))
        scrollTo(picker);picker.tap()
        XCTAssertTrue(app.buttons["Friends"].waitForExistence(timeout:10));app.buttons["Friends"].tap()
        XCTAssertTrue(save.isEnabled);scrollTo(save);save.tap()
        let plan=app.buttons["attendance.plan"].firstMatch
        XCTAssertTrue(plan.waitForExistence(timeout:15));scrollTo(plan)
        XCTAssertTrue(plan.label.contains("Friends"))
        let friend=app.descendants(matching:.any).matching(identifier:"attendance.friend").firstMatch
        scrollTo(friend);XCTAssertTrue(friend.exists)
        guildShot("Attendance shared friend plans")
        let remove=app.buttons["attendance.remove"]
        scrollTo(remove);remove.tap()
        XCTAssertTrue(save.waitForExistence(timeout:15))
        expectation(for:NSPredicate(format:"label == 'Add Plan'"),evaluatedWith:save)
        waitForExpectations(timeout:15)
        XCTAssertFalse(plan.exists)
    }

    func testFestivalDetailWeatherLoadingKeepsNativeRowStable() {
        launch("guest",tabs:true,tabsMapMarker:true,weatherStability:true)
        let list=app.buttons["tabs.festival.list"]
        XCTAssertTrue(list.waitForExistence(timeout:15));list.tap()
        let festivalRow=app.buttons.matching(NSPredicate(format:"label CONTAINS %@",festival)).firstMatch
        XCTAssertTrue(festivalRow.waitForExistence(timeout:15));festivalRow.tap()
        let loading=app.descendants(matching:.any).matching(identifier:"festival.weather.loading").firstMatch
        let forecast=app.descendants(matching:.any).matching(identifier:"festival.weather.forecast").firstMatch
        XCTAssertTrue(loading.waitForExistence(timeout:10),"The weather slot should appear before data arrives")
        // A ProgressView is visible but deliberately noninteractive; XCTest
        // reports isHittable=false even when its rendered frame is on screen.
        // Verify the actual visible bounds instead of scrolling it as a button.
        let weatherLabel = app.staticTexts["Weather"].firstMatch
        if !app.frame.contains(loading.frame) { scrollTo(weatherLabel) }
        XCTAssertTrue(loading.exists && !forecast.exists,"Capture the real pending state, not settled weather")
        let loadingFrame=loading.frame
        XCTAssertFalse(loadingFrame.isEmpty)
        XCTAssertTrue(app.frame.contains(loadingFrame))
        XCTAssertGreaterThanOrEqual(loadingFrame.minY,app.navigationBars.allElementsBoundByIndex.last?.frame.maxY ?? 0)
        XCTAssertLessThan(loadingFrame.maxY,app.staticTexts["ui.fixture-transport"].frame.minY)
        let before=loadingFrame.midY
        guildShot("Festival detail stable weather loading")
        let release=app.buttons["ui.release-weather"]
        let reads=app.staticTexts["ui.weather-reads"]
        XCTAssertTrue(release.waitForExistence(timeout:10) && release.isHittable)
        XCTAssertEqual(reads.value as? String,"1","Exactly one pending weather request")
        release.tap()
        XCTAssertTrue(forecast.waitForExistence(timeout:35))
        XCTAssertFalse(loading.exists)
        XCTAssertTrue(app.frame.contains(forecast.frame) && !forecast.frame.isEmpty)
        XCTAssertEqual(forecast.frame.midY,before,accuracy:10,"The weather row should not insert or move the surrounding content")
        guildShot("Festival detail stable weather forecast")
        festivalDetailBackButton.tap()
        XCTAssertTrue(festivalRow.waitForExistence(timeout:10));festivalRow.tap()
        XCTAssertTrue(forecast.waitForExistence(timeout:10),"A confirmed forecast is cached for this place")
        XCTAssertFalse(loading.exists)
        scrollTo(forecast,requiresFullVisibility:false)
        XCTAssertEqual(reads.value as? String,"1","Reopening the same place uses the confirmed cached weather")
        guildShot("Festival detail cached forecast on reentry")
    }

    func testNativeTabsFullScreenMapControlsAndSearch() {
        launch("guest",tabs:true,tabsMapMarker:true)
        let list=app.buttons["tabs.festival.list"],map=app.buttons["tabs.festival.map"]
        let style=app.buttons["festival-map.style"],location=app.buttons["festival-map.location"],checkIn=app.buttons["festival-map.check-in"]
        XCTAssertTrue(list.waitForExistence(timeout:15))
        for control in [style,location,checkIn] {XCTAssertTrue(control.waitForExistence(timeout:10) && control.isHittable)}
        XCTAssertEqual(app.buttons.matching(identifier:"festival-map.style").count,1)
        XCTAssertEqual(app.buttons.matching(identifier:"festival-map.location").count,1)
        XCTAssertEqual(app.buttons.matching(identifier:"festival-map.check-in").count,1)
        XCTAssertFalse(app.navigationBars["Festivals"].exists,"Full-screen map does not repeat its tab title")
        assertTabAccountPlacement(before:["tabs.festival.list","festival-map.style","festival-map.location","festival-map.check-in"])
        let vertical=abs(style.frame.midX-location.frame.midX)<16
        if vertical {
            XCTAssertLessThan(style.frame.midY,location.frame.midY)
            XCTAssertLessThan(abs(location.frame.midY-style.frame.midY),64)
        } else {
            XCTAssertEqual(style.frame.midY,location.frame.midY,accuracy:5)
            XCTAssertLessThan(abs(location.frame.midX-style.frame.midX),64)
            XCTAssertLessThan(style.frame.midY,app.frame.midY)
        }
        guildShot("Native full-screen map toolbar")
        let original=style.label
        XCTAssertTrue(["Map style: Standard","Map style: Satellite"].contains(original))
        let changed=original == "Map style: Standard" ? "Map style: Satellite":"Map style: Standard"
        style.tap()
        XCTAssertTrue(style.waitForExistence(timeout:10))
        XCTAssertEqual(style.label,changed,"The toolbar announces the current map style")
        list.tap()
        XCTAssertTrue(map.waitForExistence(timeout:10));map.tap()
        XCTAssertTrue(style.waitForExistence(timeout:10))
        XCTAssertEqual(style.label,changed,"Tabs Map/List keeps the chosen map style")
        style.tap()
        XCTAssertEqual(style.label,original)
        let idleSearch=app.buttons["tabs.map.search.open"]
        XCTAssertTrue(idleSearch.waitForExistence(timeout:10) && idleSearch.isHittable)
        XCTAssertEqual(app.buttons.matching(identifier:"tabs.map.search.open").count,1)
        XCTAssertLessThan(idleSearch.frame.midY,app.frame.midY)
        if vertical {
            XCTAssertGreaterThan(abs(idleSearch.frame.midX-style.frame.midX),48,"Search must not occupy the native Duo rail")
        }
        for title in ["Festivals","People","Guilds"] {
            let tab=renfoTab(title)
            XCTAssertTrue(tab.exists)
            let overlap=tab.frame.intersection(idleSearch.frame)
            XCTAssertTrue(overlap.isNull || overlap.width<=2 || overlap.height<=2,"Search does not overlap \(title)")
        }
        idleSearch.tap()
        let search=app.textFields["tabs.map.search.query"]
        XCTAssertTrue(search.waitForExistence(timeout:10) && search.isHittable)
        XCTAssertTrue(app.frame.contains(search.frame))
        XCTAssertGreaterThan(search.frame.width,140,"Actual visible horizontal text input, not a collapsed icon")
        search.tap(); search.typeText("Texas")
        XCTAssertEqual(search.value as? String,"Texas")
        app.buttons["tabs.map.search.submit"].tap()
        XCTAssertTrue(idleSearch.waitForExistence(timeout:10) && idleSearch.isHittable)
        XCTAssertFalse(search.exists)
        for control in [style,location,checkIn,list] { XCTAssertTrue(control.exists && control.isHittable) }
        assertTabAccountPlacement(before:["tabs.festival.list","festival-map.style","festival-map.location","festival-map.check-in"])
        XCTAssertTrue(renfoTab("Festivals").isSelected)
        idleSearch.tap()
        XCTAssertTrue(search.waitForExistence(timeout:10) && search.isHittable)
        XCTAssertEqual(search.value as? String,"Texas","Submitted query retained")
        search.tap(); search.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue,count:5))
        search.typeText("Fixture Renaissance")
        XCTAssertEqual(search.value as? String,"Fixture Renaissance")
        let result=app.buttons.matching(NSPredicate(format:"identifier BEGINSWITH %@ AND label CONTAINS %@","tabs.map.search.result.",festival)).firstMatch
        XCTAssertTrue(result.waitForExistence(timeout:15) && result.isHittable)
        guildShot("Native map search results")
        result.tap()
        let close=app.buttons["tabs.festival.detail.close"]
        XCTAssertTrue(close.waitForExistence(timeout:15) && app.buttons["Sheet Grabber"].exists)
        guildShot("Native map search opens festival detail")
        close.tap()
        XCTAssertTrue(checkIn.waitForExistence(timeout:10));checkIn.tap()
        XCTAssertTrue(app.navigationBars["Festival Check-In"].waitForExistence(timeout:10))
        let checkInClose=app.navigationBars["Festival Check-In"].buttons["Close"]
        XCTAssertTrue(checkInClose.exists && checkInClose.isHittable);checkInClose.tap()
        XCTAssertTrue(list.waitForExistence(timeout:10))
    }

    func testNativeTabsMapSearchAtAccessibilitySizeAndCancel() {
        launch("guest",largeText:true,tabs:true,tabsMapMarker:true)
        let open=app.buttons["tabs.map.search.open"]
        XCTAssertTrue(open.waitForExistence(timeout:15) && open.isHittable)
        open.tap()
        let field=app.textFields["tabs.map.search.query"]
        XCTAssertTrue(field.waitForExistence(timeout:10) && field.isHittable)
        XCTAssertTrue(app.frame.contains(field.frame))
        XCTAssertGreaterThan(field.frame.width,140)
        field.tap(); field.typeText("NoSuchFixtureZZZ")
        XCTAssertEqual(field.value as? String,"NoSuchFixtureZZZ")
        XCTAssertFalse(app.buttons.matching(NSPredicate(format:"identifier BEGINSWITH %@","tabs.map.search.result.")).firstMatch.exists)
        app.buttons["tabs.map.search.cancel"].tap()
        XCTAssertTrue(open.waitForExistence(timeout:10) && open.isHittable)
        open.tap()
        XCTAssertTrue(field.waitForExistence(timeout:10) && field.isHittable)
        XCTAssertNotEqual(field.value as? String,"NoSuchFixtureZZZ","Cancel must not commit the query")
        app.buttons["tabs.map.search.cancel"].tap()
        XCTAssertTrue(open.waitForExistence(timeout:10) && open.isHittable)
        XCTAssertEqual(app.buttons.matching(identifier:"tabs.map.search.open").count,1)
    }

    func testNativeTabsFestivalMarkerSheetAndRememberedMapList() {
        launch("guest",tabs:true,tabsMapMarker:true)
        let list=app.buttons["tabs.festival.list"],map=app.buttons["tabs.festival.map"]
        let close=app.buttons["tabs.festival.detail.close"]
        // Actual MapKit's accessible point feature, confirmed in the simulator
        // tree, is more reliable than an optional projection before layout.
        let projection=app.maps.firstMatch.descendants(matching:.other).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@", "VKPointFeature",festival)).firstMatch
        func projectedPoint()->CGPoint? {
            guard projection.exists else{return nil}
            let frame=projection.frame
            guard !frame.isEmpty,frame.midX.isFinite,frame.midY.isFinite else{return nil}
            return CGPoint(x:frame.midX,y:frame.midY)
        }
        func tapMarker() {
            XCTAssertTrue(projection.waitForExistence(timeout:15))
            guard let point=projectedPoint() else {XCTFail("Missing MapKit marker projection");return}
            XCTAssertTrue(app.frame.contains(point))
            // Native Marker is bottom-anchored; tap the actual crown face.
            app.coordinate(withNormalizedOffset:CGVector(dx:0,dy:0))
                .withOffset(CGVector(dx:point.x-app.frame.minX,dy:point.y-app.frame.minY-16)).tap()
            XCTAssertTrue(close.waitForExistence(timeout:12),"Map marker must present the native detail sheet")
            XCTAssertTrue(close.isHittable)
            XCTAssertTrue(app.buttons["Sheet Grabber"].exists,"Map details are a native sheet, not a navigation push")
        }
        XCTAssertTrue(list.waitForExistence(timeout:10))
        tapMarker()
        guildShot("Native Festivals map marker detail sheet")
        close.tap()
        XCTAssertTrue(list.waitForExistence(timeout:10) && list.isHittable)
        tapMarker()
        close.tap()
        XCTAssertTrue(projection.waitForExistence(timeout:10))
        guard let initial=projectedPoint() else{XCTFail("Missing initial map camera");return}
        let start=app.coordinate(withNormalizedOffset:CGVector(dx:0.45,dy:0.38))
        let end=app.coordinate(withNormalizedOffset:CGVector(dx:0.58,dy:0.46))
        start.press(forDuration:0.1,thenDragTo:end)
        let moved=XCTNSPredicateExpectation(predicate:NSPredicate {_,_ in
            guard let point=projectedPoint() else{return false}
            return hypot(point.x-initial.x,point.y-initial.y)>20
        },object:nil)
        XCTAssertEqual(XCTWaiter.wait(for:[moved],timeout:10),.completed)
        guard let panned=projectedPoint() else{XCTFail("Missing moved map camera");return}
        list.tap()
        XCTAssertTrue(map.waitForExistence(timeout:10))
        XCTAssertTrue(app.buttons.matching(NSPredicate(format:"label CONTAINS %@",festival)).firstMatch.waitForExistence(timeout:10))
        map.tap()
        XCTAssertTrue(list.waitForExistence(timeout:10))
        let restored=XCTNSPredicateExpectation(predicate:NSPredicate {_,_ in
            guard let point=projectedPoint() else{return false}
            return hypot(point.x-panned.x,point.y-panned.y)<=14
        },object:nil)
        XCTAssertEqual(XCTWaiter.wait(for:[restored],timeout:20),.completed,"Returning to the map restores its actual camera")
        list.tap()
        XCTAssertTrue(map.waitForExistence(timeout:10))
        app.terminate();app.launch()
        XCTAssertTrue(map.waitForExistence(timeout:15),"The real saved Map/List choice survives a cold relaunch")
        XCTAssertFalse(list.exists)
        guildShot("Native Festivals list remembered after relaunch")
        map.tap()
        XCTAssertTrue(list.waitForExistence(timeout:10))
        app.terminate();app.launch()
        XCTAssertTrue(list.waitForExistence(timeout:15),"The real saved map choice also survives relaunch")
        XCTAssertFalse(map.exists)
    }

    func testNativeTabsFriendsEmptyPrimaryActionContrast() {
        for light in [false,true] {
            launch("people-granted-map",light:light,tabs:true,tabsEmptyFriends:true)
            let people=renfoTab("People")
            XCTAssertTrue(people.waitForExistence(timeout:15));people.tap()
            XCTAssertTrue(app.staticTexts["No Friends Yet"].waitForExistence(timeout:15))
            XCTAssertFalse(app.buttons["Manage Friends"].exists,"Friends are directly in the People tab")
            XCTAssertTrue(app.buttons["friends.add"].exists)
            assertTabAccountPlacement(before:["friends.add"])
            assertNeutralToolbarSymbol(app.buttons["friends.add"],light:light)
            XCTAssertTrue(app.buttons["parties.create.open"].exists && app.buttons["parties.join.open"].exists)
            let add=app.buttons["friends.empty.add"]
            XCTAssertTrue(add.waitForExistence(timeout:10) && add.isHittable && add.isEnabled)
            XCTAssertGreaterThan(nativeBluePillHeight(add),15,"Add Friend must retain the readable native blue primary face")
            guildShot(light ? "Native People Add Friend empty light" : "Native People Add Friend empty dark")
            add.tap()
            XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout:10))
            if !light {
                let search=app.searchFields.firstMatch
                search.tap();search.typeText("f")
                XCTAssertEqual(search.value as? String,"f")
                let settings=XCUIApplication(bundleIdentifier:"com.apple.Preferences")
                settings.activate();XCTAssertTrue(settings.wait(for:.runningForeground,timeout:20))
                let background=XCTNSPredicateExpectation(predicate:NSPredicate {_,_ in self.app.state == .runningBackground || self.app.state == .runningBackgroundSuspended},object:nil)
                XCTAssertEqual(XCTWaiter.wait(for:[background],timeout:20),.completed)
                app.activate();XCTAssertTrue(app.wait(for:.runningForeground,timeout:20))
                XCTAssertTrue(search.waitForExistence(timeout:20),"Direct People Add Friend draft survives a real app switch")
                XCTAssertEqual(search.value as? String,"f")
            }
            closeAddFriendSheet()
            XCTAssertTrue(add.waitForExistence(timeout:10))
            XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
            app.terminate()
        }
    }


    func testNativeTabsPeopleHubShowsFriendsAndRequestsWithoutLocationConsent() {
        launch("people-granted-map",tabs:true,tabsFriendHub:true)
        let people=renfoTab("People")
        XCTAssertTrue(people.waitForExistence(timeout:15));people.tap()
        let live=app.buttons["people.person.22222222-2222-4222-8222-222222222222"]
        let quiet=app.buttons["people.person.77777777-7777-4777-8777-777777777777"]
        let incoming=app.buttons["friends.accept.88888888-8888-4888-8888-888888888888"]
        XCTAssertTrue(live.waitForExistence(timeout:15) && quiet.waitForExistence(timeout:15))
        XCTAssertTrue(incoming.waitForExistence(timeout:10) && incoming.isEnabled)
        XCTAssertFalse(app.buttons["Manage Friends"].exists)
        XCTAssertTrue(app.buttons["friends.add"].exists && app.buttons["parties.create.open"].exists)
        XCTAssertTrue(live.label.contains("Approximate location live"))
        XCTAssertTrue(quiet.label.contains("Not sharing location"),"An accepted friend is visible without sharing")
        XCTAssertLessThan(incoming.frame.minY,live.frame.minY,"Requests must be before accepted friends")
        guildShot("Native People hub direct friends and incoming request")
        quiet.tap()
        let share=app.buttons["people.share"],locate=app.buttons["people.show-on-map"]
        XCTAssertTrue(share.waitForExistence(timeout:10))
        XCTAssertTrue(locate.exists && !locate.isEnabled)
        XCTAssertFalse(app.buttons["people.stop"].exists,"Viewing a friend never grants location access")
        XCTAssertTrue(app.buttons["friends.detail.actions"].exists,"Friend management remains on the direct profile")
        assertNeutralToolbarSymbol(app.buttons["friends.detail.actions"],light:false)
        guildShot("Native People hub nonsharing friend details")
        let back=app.navigationBars.buttons.matching(NSPredicate(format:"label IN %@ OR identifier IN %@",["Back","People"],["Back","People"])).firstMatch
        XCTAssertTrue(back.waitForExistence(timeout:10));back.tap()
        XCTAssertTrue(incoming.waitForExistence(timeout:10));incoming.tap()
        let accepted=app.buttons["people.person.88888888-8888-4888-8888-888888888888"]
        XCTAssertTrue(accepted.waitForExistence(timeout:15),"Accept moves the request into the direct Friends section")
        XCTAssertFalse(incoming.exists)
        XCTAssertFalse(app.buttons["tabs.stop-sharing"].exists)
        guildShot("Native People hub accepted request")
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
    }


    func testNativeTabsFriendFocusPreservesBrowsingPreferenceAndRevocation() {
        launch("people-granted-map",tabs:true,tabsFriendFocus:true)
        let list=app.buttons["tabs.festival.list"],map=app.buttons["tabs.festival.map"]
        let festivalMarker=app.maps.firstMatch.descendants(matching:.other).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@", "VKPointFeature",festival)).firstMatch
        let people=renfoTab("People")
        let person=app.buttons["people.person.22222222-2222-4222-8222-222222222222"]
        let locate=app.buttons["people.show-on-map"]
        let pin=app.buttons["people.pin.22222222-2222-4222-8222-222222222222"]
        func focusFromList() {
            XCTAssertTrue(map.waitForExistence(timeout:15) && map.isHittable)
            people.tap()
            if !locate.exists {XCTAssertTrue(person.waitForExistence(timeout:15));person.tap()}
            XCTAssertTrue(locate.waitForExistence(timeout:15) && locate.isEnabled)
            scrollTo(locate,requiresFullVisibility:false);locate.tap()
            XCTAssertTrue(list.waitForExistence(timeout:15))
            XCTAssertTrue(pin.waitForExistence(timeout:15) && pin.isHittable)
            XCTAssertFalse(app.buttons["tabs.stop-sharing"].exists,"Viewing a grant is not outgoing consent")
        }
        XCTAssertTrue(list.waitForExistence(timeout:10))
        XCTAssertTrue(festivalMarker.waitForExistence(timeout:15),"The ordinary camera begins on the synthetic festival, not the friend")
        list.tap()
        focusFromList()
        guildShot("Native temporary authorized friend focus")
        let revoke=app.buttons["ui.revoke-friend-focus"]
        XCTAssertTrue(revoke.waitForExistence(timeout:10) && revoke.isHittable)
        revoke.tap()
        XCTAssertTrue(map.waitForExistence(timeout:20),"Revoking the grant returns to the saved List")
        XCTAssertFalse(pin.exists)
        map.tap()
        XCTAssertTrue(festivalMarker.waitForExistence(timeout:15),"Reopening Map returns to the independent festival camera")
        guildShot("Native browsing camera restored after friend revocation")
        list.tap();XCTAssertTrue(map.waitForExistence(timeout:10))
        app.terminate();app.launch()
        // New synthetic process renews the initial fixture grant; the List
        // preference is the same persisted isolated UserDefaults suite.
        focusFromList()
        let settings=XCUIApplication(bundleIdentifier:"com.apple.Preferences")
        settings.activate();XCTAssertTrue(settings.wait(for:.runningForeground,timeout:20))
        let background=XCTNSPredicateExpectation(predicate:NSPredicate {_,_ in self.app.state == .runningBackground || self.app.state == .runningBackgroundSuspended},object:nil)
        XCTAssertEqual(XCTWaiter.wait(for:[background],timeout:20),.completed)
        app.activate();XCTAssertTrue(app.wait(for:.runningForeground,timeout:20))
        XCTAssertTrue(map.waitForExistence(timeout:20),"Returning from background discards temporary friend focus")
        XCTAssertFalse(pin.exists)
        app.terminate();app.launch()
        XCTAssertTrue(map.waitForExistence(timeout:20),"Temporary map focus never changes the saved List preference")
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


    func testFestivalSearchParityWithCachedFeedAndLargeText() {
        for large in [false,true] {
            launch("festival-search-parity",largeText:large)
            XCTAssertTrue(app.staticTexts["Unable to Refresh Festivals"].waitForExistence(timeout:10))
            let search=app.searchFields.firstMatch
            if !search.exists {app.swipeDown()}
            XCTAssertTrue(search.waitForExistence(timeout:10));search.tap()
            let ash=app.buttons.matching(NSPredicate(format:"label CONTAINS %@","Ashen Faire")).firstMatch
            let birch=app.buttons.matching(NSPredicate(format:"label CONTAINS %@","Birch Faire")).firstMatch
            let closed=app.buttons.matching(NSPredicate(format:"label CONTAINS %@","Closed Faire")).firstMatch
            var previous=""
            func query(_ value:String) {
                search.typeText(String(repeating:XCUIKeyboardKey.delete.rawValue,count:previous.count)+value)
                previous=value
            }
            // Query a city, a full state name from the code-only old cached
            // feed, a state code and the status visible in native Renfo.
            let rows=[ash,birch,closed]
            for (value,index) in [("Denton",0),("Texas",0),("TX",0),("Upcoming",0),("Oregon",1),("Discontinued",2)] {
                let match=rows[index]
                query(value);XCTAssertTrue(match.waitForExistence(timeout:10),"Cached search must match \(value)")
                scrollTo(match,requiresFullVisibility:false);XCTAssertTrue(match.isHittable)
                if !large && value=="Texas" {guildShot("Festival search matches full state from cache")}
                if large && value=="Denton" {guildShot("Festival search city accessibility")}
                for (otherIndex,other) in rows.enumerated() where otherIndex != index {XCTAssertFalse(other.exists)}
            }
            query("NoFixtureMatch")
            XCTAssertTrue(app.staticTexts["No Matching Festivals"].waitForExistence(timeout:10))
            XCTAssertTrue(app.staticTexts["Try another name, city, state, or status."].exists)
            query(" ")
            XCTAssertTrue(ash.waitForExistence(timeout:10),"Whitespace is not a search filter")
            query("Denton")
            XCTAssertTrue(ash.waitForExistence(timeout:10))
            scrollTo(ash,requiresFullVisibility:false);XCTAssertTrue(ash.isHittable)
            // Even with AX5 and the keyboard visible, cached results come
            // first; the full refresh warning and real Retry remain reachable.
            let cachedWarning=app.staticTexts["Unable to Refresh Festivals"]
            let retry=app.buttons["Retry"]
            if cachedWarning.exists {XCTAssertGreaterThan(cachedWarning.frame.minY,ash.frame.maxY-1)}
            // The common scroll helper starts at 70% of the screen, which
            // is inside the focused search keyboard on an AX-size phone.
            // Submit the native query when the keyboard offers Search; it
            // dismisses the keyboard without clearing the filter. Otherwise
            // drag within the real list viewport above the keyboard.
            let keyboard=app.keyboards.firstMatch
            let submit=keyboard.buttons["Search"]
            if keyboard.exists && submit.exists && submit.isHittable {submit.tap()}
            for _ in 0..<10 {
                if retry.exists && retry.isHittable {break}
                let collection=app.collectionViews.firstMatch
                XCTAssertTrue(collection.exists)
                let navBottom=app.navigationBars.allElementsBoundByIndex.last?.frame.maxY ?? app.frame.minY
                let keyboardTop=keyboard.exists ? keyboard.frame.minY : app.frame.maxY
                let visibleTop=max(navBottom,collection.frame.minY)
                let visibleBottom=min(keyboardTop,collection.frame.maxY,app.frame.maxY)
                XCTAssertGreaterThan(visibleBottom-visibleTop,40,"There must be usable native list space above the keyboard")
                guard visibleBottom-visibleTop>40 else {break}
                let centerX=collection.frame.midX
                func point(_ y:CGFloat)->XCUICoordinate {
                    app.coordinate(withNormalizedOffset:CGVector(dx:(centerX-app.frame.minX)/app.frame.width,
                                                                 dy:(y-app.frame.minY)/app.frame.height))
                }
                point(visibleBottom-12).press(forDuration:0.06,thenDragTo:point(visibleTop+12))
            }
            XCTAssertTrue(retry.exists && retry.isHittable && retry.isEnabled)
            XCTAssertTrue(cachedWarning.exists || app.staticTexts["Showing previously loaded festivals."].exists)
            XCTAssertEqual(search.value as? String,"Denton","Native dismissal and scrolling must retain the actual query")
            if large {guildShot("Cached search refresh warning remains reachable")}
            app.terminate()
        }
    }

    func testHideDiscontinuedPreferenceFiltersCatalogAndMapAcrossRelaunch() {
        launch("festival-filter-map")
        // The probe is the actual MapKit marker collection on this production
        // ContentView, using synthetic coordinate-bearing festivals only.
        waitValue("ui.map.catalog-members","901,903,904",timeout:10)
        let account=app.buttons["festival-browser.account"]
        XCTAssertTrue(account.waitForExistence(timeout:10)&&account.isHittable);account.tap()
        let hide=app.switches["settings.hide-discontinued"]
        scrollTo(hide,requiresFullVisibility:false)
        XCTAssertTrue(hide.waitForExistence(timeout:10),"The actual native Settings screen must mount its hide-discontinued toggle")
        XCTAssertTrue(hide.exists&&hide.isHittable);XCTAssertEqual(hide.value as? String,"0")
        let nested=hide.switches.firstMatch
        if nested.exists && nested.isHittable {nested.tap()} else {hide.tap()}
        expectation(for:NSPredicate(format:"value == %@","1"),evaluatedWith:hide);waitForExpectations(timeout:10)
        guildShot("Hide discontinued persisted in native Settings")
        let close=app.navigationBars["Settings"].buttons.matching(NSPredicate(format:"label IN %@ OR identifier IN %@",["Close","Done"],["Close","CloseButton"])).firstMatch
        XCTAssertTrue(close.waitForExistence(timeout:10));close.tap()
        waitValue("ui.map.catalog-members","901,903",timeout:10)
        guildShot("Discontinued festival removed from native map")
        let search=app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout:10));search.tap();search.typeText("Closed Faire")
        XCTAssertTrue(app.staticTexts["No Matching Festivals"].waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons.matching(NSPredicate(format:"label CONTAINS %@","Closed Faire")).firstMatch.exists)
        guildShot("Discontinued festival excluded from native search")
        // Same synthetic app storage suite and exact run ID, as a real relaunch.
        app.terminate();app.launch()
        waitValue("ui.map.catalog-members","901,903",timeout:10)
        XCTAssertTrue(account.waitForExistence(timeout:10));account.tap()
        scrollTo(hide,requiresFullVisibility:false);XCTAssertTrue(hide.exists&&hide.isHittable)
        XCTAssertEqual(hide.value as? String,"1","App-wide hide preference must survive relaunch")
        close.tap()
        app.terminate()

        // A published catalog consisting only of discontinued fairs is
        // not an empty server response. Settings remains its only control,
        // including when the user reaches the hidden-only empty state.
        launch("festival-filter-empty",largeText:true)
        let row=app.buttons.matching(NSPredicate(format:"label CONTAINS %@","Closed Faire")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout:10))
        let options=app.buttons["festival-browser.options"]
        XCTAssertTrue(options.waitForExistence(timeout:10));options.tap()
        XCTAssertTrue(app.buttons["Show Status Badges"].waitForExistence(timeout:5))
        XCTAssertFalse(app.buttons["Hide Discontinued"].exists || app.buttons["Show Discontinued"].exists)
        XCTAssertFalse(app.buttons["festival-browser.discontinued"].exists)
        // Dismiss the actual native menu via its remaining status action.
        app.buttons["Show Status Badges"].tap()
        XCTAssertTrue(account.waitForExistence(timeout:10)&&account.isHittable)
        account.tap()
        scrollTo(hide,requiresFullVisibility:false)
        XCTAssertTrue(hide.exists&&hide.isHittable);XCTAssertEqual(hide.value as? String,"0")
        let hideControl=hide.switches.firstMatch
        if hideControl.exists&&hideControl.isHittable {hideControl.tap()} else {hide.tap()}
        expectation(for:NSPredicate(format:"value == %@","1"),evaluatedWith:hide);waitForExpectations(timeout:10)
        XCTAssertTrue(close.waitForExistence(timeout:10));close.tap()
        let settings=app.buttons["festival-browser.open-discontinued-settings"]
        XCTAssertTrue(app.staticTexts["No Visible Festivals"].waitForExistence(timeout:10))
        scrollTo(settings,requiresFullVisibility:false);XCTAssertTrue(settings.exists&&settings.isHittable)
        XCTAssertFalse(app.staticTexts["No Festivals Yet"].exists)
        XCTAssertFalse(app.buttons["festival-browser.show-discontinued"].exists)
        guildShot("Hidden-only catalog accessibility recovery")
        settings.tap()
        scrollTo(hide,requiresFullVisibility:false)
        XCTAssertTrue(hide.exists&&hide.isHittable)
        XCTAssertEqual(hide.value as? String,"1","The empty state must open Settings without changing the preference")
        let showControl=hide.switches.firstMatch
        if showControl.exists&&showControl.isHittable {showControl.tap()} else {hide.tap()}
        expectation(for:NSPredicate(format:"value == %@","0"),evaluatedWith:hide);waitForExpectations(timeout:10)
        close.tap()
        XCTAssertTrue(row.waitForExistence(timeout:10))
    }

    private struct NativeMapMenuRow {
        let button: XCUIElement
        let frame: CGRect
    }

    // The native popup can be mid-relayout when XCTest queries an individual
    // button. Query scoped popup rows and require all actual
    // bounds to be nonzero, uniquely present, and inside the visible popup.
    // A bounded predicate waits for geometry rather than weakening the size
    // contract or repeatedly traversing the entire map accessibility tree.
    private func mapFestivalMenuRows(_ titles:[String],anchor:String,
                                     absent:[String]=[]) -> [String:NativeMapMenuRow] {
        let popup=app.collectionViews.containing(.button,identifier:anchor).firstMatch
        XCTAssertTrue(popup.waitForExistence(timeout:30),"The actual native map options collection must be visible")
        let screen=app.frame
        var rows=[String:NativeMapMenuRow]()
        // Run59's real wide submenu had all four 250×42pt rows visible,
        // but one count/frame pair alone exhausted the shared 12s waiter.
        // Bound each live row query independently; preserve unique, full
        // geometry and popup containment for every actual native action.
        func query(_ title:String)->XCUIElementQuery {
            popup.buttons.matching(NSPredicate(format:"label == %@ OR label BEGINSWITH %@",title,title+","))
        }
        for title in titles {
            let found=query(title)
            var captured:NativeMapMenuRow?
            let settled=XCTNSPredicateExpectation(predicate:NSPredicate { _,_ in
                let visible=popup.frame.intersection(screen)
                guard !visible.isEmpty,found.count==1 else{return false}
                let item=found.firstMatch,frame=item.frame
                guard frame.width>100,frame.height>=32,visible.contains(frame) else{return false}
                captured=NativeMapMenuRow(button:item,frame:frame)
                return true
            },object:popup)
            XCTAssertEqual(XCTWaiter.wait(for:[settled],timeout:45),.completed,
                           "Actual native menu must contain unique visible row with full expected geometry: \(title)")
            if let captured {rows[title]=captured}
        }
        let prohibited=NSCompoundPredicate(orPredicateWithSubpredicates:absent.map {
            NSPredicate(format:"label == %@ OR label BEGINSWITH %@",$0,$0+",")
        })
        XCTAssertTrue(absent.isEmpty || !popup.buttons.matching(prohibited).firstMatch.exists,
                      "The native popup must not flatten or expose these actions: \(absent)")
        XCTAssertEqual(Set(rows.keys),Set(titles))
        return rows
    }

    private func tapMapFestivalMenuItem(_ title:String,anchor:String) {
        // Native popup rows over a map sheet can have invalid AX activation
        // points. Use the verified captured center, not a separate, potentially
        // stale second frame query.
        guard let row=mapFestivalMenuRows([title],anchor:anchor)[title] else {
            return XCTFail("Missing actual native menu row: \(title)")
        }
        tapVerifiedNativeMapMenuRow(row)
    }

    private func tapVerifiedNativeMapMenuRow(_ row:NativeMapMenuRow) {
        let frame=row.frame,screen=app.frame
        app.coordinate(withNormalizedOffset:CGVector(
            dx:(frame.midX-screen.minX)/screen.width,
            dy:(frame.midY-screen.minY)/screen.height)).tap()
    }

    private func openFestivalSubmenu(_ title: String, choices: [String]) {
        let options = app.buttons["festival-browser.options"]
        XCTAssertTrue(options.waitForExistence(timeout: 5))
        XCTAssertTrue(options.isHittable)
        options.tap()
        let submenu = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(submenu.waitForExistence(timeout: 5))
        XCTAssertTrue(submenu.isHittable)
        submenu.tap()
        for choice in choices {
            let item = app.buttons[choice]
            XCTAssertTrue(item.waitForExistence(timeout: 5), "\(title) must reveal \(choice), not close or flash")
            XCTAssertTrue(item.isHittable, "\(choice) must be selectable")
        }
    }

    private func selectFestivalGroup(_ choice: String) {
        openFestivalSubmenu("Group By", choices: ["None", "State", "Status", "Favorite"])
        app.buttons[choice].tap()
    }

    private func selectFestivalSort(_ choice: String) {
        openFestivalSubmenu("Sort By", choices: ["Name", "Start Date", "Distance"])
        app.buttons[choice].tap()
    }

    private func mapFestivalMenuRowIsSelected(_ item:XCUIElement)->Bool {
        if item.isSelected {return true}
        let value=item.value as? String ?? ""
        if ["selected","on","1"].contains(value.lowercased()) {return true}
        return item.images.matching(NSPredicate(format:"identifier CONTAINS[c] %@ OR label CONTAINS[c] %@",
            "checkmark","checkmark")).firstMatch.exists
    }

    private func assertMapHeadingAdvances() {
        let probe=app.staticTexts["ui.fixture-heading-samples"]
        XCTAssertTrue(probe.exists)
        let initial=Int(probe.value as? String ?? "") ?? -1
        XCTAssertGreaterThanOrEqual(initial,0)
        let advanced=XCTNSPredicateExpectation(predicate:NSPredicate { _, _ in
            (Int(probe.value as? String ?? "") ?? -1)>initial
        },object:nil)
        XCTAssertEqual(XCTWaiter.wait(for:[advanced],timeout:10),.completed,
                       "Heading samples must advance while the actual native menu is open")
    }

    @discardableResult
    private func openMapFestivalSubmenu(_ title:String,selected:String,rootShot:String?=nil,submenuShot:String?=nil) -> [String:NativeMapMenuRow] {
        let options=app.buttons["festival-browser.options"]
        XCTAssertTrue(options.waitForExistence(timeout:5));XCTAssertTrue(options.isHittable)
        options.tap()
        let rootAnchor="Show Status Badges"
        let groupChoices=["None","State","Status","Favorite"],sortChoices=["Name","Start Date","Distance"]
        _=mapFestivalMenuRows(["Group By","Sort By",rootAnchor],anchor:rootAnchor,
                              absent:groupChoices+sortChoices+["Hide Discontinued","Show Discontinued"])
        XCTAssertFalse(app.buttons["Hide Discontinued"].exists || app.buttons["Show Discontinued"].exists)
        XCTAssertFalse(app.buttons["festival-browser.discontinued"].exists)
        // Root contains only the native submenu parents, never a flattened
        // leaf picker. Verify the real heading stream does not dismiss it.
        if let rootShot {guildShot(rootShot)}
        assertMapHeadingAdvances()
        tapMapFestivalMenuItem(title,anchor:rootAnchor)
        let choices=title=="Group By" ? groupChoices : sortChoices
        let anchor=choices[0]
        XCTAssertTrue(app.buttons[anchor].waitForExistence(timeout:30),"\(title) must expand its native submenu")
        if let submenuShot {guildShot(submenuShot)}
        _=mapFestivalMenuRows(choices,anchor:anchor)
        assertMapHeadingAdvances()
        let visible=mapFestivalMenuRows(choices,anchor:anchor)
        for choice in choices {
            guard let item=visible[choice]?.button else {XCTFail("Missing actual native submenu item: \(choice)");continue}
            XCTAssertEqual(mapFestivalMenuRowIsSelected(item),choice==selected,
                           "Only the selected native action \(selected) may be checked in this submenu; observed \(choice)")
        }
        return visible
    }

    private func selectVerifiedMapFestivalSubmenu(_ title:String,selected:String,choice:String,rootShot:String?=nil,submenuShot:String?=nil) {
        // Use the latest fully verified geometry, after the heading stream
        // and checkmark assertions. A third AX query can stall on a transient
        // zero-frame native popup despite all real choices already verified.
        let visible=openMapFestivalSubmenu(title,selected:selected,rootShot:rootShot,submenuShot:submenuShot)
        guard let row=visible[choice] else {return XCTFail("Missing verified native action: \(choice)")}
        tapVerifiedNativeMapMenuRow(row)
    }

    func testDistanceSortAndMetadataFromNativeBrowser() {
        for scenario in ["festival-distance","festival-distance-unavailable"] {
            launch(scenario, light: scenario == "festival-distance")
            // Exercise the repeated submenu presentation on the real
            // FestivalView. All choices must remain visible after each reopen,
            // and selecting an item must affect the displayed rows.
            if scenario == "festival-distance" {
                selectFestivalGroup("State")
                XCTAssertTrue(app.staticTexts["Texas"].waitForExistence(timeout: 5))
                selectFestivalGroup("Status")
                XCTAssertTrue(app.staticTexts["Inactive"].waitForExistence(timeout: 5))
                selectFestivalGroup("Favorite")
                XCTAssertTrue(app.staticTexts["Others"].waitForExistence(timeout: 5))
                selectFestivalGroup("None")
                XCTAssertFalse(app.staticTexts["Others"].exists)
                selectFestivalSort("Start Date")
                let firstKnown = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Z Nearby Festival")).firstMatch
                let unknownDate = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "A Unknown Festival")).firstMatch
                XCTAssertTrue(firstKnown.waitForExistence(timeout: 5) && unknownDate.exists)
                XCTAssertLessThan(firstKnown.frame.minY, unknownDate.frame.minY)
                selectFestivalSort("Name")
                XCTAssertLessThan(unknownDate.frame.minY, firstKnown.frame.minY)
            }
            openFestivalSubmenu("Sort By", choices: ["Name", "Start Date", "Distance"])
            guildShot(scenario == "festival-distance" ? "Festival Sort By native submenu" : "Festival Sort By unavailable location")
            app.buttons["Distance"].tap()
            if scenario=="festival-distance-unavailable" {
                let alert=app.alerts["Location Unavailable"]
                XCTAssertTrue(alert.waitForExistence(timeout:5))
                XCTAssertTrue(alert.buttons["Retry"].exists)
                XCTAssertTrue(alert.staticTexts.matching(NSPredicate(format:"label CONTAINS %@","shown by name")).firstMatch.exists)
                tapNativeAlertAction(alert,label:"OK")
            }
            assertNoInlineDistanceStatus()
            let nearby = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Z Nearby Festival")).firstMatch
            let unknown = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "A Unknown Festival")).firstMatch
            XCTAssertTrue(nearby.waitForExistence(timeout: 5))
            XCTAssertTrue(unknown.exists)
            XCTAssertEqual(nearby.frame.minY < unknown.frame.minY, scenario == "festival-distance")
            nearby.tap()
            let metadata = app.descendants(matching: .any).matching(identifier: "festival-detail.meta.distance").firstMatch
            XCTAssertTrue(metadata.waitForExistence(timeout: 10))
            XCTAssertEqual(metadata.value as? String, scenario == "festival-distance" ? "<0.1 mi" : "Unavailable")
            app.terminate()
        }
    }

    private func assertNoInlineDistanceStatus() {
        XCTAssertFalse(app.staticTexts["festival-browser.distance-status"].exists)
        XCTAssertFalse(app.buttons["Refresh location"].exists)
        XCTAssertFalse(app.staticTexts.matching(NSPredicate(format:"label CONTAINS %@","Nearest first")).firstMatch.exists)
        XCTAssertFalse(app.staticTexts.matching(NSPredicate(format:"label CONTAINS %@","Showing name order")).firstMatch.exists)
    }

    func testDistanceSortUsesExplicitPermissionAndRecoveryWithoutInlineRows() {
        launch("festival-distance-permission")
        let nearby=app.buttons.matching(NSPredicate(format:"label CONTAINS %@","Z Nearby Festival")).firstMatch
        let unknown=app.buttons.matching(NSPredicate(format:"label CONTAINS %@","A Unknown Festival")).firstMatch
        func verifyOrder(_ hasFix:Bool) {
            // Verify the injected callback really reached the shared location
            // manager before observing the asynchronous native List reorder.
            let fix = app.buttons["ui.catalog.fix"]
            let expectedFix = hasFix ? "Valid fix" : "No fix"
            XCTAssertTrue(fix.waitForExistence(timeout:5))
            XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@",expectedFix),object:fix)],timeout:10),.completed,"Expected shared catalog fix state \(expectedFix); got \(String(describing:fix.value))")
            var nearbyFrame=CGRect.zero,unknownFrame=CGRect.zero
            let ordered = XCTNSPredicateExpectation(predicate:NSPredicate { _,_ in
                guard nearby.exists && unknown.exists else{return false}
                nearbyFrame=nearby.frame;unknownFrame=unknown.frame
                guard !nearbyFrame.isEmpty && !unknownFrame.isEmpty else{return false}
                return nearbyFrame.minY != unknownFrame.minY && (nearbyFrame.minY < unknownFrame.minY) == hasFix
            },object:nil)
            // On the full hosted sweep, individual AX queries took 10–25s
            // after revocation even though the native list had reordered.
            let result = XCTWaiter.wait(for:[ordered],timeout:60)
            XCTAssertEqual(result,.completed,"Expected actual native ordering with fix=\(hasFix); nearby=\(nearbyFrame), unknown=\(unknownFrame)")
            assertNoInlineDistanceStatus()
        }
        waitValue("ui.catalog-permission-requests","0")
        verifyOrder(false)
        selectFestivalSort("Distance")
        waitValue("ui.catalog-permission-requests","1")
        XCTAssertTrue(app.alerts.count==0,"Initial request is the native system permission path, not an app alert")
        verifyOrder(false)
        app.buttons["ui.catalog.deny"].tap()
        XCTAssertTrue(app.alerts.count==0,"Do not immediately show another prompt after permission denial")
        verifyOrder(false)
        selectFestivalSort("Distance") // Same selected option is an explicit recovery request.
        let denied=app.alerts["Location Access Denied"]
        XCTAssertTrue(denied.waitForExistence(timeout:5))
        guildShot("Distance sort native Settings recovery")
        tapNativeAlertAction(denied,label:"Open Settings")
        waitValue("ui.catalog-settings-requests","1") // intercepted safe fixture, no real Settings launch
        waitValue("ui.catalog-permission-requests","1")
        verifyOrder(false)

        // A Settings return can authorize the existing selected preference.
        // No unsolicited alert or new prompt; live name fallback stays quiet.
        app.buttons["ui.catalog.allow"].tap()
        waitValue("ui.catalog-location-requests","1")
        app.buttons["ui.catalog.fail"].tap()
        verifyOrder(false)
        XCTAssertTrue(app.alerts.count==0)
        selectFestivalSort("Distance")
        waitValue("ui.catalog-location-requests","2")
        verifyOrder(false)
        app.buttons["ui.catalog.fail"].tap()
        let unavailable=app.alerts["Location Unavailable"]
        XCTAssertTrue(unavailable.waitForExistence(timeout:5))
        guildShot("Distance sort native unavailable retry")
        tapNativeAlertAction(unavailable,label:"Retry")
        waitValue("ui.catalog-location-requests","3")
        waitValue("ui.catalog-permission-requests","1")
        verifyOrder(false)
        app.buttons["ui.catalog.fix"].tap()
        verifyOrder(true)
        XCTAssertTrue(app.alerts.count==0)
        guildShot("Distance sort clean nearest first list")
        app.buttons["ui.catalog.deny"].tap()
        verifyOrder(false)
        XCTAssertTrue(app.alerts.count==0,"Revocation should quietly fall back without prompting")
        // The nil-coordinate projection must keep observing even after the
        // previously sorted list falls back to names during revocation.
        app.buttons["ui.catalog.allow"].tap()
        waitValue("ui.catalog-location-requests","4")
        verifyOrder(false)
        app.buttons["ui.catalog.fix"].tap()
        verifyOrder(true)
        waitValue("ui.catalog-permission-requests","1")
        XCTAssertTrue(app.alerts.count==0,"Authorization recovery is automatic, not another explicit prompt")
        app.buttons["ui.catalog.deny"].tap()
        verifyOrder(false)
        XCTAssertTrue(app.alerts.count==0)
    }

    func testDistanceSortPersistedAndRestrictedNeverPromptOnEntry() {
        launch("festival-distance-persisted")
        waitValue("ui.catalog-permission-requests","0")
        assertNoInlineDistanceStatus()
        XCTAssertTrue(app.alerts.count==0)
        backgroundRenfoAndResume()
        waitValue("ui.catalog-permission-requests","0")
        XCTAssertTrue(app.alerts.count==0)
        selectFestivalSort("Name")
        selectFestivalSort("Distance")
        waitValue("ui.catalog-permission-requests","1")
        assertNoInlineDistanceStatus()
        XCTAssertTrue(app.alerts.count==0)
        app.terminate()
        launch("festival-distance-restricted")
        selectFestivalSort("Distance")
        let restricted=app.alerts["Location Restricted"]
        XCTAssertTrue(restricted.waitForExistence(timeout:5))
        XCTAssertFalse(restricted.buttons["Open Settings"].exists || restricted.buttons["Retry"].exists)
        waitValue("ui.catalog-permission-requests","0")
        guildShot("Distance sort restricted native alert")
        tapNativeAlertAction(restricted,label:"OK")
        assertNoInlineDistanceStatus()
    }

    func testFestivalDetailsCanBeReopenedAfterGoingBack() {
        launch("adaptive-browser", festivalMenuHeadingNoise:true)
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
        let headingProbe = app.staticTexts["ui.fixture-heading-samples"]
        XCTAssertTrue(headingProbe.waitForExistence(timeout: 5))
        let samplesBefore = Int(headingProbe.value as? String ?? "") ?? 0
        // Native map-hosted menu parents must expand and select real rows
        // under active heading samples, not flatten either group.
        selectVerifiedMapFestivalSubmenu("Group By",selected:"None",choice:"State",rootShot:"Festival options map menu",submenuShot:"Festival Group By native submenu")
        XCTAssertTrue(app.staticTexts["Texas"].waitForExistence(timeout:5))
        selectVerifiedMapFestivalSubmenu("Group By",selected:"State",choice:"Status")
        selectVerifiedMapFestivalSubmenu("Group By",selected:"Status",choice:"Favorite")
        XCTAssertTrue(app.staticTexts["Others"].waitForExistence(timeout:5))
        selectVerifiedMapFestivalSubmenu("Group By",selected:"Favorite",choice:"None",submenuShot:"Festival map grouping selected")
        XCTAssertFalse(app.staticTexts["Others"].exists)
        XCTAssertFalse(app.staticTexts["Texas"].exists)
        selectVerifiedMapFestivalSubmenu("Sort By",selected:"Name",choice:"Start Date")
        selectVerifiedMapFestivalSubmenu("Sort By",selected:"Start Date",choice:"Name",submenuShot:"Festival map sort selected")
        selectVerifiedMapFestivalSubmenu("Sort By",selected:"Name",choice:"Name")
        let samplesAfter = Int(headingProbe.value as? String ?? "") ?? 0
        XCTAssertGreaterThan(samplesAfter, samplesBefore, "The native menus must remain usable during active heading updates")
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

    func testFestivalMapFilterUsesCircularNativeGlassInRegularLayout() {
        verifyFestivalMapFilterGeometry(large:false,wide:false,shot:"Festival map filter regular circles")
    }

    func testFestivalMapFilterUsesCircularNativeGlassInWideLayout() {
        verifyFestivalMapFilterGeometry(large:false,wide:true,shot:"Festival map filter wide circles")
    }

    func testFestivalMapFilterUsesCircularNativeGlassInAccessibilityLayout() {
        verifyFestivalMapFilterGeometry(large:true,wide:false,shot:"Festival map filter accessibility circles")
    }

    private func verifyFestivalMapFilterGeometry(large:Bool,wide:Bool,shot:String) {
        defer {XCUIDevice.shared.orientation = .portrait}
        launch("adaptive-browser",largeText:large,light:wide,festivalMenuHeadingNoise:true)
        if wide {
            XCUIDevice.shared.orientation = .landscapeLeft
            XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate { _,_ in
                self.app.frame.width>self.app.frame.height
            },object:app)],timeout:10),.completed)
        }
        let filter=app.buttons["festival-browser.options"],account=app.buttons["festival-browser.account"]
        if !filter.waitForExistence(timeout:2) || !filter.isHittable {
            let grabber=app.buttons["Sheet Grabber"]
            XCTAssertTrue(grabber.waitForExistence(timeout:10))
            let start=grabber.coordinate(withNormalizedOffset:CGVector(dx:0.5,dy:0.5))
            start.press(forDuration:0.1,thenDragTo:start.withOffset(CGVector(dx:0,dy:-app.frame.height*0.45)))
        }
        XCTAssertTrue(filter.waitForExistence(timeout:5)&&filter.isHittable)
        XCTAssertTrue(account.waitForExistence(timeout:5)&&account.isHittable)
        print("MAP_TOOLBAR_GLASS \(shot): App=\(app.frame), filter=\(filter.frame), account=\(account.frame)")
        guildShot(shot) // Capture the painted silhouette even if the measurement fails.
        XCTAssertGreaterThanOrEqual(filter.frame.width,42)
        XCTAssertGreaterThanOrEqual(filter.frame.height,42)
        XCTAssertEqual(filter.frame.width,filter.frame.height,accuracy:2)
        XCTAssertEqual(filter.frame.width,account.frame.width,accuracy:6)
        XCTAssertEqual(filter.frame.height,account.frame.height,accuracy:6)
        // Native Account and filter are distinct touch targets. Toolbar
        // orientation (side rail or horizontal header) is system-owned.
        XCTAssertFalse(filter.frame.intersects(account.frame))
        let dx=abs(filter.frame.midX-account.frame.midX),dy=abs(filter.frame.midY-account.frame.midY)
        XCTAssertLessThan(min(dx,dy),8,"The native toolbar action centers must share their horizontal or vertical rail")

        if !large {
            openMapFestivalSubmenu("Group By",selected:"None",submenuShot:wide ? "Festival map filter wide submenu" : "Festival map filter regular submenu")
            tapMapFestivalMenuItem("State",anchor:"None")
        } else {
            // AX5 may legitimately display a scrollable menu. Prove the
            // actual native action and expansion without clipping it to
            // the small regular-layout popup assumptions.
            filter.tap()
            let group=app.buttons.matching(NSPredicate(format:"label == %@ OR label BEGINSWITH %@","Group By","Group By,")).firstMatch
            XCTAssertTrue(group.waitForExistence(timeout:5))
            func tapVisible(_ item:XCUIElement) {
                let frame=item.frame
                XCTAssertTrue(app.frame.contains(frame)&&frame.width>0&&frame.height>0)
                app.coordinate(withNormalizedOffset:CGVector(dx:(frame.midX-app.frame.minX)/app.frame.width,
                                                             dy:(frame.midY-app.frame.minY)/app.frame.height)).tap()
            }
            tapVisible(group)
            let state=app.buttons["State"]
            XCTAssertTrue(state.waitForExistence(timeout:5))
            guildShot("Festival map filter accessibility submenu")
            tapVisible(state)
        }
        XCTAssertTrue(app.staticTexts["Texas"].waitForExistence(timeout:10),"The native filter submenu must still select a real grouping")
        if !large {
            openMapFestivalSubmenu("Sort By",selected:"Name")
            tapMapFestivalMenuItem("Start Date",anchor:"Name")
            openMapFestivalSubmenu("Sort By",selected:"Start Date")
            tapMapFestivalMenuItem("Name",anchor:"Name")
        }
        app.terminate()
    }

    func testMapFestivalSubmenusRemainNativeInWideLayout() {
        defer {XCUIDevice.shared.orientation = .portrait}
        launch("adaptive-browser",light:true,festivalMenuHeadingNoise:true)
        XCUIDevice.shared.orientation = .landscapeLeft
        XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate { _,_ in
            self.app.frame.width>self.app.frame.height
        },object:app)],timeout:10),.completed)
        let options=app.buttons["festival-browser.options"]
        if !options.waitForExistence(timeout:2) || !options.isHittable {
            let grabber=app.buttons["Sheet Grabber"]
            XCTAssertTrue(grabber.waitForExistence(timeout:10))
            let start=grabber.coordinate(withNormalizedOffset:CGVector(dx:0.5,dy:0.5))
            start.press(forDuration:0.1,thenDragTo:app.coordinate(withNormalizedOffset:CGVector(dx:0.24,dy:0.06)))
        }
        XCTAssertTrue(options.waitForExistence(timeout:5)&&options.isHittable)
        // Real native landscape sheet/layout. This is not the physical Duo
        // inner-display posture, but uses the same persisted native choices.
        openMapFestivalSubmenu("Group By",selected:"None",rootShot:"Festival wide options native menu",submenuShot:"Festival wide Group By native submenu")
        tapMapFestivalMenuItem("State",anchor:"None")
        XCTAssertTrue(app.staticTexts["Texas"].waitForExistence(timeout:5))
        openMapFestivalSubmenu("Group By",selected:"State")
        tapMapFestivalMenuItem("None",anchor:"None")
        XCTAssertFalse(app.staticTexts["Texas"].exists)
        openMapFestivalSubmenu("Sort By",selected:"Name",submenuShot:"Festival wide Sort By native submenu")
        tapMapFestivalMenuItem("Start Date",anchor:"Name")
        openMapFestivalSubmenu("Sort By",selected:"Start Date")
        tapMapFestivalMenuItem("Distance",anchor:"Name")
        let unavailable=app.alerts["Location Unavailable"]
        XCTAssertTrue(unavailable.waitForExistence(timeout:5))
        tapNativeAlertAction(unavailable,label:"OK")
        assertNoInlineDistanceStatus()
        openMapFestivalSubmenu("Sort By",selected:"Distance")
        tapMapFestivalMenuItem("Name",anchor:"Name")
        // Both existing root actions remain native and do not migrate into
        // a submenu. Toggle the status preference and restore it.
        options.tap()
        tapMapFestivalMenuItem("Show Status Badges",anchor:"Show Status Badges")
        options.tap()
        _=mapFestivalMenuRows(["Hide Status Badges"],anchor:"Hide Status Badges")
        tapMapFestivalMenuItem("Hide Status Badges",anchor:"Hide Status Badges")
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

    func testPartyRendezvousAndSelfReportedArrivalWithoutSharing() {
        launch("friends-meetups-map")
        let people=app.buttons["festival-map.friends"]
        XCTAssertTrue(people.waitForExistence(timeout:10));people.tap()
        let create=app.buttons["parties.create.open"]
        scrollTo(create);create.tap()
        let name=app.textFields["meetups.name"]
        XCTAssertTrue(name.waitForExistence(timeout:10))
        if app.frame.width<600 {
            app.coordinate(withNormalizedOffset:CGVector(dx:0.5,dy:0.485)).press(forDuration:0.1,thenDragTo:app.coordinate(withNormalizedOffset:CGVector(dx:0.5,dy:0.12)))
        }
        name.tap();name.typeText("Fixture Meetup")
        let friend=app.buttons["parties.select.22222222-2222-4222-8222-222222222222"]
        scrollTo(friend);friend.tap();XCTAssertTrue(friend.isSelected)
        let createParty=app.buttons["meetups.create"]
        scrollTo(createParty);createParty.tap()
        let edit=app.buttons["parties.rendezvous.edit"]
        scrollTo(edit);XCTAssertTrue(edit.exists && edit.isHittable);edit.tap()
        let spotName=app.textFields["parties.rendezvous.picker.name"]
        XCTAssertTrue(spotName.waitForExistence(timeout:10))
        XCTAssertEqual(app.textFields.matching(identifier:"parties.rendezvous.picker.name").count,1,"One stable native rendezvous editor")
        // The formerly duplicated sheet appeared briefly and disappeared at
        // the end of its presentation animation. Verify settled presentation.
        let disappeared=XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:spotName)
        disappeared.isInverted=true
        XCTAssertEqual(XCTWaiter.wait(for:[disappeared],timeout:2),.completed)
        XCTAssertTrue(app.descendants(matching:.any)["parties.rendezvous.picker.map"].firstMatch.exists)
        scrollTo(spotName);XCTAssertTrue(spotName.exists && spotName.isHittable)
        let center=app.buttons["parties.rendezvous.picker.center"]
        scrollTo(center);XCTAssertTrue(center.isHittable);center.tap()
        let coordinate=app.staticTexts["parties.rendezvous.picker.coordinate"]
        scrollTo(coordinate);let selectedCoordinate=coordinate.label
        XCTAssertFalse(selectedCoordinate.isEmpty)
        scrollTo(spotName);XCTAssertTrue(spotName.isHittable);spotName.tap();spotName.typeText("Fixture Gate")
        let spotKeyboard=app.keyboards.firstMatch
        XCTAssertTrue(spotKeyboard.waitForExistence(timeout:10))
        let spotDone=spotKeyboard.buttons.matching(NSPredicate(format:"label ==[c] %@", "Done")).firstMatch
        XCTAssertTrue(spotDone.exists && spotDone.isHittable);spotDone.tap()
        XCTAssertTrue(spotKeyboard.waitForNonExistence(timeout:10))
        scrollTo(coordinate);XCTAssertEqual(coordinate.label,selectedCoordinate,"The chosen stationary point must remain until explicit Save")
        let save=app.buttons["parties.rendezvous.picker.save"]
        XCTAssertTrue(save.isEnabled && save.isHittable);save.tap()
        let retry=app.buttons["parties.rendezvous.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout:10));scrollTo(retry);retry.tap()
        let point=app.staticTexts["parties.rendezvous.label"]
        XCTAssertTrue(point.waitForExistence(timeout:10));XCTAssertTrue(point.label.contains("Fixture Gate"))
        let pointShot=XCTAttachment(screenshot:app.screenshot())
        pointShot.name="Party rendezvous recovered point";pointShot.lifetime = .keepAlways;add(pointShot)
        let arrived=app.buttons["parties.arrival.toggle"]
        scrollTo(arrived);arrived.tap()
        expectation(for:NSPredicate(format:"label CONTAINS %@","Undo Arrived"),evaluatedWith:arrived);waitForExpectations(timeout:10)
        XCTAssertFalse(app.staticTexts["meetups.sharing"].exists)
        let arrivalShot=XCTAttachment(screenshot:app.screenshot())
        arrivalShot.name="Party manual arrival without sharing";arrivalShot.lifetime = .keepAlways;add(arrivalShot)
        arrived.tap()
        expectation(for:NSPredicate(format:"label CONTAINS %@","I've Arrived"),evaluatedWith:arrived);waitForExpectations(timeout:10)
        let clear=app.buttons["parties.rendezvous.clear"]
        scrollTo(clear);clear.tap()
        let confirmation=app.alerts["Clear the meeting spot?"]
        XCTAssertTrue(confirmation.waitForExistence(timeout:10));tapNativeAlertAction(confirmation,label:"Clear")
        XCTAssertTrue(app.staticTexts["parties.rendezvous.empty"].waitForExistence(timeout:10))
        XCTAssertFalse(app.staticTexts["meetups.sharing"].exists)
    }

    func testNativeTabsPartyRendezvousAtAccessibilitySize() {
        launch("friends-meetups-map",largeText:true,light:true,tabs:true)
        let people=renfoTab("People")
        XCTAssertTrue(people.waitForExistence(timeout:15));people.tap()
        let create=app.buttons["parties.create.open"]
        scrollTo(create,requiresFullVisibility:false);XCTAssertTrue(create.isHittable);create.tap()
        let name=app.textFields["meetups.name"]
        XCTAssertTrue(name.waitForExistence(timeout:10));scrollTo(name,requiresFullVisibility:false)
        name.tap();name.typeText("Fixture Meetup")
        let keyboard=app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 10))
        let done=keyboard.buttons.matching(NSPredicate(format:"label ==[c] %@", "Done")).firstMatch
        XCTAssertTrue(done.exists && done.isHittable, "Native Done must dismiss the keyboard")
        done.tap()
        XCTAssertTrue(keyboard.waitForNonExistence(timeout: 10))
        let friend=app.buttons["parties.select.22222222-2222-4222-8222-222222222222"]
        scrollTo(friend,requiresFullVisibility:false);friend.tap();XCTAssertTrue(friend.isSelected)
        let createParty=app.buttons["meetups.create"]
        XCTAssertFalse(app.keyboards.firstMatch.exists, "Name editing should remain dismissed while selecting friends")
        scrollTo(createParty);XCTAssertTrue(createParty.isEnabled && createParty.isHittable);createParty.tap()
        let edit=app.buttons["parties.rendezvous.edit"]
        scrollTo(edit);XCTAssertTrue(edit.exists && edit.isHittable)
        XCTAssertTrue(edit.isHittable);guildShot("Native People rendezvous empty accessibility")
        edit.tap()
        let spotName=app.textFields["parties.rendezvous.picker.name"]
        XCTAssertTrue(spotName.waitForExistence(timeout:10))
        XCTAssertEqual(app.textFields.matching(identifier:"parties.rendezvous.picker.name").count,1,"One stable native rendezvous editor")
        // The formerly duplicated sheet appeared briefly and disappeared at
        // the end of its presentation animation. Verify settled presentation.
        let disappeared=XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:spotName)
        disappeared.isInverted=true
        XCTAssertEqual(XCTWaiter.wait(for:[disappeared],timeout:2),.completed)
        XCTAssertTrue(app.descendants(matching:.any)["parties.rendezvous.picker.map"].firstMatch.exists)
        scrollTo(spotName);XCTAssertTrue(spotName.exists && spotName.isHittable)
        let center=app.buttons["parties.rendezvous.picker.center"]
        scrollTo(center);XCTAssertTrue(center.isHittable);center.tap()
        let coordinate=app.staticTexts["parties.rendezvous.picker.coordinate"]
        scrollTo(coordinate);let selectedCoordinate=coordinate.label
        XCTAssertFalse(selectedCoordinate.isEmpty)
        let save=app.buttons["parties.rendezvous.picker.save"]
        XCTAssertFalse(save.isEnabled)
        scrollTo(spotName);spotName.tap();spotName.typeText("Fixture Gate")
        let spotKeyboard=app.keyboards.firstMatch
        XCTAssertTrue(spotKeyboard.waitForExistence(timeout:10))
        let spotDone=spotKeyboard.buttons.matching(NSPredicate(format:"label ==[c] %@", "Done")).firstMatch
        XCTAssertTrue(spotDone.exists && spotDone.isHittable);spotDone.tap()
        XCTAssertTrue(spotKeyboard.waitForNonExistence(timeout:10))
        scrollTo(coordinate);XCTAssertEqual(coordinate.label,selectedCoordinate,"The chosen stationary point must remain until explicit Cancel")
        XCTAssertTrue(save.isEnabled&&save.isHittable)
        guildShot("Native People rendezvous editor accessibility")
        let close=app.buttons["parties.rendezvous.picker.close"]
        XCTAssertTrue(close.exists&&close.isHittable);close.tap()
        scrollTo(edit);XCTAssertTrue(edit.exists && edit.isHittable)
        XCTAssertFalse(app.staticTexts["meetups.sharing"].exists)
    }

    func testMeetupMapExplicitSharingStopsAndUnavailablePrecision() {
        launch("friends-meetups-map")
        let button = app.buttons["festival-map.friends"]
        XCTAssertTrue(button.waitForExistence(timeout: 10)); button.tap()
        XCTAssertTrue(app.navigationBars["People"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.buttons.matching(identifier: "people.close").count, 1, "People owns its single close control")
        XCTAssertFalse(app.buttons["festival-map.stop-sharing"].exists)
        let create = app.buttons["parties.create.open"]
        scrollTo(create); create.tap()
        let name = app.textFields["meetups.name"]
        XCTAssertTrue(name.waitForExistence(timeout: 10))
        // On compact iOS the native People sheet begins at its medium detent.
        // Expand using the actual drag handle before entering the name; the
        // keyboard otherwise makes the logical AX frame diverge from the
        // animated sheet's physical frame during the next row tap.
        if app.frame.width < 600 {
            let handle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.485))
            handle.press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)))
        }
        name.tap(); name.typeText("Fixture Meetup")
        let friend = app.buttons["parties.select.22222222-2222-4222-8222-222222222222"]
        scrollTo(friend); friend.tap()
        XCTAssertTrue(friend.isSelected, "The entire friend row must select the invitee")
        let createParty = app.buttons["meetups.create"]
        XCTAssertTrue(createParty.isEnabled)
        createParty.tap()
        let start = app.buttons["meetups.start"]
        XCTAssertTrue(start.waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["meetups.sharing"].exists, "Creating a party may not share location")
        scrollTo(start); start.tap()
        let sharingConsent = app.alerts["Share your location?"]
        XCTAssertTrue(sharingConsent.waitForExistence(timeout: 10))
        tapNativeAlertAction(sharingConsent, label: "Share Location")
        XCTAssertTrue(app.staticTexts["meetups.sharing"].waitForExistence(timeout: 10))
        let member = app.buttons["parties.member.44444444-4444-4444-8444-444444444444"]
        scrollTo(member); member.tap()
        let precision = app.buttons["meetups.find-nearby.44444444-4444-4444-8444-444444444444"]
        scrollTo(precision); XCTAssertFalse(precision.isEnabled, "Simulator must not claim actual UWB")
        let back = app.navigationBars.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", "BackButton", "Back")).firstMatch
        XCTAssertTrue(back.waitForExistence(timeout: 10)); back.tap()
        let stop = app.buttons["meetups.stop"]
        scrollTo(stop); stop.tap()
        XCTAssertTrue(start.waitForExistence(timeout: 10)); XCTAssertFalse(app.buttons["festival-map.stop-sharing"].exists)
    }

    func testPeopleMapPinOpensPersonAtDefaultForeground() {
        launch("people-granted-map")
        // MapKit's complete AX snapshot can stall in hosted simulators. Read
        // only the DEBUG fixture's actual MapProxy projection, then tap the
        // rendered map coordinate. No test-only button/action opens the sheet.
        let marker = app.staticTexts["ui.people-pin-projection"]
        XCTAssertTrue(marker.waitForExistence(timeout: 10), "An incoming grant must render a single map annotation before opening People")
        guard let value = marker.value as? String else { XCTFail("Missing real MapKit projection"); return }
        let points = value.split(separator: ",").compactMap { Double($0) }
        guard points.count == 3 else { XCTFail("Invalid real MapKit projection: \(value)"); return }
        XCTAssertEqual(points[0], 1, "Exactly one actual incoming-grant marker")
        let x = CGFloat(points[1]), y = CGFloat(points[2])
        XCTAssertTrue(app.frame.contains(CGPoint(x: x, y: y)), "Projected annotation must be visible in app viewport")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Native map with default friend avatar projection"
        shot.lifetime = .keepAlways; add(shot)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0))
            .withOffset(CGVector(dx: x - app.frame.minX, dy: y - app.frame.minY)).tap()
        XCTAssertTrue(app.navigationBars["Friend"].waitForExistence(timeout: 10), "Tapping the map avatar must open the person detail, not just the People list")
        XCTAssertTrue(app.staticTexts["Fixture Friend"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Approximate location live"].exists)
        XCTAssertFalse(app.buttons["people.stop"].exists)
        let precision = app.buttons["people.find-nearby"]
        scrollTo(precision, requiresFullVisibility: false)
        XCTAssertTrue(precision.exists)
        XCTAssertFalse(precision.isEnabled)
    }

    func testPeopleShowsGrantedFriendWithoutStartingLocationAndLetsMeStop() {
        launch("people-granted-map")
        let button = app.buttons["festival-map.friends"]
        XCTAssertTrue(button.waitForExistence(timeout: 10)); button.tap()
        let person = app.buttons["people.person.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(person.waitForExistence(timeout: 10)); scrollTo(person); person.tap()
        XCTAssertTrue(app.staticTexts["Approximate location live"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["people.stop"].exists, "Receiving a grant is not outgoing sharing")
        XCTAssertFalse(app.buttons["people.find-nearby"].isEnabled, "Receiving a grant alone is not mutual precision consent")
        let share = app.buttons["people.share"]
        XCTAssertTrue(share.waitForExistence(timeout: 10)); scrollTo(share); share.tap()
        let consent = app.alerts["Share your location?"]
        XCTAssertTrue(consent.waitForExistence(timeout: 10))
        tapNativeAlertAction(consent, label: "Share Location")
        let stop = app.buttons["people.stop"]
        XCTAssertTrue(stop.waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["people.find-nearby"].isEnabled, "Simulator must never claim actual direct Nearby Interaction")
        scrollTo(stop); stop.tap()
        XCTAssertTrue(share.waitForExistence(timeout: 10))
    }

    func testPeopleLocationPermissionDeniedStillAllowsViewingFriends() {
        launch("people-denied-map", light: true)
        let button = app.buttons["festival-map.friends"]
        XCTAssertTrue(button.waitForExistence(timeout: 10)); button.tap()
        let person = app.buttons["people.person.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(person.waitForExistence(timeout: 10)); scrollTo(person); person.tap()
        let share = app.buttons["people.share"]
        XCTAssertTrue(share.waitForExistence(timeout: 10)); scrollTo(share); share.tap()
        let consent = app.alerts["Share your location?"]
        XCTAssertTrue(consent.waitForExistence(timeout: 10)); tapNativeAlertAction(consent, label: "Share Location")
        let denial = app.staticTexts["people.error"]
        // The medium People sheet lazily renders offscreen list rows.
        // Bring the inline error into view before asserting its actual copy.
        scrollTo(denial, requiresFullVisibility: false)
        XCTAssertTrue(denial.exists && denial.isHittable)
        XCTAssertTrue(denial.label.contains("Location permission is denied"), "Show the actual recoverable location denial")
        XCTAssertFalse(app.buttons["people.stop"].exists)
        let precision = app.buttons["people.find-nearby"]
        scrollTo(precision, requiresFullVisibility: false)
        XCTAssertTrue(precision.exists)
        XCTAssertFalse(precision.isEnabled)
        scrollTo(share, requiresFullVisibility: false)
        XCTAssertTrue(share.exists && share.isHittable && share.isEnabled)
    }

    func testPartyJoinPreviewDoesNotJoinOrShareUntilExplicitAccept() {
        launch("party-invite-preview")
        let button = app.buttons["festival-map.friends"]
        XCTAssertTrue(button.waitForExistence(timeout: 10)); button.tap()
        let join = app.buttons["parties.join.open"]
        scrollTo(join); join.tap()
        let invitation = app.buttons["parties.preview.55555555-5555-4555-8555-555555555555"]
        XCTAssertTrue(invitation.waitForExistence(timeout: 10)); scrollTo(invitation); invitation.tap()
        XCTAssertTrue(app.staticTexts["Fixture Party"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Fixture Friend"].exists)
        XCTAssertFalse(app.staticTexts["meetups.sharing"].exists)
        let accept = app.buttons["parties.join.confirm"]
        XCTAssertTrue(accept.waitForExistence(timeout: 10)); scrollTo(accept); accept.tap()
        XCTAssertTrue(app.buttons["meetups.start"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["meetups.sharing"].exists, "Joining is not location consent")
    }

    func testAccountGuildEmblemHeaderCompactAndAccessible() {
        for large in [false,true] {
            launch("account-privacy-header",largeText:large,light:large)
            openAccount()
            let name=app.staticTexts["account.header.name"],email=app.staticTexts["account.header.email"]
            let badge=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.profile.emblem","Guild tag PRIV, Oak symbol, Forest color, Shield shape")).firstMatch
            XCTAssertTrue(name.waitForExistence(timeout:10) && email.exists && badge.waitForExistence(timeout:10))
            XCTAssertEqual(name.label,"Fixture User")
            XCTAssertEqual(email.label,"fixture@example.invalid")
            XCTAssertFalse(app.staticTexts["PRIV"].exists,"Only the emblem is shown; the tag remains available in its accessibility description")
            scrollTo(name,requiresFullVisibility:false)
            let n=name.frame,b=badge.frame,e=email.frame
            XCTAssertFalse(n.isEmpty || b.isEmpty || e.isEmpty)
            if large { scrollTo(badge,requiresFullVisibility:false) }
            guildShot(large ? "Account emblem header accessibility" : "Account emblem header compact")
            XCTAssertEqual(e.minY-max(n.maxY,b.maxY),12,accuracy:4,"No reserved subtitle row remains between the identity and email")
            // SF shield artwork is narrower than its 26pt optical layout box.
            // Hosted native AX reports its intrinsic visible path (21x26pt),
            // not the surrounding frame; preserve the shape and exact height.
            XCTAssertGreaterThanOrEqual(b.width/b.height,0.75,"Shield must retain its native intrinsic proportions")
            XCTAssertLessThanOrEqual(b.width/b.height,0.92,"Shield must not stretch to a square")
            if large {
                XCTAssertGreaterThan(b.height,30,"Badge follows the title Dynamic Type metric")
                XCTAssertGreaterThanOrEqual(b.minY,n.maxY)
                XCTAssertEqual(b.midX,n.midX,accuracy:5)
                XCTAssertTrue(b.minX>=app.frame.minX && b.maxX<=app.frame.maxX)
            } else {
                XCTAssertTrue(app.frame.contains(n) && app.frame.contains(b) && app.frame.contains(e))
                XCTAssertEqual(b.height,26,accuracy:3,"Badge balances the title size, rather than a tiny compact row icon")
                XCTAssertGreaterThanOrEqual(b.minX,n.maxX)
                XCTAssertLessThanOrEqual(b.minX-n.maxX,8,"Name and emblem use a close native spacing")
                XCTAssertEqual(b.midY,n.midY,accuracy:3)
            }
            if large { scrollTo(email,requiresFullVisibility:false);XCTAssertTrue(email.isHittable) }
            let privacy=app.switches["account.guild-badge.visibility"];scrollTo(privacy,requiresFullVisibility:false)
            XCTAssertEqual(privacy.value as? String,"1","Header presentation must preserve the existing opt-in")
            XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
            app.terminate()
        }
    }

    func testAccountPrivacyAndBadgesEmptyRecovery() {
        launch("account-privacy-empty")
        openAccount()
        let badges = app.buttons["account.badges"]
        let discovery = app.switches["friends.discovery.toggle"]
        let badge = app.switches["account.guild-badge.visibility"]
        XCTAssertTrue(discovery.waitForExistence(timeout:10))
        XCTAssertTrue(badge.waitForExistence(timeout:10))
        scrollTo(badge)
        XCTAssertEqual(discovery.value as? String,"0")
        XCTAssertEqual(badge.value as? String,"0")
        XCTAssertFalse(badge.isEnabled)
        XCTAssertFalse(app.buttons["account.friend-discovery"].exists)
        XCTAssertFalse(app.buttons["account.guild-badge"].exists)
        XCTAssertTrue(app.staticTexts["Exact usernames always work, even when search is off."].exists)
        XCTAssertTrue(app.staticTexts["Only accepted friends can see your badge. Changing your primary guild turns sharing off."].exists)
        XCTAssertTrue(app.staticTexts["account.guild-badge.no-primary"].exists)
        guildShot("Account privacy no primary")
        scrollTo(badges); badges.tap()
        let retry = app.buttons["account.badges.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout:10))
        XCTAssertFalse(app.staticTexts["No Earned Badges Yet"].exists)
        retry.tap()
        XCTAssertTrue(app.staticTexts["No Earned Badges Yet"].waitForExistence(timeout:10))
        XCTAssertFalse(retry.exists)
        guildShot("Account Badges empty")
        guildBack()
        XCTAssertTrue(badges.waitForExistence(timeout:10))
        XCTAssertTrue(badge.exists || discovery.exists)
        scrollTo(badges); badges.tap()
        XCTAssertTrue(app.staticTexts["No Earned Badges Yet"].waitForExistence(timeout:3))
    }

    func testAccountGuildBadgeToggleRespondsBeforeReceiptAndGuardsScope() {
        launch("account-privacy-badge-intent")
        openAccount()
        let badge=app.switches["account.guild-badge.visibility"]
        let discovery=app.switches["friends.discovery.toggle"]
        let hero=app.descendants(matching:.any).matching(NSPredicate(format:"label CONTAINS %@","Guild tag PRIV, Oak symbol, Forest color, Shield shape")).firstMatch
        let retry=app.buttons["account.guild-badge.retry"]
        let refresh=app.buttons["account.guild-badge.refresh"]
        let shared=guildHUD("Guild badge shared."),hidden=guildHUD("Guild badge hidden.")
        XCTAssertTrue(badge.waitForExistence(timeout:10));scrollTo(badge)
        XCTAssertTrue(badge.isEnabled && discovery.exists)
        XCTAssertEqual(badge.value as? String,"0")
        let badgeBefore=badge.frame,discoveryBefore=discovery.frame
        func pending(_ value:String,_ requests:String) {
            XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@ AND enabled == false",value),object:badge)],timeout:2) == .completed,
                          "Native switch must reflect intent immediately while the real request is delayed")
            waitValue("ui.badge-intent-writes",requests,timeout:2)
        }
        func settled(_ value:String) {
            XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@ AND enabled == true",value),object:badge)],timeout:15) == .completed)
        }
        badge.switches.firstMatch.tap();pending("1","1")
        XCTAssertEqual(badge.frame.minY,badgeBefore.minY,accuracy:2)
        XCTAssertEqual(badge.frame.height,badgeBefore.height,accuracy:2)
        XCTAssertEqual(discovery.frame.minY,discoveryBefore.minY,accuracy:2)
        XCTAssertFalse(shared.exists || hero.exists,"Intent does not publish the actual badge")
        guildShot("Guild badge enable intent pending")
        settled("1")
        XCTAssertTrue(hero.waitForExistence(timeout:10))
        scrollTo(badge)
        badge.switches.firstMatch.tap();pending("0","2")
        XCTAssertFalse(hidden.exists,"Do not announce hiding before a receipt")
        XCTAssertTrue(refresh.waitForExistence(timeout:15))
        XCTAssertEqual(badge.value as? String,"1","Definite rejection rolls back")
        XCTAssertFalse(retry.exists)
        guildShot("Guild badge definite rejection rolled back")
        scrollTo(refresh);refresh.tap();settled("1")
        scrollTo(badge);badge.switches.firstMatch.tap();pending("0","3")
        XCTAssertTrue(retry.waitForExistence(timeout:15))
        XCTAssertEqual(badge.value as? String,"1","Ambiguous result retains last confirmed setting")
        XCTAssertFalse(badge.isEnabled)
        XCTAssertTrue(app.staticTexts["The badge update couldn’t be confirmed. Your last confirmed setting is shown. Retry the same request."].exists)
        guildShot("Guild badge ambiguous result retains confirmed setting")
        scrollTo(retry);retry.tap();pending("0","4")
        settled("0")
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:hero)],timeout:10) == .completed)
        scrollTo(badge)
        guildShot("Guild badge disable receipt confirmed")
        badge.switches.firstMatch.tap();pending("1","5")
        settled("0")
        XCTAssertFalse(shared.exists || hero.exists,"A fresh different primary resets consent")
        guildShot("Guild badge primary switch resets pending intent")
        scrollTo(badge);badge.switches.firstMatch.tap();pending("1","6")
        let out=app.buttons["Sign Out"];scrollTo(out);out.tap()
        XCTAssertTrue(app.buttons["account.sign-in"].waitForExistence(timeout:10))
        XCTAssertFalse(badge.exists)
        signIn()
        XCTAssertTrue(app.staticTexts["Fixture Second Account"].waitForExistence(timeout:10))
        XCTAssertTrue(badge.waitForExistence(timeout:10));scrollTo(badge)
        XCTAssertEqual(badge.value as? String,"0");XCTAssertFalse(badge.isEnabled)
        XCTAssertFalse(retry.exists || hero.exists || shared.exists)
        guildShot("Guild badge pending intent excluded from replacement owner")
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
    }

    func testAccountPrivacyToggleRecoveryAndOwnerIsolation() {
        launch("account-privacy-recovery")
        openAccount()
        let discovery = app.switches["friends.discovery.toggle"]
        let badge = app.switches["account.guild-badge.visibility"]
        XCTAssertTrue(discovery.waitForExistence(timeout:10))
        scrollTo(discovery)
        XCTAssertEqual(discovery.value as? String,"0")
        XCTAssertTrue(badge.waitForExistence(timeout:10))
        XCTAssertEqual(badge.value as? String,"0")
        discovery.switches.firstMatch.tap()
        let discoveryRetry = app.buttons["friends.discovery.retry"]
        XCTAssertTrue(discoveryRetry.waitForExistence(timeout:10))
        XCTAssertEqual(discovery.value as? String,"0")
        XCTAssertFalse(discovery.isEnabled)
        scrollTo(discoveryRetry); discoveryRetry.tap()
        expectation(for:NSPredicate(format:"value == %@","1"),evaluatedWith:discovery); waitForExpectations(timeout:10)
        scrollTo(badge); badge.switches.firstMatch.tap()
        let badgeRetry = app.buttons["account.guild-badge.retry"]
        XCTAssertTrue(badgeRetry.waitForExistence(timeout:10))
        XCTAssertEqual(badge.value as? String,"0")
        XCTAssertFalse(badge.isEnabled)
        scrollTo(badgeRetry); badgeRetry.tap()
        expectation(for:NSPredicate(format:"value == %@","1"),evaluatedWith:badge); waitForExpectations(timeout:10)
        scrollTo(badge)
        XCTAssertTrue(app.staticTexts["Exact usernames always work, even when search is off."].exists)
        XCTAssertTrue(app.staticTexts["Only accepted friends can see your badge. Changing your primary guild turns sharing off."].exists)
        XCTAssertFalse(app.staticTexts["account.guild-badge.no-primary"].exists)
        guildShot("Account privacy enabled")
        let hero = app.descendants(matching:.any).matching(NSPredicate(format:"label CONTAINS %@","Guild tag PRIV, Oak symbol, Forest color, Shield shape")).firstMatch
        XCTAssertTrue(hero.waitForExistence(timeout:10))
        badge.switches.firstMatch.tap()
        expectation(for:NSPredicate(format:"value == %@","0"),evaluatedWith:badge); waitForExpectations(timeout:10)
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"enabled == true"),object:badge)],timeout:10) == .completed)
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:hero)],timeout:10) == .completed)
        let out = app.buttons["Sign Out"]
        scrollTo(out); out.tap()
        XCTAssertTrue(app.buttons["account.sign-in"].waitForExistence(timeout:10))
        XCTAssertFalse(badge.exists || discovery.exists)
        signIn()
        XCTAssertTrue(app.staticTexts["Fixture Second Account"].waitForExistence(timeout:10))
        XCTAssertTrue(discovery.waitForExistence(timeout:10)); scrollTo(discovery)
        XCTAssertEqual(discovery.value as? String,"0")
        XCTAssertTrue(badge.waitForExistence(timeout:10)); scrollTo(badge)
        XCTAssertEqual(badge.value as? String,"0")
        XCTAssertFalse(badge.isEnabled)
        XCTAssertFalse(hero.exists)
        let badges = app.buttons["account.badges"];scrollTo(badges);badges.tap()
        XCTAssertTrue(app.staticTexts["No Earned Badges Yet"].waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["\(festival), attended 2026, 2025"].exists)
    }

    func testAddFriendQuerySurvivesAppSwitchWithoutStaleResults() {
        launch("friends-search-resume")
        openAccount()
        let friends = app.buttons["account.friends"];scrollTo(friends);friends.tap()
        let add = app.buttons["friends.empty.add"]
        XCTAssertTrue(add.waitForExistence(timeout:10));add.tap()
        let username = app.searchFields.firstMatch
        XCTAssertTrue(username.waitForExistence(timeout:10));username.tap();username.typeText("F")
        let oldResult = app.buttons["friends.request.22222222-2222-4222-8222-222222222222"]
        let freshResult = app.buttons["friends.request.99999999-9999-4999-8999-999999999999"]
        XCTAssertTrue(oldResult.waitForExistence(timeout:10))
        XCTAssertFalse(freshResult.exists)
        backgroundRenfoAndResume()
        XCTAssertTrue(username.waitForExistence(timeout:10))
        XCTAssertEqual(username.value as? String,"F")
        XCTAssertFalse(oldResult.exists,"Stale private search candidates must be cleared on background")
        XCTAssertTrue(freshResult.waitForExistence(timeout:10),"The same query must re-run using authorized fresh data")
        XCTAssertFalse(oldResult.exists)
        guildShot("Add Friend query after app switch")
        closeAddFriendSheet()
        XCTAssertTrue(add.waitForExistence(timeout:10));add.tap()
        XCTAssertTrue(username.waitForExistence(timeout:10))
        XCTAssertEqual(username.value as? String,"Username")
        XCTAssertFalse(freshResult.exists || oldResult.exists)
        XCTAssertTrue(app.staticTexts["Find a Friend"].waitForExistence(timeout:10))
        closeAddFriendSheet()
    }

    private func chooseEmblem(_ identifier:String,_ value:String, menuShot:String?=nil) {
        let picker=app.buttons[identifier]
        // Emblem choices extend below the software keyboard after typing.
        // Gesture only inside the actual visible Form, never in the keyboard.
        for _ in 0..<10 {
            // A previous native menu selection may have already dismissed
            // the keyboard. When the next picker is fully visible and hittable,
            // use that direct evidence rather than asking the simulator to
            // snapshot its remote keyboard hierarchy during menu dismissal.
            let top=max(app.frame.minY,app.navigationBars.allElementsBoundByIndex.last?.frame.maxY ?? app.frame.minY)+12
            let editorMarker=app.staticTexts["ui.editor-transport"]
            let visibleBottom=editorMarker.exists && editorMarker.isHittable ? editorMarker.frame.minY : app.frame.maxY-34
            if picker.exists && picker.isHittable && picker.frame.minY>=top && picker.frame.maxY<=visibleBottom { break }
            let keyboard=app.keyboards.firstMatch
            if !keyboard.exists { break }
            let bottom=min(app.frame.maxY,keyboard.frame.minY)-12
            if picker.exists && picker.isHittable && picker.frame.minY>=top && picker.frame.maxY<=bottom { break }
            guard bottom-top>44 else { break }
            let directionDown = !picker.exists || picker.frame.maxY>bottom
            let begin=top+(bottom-top)*(directionDown ? 0.80 : 0.20)
            let end=top+(bottom-top)*(directionDown ? 0.20 : 0.80)
            let start=app.coordinate(withNormalizedOffset:CGVector(dx:0.45,dy:(begin-app.frame.minY)/app.frame.height))
            let finish=app.coordinate(withNormalizedOffset:CGVector(dx:0.45,dy:(end-app.frame.minY)/app.frame.height))
            start.press(forDuration:0.01,thenDragTo:finish)
        }
        scrollTo(picker); XCTAssertTrue(picker.isHittable);picker.tap()
        let choice=app.buttons[value]
        XCTAssertTrue(choice.waitForExistence(timeout:10))
        if let menuShot { guildShot(menuShot) }
        choice.tap()
    }

    private func revealCreateAction(_ action:XCUIElement) {
        // A genuine native option change leaves ordinary text focus, so the
        // shorter Duo form can expose the system confirmation action again.
        let keyboard=app.keyboards.firstMatch
        let done=app.buttons["guild.editor.keyboard-done"]
        // After real Home/activate, iOS may restore the keyboard only after
        // the first accessibility snapshot. Re-evaluate if that happens;
        // completion still requires a genuinely closed keyboard and action.
        var keyboardSettled=false
        for attempt in 0...3 {
            let dismissed=XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:keyboard)
            // A completed predicate already proves absence. Do not immediately
            // issue a second expensive keyboard snapshot on a transitioning UI.
            if XCTWaiter.wait(for:[dismissed],timeout:5) == .completed {
                keyboardSettled=true;break
            }
            guard attempt < 3 else { break }
            XCTAssertTrue(done.waitForExistence(timeout:5) && done.isHittable,"Native text editing must expose keyboard Done when needed")
            done.tap()
        }
        XCTAssertTrue(keyboardSettled,"Native keyboard must actually dismiss before confirmation")
        let name=app.textFields["Guild Name"]
        for _ in 0..<5 {
            if action.exists && action.isHittable && name.exists && name.isHittable { break }
            let start=app.coordinate(withNormalizedOffset:CGVector(dx:0.42,dy:0.25))
            let finish=app.coordinate(withNormalizedOffset:CGVector(dx:0.42,dy:0.75))
            start.press(forDuration:0.01,thenDragTo:finish)
        }
        XCTAssertTrue(action.waitForExistence(timeout:10) && action.isHittable)
        XCTAssertTrue(name.waitForExistence(timeout:10) && name.isHittable)
    }

    func testGuildEmblemUnsupportedServerDoesNotFallbackWrite() {
        launch("guild-emblem-old-server")
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"]
        XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"],tag=app.textFields["Guild Tag"]
        let createAction=app.buttons["guild.editor.save"]
        XCTAssertTrue(name.waitForExistence(timeout:10))
        // This fixture tests definitive rejection, not keyboard scrolling
        // (the separate Create draft test exercises every picker after text).
        // Selecting the appearance first is an equally valid real entry path.
        chooseEmblem("guild.emblem.symbol","Moon")
        chooseEmblem("guild.emblem.color","Ocean")
        chooseEmblem("guild.emblem.shape","Hexagon")
        for _ in 0..<5 {
            if name.exists && name.isHittable { break }
            let start=app.coordinate(withNormalizedOffset:CGVector(dx:0.42,dy:0.25))
            let finish=app.coordinate(withNormalizedOffset:CGVector(dx:0.42,dy:0.75))
            start.press(forDuration:0.01,thenDragTo:finish)
        }
        XCTAssertTrue(name.waitForExistence(timeout:10) && name.isHittable)
        name.tap();name.typeText("Fixture Old Server")
        scrollTo(tag);tag.tap();tag.typeText("OLD1\n")
        XCTAssertEqual(tag.value as? String,"OLD1")
        let preview=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.emblem.preview","Emblem preview, Moon symbol, Ocean color, Hexagon shape")).firstMatch
        scrollTo(preview,requiresFullVisibility:false);XCTAssertTrue(preview.exists)
        revealCreateAction(createAction)
        XCTAssertTrue(createAction.isEnabled);createAction.tap()
        let failure=app.staticTexts["guild.sheet.error"]
        XCTAssertTrue(failure.waitForExistence(timeout:10))
        XCTAssertTrue(failure.label.contains("Guild emblem customization isn’t available yet"))
        XCTAssertEqual(name.value as? String,"Fixture Old Server")
        XCTAssertEqual(tag.value as? String,"OLD1")
        scrollTo(preview,requiresFullVisibility:false)
        XCTAssertTrue(preview.exists,"Old service rejection must not erase the unsent selection")
        revealCreateAction(createAction)
        XCTAssertFalse(app.buttons["guild.sheet.retry"].exists,"Definitive rejected operation is not an ambiguous write")
        XCTAssertTrue(createAction.isEnabled)
        guildShot("Old service preserves emblem draft")
        app.buttons["guild.editor.close"].tap()
        XCTAssertTrue(create.waitForExistence(timeout:10))
        XCTAssertTrue(app.staticTexts["No Guilds Yet"].exists,"No fallback guild was created")
    }

    func testGuildEmblemUnclaimedOwnerRoundTripAndSameReceipt() {
        launch("guild-emblem-unclaimed", light:true)
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let row=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
        XCTAssertTrue(row.waitForExistence(timeout:10))
        XCTAssertFalse(row.label.contains("Guild tag"),"An unclaimed guild has a generic shield")
        row.tap()
        let menu=app.buttons["guild.detail.manage"]
        XCTAssertTrue(menu.waitForExistence(timeout:10));menu.tap()
        let edit=app.buttons["guild.detail.edit"]
        XCTAssertTrue(edit.waitForExistence(timeout:10));edit.tap()
        XCTAssertFalse(app.buttons["guild.identity.open"].exists)
        let tag=app.textFields["Guild Tag"],save=app.buttons["guild.editor.save"]
        XCTAssertTrue(tag.waitForExistence(timeout:10))
        XCTAssertFalse(save.isEnabled)
        XCTAssertEqual(tag.value as? String,"Optional")
        tag.tap();tag.typeText("CLAM")
        chooseEmblem("guild.emblem.symbol","Sun",menuShot:"Native emblem symbol options")
        chooseEmblem("guild.emblem.color","Crimson",menuShot:"Native emblem color options")
        chooseEmblem("guild.emblem.shape","Circle",menuShot:"Native emblem shape options")
        let preview=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.emblem.preview","Emblem preview, Sun symbol, Crimson color, Circle shape")).firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout:10))
        XCTAssertLessThan(preview.frame.midY,app.buttons["guild.emblem.symbol"].frame.midY)
        XCTAssertFalse(app.staticTexts["Badge"].exists)
        revealCreateAction(save)
        XCTAssertEqual(save.label,"Save");XCTAssertTrue(save.isEnabled && save.isHittable)
        guildShot("Unclaimed emblem owner preview")
        save.tap()
        let retry=app.buttons["guild.sheet.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout:10))
        XCTAssertFalse(save.isEnabled)
        XCTAssertTrue(preview.exists)
        scrollTo(retry);retry.tap()
        XCTAssertTrue(menu.waitForExistence(timeout:10))
        XCTAssertFalse(tag.exists,"One confirmed edit dismisses the entire editor")
        guildBack()
        expectation(for:NSPredicate(format:"label CONTAINS %@","Guild tag CLAM, Sun symbol, Crimson color, Circle shape"),evaluatedWith:row)
        waitForExpectations(timeout:10)
        guildShot("Claimed emblem round-trip")
        row.tap();menu.tap();edit.tap()
        XCTAssertTrue(tag.waitForExistence(timeout:10))
        XCTAssertEqual(tag.value as? String,"CLAM")
        XCTAssertTrue(app.staticTexts["guild.tag.current"].waitForExistence(timeout:10))
        XCTAssertFalse(app.descendants(matching:.any)["guild.tag.checking"].firstMatch.exists)
        XCTAssertFalse(save.isEnabled,"Reloaded identical custom emblem has no pending changes")
        XCTAssertTrue(preview.waitForExistence(timeout:10))
    }

    private func openUnifiedGuildEditor(_ scenario: String) -> (XCUIElement,XCUIElement) {
        launch(scenario)
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let row=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
        XCTAssertTrue(row.waitForExistence(timeout:10));row.tap()
        let menu=app.buttons["guild.detail.manage"]
        XCTAssertTrue(menu.waitForExistence(timeout:10));menu.tap()
        let edit=app.buttons["guild.detail.edit"]
        XCTAssertTrue(edit.waitForExistence(timeout:10));edit.tap()
        let name=app.textFields["Guild Name"],save=app.buttons["guild.editor.save"]
        XCTAssertTrue(name.waitForExistence(timeout:10))
        XCTAssertFalse(save.isEnabled)
        XCTAssertFalse(app.buttons["guild.identity.open"].exists)
        return (name,save)
    }
    private func replaceGuildEditorField(_ field:XCUIElement,old:String,new:String,emptyPlaceholder:String?=nil) {
        scrollTo(field);field.coordinate(withNormalizedOffset:CGVector(dx:0.98,dy:0.5)).tap()
        field.typeText(String(repeating:XCUIKeyboardKey.delete.rawValue,count:old.count)+new)
        if new.isEmpty,let emptyPlaceholder {
            XCTAssertEqual(field.placeholderValue,emptyPlaceholder)
            XCTAssertEqual(field.value as? String,emptyPlaceholder)
        } else {
            XCTAssertEqual(field.value as? String,new)
        }
    }
    private func guildEditorState() -> String {
        let state=app.staticTexts["ui.guild-editor.state"]
        return state.exists ? (state.value as? String ?? "no fixture value") : "fixture state unavailable"
    }
    private func waitForGuildEditorAuthorization(_ save:XCUIElement,minimumReads:Int,diagnosticShot:String) {
        let restored=XCTNSPredicateExpectation(predicate:NSPredicate(format:"enabled == true"),object:save)
        let result=XCTWaiter.wait(for:[restored],timeout:15)
        let state=guildEditorState()
        guildShot(diagnosticShot)
        XCTAssertEqual(result,.completed,"Fresh same-owner editing access did not recover: \(state)")
        XCTAssertTrue(state.contains("active=true") && state.contains("needs=false") && state.contains("auth=true"),"Expected a real active editor and fresh authorization: \(state)")
        let reads=Int(state.components(separatedBy:"reads=").last ?? "") ?? 0
        XCTAssertGreaterThanOrEqual(reads,minimumReads,"Authorization requires a fresh backend detail read: \(state)")
    }
    func testGuildUnifiedOwnerDraftConflictAndAtomicSave() {
        let (name,save)=openUnifiedGuildEditor("guild-unified-owner")
        let tag=app.textFields["Guild Tag"],description=app.textFields["guild.editor.description"]
        XCTAssertTrue(tag.exists && description.exists)
        let initialPreview=app.descendants(matching:.any)["guild.emblem.preview"].firstMatch
        let emblemLabel=app.staticTexts["Emblem"],symbol=app.buttons["guild.emblem.symbol"]
        XCTAssertTrue(initialPreview.exists && emblemLabel.exists && symbol.exists)
        XCTAssertGreaterThan(initialPreview.frame.width,description.frame.width,"Unified owner editor uses the shared standalone preview")
        XCTAssertLessThan(emblemLabel.frame.midY,initialPreview.frame.midY)
        XCTAssertLessThan(initialPreview.frame.midY,symbol.frame.midY)
        scrollTo(initialPreview,requiresFullVisibility:true)
        guildShot("Unified standalone emblem preview")
        let preview=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.emblem.preview","Moon symbol, Ocean color, Hexagon shape")).firstMatch
        func changeFields(oldName:String,oldDescription:String,newName:String) {
            replaceGuildEditorField(name,old:oldName,new:newName)
            replaceGuildEditorField(tag,old:"FIX1",new:"RUNE")
            replaceGuildEditorField(description,old:oldDescription,new:"Unified notes")
            chooseEmblem("guild.emblem.symbol","Moon")
            chooseEmblem("guild.emblem.color","Ocean")
            chooseEmblem("guild.emblem.shape","Hexagon")
            XCTAssertTrue(preview.waitForExistence(timeout:10))
            revealCreateAction(save)
        }
        changeFields(oldName:"Fixture Guild",oldDescription:"",newName:"Fixture Guild Draft")
        backgroundRenfoAndResume()
        XCTAssertTrue(name.waitForExistence(timeout:10))
        XCTAssertEqual(name.value as? String,"Fixture Guild Draft")
        waitForGuildEditorAuthorization(save,minimumReads:2,diagnosticShot:"Unified owner resume diagnostics")
        XCTAssertEqual(tag.value as? String,"RUNE")
        XCTAssertEqual(description.value as? String,"Unified notes")
        scrollTo(preview,requiresFullVisibility:false);XCTAssertTrue(preview.exists)
        revealCreateAction(save);guildShot("Unified owner draft after app switch");save.tap()
        let rename=app.buttons["Change Tag"];XCTAssertTrue(rename.waitForExistence(timeout:10));rename.tap()
        let conflict=app.staticTexts["guild.editor.conflict"]
        XCTAssertTrue(conflict.waitForExistence(timeout:10))
        XCTAssertFalse(save.isEnabled);XCTAssertFalse(app.buttons["guild.sheet.retry"].exists)
        XCTAssertEqual(name.value as? String,"Fixture Guild Draft")
        XCTAssertEqual(tag.value as? String,"RUNE")
        let reload=app.buttons["guild.editor.reload"];scrollTo(reload);reload.tap()
        let alert=app.alerts["Reload Guild Details?"];XCTAssertTrue(alert.waitForExistence(timeout:10))
        tapNativeAlertAction(alert,label:"Keep Draft")
        XCTAssertEqual(name.value as? String,"Fixture Guild Draft")
        guildShot("Unified editor stale conflict")
        scrollTo(reload);reload.tap();XCTAssertTrue(alert.waitForExistence(timeout:10));tapNativeAlertAction(alert,label:"Reload")
        expectation(for:NSPredicate(format:"value == %@","Concurrent Guild"),evaluatedWith:name);waitForExpectations(timeout:10)
        XCTAssertFalse(save.isEnabled);XCTAssertFalse(conflict.exists)
        XCTAssertEqual(description.value as? String,"Concurrent notes")
        changeFields(oldName:"Concurrent Guild",oldDescription:"Concurrent notes",newName:"Fixture Guild Updated")
        save.tap();XCTAssertTrue(rename.waitForExistence(timeout:10));rename.tap()
        XCTAssertTrue(app.staticTexts["Fixture Guild Updated"].waitForExistence(timeout:10))
        XCTAssertTrue(app.staticTexts["Unified notes"].exists)
        XCTAssertFalse(name.exists)
        guildShot("Unified confirmed atomic edit")
    }
    func testGuildUnifiedAdminMetadataAndRevokedDraft() {
        let (name,save)=openUnifiedGuildEditor("guild-unified-admin")
        XCTAssertFalse(app.textFields["Guild Tag"].exists)
        XCTAssertFalse(app.buttons["guild.emblem.symbol"].exists)
        guildShot("Unified admin metadata editor")
        replaceGuildEditorField(name,old:"Fixture Guild",new:"Fixture Guild Updated")
        revealCreateAction(save);backgroundRenfoAndResume()
        XCTAssertTrue(name.waitForExistence(timeout:10))
        XCTAssertEqual(name.value as? String,"Fixture Guild Updated")
        waitForGuildEditorAuthorization(save,minimumReads:2,diagnosticShot:"Unified admin resume diagnostics")
        revealCreateAction(save);save.tap()
        XCTAssertTrue(app.staticTexts["Fixture Guild Updated"].waitForExistence(timeout:10))
        let menu=app.buttons["guild.detail.manage"];XCTAssertTrue(menu.waitForExistence(timeout:10));menu.tap()
        let edit=app.buttons["guild.detail.edit"];XCTAssertTrue(edit.waitForExistence(timeout:10));edit.tap()
        replaceGuildEditorField(name,old:"Fixture Guild Updated",new:"Unsaved revoked edit")
        revealCreateAction(save);backgroundRenfoAndResume()
        let dismissed=XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:name)
        XCTAssertEqual(XCTWaiter.wait(for:[dismissed],timeout:15),.completed,"Actual role revocation clears the edit context")
        if !menu.waitForExistence(timeout:5) {
            let row=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
            XCTAssertTrue(row.waitForExistence(timeout:10));row.tap()
            XCTAssertTrue(menu.waitForExistence(timeout:10))
        }
        menu.tap();XCTAssertFalse(edit.exists,"Revoked admin cannot reopen Edit Guild")
    }
    func testGuildUnifiedEditorRecoversInterruptedAuthorizationRead() {
        let (name,save)=openUnifiedGuildEditor("guild-unified-revalidation")
        replaceGuildEditorField(name,old:"Fixture Guild",new:"Fixture Guild Updated")
        revealCreateAction(save);XCTAssertTrue(save.isEnabled)
        backgroundRenfoAndResume()
        let checking=app.descendants(matching:.any)["guild.editor.revalidating"].firstMatch
        let checkingVisible=checking.waitForExistence(timeout:6)
        guildShot("Unified interrupted read pending")
        XCTAssertTrue(checkingVisible,"Actual foreground read did not start: \(guildEditorState())")
        XCTAssertFalse(save.isEnabled,"Never save while a new authorization read is pending")
        backgroundRenfoAndResume()
        let error=app.staticTexts["guild.sheet.error"]
        XCTAssertTrue(error.waitForExistence(timeout:12),"Fresh read failure must expose recovery, not an endless spinner")
        XCTAssertFalse(save.isEnabled)
        XCTAssertEqual(name.value as? String,"Fixture Guild Updated")
        let refresh=app.buttons["guild.sheet.refresh"];scrollTo(refresh);refresh.tap()
        waitForGuildEditorAuthorization(save,minimumReads:4,diagnosticShot:"Unified interrupted read recovery")
        XCTAssertEqual(name.value as? String,"Fixture Guild Updated")
        XCTAssertFalse(error.exists)
        revealCreateAction(save);save.tap()
        XCTAssertTrue(app.staticTexts["Fixture Guild Updated"].waitForExistence(timeout:10))
        XCTAssertFalse(name.exists)
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
    }
    func testGuildUnifiedLandingPreservesAmbiguousReceipt() {
        launch("guild-unified-landing-recovery")
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let retry=app.buttons["guild.retry"],refresh=app.buttons["guild.refresh"]
        XCTAssertTrue(retry.waitForExistence(timeout:10))
        XCTAssertFalse(refresh.exists,"Generic Refresh must never discard the interrupted atomic edit receipt")
        XCTAssertFalse(app.buttons["guild.add"].isEnabled)
        let row=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
        XCTAssertTrue(row.waitForExistence(timeout:10));XCTAssertFalse(row.isEnabled)
        guildShot("Unified landing protected receipt")
        scrollTo(retry);retry.tap()
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@","Recovered Guild")).firstMatch.waitForExistence(timeout:10))
        XCTAssertFalse(retry.exists)
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
        guildShot("Unified landing confirmed recovery")
    }
    func testGuildUnifiedUnclaimedMetadataAndOldService() {
        let (name,save)=openUnifiedGuildEditor("guild-unified-unclaimed")
        let tag=app.textFields["Guild Tag"]
        XCTAssertTrue(tag.waitForExistence(timeout:10));XCTAssertEqual(tag.value as? String,"Optional")
        XCTAssertFalse(app.descendants(matching:.any)["guild.tag.checking"].firstMatch.exists)
        replaceGuildEditorField(name,old:"Fixture Guild",new:"Fixture Guild Updated")
        revealCreateAction(save);XCTAssertTrue(save.isEnabled);save.tap()
        XCTAssertTrue(app.staticTexts["Fixture Guild Updated"].waitForExistence(timeout:10));XCTAssertFalse(name.exists)
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
        app.terminate()
        let (oldName,oldSave)=openUnifiedGuildEditor("guild-unified-old-server")
        replaceGuildEditorField(oldName,old:"Fixture Guild",new:"Fixture Guild Updated")
        revealCreateAction(oldSave);oldSave.tap()
        let error=app.staticTexts["guild.sheet.error"]
        XCTAssertTrue(error.waitForExistence(timeout:10))
        XCTAssertTrue(error.label.contains("Unified guild editing isn’t available yet"))
        XCTAssertEqual(oldName.value as? String,"Fixture Guild Updated")
        XCTAssertTrue(oldSave.isEnabled)
        XCTAssertFalse(app.buttons["guild.sheet.retry"].exists,"Definitive rejection must not replay a mutation")
        guildShot("Unified edit unsupported service")
        app.buttons["guild.editor.close"].tap()
        XCTAssertTrue(app.staticTexts["Fixture Guild"].waitForExistence(timeout:10))
    }

    func testGuildTagAvailabilityDebouncesAndRecovers() {
        launch("guild-tag-availability")
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"]
        XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"],tag=app.textFields["Guild Tag"]
        let action=app.buttons["guild.editor.save"]
        XCTAssertTrue(name.waitForExistence(timeout:10));name.tap();name.typeText("Availability Fixture")
        func replaceTag(_ previous:String,with value:String) {
            XCTAssertEqual(tag.value as? String,previous,"Verify actual input before the next availability check")
            // The trailing check icon can change the effective input region.
            // Open the native text edit menu, and require an observed selection
            // action instead of assuming a double tap selected the old word.
            scrollTo(tag)
            let input=tag.coordinate(withNormalizedOffset:CGVector(dx:0.85,dy:0.5))
            input.tap()
            XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout:5))
            input.press(forDuration:1.1)
            let selectAll=app.descendants(matching:.any).matching(NSPredicate(format:"label == %@","Select All")).firstMatch
            let copy=app.descendants(matching:.any).matching(NSPredicate(format:"label == %@","Copy")).firstMatch
            if selectAll.waitForExistence(timeout:2) && selectAll.isHittable {
                selectAll.tap()
            } else {
                // A long press may already select the contiguous single word;
                // verify the system menu exposes Copy (not only insertion).
                XCTAssertTrue(copy.waitForExistence(timeout:3) && copy.isHittable,"The native edit menu must confirm a real selection")
            }
            // The exact resulting value still proves the whole prior word
            // was replaced; a partially selected or inserted value fails.
            tag.typeText(value)
            XCTAssertEqual(tag.value as? String,value,"Availability must correspond to the actual typed tag")
        }
        let checking=app.descendants(matching:.any)["guild.tag.checking"].firstMatch
        let available=app.descendants(matching:.any)["guild.tag.available"].firstMatch
        let unavailable=app.descendants(matching:.any)["guild.tag.unavailable"].firstMatch
        scrollTo(tag);tag.tap();tag.typeText("AB")
        XCTAssertEqual(tag.value as? String,"AB")
        XCTAssertTrue(app.staticTexts["guild.tag.format"].waitForExistence(timeout:10))
        XCTAssertFalse(checking.exists || available.exists || unavailable.exists)
        XCTAssertFalse(action.isEnabled)
        tag.typeText("USY")
        XCTAssertEqual(tag.value as? String,"ABUSY")
        XCTAssertTrue(unavailable.waitForExistence(timeout:10));XCTAssertFalse(action.isEnabled)
        replaceTag("ABUSY",with:"FAIL")
        let failure=app.staticTexts["guild.tag.check-error"]
        XCTAssertTrue(failure.waitForExistence(timeout:10))
        XCTAssertTrue(action.isEnabled,"An advisory check failure must not block authoritative creation")
        let retry=app.buttons["guild.tag.check-retry"];scrollTo(retry,requiresFullVisibility:false);retry.tap()
        XCTAssertTrue(available.waitForExistence(timeout:10));XCTAssertFalse(failure.exists)
        replaceTag("FAIL",with:"SLOW")
        XCTAssertTrue(checking.waitForExistence(timeout:10))
        // Leave the valid input settled beyond debounce; fixture response is delayed 8s.
        let pending=XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:checking)
        XCTAssertEqual(XCTWaiter.wait(for:[pending],timeout:1.2),.timedOut)
        replaceTag("SLOW",with:"FAST")
        XCTAssertTrue(available.waitForExistence(timeout:10))
        let stale=XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == true"),object:unavailable)
        XCTAssertEqual(XCTWaiter.wait(for:[stale],timeout:8.2),.timedOut,"Late unavailable response must not replace the valid new tag")
        XCTAssertTrue(available.exists && action.isEnabled)
        XCTAssertFalse(app.buttons["Check Tag"].exists)
        XCTAssertEqual(tag.frame.midY,available.frame.midY,accuracy:8,"Available check stays inline with the Tag input")
        XCTAssertGreaterThan(available.frame.midX,tag.frame.midX)
        XCTAssertFalse(app.staticTexts["Tag available"].exists,"No redundant success footer line")
        guildShot("Inline guild tag availability")
        app.buttons["guild.editor.close"].tap()
        XCTAssertTrue(create.waitForExistence(timeout:10))
        XCTAssertTrue(app.staticTexts["No Guilds Yet"].exists,"Availability performs no create")
        let counts=app.staticTexts["ui.tag-checks"]
        XCTAssertTrue(counts.waitForExistence(timeout:10))
        let reads=counts.value as? String ?? ""
        XCTAssertTrue(reads.contains("ABUSY:1") && reads.contains("FAIL:2") && reads.contains("FAST:1") && reads.contains("SLOW:1"),reads)
        XCTAssertFalse(reads.contains("AB:"),"Invalid format must not consume quota")
    }

    func testGuildCreateDraftSurvivesAppSwitchAndCancel() {
        launch("account-privacy-empty")
        openAccount()
        let guilds = app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create = app.buttons["guild.empty.create"]
        XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name = app.textFields["Guild Name"], tag = app.textFields["Guild Tag"]
        let action = app.buttons["guild.editor.save"]
        XCTAssertTrue(name.waitForExistence(timeout:10))
        XCTAssertEqual(action.label,"Create")
        XCTAssertFalse(action.isEnabled)
        let description = app.textFields["guild.editor.description"]
        let crestPicker = app.buttons["guild.emblem.symbol"]
        let emblem = app.staticTexts["Emblem"]
        XCTAssertTrue(tag.exists && description.exists && emblem.exists && crestPicker.exists)
        XCTAssertEqual(name.label,"Name")
        XCTAssertEqual(tag.label,"Tag")
        XCTAssertGreaterThan(name.frame.minX,description.frame.minX+12,"Name uses the native trailing-input row")
        XCTAssertGreaterThan(tag.frame.minX,description.frame.minX+12,"Tag uses the native trailing-input row")
        XCTAssertLessThan(name.frame.midY,tag.frame.midY)
        XCTAssertLessThan(tag.frame.midY,description.frame.midY)
        XCTAssertLessThan(description.frame.midY,emblem.frame.midY)
        let initialPreview=app.descendants(matching:.any)["guild.emblem.preview"].firstMatch
        XCTAssertTrue(initialPreview.exists)
        XCTAssertLessThan(emblem.frame.midY,initialPreview.frame.midY)
        XCTAssertLessThan(initialPreview.frame.midY,crestPicker.frame.midY)
        XCTAssertEqual(initialPreview.frame.midX,app.frame.midX,accuracy:8,"Live preview is centered above native pickers")
        XCTAssertFalse(app.staticTexts["Badge"].exists,"No redundant trailing badge row")
        XCTAssertFalse(initialPreview.label.contains("tag"),"Preview describes the emblem only")
        XCTAssertGreaterThan(initialPreview.frame.width,description.frame.width,"Standalone preview uses the Form canvas, not the inset input card")
        guildShot("Create Guild toolbar disabled")
        scrollTo(initialPreview,requiresFullVisibility:true)
        XCTAssertTrue(initialPreview.isHittable)
        guildShot("Create Guild standalone emblem preview")
        scrollTo(name)
        name.tap();name.typeText("Fixture Draft")
        scrollTo(tag);tag.tap();tag.typeText("DRFT")
        scrollTo(description);description.tap();description.typeText("Unsent ordinary draft")
        chooseEmblem("guild.emblem.color","Ocean")
        chooseEmblem("guild.emblem.shape","Hexagon")
        let customOak = app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.emblem.preview","Emblem preview, Oak symbol, Ocean color, Hexagon shape")).firstMatch
        XCTAssertTrue(customOak.waitForExistence(timeout:10))
        chooseEmblem("guild.emblem.symbol","Moon")
        let preview = app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.emblem.preview","Emblem preview, Moon symbol, Ocean color, Hexagon shape")).firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout:10))
        revealCreateAction(action)
        XCTAssertTrue(action.isEnabled)
        guildShot("Create Guild toolbar enabled")
        backgroundRenfoAndResume()
        revealCreateAction(action)
        XCTAssertTrue(name.waitForExistence(timeout:10))
        XCTAssertEqual(name.value as? String,"Fixture Draft")
        XCTAssertEqual(description.value as? String,"Unsent ordinary draft")
        XCTAssertEqual(tag.value as? String,"DRFT")
        scrollTo(preview,requiresFullVisibility:false);XCTAssertTrue(preview.exists)
        revealCreateAction(action)
        expectation(for:NSPredicate(format:"enabled == true"),evaluatedWith:action);waitForExpectations(timeout:10)
        guildShot("Create Guild draft after app switch")
        app.buttons["guild.editor.close"].tap()
        XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        XCTAssertTrue(name.waitForExistence(timeout:10))
        XCTAssertEqual(name.value as? String,"Required")
        XCTAssertEqual(tag.value as? String,"Required")
        XCTAssertFalse(action.isEnabled)
        app.buttons["guild.editor.close"].tap()
        guildBack()
        let out=app.buttons["Sign Out"];scrollTo(out);out.tap()
        XCTAssertTrue(app.buttons["account.sign-in"].waitForExistence(timeout:10));signIn()
        XCTAssertTrue(app.staticTexts["Fixture Second Account"].waitForExistence(timeout:10))
        scrollTo(guilds);guilds.tap()
        XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        XCTAssertTrue(name.waitForExistence(timeout:10))
        XCTAssertEqual(name.value as? String,"Required")
        XCTAssertEqual(tag.value as? String,"Required")
        XCTAssertFalse(action.isEnabled)
    }

    func testSocialNavigationRetainsEmptyAndAccountRowsDuringRefresh() {
        launch("social-navigation-empty")
        openAccount()
        let friends = app.buttons["account.friends"], discovery = app.switches["friends.discovery.toggle"]
        let guilds = app.buttons["account.guilds"]
        XCTAssertTrue(friends.waitForExistence(timeout: 10))
        XCTAssertTrue(discovery.waitForExistence(timeout: 10)); scrollTo(discovery)
        XCTAssertTrue(friends.isHittable && discovery.isHittable)
        let friendsFrame = friends.frame, discoveryFrame = discovery.frame
        let emptyFriends = app.scrollViews["friends.empty.viewport"]
        friends.tap()
        XCTAssertTrue(emptyFriends.waitForExistence(timeout: 12))
        XCTAssertEqual(app.staticTexts["ui.social-friends"].value as? String, "1:1", "Account preload and first entry must share one read")
        guildBack()
        XCTAssertTrue(friends.waitForExistence(timeout: 5) && discovery.exists)
        XCTAssertEqual(friends.frame.minY, friendsFrame.minY, accuracy: 2)
        XCTAssertEqual(discovery.frame.minY, discoveryFrame.minY, accuracy: 2)
        friends.tap()
        XCTAssertTrue(emptyFriends.waitForExistence(timeout: 3), "The confirmed empty state must survive a delayed refresh")
        XCTAssertFalse(app.scrollViews["friends.loading.viewport"].exists)
        XCTAssertTrue(app.staticTexts["No Friends Yet"].exists)
        let friendRetry = app.buttons["friends.retry"]
        XCTAssertTrue(friendRetry.waitForExistence(timeout: 12))
        XCTAssertTrue(emptyFriends.exists, "A failed refresh must not replace the last empty state")
        friendRetry.tap()
        waitValue("ui.social-friends", "3:3", timeout: 12)
        XCTAssertFalse(friendRetry.exists)
        XCTAssertTrue(emptyFriends.exists)
        XCTAssertTrue(app.buttons["friends.empty.add"].isEnabled)
        guildBack()
        XCTAssertTrue(friends.waitForExistence(timeout:5) && discovery.exists)
        XCTAssertEqual(friends.frame.minY, friendsFrame.minY, accuracy:2)
        XCTAssertEqual(discovery.frame.minY, discoveryFrame.minY, accuracy:2)
        scrollTo(guilds); guilds.tap()
        let emptyGuild = app.scrollViews["guild.empty.viewport"]
        XCTAssertTrue(emptyGuild.waitForExistence(timeout:12))
        XCTAssertEqual(app.staticTexts["ui.social-guilds"].value as? String, "1:1")
        guildBack(); XCTAssertTrue(guilds.waitForExistence(timeout:5)); guilds.tap()
        XCTAssertTrue(emptyGuild.waitForExistence(timeout:3))
        XCTAssertFalse(app.scrollViews["guild.loading.viewport"].exists)
        XCTAssertTrue(app.staticTexts["No Guilds Yet"].exists)
        let guildRetry = app.buttons["guild.refresh"]
        XCTAssertTrue(guildRetry.waitForExistence(timeout:12))
        XCTAssertTrue(emptyGuild.exists)
        guildRetry.tap()
        waitValue("ui.social-guilds", "3:3", timeout: 12)
        XCTAssertFalse(guildRetry.exists)
        XCTAssertTrue(emptyGuild.exists)
        XCTAssertTrue(app.buttons["guild.empty.join"].isEnabled)
        guildBack(); XCTAssertTrue(guilds.waitForExistence(timeout:5))
        scrollTo(discovery); XCTAssertTrue(friends.exists && discovery.exists)
        XCTAssertEqual(app.staticTexts["ui.social-friends"].value as? String,"3:3")
        XCTAssertEqual(app.staticTexts["ui.social-guilds"].value as? String,"3:3")
    }

    func testSocialNavigationKeepsPopulatedRowsAndInvalidatesOnAccountChange() {
        launch("social-navigation-populated")
        openAccount()
        let friends = app.buttons["account.friends"], guilds = app.buttons["account.guilds"]
        let friend = app.buttons["friends.person.22222222-2222-4222-8222-222222222222"]
        let guild = app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
        XCTAssertTrue(friends.waitForExistence(timeout:10)); scrollTo(friends); friends.tap()
        XCTAssertTrue(friend.waitForExistence(timeout:12))
        XCTAssertTrue(friend.label.contains("Fixture Cached Friend"))
        guildBack(); XCTAssertTrue(friends.waitForExistence(timeout:5)); friends.tap()
        XCTAssertTrue(friend.waitForExistence(timeout:3))
        XCTAssertFalse(app.staticTexts["No Friends Yet"].exists)
        XCTAssertFalse(app.scrollViews["friends.loading.viewport"].exists)
        let friendRetry=app.buttons["friends.retry"]
        XCTAssertTrue(friendRetry.waitForExistence(timeout:12))
        XCTAssertTrue(friend.exists)
        friendRetry.tap()
        waitValue("ui.social-friends","3:3",timeout:12)
        XCTAssertFalse(friendRetry.exists)
        XCTAssertTrue(friend.exists)
        guildBack(); scrollTo(guilds); guilds.tap()
        XCTAssertTrue(guild.waitForExistence(timeout:12))
        XCTAssertTrue(guild.label.contains("Fixture Cached Guild"))
        guildBack(); XCTAssertTrue(guilds.waitForExistence(timeout:5)); guilds.tap()
        XCTAssertTrue(guild.waitForExistence(timeout:3))
        XCTAssertFalse(app.staticTexts["No Guilds Yet"].exists)
        XCTAssertFalse(app.scrollViews["guild.loading.viewport"].exists)
        let guildRetry=app.buttons["guild.refresh"]
        XCTAssertTrue(guildRetry.waitForExistence(timeout:12))
        XCTAssertTrue(guild.exists)
        guildRetry.tap()
        waitValue("ui.social-guilds","3:3",timeout:12)
        XCTAssertFalse(guildRetry.exists)
        XCTAssertTrue(guild.exists)
        guildBack()
        let signOut=app.buttons["Sign Out"];scrollTo(signOut);signOut.tap()
        let signInButton=app.buttons["account.sign-in"]
        XCTAssertTrue(signInButton.waitForExistence(timeout:10))
        XCTAssertFalse(friends.exists || guilds.exists)
        signIn()
        XCTAssertTrue(app.staticTexts["Fixture Second Account"].waitForExistence(timeout:10))
        scrollTo(guilds); guilds.tap()
        XCTAssertFalse(guild.exists,"Previous owner's guild must not render during the next owner's read")
        XCTAssertTrue(app.scrollViews["guild.empty.viewport"].waitForExistence(timeout:12))
        guildBack(); XCTAssertTrue(friends.waitForExistence(timeout:10));scrollTo(friends);friends.tap()
        XCTAssertFalse(friend.exists,"Previous owner's friend must not render during the next owner's read")
        XCTAssertTrue(app.scrollViews["friends.empty.viewport"].waitForExistence(timeout:12))
    }

    func testSocialNavigationColdLoadingAndOfflineRecovery() {
        launch("social-navigation-cold")
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        XCTAssertTrue(app.scrollViews["guild.entry.viewport"].waitForExistence(timeout:3),
                      "The native Guild destination must push immediately before the deliberately delayed response")
        XCTAssertFalse(guilds.isHittable,"Account must not stall with a loading row")
        XCTAssertTrue(app.buttons["BackButton"].firstMatch.isHittable,"Destination has native Back while resolving")
        XCTAssertFalse(app.scrollViews["guild.empty.viewport"].exists, "Never show an empty guild state before a successful read")
        XCTAssertFalse(app.buttons["guild.add"].exists,"Never expose the intermediate Guilds screen while primary eligibility is unresolved")
        let guildRetry=app.buttons["guild.refresh"]
        XCTAssertTrue(guildRetry.waitForExistence(timeout:12))
        XCTAssertFalse(app.scrollViews["guild.empty.viewport"].exists)
        guildRetry.tap()
        XCTAssertTrue(app.scrollViews["guild.empty.viewport"].waitForExistence(timeout:12))
        XCTAssertTrue(app.buttons["guild.empty.join"].isEnabled)
        guildBack()
        let friends=app.buttons["account.friends"];XCTAssertTrue(friends.waitForExistence(timeout:10));scrollTo(friends);friends.tap()
        // Account may already have finished its opportunistic first read;
        // the actual failure must remain visible until explicit Retry.
        let friendRetry=app.buttons["friends.retry"]
        XCTAssertTrue(friendRetry.waitForExistence(timeout:12))
        XCTAssertTrue(app.staticTexts["You appear to be offline."].exists)
        XCTAssertFalse(app.scrollViews["friends.empty.viewport"].exists)
        friendRetry.tap()
        XCTAssertTrue(app.scrollViews["friends.empty.viewport"].waitForExistence(timeout:12))
        XCTAssertTrue(app.buttons["friends.empty.add"].isEnabled)
    }

    func testFriendsPilotUnavailableForUnenrolledSignedInAccount() {
        launch("friends-pilot-disabled")
        openAccount()
        XCTAssertTrue(app.staticTexts["Fixture User"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["account.friends"].exists)
        XCTAssertFalse(app.switches["friends.discovery.toggle"].exists)
        XCTAssertTrue(app.buttons["Sign Out"].exists)
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String, "0")
    }

    private func assertCenteredAccountPlaceholder(viewportID: String, title: String, description: String, action: XCUIElement? = nil) {
        let viewport = app.scrollViews[viewportID]
        let heading = app.staticTexts[title]
        let copy = app.staticTexts[description]
        XCTAssertTrue(viewport.waitForExistence(timeout: 10))
        XCTAssertTrue(heading.waitForExistence(timeout: 10))
        XCTAssertTrue(copy.exists)
        var content = heading.frame.union(copy.frame)
        if let action {
            XCTAssertTrue(action.exists && action.isHittable)
            content = content.union(action.frame)
        }
        // Measure the real viewport (not the glass navigation rail or full
        // display). Heading/text omit the symbol above, so allow its height.
        var available = viewport.frame.intersection(app.frame)
        XCTAssertGreaterThan(available.height, 100)
        // iOS Duo publishes the ScrollView AX frame across the right system
        // rail even though its content is laid out within the safe-area pane.
        // Use actual independent native layout anchors, not a fixed rail width.
        // The fixture footer is centered in the same safe-area pane as Friends;
        // the Add Friend sheet's native search field is independently centered
        // in its own pane (the background fixture footer may be inaccessible).
        if ["friends.empty.viewport", "guild.empty.viewport"].contains(viewportID) && !app.navigationBars.buttons.matching(identifier: "BackButton").firstMatch.exists {
            let railBack = app.buttons.matching(identifier: "BackButton")
            if railBack.count == 1 && railBack.firstMatch.isHittable {
                let footer = app.staticTexts["ui.fixture-transport"]
                let account = app.staticTexts["ui.account-state"]
                XCTAssertTrue(footer.exists && account.exists)
                XCTAssertEqual(footer.frame.midX, account.frame.midX, accuracy: 1)
                let observedMidX = footer.frame.midX
                if observedMidX < available.midX && railBack.firstMatch.frame.midX > available.midX {
                    let paneMaxX = 2 * observedMidX - available.minX
                    XCTAssertLessThan(paneMaxX, railBack.firstMatch.frame.minX)
                    available.size.width = paneMaxX - available.minX
                }
            }
        } else if viewportID == "friends.search.empty.viewport" {
            let search = app.searchFields.firstMatch
            XCTAssertTrue(search.exists && search.isHittable)
            // The symmetric native field in the presented sheet is an
            // independent horizontal center reference including the rail inset.
            let observedMidX = search.frame.midX
            XCTAssertGreaterThan(search.frame.width, available.width * 0.5)
            if observedMidX < available.midX {
                available.size.width = 2 * (observedMidX - available.minX)
            } else if observedMidX > available.midX {
                let paneMinX = 2 * observedMidX - available.maxX
                available.size.width = available.maxX - paneMinX
                available.origin.x = paneMinX
            }
        }
        XCTAssertGreaterThan(available.width, 100)
        XCTAssertTrue(available.contains(content), "Empty content must fit the usable pane")
        XCTAssertLessThanOrEqual(abs(content.midY - available.midY), max(56, available.height * 0.12),
            "Empty content should be centered beneath the native navigation/search header")
        XCTAssertLessThanOrEqual(abs(content.midX - available.midX), max(28, available.width * 0.08))
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Centered " + title
        shot.lifetime = .keepAlways; add(shot)
    }

    func testGuildCreationRetryIsIdempotent() {
        launch("guild-create-recovery")
        openAccount()
        let guilds = app.buttons["account.guilds"]
        scrollTo(guilds); guilds.tap()
        XCTAssertTrue(app.staticTexts["No Guilds Yet"].waitForExistence(timeout:10))
        let create = app.buttons["guild.empty.create"]
        XCTAssertTrue(create.waitForExistence(timeout:10)); create.tap()
        let name = app.textFields["Guild Name"]
        XCTAssertTrue(name.waitForExistence(timeout:10)); name.tap(); name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));tag.tap();tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap()
        XCTAssertTrue(app.staticTexts["Fixture connection interrupted"].waitForExistence(timeout:10))
        XCTAssertTrue(name.exists, "Create must stay open after ambiguous response")
        XCTAssertEqual(name.value as? String, "Fixture Guild")
        XCTAssertFalse(app.buttons["guild.editor.save"].isEnabled)
        XCTAssertFalse(app.buttons["guild.editor.close"].isEnabled)
        app.buttons["guild.sheet.retry"].tap()
        XCTAssertTrue(app.staticTexts["Guilds couldn’t refresh. Try again."].waitForExistence(timeout:10))
        XCTAssertFalse(name.exists, "Server confirmed create despite list refresh failure")
        app.buttons["guild.refresh"].tap()
        let row = app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
        XCTAssertTrue(row.waitForExistence(timeout:10))
        XCTAssertFalse(name.exists, "Dismiss only after confirmed create")
        XCTAssertTrue(row.label.contains("Fixture Guild"))
        XCTAssertEqual(app.buttons.matching(identifier:"guild.row.33333333-3333-4333-8333-333333333333").count,1)
    }
    func testGuildFeedCenteredLoadingErrorEmptyAndWarmReentry() {
        // Independent fixture launch: keeps the existing friends-management
        // routes intact while varying only the feed's synthetic read results.
        XCUIDevice.shared.orientation = .portrait
        app = XCUIApplication()
        app.launchArguments = ["--renfo-ui-tests", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["RENFO_UI_TEST_SCENARIO"] = "friends-management"
        app.launchEnvironment["RENFO_UI_TEST_RUN_ID"] = UUID().uuidString
        app.launchEnvironment["RENFO_UI_GUILD_FEED_TRANSITIONS"] = "1"
        app.launch()
        XCTAssertTrue(app.staticTexts["ui.fixture-transport"].waitForExistence(timeout: 10))
        openAccount()
        let guilds=app.buttons["account.guilds"]; scrollTo(guilds); guilds.tap()
        let create=app.buttons["guild.empty.create"]; XCTAssertTrue(create.waitForExistence(timeout:10)); create.tap()
        let name=app.textFields["Guild Name"]; XCTAssertTrue(name.waitForExistence(timeout:10)); name.tap(); name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"]; XCTAssertTrue(tag.waitForExistence(timeout:10)); tag.tap(); tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap(); XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10)); app.buttons["guild.sheet.retry"].tap()
        let guild=app.buttons.containing(.staticText,identifier:"Fixture Guild").firstMatch
        XCTAssertTrue(guild.waitForExistence(timeout:10)); guild.tap()
        let feed=guildSegment("Feed"); XCTAssertTrue(feed.waitForExistence(timeout:10)); XCTAssertTrue(feed.isSelected)
        let loading=guildHubPlaceholder("guild.feed.loading.viewport")
        let empty=guildHubPlaceholder("guild.feed.empty.viewport")
        let retry=app.buttons["guild.feed.retry"]
        let newPost=app.buttons["guild.feed.new-post"]
        XCTAssertTrue(loading.waitForExistence(timeout:4), "Initial loading owns the activity viewport below the hub header")
        let spinner=app.descendants(matching:.any)["guild.feed.loading"].firstMatch
        XCTAssertTrue(spinner.exists)
        let loadingPane=guildHubVisiblePane()
        // SwiftUI exposes this ProgressView's AX frame as its entire native
        // List row, not the rendered spinner and label. Measure the actual
        // visible foreground artwork independently of the expanded AX frame.
        let loadingShot=XCUIScreen.main.screenshot()
        let proof=XCTAttachment(screenshot:loadingShot);proof.name="Guild feed centered loading";proof.lifetime = .keepAlways;add(proof)
        let artwork=guildHubLoadingArtwork(in:loadingPane,screenshot:loadingShot)
        XCTAssertTrue(loadingPane.contains(artwork))
        XCTAssertEqual(artwork.midY,loadingPane.midY,accuracy:38)
        XCTAssertEqual(artwork.midX,loadingPane.midX,accuracy:16)
        XCTAssertTrue(spinner.exists,"The captured state must still be loading")
        XCTAssertFalse(empty.exists, "Never show empty before a confirmed read")
        XCTAssertFalse(app.staticTexts["Meet at the pavilion"].exists)
        XCTAssertFalse(newPost.isEnabled)
        XCTAssertTrue(retry.waitForExistence(timeout:10))
        let errorViewport=guildHubPlaceholder("guild.feed.error.viewport")
        let errorTitle=app.staticTexts["Guild Feed Unavailable"]
        let errorCopy=app.staticTexts["Fixture feed temporarily unavailable"]
        XCTAssertTrue(errorViewport.exists)
        XCTAssertTrue(errorTitle.exists && errorCopy.exists)
        let errorPane=guildHubVisiblePane()
        let errorContent=errorTitle.frame.union(errorCopy.frame).union(retry.frame)
        XCTAssertTrue(errorPane.contains(errorContent))
        XCTAssertEqual(errorContent.midY,errorPane.midY,accuracy:56)
        XCTAssertFalse(empty.exists)
        XCTAssertFalse(newPost.isEnabled)
        guildShot("Guild feed centered error")
        retry.tap()
        let title="No Guild Activity Yet", description="Share the first post with your guild."
        XCTAssertTrue(empty.waitForExistence(timeout:10))
        XCTAssertTrue(app.staticTexts[title].exists && app.staticTexts[description].exists)
        let emptyPane=guildHubVisiblePane()
        let emptyContent=app.staticTexts[title].frame.union(app.staticTexts[description].frame)
        XCTAssertTrue(emptyPane.contains(emptyContent))
        XCTAssertEqual(emptyContent.midY,emptyPane.midY,accuracy:56)
        guildShot("Centered No Guild Activity Yet")
        XCTAssertTrue(newPost.isEnabled)
        selectGuildSegment("Members")
        selectGuildSegment("Feed")
        // The third fixture read is delayed. The previously confirmed empty
        // result should stay visible while a same-owner revalidation runs.
        XCTAssertTrue(empty.waitForExistence(timeout:4))
        XCTAssertFalse(loading.exists,"Warm reentry must not switch to loading")
        XCTAssertFalse(guildHubPlaceholder("guild.feed.error.viewport").exists)
        XCTAssertTrue(app.staticTexts[title].exists)
        guildShot("Guild feed retained empty on reentry")
        expectation(for:NSPredicate(format:"enabled == true"),evaluatedWith:newPost)
        waitForExpectations(timeout:10)
        XCTAssertTrue(empty.exists)
    }

    func testGuildHubShortContentKeepsRestingGeometryAcrossDrags() {
        XCUIDevice.shared.orientation = .portrait
        defer { XCUIDevice.shared.orientation = .portrait }
        app=XCUIApplication()
        app.launchArguments=["--renfo-ui-tests","-AppleLanguages","(en)","-AppleLocale","en_US"]
        app.launchEnvironment["RENFO_UI_TEST_SCENARIO"]="friends-management"
        app.launchEnvironment["RENFO_UI_TEST_RUN_ID"]=UUID().uuidString
        app.launchEnvironment["RENFO_UI_GUILD_HUB_SHORT"]="1"
        app.launch()
        XCTAssertTrue(app.staticTexts["ui.fixture-transport"].waitForExistence(timeout:10))
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"];XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"];XCTAssertTrue(name.waitForExistence(timeout:10));name.tap();name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));tag.tap();tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap();XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let guild=app.buttons.containing(.staticText,identifier:"Fixture Guild").firstMatch
        XCTAssertTrue(guild.waitForExistence(timeout:10));guild.tap()

        let header=guildHeader("Fixture Guild"),picker=guildPicker
        func verifyPickerAnchor() {
            // Native grouped List's second cell reserves exactly the sole
            // segmented selector's intrinsic space. Prove the overlay stays
            // centered in that actual row, not merely somewhere below identity.
            let list=app.collectionViews["guild.hub.list"]
            XCTAssertTrue(list.exists)
            let slot=list.cells.element(boundBy:1)
            XCTAssertTrue(slot.exists)
            XCTAssertEqual(picker.frame.midY,slot.frame.midY,accuracy:4)
            XCTAssertEqual(picker.frame.midX,slot.frame.midX,accuracy:4)
            if picker.elementType != .segmentedControl {
                // The group itself must track its actual accessible children
                // after rotation, not retain a stale portrait-sized AX frame.
                let buttons = ["Feed", "Events", "Members"].map { guildSegment($0).frame }
                let union = buttons.reduce(CGRect.null) { $0.union($1) }
                XCTAssertEqual(union.midX,picker.frame.midX,accuracy:4)
                XCTAssertTrue(picker.frame.insetBy(dx:-1,dy:-1).contains(union))
            }
            XCTAssertEqual(guildPickers.count,1)
        }
        func verifyHeader() {
            verifyPickerAnchor()
            let emblem=app.descendants(matching:.any)["guild.hub.emblem"].firstMatch
            let tag=app.staticTexts["FIX1"],description=app.staticTexts["A place for faire friends."]
            XCTAssertTrue(emblem.waitForExistence(timeout:10) && tag.exists && description.exists)
            XCTAssertEqual(emblem.frame.width,72,accuracy:3)
            XCTAssertEqual(emblem.frame.height,72,accuracy:3)
            XCTAssertLessThan(emblem.frame.maxY,header.frame.minY)
            XCTAssertGreaterThanOrEqual(tag.frame.minY,header.frame.maxY-1)
            XCTAssertLessThanOrEqual(tag.frame.minY-header.frame.maxY,8)
            XCTAssertLessThan(tag.frame.maxY,description.frame.minY)
            XCTAssertLessThan(description.frame.maxY,picker.frame.minY)
            XCTAssertEqual(tag.frame.midX,header.frame.midX,accuracy:3)
            XCTAssertEqual(description.frame.midX,header.frame.midX,accuracy:3)
        }
        func drag(_ down:Bool) {
            // Choose a real visible content span that does not include the
            // native navigation bar, picker or test diagnostic footer. On
            // compact height the picker starts below the visible pane.
            let footer=app.staticTexts["ui.fixture-transport"]
            let top=app.navigationBars.firstMatch.frame.maxY+8
            let bottom=footer.frame.minY-8
            var lo=top,hi=bottom
            if picker.exists {
                let frame=picker.frame
                if frame.maxY>top && frame.minY<bottom {
                    let above=max(0,frame.minY-top-8),below=max(0,bottom-frame.maxY-8)
                    if above>below {hi=frame.minY-8}
                    else {lo=frame.maxY+8}
                }
            }
            XCTAssertGreaterThan(hi-lo,48,"Native content must remain reachable without dragging toolbar controls")
            let a=lo+(hi-lo)*0.10,b=lo+(hi-lo)*0.90
            let start=app.coordinate(withNormalizedOffset:CGVector(dx:0.45,dy:((down ? a:b)-app.frame.minY)/app.frame.height))
            let end=app.coordinate(withNormalizedOffset:CGVector(dx:0.45,dy:((down ? b:a)-app.frame.minY)/app.frame.height))
            start.press(forDuration:0.06,thenDragTo:end)
        }
        func settle(_ title:XCUIElement,_ shortViewport:Bool) -> [CGFloat] {
            XCTAssertTrue(header.waitForExistence(timeout:10) && header.isHittable)
            XCTAssertTrue(picker.exists)
            XCTAssertTrue(title.waitForExistence(timeout:10))
            if !shortViewport {
                XCTAssertTrue(guildPickerIsHittable && title.isHittable)
            }
            verifyPickerAnchor()
            return [header.frame.midY,picker.frame.midY,title.frame.midY]
        }
        func restSnapshot(_ titleLabel:String) throws -> [CGFloat]? {
            // A single native accessibility snapshot avoids independently
            // resolving six queries against different scroll/animation frames.
            let root=try app.snapshot()
            var nameY:CGFloat?,pickerY:CGFloat?,emptyY:CGFloat?
            func visit(_ node:any XCUIElementSnapshot) {
                if node.elementType == .staticText && node.identifier == "guild.hub.name" {
                    nameY=node.frame.midY
                }
                if node.identifier == "guild.hub.segments" {
                    pickerY=node.frame.midY
                }
                if node.elementType == .staticText && node.label == titleLabel {
                    emptyY=node.frame.midY
                }
                for child in node.children {visit(child)}
            }
            visit(root)
            guard let nameY,let pickerY,let emptyY,
                  [nameY,pickerY,emptyY].allSatisfy({$0.isFinite}) else {return nil}
            return [nameY,pickerY,emptyY]
        }
        func assertRest(_ title:XCUIElement,_ titleLabel:String,_ baseline:[CGFloat],shortViewport:Bool) {
            // Hosted AX requests can take >8s during a single transient stall.
            // Bound the complete coherent sample loop, demand two consecutive
            // strict matching samples, then independently verify the elements.
            let deadline=Date().addingTimeInterval(30)
            var last:[CGFloat]=[],consecutive=0
            repeat {
                if let frames=try? restSnapshot(titleLabel) {
                    last=frames
                    consecutive=zip(frames,baseline).allSatisfy{abs($0.0-$0.1)<=4} ? consecutive+1:0
                    if consecutive==2 {break}
                } else {consecutive=0}
            } while Date()<deadline
            XCTAssertEqual(consecutive,2,
                           "The identity, selector and empty content must return to the same geometry; expected \(baseline), got \(last)")
            for (actual,expected) in zip(settle(title,shortViewport),baseline) {XCTAssertEqual(actual,expected,accuracy:4)}
        }
        func exercise(_ title:String,_ shot:String,shortViewport:Bool) {
            let empty=app.staticTexts[title]
            let baseline=settle(empty,shortViewport)
            if !shortViewport {
                let pane=guildHubVisiblePane()
                XCTAssertTrue(pane.contains(empty.frame))
                XCTAssertLessThan(abs(empty.frame.midY-pane.midY),80)
            }
            for index in 0..<3 {
                drag(false)
                if !shortViewport {
                    assertRest(empty,title,baseline,shortViewport:false)
                } else {
                    // Compact height legitimately requires scrolling to the
                    // activity below the header. The actual picker must pin and
                    // the empty-state artwork must become accessible, not just
                    // exist beyond the visible bounds.
                    func activityReachable()->Bool {
                        guard picker.exists,guildPickerIsHittable,empty.exists,empty.isHittable else{return false}
                        let top=app.navigationBars.firstMatch.frame.maxY,bottom=app.staticTexts["ui.fixture-transport"].frame.minY
                        return picker.frame.minY>=top-4 && picker.frame.maxY<bottom &&
                               empty.frame.minY>=picker.frame.maxY-4 && empty.frame.maxY<=bottom
                    }
                    for _ in 0..<5 {
                        if activityReachable(){break}
                        drag(false)
                    }
                    XCTAssertTrue(activityReachable(),"Compact activity and selector must both be accessible")
                    XCTAssertEqual(guildPickers.count,1)
                    XCTAssertLessThanOrEqual(abs(picker.frame.minY-app.navigationBars.firstMatch.frame.maxY),60)
                    if index==0 {guildShot(title=="No Guild Activity Yet" ? "Guild Feed compact-height scrolled activity" : "Guild Events compact-height scrolled activity")}
                }
                drag(true)
                if shortViewport {
                    for _ in 0..<5 {
                        if let frames=try? restSnapshot(title),
                           zip(frames,baseline).allSatisfy({abs($0.0-$0.1)<=4}) {break}
                        drag(true)
                    }
                }
                assertRest(empty,title,baseline,shortViewport:shortViewport)
            }
            verifyHeader()
            guildShot(shot)
        }

        exercise("No Guild Activity Yet","Guild Feed short content after repeated drags",shortViewport:false)
        let feedRest=settle(app.staticTexts["No Guild Activity Yet"],false)
        let feedPlus=app.buttons["guild.feed.new-post"].frame
        selectGuildSegment("Events")
        exercise("No Upcoming Guild Events","Guild Events short content after repeated drags",shortViewport:false)
        let eventsRest=settle(app.staticTexts["No Upcoming Guild Events"],false)
        let eventsPlus=app.buttons["guild.event.create"].frame
        // Reproduce the real warm Feed/Events/Members switching path. Sample
        // the first native accessibility snapshot immediately after each tap,
        // not after a waiter that would hide a transient layout jump.
        for _ in 0..<2 {
            selectGuildSegment("Members")
            XCTAssertTrue(app.buttons["guild.members.add"].waitForExistence(timeout:10))
            for (section,title,loadingID,actionID,rest,priorPlus) in [
                ("Feed","No Guild Activity Yet","guild.feed.loading.viewport","guild.feed.new-post",feedRest,feedPlus),
                ("Events","No Upcoming Guild Events","guild.events.loading.viewport","guild.event.create",eventsRest,eventsPlus)
            ] {
                selectGuildSegment(section)
                guard let first=try? restSnapshot(title) else {
                    XCTFail("Warm \(section) must immediately retain its confirmed content");return
                }
                for (actual,expected) in zip(first,rest) {XCTAssertEqual(actual,expected,accuracy:4,"No warm-section jump")}
                XCTAssertFalse(guildHubPlaceholder(loadingID).exists,"Warm entry must not replace settled content with loading")
                let plus=app.buttons[actionID]
                XCTAssertTrue(plus.exists)
                XCTAssertEqual(plus.frame.midX,priorPlus.midX,accuracy:4)
                XCTAssertEqual(plus.frame.midY,priorPlus.midY,accuracy:4)
            }
        }

        XCUIDevice.shared.orientation = .landscapeLeft
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate { _,_ in
            self.app.frame.width > self.app.frame.height
        },object:app)],timeout:10) == .completed)
        // Real landscape/compact-height simulation only, not actual Duo inner-display proof.
        exercise("No Upcoming Guild Events","Guild Events compact-height after repeated drags",shortViewport:true)
        selectGuildSegment("Feed")
        exercise("No Guild Activity Yet","Guild Feed compact-height after repeated drags",shortViewport:true)
    }

    private func assertGuildToolbarOrder(_ actionID:String) {
        let plus=app.buttons[actionID],menu=app.buttons["guild.detail.manage"]
        XCTAssertTrue(plus.waitForExistence(timeout:10) && menu.waitForExistence(timeout:10))
        XCTAssertTrue(plus.isHittable && menu.isHittable)
        if abs(plus.frame.midX-menu.frame.midX)<16 {
            XCTAssertLessThan(plus.frame.midY,menu.frame.midY,"Contextual action precedes More in the native vertical group")
        } else {
            XCTAssertEqual(plus.frame.midY,menu.frame.midY,accuracy:5,"Grouped controls share a native horizontal row")
            XCTAssertLessThan(plus.frame.midX,menu.frame.midX,"Contextual action precedes More in the native horizontal group")
        }
    }

    func testGuildPickerGlassAppearance() {
        for light in [false,true] {
            launch("guild-primary-route-known",light:light,tabs:true)
            let guilds=renfoTab("Guilds")
            XCTAssertTrue(guilds.waitForExistence(timeout:15));guilds.tap()
            XCTAssertTrue(guildHeader("Selected Guild").waitForExistence(timeout:20))
            XCTAssertTrue(guildPicker.waitForExistence(timeout:15))
            // The known primary fixture briefly revalidates its membership.
            // Wait for the real controls to be enabled, not just present.
            let feed=guildSegment("Feed")
            XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"enabled == true"),object:feed)],timeout:20),.completed)
            XCTAssertTrue(guildPickerIsHittable)
            XCTAssertEqual(guildPickers.count,1)
            XCTAssertEqual(guildPicker.buttons.count,3)
            XCTAssertNotEqual(guildPicker.elementType,.segmentedControl,"Regular size uses the single native glass surface")
            XCTAssertTrue(feed.isSelected)
            XCTAssertEqual(guildPicker.buttons.allElementsBoundByIndex.filter(\.isSelected).count,1)
            for title in ["Feed","Events","Members"] {
                let frame=guildSegment(title).frame
                XCTAssertGreaterThanOrEqual(frame.height,44,"Keep a full-size accessible hit target")
                XCTAssertLessThanOrEqual(frame.height,46,"Regular picker must stay compact")
            }
            XCTAssertLessThanOrEqual(guildPicker.frame.height,46,"The visual capsule sits within a compact hit area")
            assertTabAccountPlacement(before:["guild.detail.manage","guild.feed.new-post"])
            assertNeutralToolbarSymbol(app.buttons["guild.detail.manage"],light:light)
            assertNeutralToolbarSymbol(app.buttons["guild.feed.new-post"],light:light)
            assertGuildToolbarOrder("guild.feed.new-post")
            guildShot(light ? "Guild Glass picker Feed light" : "Guild Glass picker Feed dark")
            selectGuildSegment("Events")
            XCTAssertTrue(guildSegment("Events").isSelected)
            XCTAssertFalse(feed.isSelected)
            assertNeutralToolbarSymbol(app.buttons["guild.event.create"],light:light)
            assertGuildToolbarOrder("guild.event.create")
            selectGuildSegment("Members")
            XCTAssertTrue(guildSegment("Members").isSelected)
            XCTAssertTrue(app.buttons["guild.members.add"].waitForExistence(timeout:15))
            XCTAssertEqual(guildPickers.count,1)
            XCTAssertEqual(guildPicker.buttons.allElementsBoundByIndex.filter(\.isSelected).count,1)
            assertNeutralToolbarSymbol(app.buttons["guild.members.add.toolbar"],light:light)
            assertGuildToolbarOrder("guild.members.add.toolbar")
            assertTabAccountPlacement(before:["guild.detail.manage","guild.members.add.toolbar"])
            guildShot(light ? "Guild Glass picker Members light" : "Guild Glass picker Members dark")
            let rest = guildPicker.frame
            // Exercise the existing warm destinations in quick succession.
            // Selection is committed synchronously; there must be one
            // selected segment and a single fixed-size accessibility group.
            for title in ["Feed","Events","Members","Events","Feed"] {
                guildSegment(title).tap()
                XCTAssertTrue(guildSegment(title).isSelected)
                XCTAssertEqual(guildPicker.buttons.allElementsBoundByIndex.filter(\.isSelected).count,1)
                XCTAssertEqual(guildPickers.count,1)
                XCTAssertEqual(guildPicker.frame.midX,rest.midX,accuracy:2)
                XCTAssertEqual(guildPicker.frame.midY,rest.midY,accuracy:2)
                XCTAssertEqual(guildPicker.frame.height,rest.height,accuracy:1)
            }
        }
    }

    func testGuildHubNativeSegmentsPinnedHeaderAndSectionActions() {
        XCUIDevice.shared.orientation = .portrait
        app=XCUIApplication()
        app.launchArguments=["--renfo-ui-tests","-AppleLanguages","(en)","-AppleLocale","en_US"]
        app.launchEnvironment["RENFO_UI_TEST_SCENARIO"]="friends-management"
        app.launchEnvironment["RENFO_UI_TEST_RUN_ID"]=UUID().uuidString
        app.launchEnvironment["RENFO_UI_GUILD_HUB_SCROLL"]="1"
        app.launch()
        XCTAssertTrue(app.staticTexts["ui.fixture-transport"].waitForExistence(timeout:10))
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"];XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"];XCTAssertTrue(name.waitForExistence(timeout:10));name.tap();name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));tag.tap();tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap();XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let guild=app.buttons.containing(.staticText,identifier:"Fixture Guild").firstMatch
        XCTAssertTrue(guild.waitForExistence(timeout:10));guild.tap()
        let segments=guildPicker
        XCTAssertTrue(segments.waitForExistence(timeout:10))
        XCTAssertEqual(guildPickers.count,1)
        XCTAssertEqual(segments.buttons.count,3)
        XCTAssertTrue(guildSegment("Feed").isSelected,"Feed is the initial native segment")
        let header=guildHeader("Fixture Guild")
        XCTAssertTrue(header.exists && header.isHittable)
        XCTAssertEqual(header.label,"Fixture Guild")
        XCTAssertFalse(app.navigationBars["Guild"].exists,"Do not repeat a generic Guild title")
        XCTAssertFalse(app.navigationBars["Fixture Guild"].exists,"The identity is already visible, so do not repeat it in the toolbar")
        XCTAssertFalse(app.staticTexts["Owner · Primary"].exists)
        XCTAssertFalse(app.staticTexts["FIX1 · Owner"].exists)
        let post=app.staticTexts["Meet at the pavilion"]
        XCTAssertTrue(post.waitForExistence(timeout:10))
        XCTAssertTrue(app.buttons["guild.feed.new-post"].exists)
        XCTAssertTrue(app.buttons["guild.detail.manage"].exists)
        XCTAssertFalse(app.buttons["guild.event.create"].exists)
        guildShot("Guild hub initial Feed")
        // Scroll the actual native List; the identity should move away while
        // the segmented control pins and the guild name appears in the bar.
        app.swipeUp()
        app.swipeUp()
        XCTAssertTrue(app.navigationBars["Fixture Guild"].waitForExistence(timeout:5))
        XCTAssertTrue(segments.exists && guildPickerIsHittable)
        let bar=app.navigationBars["Fixture Guild"].frame
        XCTAssertLessThanOrEqual(abs(segments.frame.minY-bar.maxY),60)
        guildShot("Guild hub pinned segments and compact title")
        selectGuildSegment("Events")
        XCTAssertTrue(guildSegment("Events").isSelected)
        XCTAssertTrue(app.buttons["guild.event.create"].waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["guild.feed.new-post"].exists)
        XCTAssertTrue(app.buttons["guild.detail.manage"].exists)
        guildShot("Guild hub inline Events")
        app.swipeUp();app.swipeUp()
        XCTAssertTrue(app.navigationBars["Fixture Guild"].waitForExistence(timeout:5))
        XCTAssertTrue(segments.exists && guildPickerIsHittable)
        XCTAssertEqual(guildPickers.count,1)
        XCTAssertLessThanOrEqual(abs(segments.frame.minY-app.navigationBars["Fixture Guild"].frame.maxY),60,
                                 "The same native grouped picker must pin with Events, not just Feed or Members")
        guildShot("Guild hub Events pinned segments")
        selectGuildSegment("Members")
        XCTAssertTrue(guildSegment("Members").isSelected)
        let member=app.buttons["guild.members.add"]
        scrollTo(member,requiresFullVisibility:false)
        XCTAssertTrue(member.waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["guild.event.create"].exists)
        XCTAssertTrue(app.buttons["guild.detail.manage"].exists)
        guildShot("Guild hub inline Members")
        // This fixture has enough members to exercise the native grouped
        // list rather than merely confirming a single visible owner.
        app.swipeUp();app.swipeUp()
        XCTAssertTrue(app.navigationBars["Fixture Guild"].waitForExistence(timeout:5))
        XCTAssertTrue(segments.exists && guildPickerIsHittable)
        XCTAssertEqual(guildPickers.count,1,"The pinned header must not introduce a duplicate Picker")
        XCTAssertTrue(guildSegment("Members").isSelected)
        XCTAssertLessThanOrEqual(abs(segments.frame.minY-app.navigationBars["Fixture Guild"].frame.maxY),60,
                                 "The grouped Members section must retain the same pinned native segment control")
        guildShot("Guild hub grouped Members pinned segments")
        selectGuildSegment("Feed")
        XCTAssertTrue(guildSegment("Feed").isSelected)
        XCTAssertTrue(app.buttons["guild.feed.new-post"].waitForExistence(timeout:10))
        guildBack()
        XCTAssertTrue(guild.waitForExistence(timeout:10),"One native Back from any segment returns to the guild list")
        XCTAssertFalse(segments.exists)
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
    }

    func testGuildFeedLoadsFromGuildDetailAndCommentsOpen() {
        launch("friends-management")
        openAccount()
        let guilds=app.buttons["account.guilds"]
        scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"];XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"];XCTAssertTrue(name.waitForExistence(timeout:10));name.tap();name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));tag.tap();tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap();XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let guild=app.buttons.containing(.staticText,identifier:"Fixture Guild").firstMatch
        XCTAssertTrue(guild.waitForExistence(timeout:10));guild.tap()
        let feed=guildSegment("Feed");XCTAssertTrue(feed.waitForExistence(timeout:10));XCTAssertTrue(feed.isSelected)
        let post=app.staticTexts["Meet at the pavilion"];XCTAssertTrue(post.waitForExistence(timeout:10))
        guildShot("Guild feed toolbar composer")
        let comments=app.buttons["Comments"];scrollTo(comments);comments.tap()
        XCTAssertTrue(app.staticTexts["No comments yet."].waitForExistence(timeout:10))
        XCTAssertFalse(app.textFields["guild.feed.draft"].exists, "Feed must not contain an inline post composer")
        let newPost=app.buttons["guild.feed.new-post"]
        XCTAssertTrue(newPost.waitForExistence(timeout:10)); newPost.tap()
        let draft=app.textFields["guild.feed.draft"]
        let submit=app.buttons["guild.feed.composer.submit"]
        let cancel=app.buttons["guild.feed.composer.cancel"]
        XCTAssertTrue(draft.waitForExistence(timeout:10))
        XCTAssertFalse(submit.isEnabled)
        guildShot("Guild new post sheet")
        draft.tap(); draft.typeText("Discard this draft")
        backgroundRenfoAndResume()
        XCTAssertTrue(draft.waitForExistence(timeout:10))
        XCTAssertEqual(draft.value as? String,"Discard this draft")
        expectation(for:NSPredicate(format:"enabled == true"),evaluatedWith:cancel)
        waitForExpectations(timeout:10)
        cancel.tap()
        XCTAssertTrue(newPost.waitForExistence(timeout:10)); newPost.tap()
        XCTAssertTrue(draft.waitForExistence(timeout:10))
        XCTAssertFalse(submit.isEnabled, "Cancelling discards the previous unsent draft")
        draft.tap(); draft.typeText("Fixture new post")
        XCTAssertTrue(submit.isEnabled); submit.tap()
        let retry=app.buttons["guild.feed.composer.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout:10))
        XCTAssertTrue(app.staticTexts["guild.feed.composer.error"].exists)
        XCTAssertFalse(submit.isEnabled)
        XCTAssertFalse(cancel.isEnabled)
        XCTAssertEqual(draft.value as? String,"Fixture new post")
        guildShot("Guild post ambiguous receipt")
        backgroundRenfoAndResume()
        XCTAssertTrue(draft.waitForExistence(timeout:10))
        XCTAssertEqual(draft.value as? String,"Fixture new post")
        XCTAssertTrue(retry.waitForExistence(timeout:10))
        XCTAssertFalse(submit.isEnabled)
        XCTAssertFalse(cancel.isEnabled)
        retry.tap()
        let newItem=app.staticTexts["Fixture new post"]
        expectation(for:NSPredicate(format:"exists == false"),evaluatedWith:draft)
        waitForExpectations(timeout:10)
        scrollTo(newItem)
        XCTAssertTrue(newItem.waitForExistence(timeout:10))
        XCTAssertFalse(draft.exists, "Only confirmed mutation dismisses the composer")
        XCTAssertEqual(app.staticTexts.matching(identifier:"Fixture new post").count,1)
    }
    func testGuildPhotoPostUsesActualPickerAndRetriesIndependently() {
        launch("friends-management",guildPhoto:true)
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"];XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"];XCTAssertTrue(name.waitForExistence(timeout:10));name.tap();name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));tag.tap();tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap();XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let guild=app.buttons.containing(.staticText,identifier:"Fixture Guild").firstMatch
        XCTAssertTrue(guild.waitForExistence(timeout:10));guild.tap()
        let newPost=app.buttons["guild.feed.new-post"];XCTAssertTrue(newPost.waitForExistence(timeout:10));newPost.tap()
        let draft=app.textFields["guild.feed.draft"];XCTAssertTrue(draft.waitForExistence(timeout:10));draft.tap();draft.typeText("Fixture photo post")
        let keyboard=app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout:10),"Caption must use genuine native text input")
        let keyboardDone=app.buttons["guild.feed.composer.keyboard-done"]
        XCTAssertTrue(keyboardDone.waitForExistence(timeout:10) && keyboardDone.isHittable)
        keyboardDone.tap()
        XCTAssertTrue(keyboard.waitForNonExistence(timeout:10),"Close caption keyboard before opening native Photos")
        XCTAssertEqual(draft.value as? String,"Fixture photo post")
        let picker=app.buttons["guild.feed.photo.add"];scrollTo(picker);picker.tap()

        // Do not use the first app collection cell: it can be the composer
        // caption row beneath the out-of-process system picker. Only a real
        // hittable, square grid thumbnail with our seeded red pixel qualifies.
        func isSeededRed(_ screenshot: XCUIScreenshot, at point: CGPoint) -> Bool {
            let frame=app.frame
            guard let screen=screenshot.image.cgImage,frame.width>0,frame.height>0 else{return false}
            let x=Int((point.x-frame.minX)*CGFloat(screen.width)/frame.width)
            let y=Int((point.y-frame.minY)*CGFloat(screen.height)/frame.height)
            guard x>=0,y>=0,x<screen.width,y<screen.height,
                  let cropped=screen.cropping(to:CGRect(x:CGFloat(x),y:CGFloat(y),width:1,height:1)) else{return false}
            var rgba=[UInt8](repeating:0,count:4)
            let drew=rgba.withUnsafeMutableBytes { buffer -> Bool in
                guard let context=CGContext(data:buffer.baseAddress,width:1,height:1,bitsPerComponent:8,bytesPerRow:4,
                    space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else{return false}
                context.draw(cropped,in:CGRect(x:0,y:0,width:1,height:1));return true
            }
            return drew && rgba[0]>180 && rgba[1]<100 && rgba[2]<110
        }
        var fixture:XCUIElement?
        for _ in 0..<12 {
            let semantic=app.descendants(matching:.any).matching(NSPredicate(format:"label BEGINSWITH[c] %@ OR label ==[c] %@","Photo,","Photo")).allElementsBoundByIndex
            let candidates=semantic + app.collectionViews.cells.allElementsBoundByIndex + app.images.allElementsBoundByIndex
            let screen=XCUIScreen.main.screenshot()
            fixture=candidates.first { cell in
                guard cell.exists else{return false}
                let rect=cell.frame
                guard rect.width>=45,rect.height>=45,rect.width<=app.frame.width*0.48,
                      rect.width/rect.height>=0.80,rect.width/rect.height<=1.25,
                      app.frame.contains(rect),cell.isHittable else{return false}
                return isSeededRed(screen,at:CGPoint(x:rect.midX,y:rect.midY))
            }
            if fixture != nil {break}
            RunLoop.current.run(until:Date(timeIntervalSinceNow:0.5))
        }
        let pickerTree=XCTAttachment(string:app.debugDescription)
        pickerTree.name="Synthetic Guild photo picker accessibility tree";pickerTree.lifetime = .keepAlways;add(pickerTree)
        let pickerShot=XCTAttachment(screenshot:XCUIScreen.main.screenshot())
        pickerShot.name=fixture == nil ? "Synthetic Guild photo picker failure screen" : "Guild photo actual system picker"
        pickerShot.lifetime = .keepAlways;add(pickerShot)
        guard let fixture else {
            XCTFail("Native Photos picker did not expose a hittable square thumbnail with the seeded red fixture")
            return
        }
        XCTAssertTrue(fixture.isHittable,"Actual native picker thumbnail must accept a real tap")
        fixture.tap()
        let attached=app.images["guild.feed.photo.preview"]
        XCTAssertTrue(attached.waitForExistence(timeout:15),"Selecting the real fixture must render an attached photo")
        scrollTo(attached,requiresFullVisibility:false);XCTAssertTrue(attached.isHittable)
        XCTAssertEqual(attached.label,"Attached photo")
        guildShot("Guild photo native composer preview")
        let post=app.buttons["guild.feed.composer.submit"];XCTAssertTrue(post.isEnabled);post.tap()
        let uploadError=app.staticTexts["guild.feed.photo.error"];scrollTo(uploadError,requiresFullVisibility:false);XCTAssertTrue(uploadError.label.contains("Fixture photo upload interrupted"))
        post.tap()
        let retry=app.buttons["guild.feed.composer.retry"];scrollTo(retry);XCTAssertTrue(retry.waitForExistence(timeout:10));XCTAssertFalse(post.isEnabled)
        retry.tap()
        let photo=app.images["guild.feed.photo"];scrollTo(photo,requiresFullVisibility:false);XCTAssertTrue(photo.waitForExistence(timeout:10))
        XCTAssertEqual(app.staticTexts.matching(identifier:"Fixture photo post").count,1)
        guildShot("Guild photo confirmed private post")
    }

    func testGuildAnnouncementPreferenceOptInRetryOptOut() {
        launch("friends-management",guildAnnouncements:true)
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"];XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"];XCTAssertTrue(name.waitForExistence(timeout:10));name.tap();name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));tag.tap();tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap();XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let guild=app.buttons.containing(.staticText,identifier:"Fixture Guild").firstMatch
        XCTAssertTrue(guild.waitForExistence(timeout:10));guild.tap()
        let menu=app.buttons["guild.detail.manage"];XCTAssertTrue(menu.waitForExistence(timeout:10));menu.tap()
        let settings=app.buttons["guild.announcements.open"];XCTAssertTrue(settings.waitForExistence(timeout:10));settings.tap()
        let toggle=app.switches["guild.announcements.toggle"]
        XCTAssertTrue(toggle.waitForExistence(timeout:10));XCTAssertEqual(toggle.value as? String,"0")
        guildShot("Guild announcement default off")
        toggle.coordinate(withNormalizedOffset:CGVector(dx:0.87,dy:0.5)).tap()
        let retry=app.buttons["guild.announcements.retry"];scrollTo(retry);XCTAssertTrue(retry.waitForExistence(timeout:10));XCTAssertFalse(toggle.isEnabled)
        retry.tap()
        expectation(for:NSPredicate {_,_ in (toggle.value as? String)=="1" && toggle.isEnabled},evaluatedWith:toggle);waitForExpectations(timeout:10)
        toggle.coordinate(withNormalizedOffset:CGVector(dx:0.87,dy:0.5)).tap()
        expectation(for:NSPredicate {_,_ in (toggle.value as? String)=="0" && toggle.isEnabled},evaluatedWith:toggle);waitForExpectations(timeout:10)
        guildShot("Guild announcement opt-out")
    }

    func testGuildPostReactionsRetryChangeAndRemove() {
        launch("friends-management",guildReactions:true)
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"];XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"];XCTAssertTrue(name.waitForExistence(timeout:10));name.tap();name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));tag.tap();tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap();XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let guild=app.buttons.containing(.staticText,identifier:"Fixture Guild").firstMatch
        XCTAssertTrue(guild.waitForExistence(timeout:10));guild.tap()
        let like=app.buttons["guild.feed.reaction.like"],love=app.buttons["guild.feed.reaction.love"]
        scrollTo(like);XCTAssertTrue(like.waitForExistence(timeout:10))
        XCTAssertFalse(like.isSelected);XCTAssertEqual(like.value as? String,"0")
        like.tap()
        let retry=app.buttons["guild.feed.retry"];scrollTo(retry);XCTAssertTrue(retry.waitForExistence(timeout:10))
        XCTAssertFalse(love.isEnabled);XCTAssertTrue(app.staticTexts["guild.feed.error"].exists)
        retry.tap()
        expectation(for:NSPredicate { _,_ in like.isSelected && (like.value as? String) == "1" && like.isEnabled },evaluatedWith:like)
        waitForExpectations(timeout:10)
        guildShot("Guild post reaction confirmed")
        scrollTo(love);love.tap()
        expectation(for:NSPredicate { _,_ in love.isSelected && (love.value as? String) == "1" && love.isEnabled },evaluatedWith:love)
        waitForExpectations(timeout:10)
        XCTAssertFalse(like.isSelected);XCTAssertEqual(like.value as? String,"0")
        love.tap()
        expectation(for:NSPredicate { _,_ in !love.isSelected && (love.value as? String) == "0" && love.isEnabled },evaluatedWith:love)
        waitForExpectations(timeout:10)
        guildShot("Guild post reaction removed")
    }
    private func openGuildEventsForTesting(largeText:Bool=false,transitionFixture:Bool=false,coordinationFixture:Bool=false) {
        launch("friends-management",largeText:largeText,light:largeText,eventTransitions:transitionFixture,eventCoordination:coordinationFixture)
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"];XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"];XCTAssertTrue(name.waitForExistence(timeout:10));scrollTo(name);name.tap();name.typeText("Fixture Guild")
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));scrollTo(tag);tag.tap();tag.typeText("FIX1")
        app.buttons["guild.editor.save"].tap();XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let guild=app.buttons.containing(.staticText,identifier:"Fixture Guild").firstMatch
        XCTAssertTrue(guild.waitForExistence(timeout:10));scrollTo(guild);guild.tap()
        selectGuildSegment("Events")
    }
    func testGuildEventCoordinationSharedRSVPAndPlanningActions() {
        openGuildEventsForTesting(coordinationFixture:true)
        let event=app.buttons.containing(.staticText,identifier:"Campfire").firstMatch
        XCTAssertTrue(event.waitForExistence(timeout:10));event.tap()
        let map=app.buttons["guild.event.map.view"]
        scrollTo(map);XCTAssertTrue(map.exists)
        let share=app.switches["guild.event.share-rsvp"]
        let control=share.switches.firstMatch
        let going=app.buttons["Going"]
        let clear=app.buttons["Clear RSVP"]
        let own=app.cells.containing(.staticText,identifier:"Fixture User").firstMatch
        let friend=app.cells.containing(.staticText,identifier:"Fixture Friend").firstMatch
        let calendar=app.buttons["guild.event.calendar"],reminder=app.buttons["guild.event.reminder"]
        func backTo(_ element:XCUIElement) {
            // Lazy native List rows above the viewport may not be exposed
            // until the user scrolls toward them.
            for _ in 0..<6 where !element.exists {app.swipeDown()}
            scrollTo(element)
        }
        func shareState(_ expected:String) {
            backTo(share)
            XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@ AND enabled == true",expected),object:share)],timeout:15) == .completed)
        }
        func toggleShare() {
            backTo(share)
            // SwiftUI exposes an outer labelled accessibility Switch, but
            // tapping its centre lands on the text, not the native control.
            XCTAssertEqual(share.switches.count,1)
            XCTAssertTrue(control.exists && control.isEnabled && control.isHittable)
            control.tap()
        }
        func ownShared() {
            scrollTo(own);XCTAssertTrue(own.exists)
            XCTAssertEqual(own.staticTexts["guild.event.attendee"].label,"Going")
        }
        func privateRoster() {
            // The existing visible friend and nearby Planning row anchor
            // the roster in the rendered viewport before asserting absence.
            scrollTo(friend);scrollTo(calendar)
            XCTAssertTrue(friend.exists && friend.isHittable && calendar.isHittable)
            XCTAssertEqual(friend.staticTexts["guild.event.attendee"].label,"Going")
            XCTAssertFalse(own.exists,"Private RSVP identity must not be in the rendered roster")
        }
        func checkCount(_ count:Int) {
            let counts=app.staticTexts["\(count) Going · 0 Maybe · 0 Not Going"]
            backTo(counts);XCTAssertTrue(counts.exists)
        }
        scrollTo(share);XCTAssertEqual(share.value as? String,"0","Existing and new responses must not publish identities by default")
        waitValue("ui.action-count","0")
        toggleShare();shareState("1")
        waitValue("ui.action-count","0") // draft alone is not a published RSVP
        scrollTo(going);going.tap()
        waitValue("ui.action-count","1");shareState("1")
        ownShared()
        guildShot("Guild event shared RSVP roster")
        scrollTo(calendar);XCTAssertTrue(calendar.isEnabled)
        scrollTo(reminder);XCTAssertTrue(reminder.isEnabled)
        guildShot("Guild event planning calendar and reminder")
        toggleShare()
        waitValue("ui.action-count","2");shareState("0")
        checkCount(2);privateRoster() // revoke identity without removing RSVP
        toggleShare()
        waitValue("ui.action-count","3");shareState("1");ownShared()
        backTo(clear);clear.tap()
        waitValue("ui.action-count","4");shareState("0");checkCount(1)
        privateRoster();XCTAssertFalse(reminder.exists)
        // Clearing a shared response must reset the next RSVP to Only Me.
        backTo(share);XCTAssertEqual(share.value as? String,"0")
        scrollTo(going);going.tap()
        waitValue("ui.action-count","5");shareState("0");checkCount(2)
        privateRoster()
        scrollTo(reminder);XCTAssertTrue(reminder.isEnabled)
        backTo(clear);clear.tap()
        waitValue("ui.action-count","6");shareState("0");checkCount(1)
        privateRoster();XCTAssertFalse(reminder.exists)
    }

    func testGuildEventsShowLinkedFaireAndEventDetails() {
        openGuildEventsForTesting()
        let event=app.buttons.containing(.staticText,identifier:"Campfire").firstMatch
        XCTAssertTrue(event.waitForExistence(timeout:10));event.tap()
        let meeting=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND (label CONTAINS %@ OR value CONTAINS %@)","guild.event.detail.spot","Camp pavilion","Camp pavilion")).firstMatch
        scrollTo(meeting);XCTAssertTrue(meeting.waitForExistence(timeout:10))
        let zone=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND (label CONTAINS %@ OR value CONTAINS %@)","guild.event.detail.timezone","America/Chicago","America/Chicago")).firstMatch
        scrollTo(zone);XCTAssertTrue(zone.exists)
        let rsvp=app.buttons["Going"];scrollTo(rsvp);XCTAssertTrue(rsvp.exists)
        guildShot("Guild event details refreshed")
    }
    func testGuildEventsRetainCenteredEmptyStateAndRecoverAcrossNavigation() {
        openGuildEventsForTesting(transitionFixture:true)
        let loading=guildHubPlaceholder("guild.events.loading.viewport")
        let empty=guildHubPlaceholder("guild.events.empty.viewport")
        let error=guildHubPlaceholder("guild.events.error.viewport")
        let emptyTitle=app.staticTexts["No Upcoming Guild Events"]
        let retry=app.buttons["guild.events.retry"]
        let create=app.buttons["guild.event.create"]
        XCTAssertTrue(loading.waitForExistence(timeout:3))
        XCTAssertFalse(empty.exists,"A slow first read must not claim there are no events")
        XCTAssertFalse(create.isEnabled)
        let loadingPane=guildHubVisiblePane()
        let loadingShot=XCUIScreen.main.screenshot()
        let proof=XCTAttachment(screenshot:loadingShot);proof.name="Guild events centered loading";proof.lifetime = .keepAlways;add(proof)
        let artwork=guildHubLoadingArtwork(in:loadingPane,screenshot:loadingShot)
        XCTAssertTrue(loadingPane.contains(artwork))
        XCTAssertEqual(artwork.midY,loadingPane.midY,accuracy:38)
        XCTAssertEqual(artwork.midX,loadingPane.midX,accuracy:16)
        XCTAssertTrue(loading.exists,"The captured state must still be loading")
        XCTAssertTrue(error.waitForExistence(timeout:35))
        XCTAssertFalse(empty.exists,"A failed first read is not an empty event list")
        XCTAssertTrue(retry.isHittable)
        retry.tap()
        XCTAssertTrue(empty.waitForExistence(timeout:12))
        XCTAssertTrue(emptyTitle.exists)
        XCTAssertTrue(create.isEnabled)
        let pane=guildHubVisiblePane()
        XCTAssertTrue(pane.contains(emptyTitle.frame))
        XCTAssertLessThan(abs(emptyTitle.frame.midY-pane.midY),80,"The native empty content must be centered beneath the hub selector")
        guildShot("Guild events centered empty")
        let centeredY=emptyTitle.frame.midY
        selectGuildSegment("Members")
        selectGuildSegment("Events")
        XCTAssertTrue(empty.waitForExistence(timeout:3),"Returning to the same authorized guild retains its settled list")
        XCTAssertFalse(loading.exists,"Refresh must not flash a loading panel on warm navigation")
        XCTAssertEqual(emptyTitle.frame.midY,centeredY,accuracy:5)
        XCTAssertFalse(create.isEnabled,"An entry refresh must verify authorization before new writes")
        XCTAssertTrue(retry.waitForExistence(timeout:12))
        XCTAssertTrue(empty.exists && emptyTitle.exists,"Recoverable refresh error preserves the confirmed empty state")
        guildShot("Guild events empty refresh error")
        retry.tap()
        let enabled=NSPredicate(format:"enabled == true")
        expectation(for:enabled,evaluatedWith:create)
        waitForExpectations(timeout:12)
        XCTAssertFalse(retry.exists)
        XCTAssertTrue(empty.exists)
        selectGuildSegment("Members")
        selectGuildSegment("Events")
        XCTAssertTrue(error.waitForExistence(timeout:12))
        XCTAssertFalse(empty.exists,"Revoked access must invalidate cached event content")
        XCTAssertTrue(app.staticTexts["Guild Unavailable"].exists)
        XCTAssertFalse(create.isEnabled)
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
    }
    func testGuildEventEditorUsesNativeToolbarAndForm() {
        for large in [false,true] {
            openGuildEventsForTesting(largeText:large)
            let create=app.buttons["guild.event.create"]
            XCTAssertTrue(create.waitForExistence(timeout:10))
            XCTAssertTrue(create.isHittable)
            XCTAssertFalse(app.buttons["Refresh Events"].exists)
            guildShot(large ? "Guild events list AX5":"Guild events list standard")
            create.tap()
            let title=app.textFields["guild.event.title"]
            XCTAssertTrue(title.waitForExistence(timeout:10))
            let save=app.buttons["guild.event.save"]
            XCTAssertTrue(save.isHittable)
            XCTAssertFalse(save.isEnabled)
            XCTAssertGreaterThanOrEqual(save.frame.height,28)
            XCTAssertTrue(app.buttons["guild.event.close"].isHittable)
            guildShot(large ? "Guild event creation AX5":"Guild event creation standard")
            title.tap();title.typeText("Overnight gathering")
            XCTAssertEqual(title.value as? String,"Overnight gathering")
            XCTAssertFalse(save.isEnabled)
            // The hosted Home path reached SpringBoard but XCUI's app.state
            // remained stale. Use a real built-in app switch and independently
            // require both Settings foreground and Renfo background.
            let settings=XCUIApplication(bundleIdentifier:"com.apple.Preferences")
            settings.activate()
            XCTAssertTrue(settings.wait(for:.runningForeground,timeout:20))
            let background=XCTNSPredicateExpectation(predicate:NSPredicate { _,_ in
                self.app.state == .runningBackground || self.app.state == .runningBackgroundSuspended
            },object:nil)
            XCTAssertEqual(XCTWaiter.wait(for:[background],timeout:20),.completed,"Renfo must genuinely leave the foreground")
            app.activate()
            XCTAssertTrue(app.wait(for:.runningForeground,timeout:20))
            XCTAssertTrue(title.waitForExistence(timeout:10))
            XCTAssertEqual(title.value as? String,"Overnight gathering")
            XCTAssertFalse(save.isEnabled)
            let faire=app.descendants(matching:.any).matching(identifier:"guild.event.faire").firstMatch
            scrollTo(faire);XCTAssertTrue(faire.exists)
            let zone=app.descendants(matching:.any).matching(identifier:"guild.event.timezone").firstMatch
            scrollTo(zone);XCTAssertTrue(zone.exists)
            let spot=app.descendants(matching:.any).matching(identifier:"guild.event.spot").firstMatch
            scrollTo(spot);XCTAssertTrue(spot.exists)
            XCTAssertTrue(app.buttons["guild.event.close"].isHittable)
            app.buttons["guild.event.close"].tap()
            XCTAssertTrue(create.waitForExistence(timeout:10))
            XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
        }
    }
    private func guildHUD(_ message:String) -> XCUIElement {
        app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label == %@","guild.notice",message)).firstMatch
    }
    private func guildHeader(_ name:String)->XCUIElement {
        app.staticTexts.matching(NSPredicate(format:"identifier == %@ AND label == %@","guild.hub.name",name)).firstMatch
    }
    private var guildPickers: XCUIElementQuery {
        app.descendants(matching:.any).matching(identifier:"guild.hub.segments")
    }
    private var guildPicker: XCUIElement { guildPickers.firstMatch }
    private var guildPickerIsHittable: Bool {
        guildPicker.exists && ["Feed","Events","Members"].allSatisfy { guildSegment($0).isHittable }
    }
    private func guildSegment(_ title:String)->XCUIElement {
        guildPicker.buttons[title]
    }
    private func selectGuildSegment(_ title:String) {
        let segment=guildSegment(title)
        scrollTo(segment,requiresFullVisibility:false)
        XCTAssertTrue(segment.waitForExistence(timeout:10) && segment.isHittable)
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"enabled == true"),object:segment)],timeout:12) == .completed)
        segment.tap()
    }
    private func guildHubPlaceholder(_ id:String)->XCUIElement {
        app.descendants(matching:.any).matching(identifier:id).firstMatch
    }
    private func guildHubVisiblePane()->CGRect {
        // List AX frame may extend behind the glass nav bar and debug footer.
        // The actual native segmented control and footer independently bound
        // the available activity region.
        let segments=guildPicker
        let footer=app.staticTexts["ui.fixture-transport"]
        XCTAssertTrue(segments.exists && footer.exists)
        let top=segments.frame.maxY,bottom=footer.frame.minY
        XCTAssertGreaterThan(bottom-top,100)
        return CGRect(x:app.frame.minX,y:top,width:app.frame.width,height:bottom-top)
    }
    private func guildHubLoadingArtwork(in pane:CGRect,screenshot:XCUIScreenshot)->CGRect {
        // The isolated fixture is dark and the initial loading pane has
        // only neutral spinner/label artwork. Exclude the native picker,
        // footer, side scroll indicator and screen edges from the crop.
        let crop=pane.insetBy(dx:pane.width*0.10,dy:8).integral
        let format=UIGraphicsImageRendererFormat();format.scale=1;format.opaque=true
        let image=UIGraphicsImageRenderer(size:crop.size,format:format).image { _ in
            screenshot.image.draw(in:CGRect(x:-crop.minX,y:-crop.minY,width:app.frame.width,height:app.frame.height))
        }
        guard let cg=image.cgImage else{XCTFail("Missing loading artwork pixels");return .zero}
        let w=cg.width,h=cg.height
        var bytes=[UInt8](repeating:0,count:w*h*4)
        let drew=bytes.withUnsafeMutableBytes { raw -> Bool in
            guard let context=CGContext(data:raw.baseAddress,width:w,height:h,bitsPerComponent:8,
                bytesPerRow:w*4,space:CGColorSpaceCreateDeviceRGB(),
                bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else{return false}
            context.draw(cg,in:CGRect(x:0,y:0,width:w,height:h));return true
        }
        XCTAssertTrue(drew)
        var minX=w,minY=h,maxX = -1,maxY = -1, count=0
        for y in 0..<h {
            for x in 0..<w {
                let i=(y*w+x)*4,r=Int(bytes[i]),g=Int(bytes[i+1]),b=Int(bytes[i+2])
                if max(r,g,b)>=32 && max(r,g,b)-min(r,g,b)<=35 {
                    minX=min(minX,x);minY=min(minY,y);maxX=max(maxX,x);maxY=max(maxY,y);count+=1
                }
            }
        }
        guard count>20,maxX>=minX,maxY>=minY else{XCTFail("No rendered loading artwork in activity pane");return .zero}
        let artwork=CGRect(x:crop.minX+CGFloat(minX),y:crop.minY+CGFloat(minY),
                           width:CGFloat(maxX-minX+1),height:CGFloat(maxY-minY+1))
        XCTAssertGreaterThan(artwork.width,20)
        XCTAssertGreaterThan(artwork.height,12)
        XCTAssertLessThanOrEqual(artwork.height,90,"Reject a captured error/empty panel instead of the spinner and label")
        return artwork
    }
    private func guildShot(_ title:String) {
        let attachment=XCTAttachment(screenshot:XCUIScreen.main.screenshot())
        attachment.name=title; attachment.lifetime = .keepAlways; add(attachment)
    }
    private func openMyGuilds() {
        let more=app.buttons["guild.detail.manage"]
        XCTAssertTrue(more.waitForExistence(timeout:10));more.tap()
        let action=app.buttons["guild.detail.my-guilds"]
        XCTAssertTrue(action.waitForExistence(timeout:10));action.tap()
        XCTAssertTrue(app.navigationBars["My Guilds"].waitForExistence(timeout:10))
    }
    private func closeMyGuilds() {
        let close=app.buttons["guild.my-guilds.close"]
        XCTAssertTrue(close.waitForExistence(timeout:10));close.tap()
        let picker=app.navigationBars["My Guilds"]
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:picker)],timeout:10) == .completed)
        // AX5 lazily mounts Members below the first viewport. The actual
        // detail toolbar proves the sheet closed onto a loaded guild.
        XCTAssertTrue(app.buttons["guild.detail.manage"].waitForExistence(timeout:10))
    }
    private func guildBack() {
        // Renfo's native Duo side rail exposes Back outside NavigationBar.
        let backs=app.buttons.matching(identifier:"BackButton")
        XCTAssertTrue(backs.firstMatch.waitForExistence(timeout:10))
        guard let back=backs.allElementsBoundByIndex.last(where:{$0.isHittable}) else { XCTFail("No visible native Back button");return }
        back.tap()
    }
    // Read the actual drawn leading artwork, not merely the full tappable
    // row frame. The isolated fixture uses the same blue tint for the SF
    // Symbol and the fallback portrait; neutral backgrounds are excluded.
    private func guildMemberLeadingArtwork(_ row: XCUIElement, verticalBounds: CGRect? = nil) -> CGRect {
        XCTAssertTrue(row.exists && row.isHittable)
        // At maximum Dynamic Type a native Label wraps its blue title onto
        // the leading column. Restrict the action's pixel scan to its actual
        // native image's vertical band, not the wrapped title below it.
        let top=max(row.frame.minY,verticalBounds?.minY ?? row.frame.minY)
        let bottom=min(row.frame.maxY,verticalBounds?.maxY ?? row.frame.maxY)
        guard bottom>top else { XCTFail("Missing member artwork viewport");return .zero }
        let crop = CGRect(x:row.frame.minX,y:top,width:min(80,row.frame.width),height:bottom-top).integral
        let format = UIGraphicsImageRendererFormat(); format.scale = 1; format.opaque = true
        let screenshot = XCUIScreen.main.screenshot().image
        let image = UIGraphicsImageRenderer(size:crop.size,format:format).image { _ in
            screenshot.draw(in:CGRect(x:-crop.minX,y:-crop.minY,width:app.frame.width,height:app.frame.height))
        }
        guard let cg = image.cgImage else { XCTFail("Missing member row pixels"); return .zero }
        let width=cg.width,height=cg.height
        var bytes=[UInt8](repeating:0,count:width*height*4)
        let drew=bytes.withUnsafeMutableBytes { raw -> Bool in
            guard let context=CGContext(data:raw.baseAddress,width:width,height:height,bitsPerComponent:8,
                bytesPerRow:width*4,space:CGColorSpaceCreateDeviceRGB(),
                bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else { return false }
            context.draw(cg,in:CGRect(x:0,y:0,width:width,height:height)); return true
        }
        XCTAssertTrue(drew)
        // Use the first blue artwork cluster; stop at the gap to the label.
        let blueColumns=(0..<width).filter { x in
            (0..<height).filter { y in
                let i=(y*width+x)*4,r=Int(bytes[i]),g=Int(bytes[i+1]),b=Int(bytes[i+2])
                return b-r>12 && g-r>5
            }.count>=2
        }
        guard let first=blueColumns.first else { XCTFail("No leading member artwork"); return .zero }
        var last=first
        for x in blueColumns.dropFirst() { if x-last>7 { break }; last=x }
        return CGRect(x:crop.minX+CGFloat(first),y:crop.minY,width:CGFloat(last-first+1),height:crop.height)
    }

    private func fixtureGuildPortraitPixels(_ row:XCUIElement)->Int {
        guard row.exists,row.isHittable else{return 0}
        let crop=CGRect(x:row.frame.minX,y:row.frame.minY,width:min(80,row.frame.width),height:row.frame.height).integral
        let format=UIGraphicsImageRendererFormat();format.scale=1;format.opaque=true
        let image=UIGraphicsImageRenderer(size:crop.size,format:format).image { _ in
            XCUIScreen.main.screenshot().image.draw(in:CGRect(x:-crop.minX,y:-crop.minY,width:app.frame.width,height:app.frame.height))
        }
        guard let cg=image.cgImage else{return 0}
        var bytes=[UInt8](repeating:0,count:cg.width*cg.height*4)
        let drew=bytes.withUnsafeMutableBytes {raw -> Bool in
            guard let context=CGContext(data:raw.baseAddress,width:cg.width,height:cg.height,bitsPerComponent:8,
                bytesPerRow:cg.width*4,space:CGColorSpaceCreateDeviceRGB(),
                bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else{return false}
            context.draw(cg,in:CGRect(x:0,y:0,width:cg.width,height:cg.height));return true
        }
        guard drew else{return 0}
        return stride(from:0,to:bytes.count,by:4).filter {i in
            let r=Int(bytes[i]),g=Int(bytes[i+1]),b=Int(bytes[i+2])
            return r>170 && b>80 && r-g>80 && b-g>40
        }.count
    }
    private func waitForFixtureGuildPortrait(_ row:XCUIElement) {
        let predicate=NSPredicate { _,_ in self.fixtureGuildPortraitPixels(row)>300 }
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:predicate,object:row)],timeout:8) == .completed,
                      "The actual member portrait must render the synthetic image, not the fallback initials")
    }

    func testGuildMembersArtworkAlignedAtRegularAndAccessibilitySize() {
        for large in [false,true] {
            launch("guild-directory-owner",largeText:large)
            openAccount()
            let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
            let guild=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
            XCTAssertTrue(guild.waitForExistence(timeout:10));scrollTo(guild);guild.tap()
            let members=guildSegment("Members")
            if large {
                XCTAssertEqual(guildPicker.elementType,.segmentedControl,"Accessibility sizes preserve the system segmented control instead of wrapped text")
            }
            // At AX5 the last real row is fully reachable but overlaps
            // the test-only diagnostic footer by 20 points at bottom scroll.
            // Navigation requires a hittable action; artwork/touch geometry
            // remains strictly asserted on the actual Members screen below.
            XCTAssertTrue(members.waitForExistence(timeout:10));scrollTo(members,requiresFullVisibility:false)
            XCTAssertTrue(members.isHittable);selectGuildSegment("Members")
            let action=app.buttons["guild.members.add"]
            let owner=app.buttons["guild.member.11111111-1111-4111-8111-111111111111"]
            XCTAssertTrue(action.waitForExistence(timeout:10));scrollTo(action)
            XCTAssertTrue(owner.waitForExistence(timeout:10));scrollTo(owner,requiresFullVisibility:false)
            XCTAssertTrue(action.isHittable && owner.isHittable)
            XCTAssertTrue(owner.label.contains("Fixture User") && owner.label.contains("Owner"))
            // Preserve the actual screen even if a later geometry check fails.
            let screenshot=XCUIScreen.main.screenshot()
            let visual=XCTAttachment(screenshot:screenshot)
            visual.name=large ? "Guild members aligned accessibility" : "Guild members aligned regular"
            visual.lifetime = .keepAlways;add(visual)
            XCTAssertLessThan(action.frame.minY,owner.frame.minY)
            XCTAssertGreaterThanOrEqual(action.frame.height,44)
            XCTAssertGreaterThanOrEqual(owner.frame.height,44)
            let name=owner.staticTexts["Fixture User"],role=owner.staticTexts["guild.member.pill"]
            XCTAssertTrue(name.exists && role.exists,"Native member row exposes name and trailing owner pill")
            let textBlock=name.frame.union(role.frame)
            XCTAssertTrue(owner.frame.contains(textBlock),"Name and native role pill remain within tappable row")
            guard let pixelWidth=screenshot.image.cgImage?.width,pixelWidth>0 else {
                XCTFail("Missing screenshot pixel dimensions");return
            }
            let physicalPixel=app.frame.width/CGFloat(pixelWidth)
            // The intentional new compact design has a trailing pill instead
            // of a second role line. At AX5 it can wrap below the member name.
            XCTAssertTrue(name.frame.maxX <= role.frame.minX+physicalPixel+0.0001 ||
                name.frame.maxY <= role.frame.minY+physicalPixel+0.0001,"Name and pill must never overlap")
            if !large {
                XCTAssertLessThanOrEqual(action.frame.height,64,"Preserve native Add Members spacing")
                XCTAssertGreaterThanOrEqual(owner.frame.height,44)
                XCTAssertLessThanOrEqual(owner.frame.height,max(34,textBlock.height)+32,"Native row uses standard List insets")
                XCTAssertLessThanOrEqual(owner.frame.height,72,"No previous oversized List rows")
                XCTAssertLessThan(name.frame.midX,role.frame.midX,"Role pill belongs at trailing edge")
            }
            let nativeGlyph=action.images.matching(identifier:"person.badge.plus").firstMatch
            XCTAssertTrue(nativeGlyph.exists,"The native Add Members symbol is present")
            XCTAssertTrue(action.frame.contains(nativeGlyph.frame),"The native symbol remains inside the actual tappable row")
            let actionInk=guildMemberLeadingArtwork(action,verticalBounds:nativeGlyph.frame)
            let avatarInk=guildMemberLeadingArtwork(owner)
            if large {
                // Native Label scales its icon to fit the leading segment at
                // AX5; its actual rendered frame is about 16pt, not 25pt.
                XCTAssertGreaterThanOrEqual(actionInk.width,12,"Accessibility layout keeps the native action glyph visible")
                XCTAssertEqual(actionInk.width,nativeGlyph.frame.width,accuracy:3,"Measure the actual native symbol, not wrapped title text")
            } else {
                XCTAssertGreaterThan(actionInk.width,15)
            }
            XCTAssertLessThanOrEqual(actionInk.width,29,"The native action glyph remains visually smaller than a 34pt portrait")
            XCTAssertGreaterThanOrEqual(avatarInk.width,30)
            XCTAssertLessThanOrEqual(avatarInk.width,37)
            XCTAssertEqual(actionInk.midX,avatarInk.midX,accuracy:3,"Action and member artwork must share one optical center")
            XCTAssertGreaterThan(avatarInk.width,actionInk.width,"The member portrait stays visually larger than the action glyph")
            action.tap()
            XCTAssertTrue(app.buttons["guild.manage.invite-friends"].waitForExistence(timeout:10))
            app.buttons["guild.members.add.close"].tap()
            XCTAssertTrue(owner.waitForExistence(timeout:10))
            owner.tap()
            XCTAssertTrue(app.navigationBars["Member"].waitForExistence(timeout:10))
            app.terminate()
        }
    }

    private func openTitleMember(_ scenario:String,large:Bool=false,selfMember:Bool=false) -> XCUIElement {
        launch(scenario,largeText:large)
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        XCTAssertTrue(guildSegment("Feed").waitForExistence(timeout:15))
        selectGuildSegment("Members")
        let row=app.buttons[selfMember ? "guild.member.11111111-1111-4111-8111-111111111111" : "guild.member.22222222-2222-4222-8222-222222222222"]
        // The native hub uses a lazy List. AX5 can put the target member
        // below the initial viewport; scrolling must precede existence and
        // hit testing, rather than waiting on an unmounted row.
        scrollTo(row,requiresFullVisibility:false)
        XCTAssertTrue(row.waitForExistence(timeout:10) && row.isHittable);row.tap()
        XCTAssertTrue(app.navigationBars["Member"].waitForExistence(timeout:10))
        return app.textFields["guild.member.title.field"]
    }

    func testGuildMemberTitleOwnerPreviewDraftReceiptAndClear() {
        let field=openTitleMember("guild-member-title-owner")
        XCTAssertTrue(field.waitForExistence(timeout:10));scrollTo(field)
        let save=app.buttons["guild.member.title.save"]
        XCTAssertTrue(save.exists);XCTAssertFalse(save.isEnabled)
        field.tap();field.typeText("Kings Hand")
        XCTAssertTrue(save.isEnabled)
        XCTAssertEqual(field.value as? String,"Kings Hand")
        // Native LabeledContent combines its Preview label with the title
        // pill into one visible accessibility element. Require the actual
        // draft title in that row, not a nonexistent nested StaticText.
        let preview=app.staticTexts["guild.member.title.preview"]
        XCTAssertTrue(preview.waitForExistence(timeout:5))
        XCTAssertTrue(preview.label.contains("Title: Kings Hand"),preview.label)
        let footer=app.staticTexts["ui.fixture-transport"]
        if footer.exists,preview.frame.maxY>footer.frame.minY {
            // Scroll inside the visible List, above the software keyboard
            // and test-only footer, to capture the actual unoccluded pill.
            let bottom=footer.frame.minY,top=app.navigationBars["Member"].frame.maxY
            let startY=max(top+40,bottom-25)
            let endY=max(top+20,startY-140)
            let start=app.coordinate(withNormalizedOffset:CGVector(dx:0.5,dy:(startY-app.frame.minY)/app.frame.height))
            let end=app.coordinate(withNormalizedOffset:CGVector(dx:0.5,dy:(endY-app.frame.minY)/app.frame.height))
            start.press(forDuration:0.01,thenDragTo:end)
        }
        XCTAssertTrue(preview.exists && preview.isHittable)
        XCTAssertTrue(preview.label.contains("Title: Kings Hand"))
        XCTAssertTrue(save.isEnabled)
        XCTAssertLessThanOrEqual(preview.frame.maxY,footer.frame.minY,"Preview must be visible above the fixture footer")
        guildShot("Guild member live title preview")
        backgroundRenfoAndResume()
        XCTAssertTrue(field.waitForExistence(timeout:15));XCTAssertEqual(field.value as? String,"Kings Hand")
        XCTAssertTrue(save.isEnabled);save.tap()
        let retry=app.buttons["guild.retry"];XCTAssertTrue(retry.waitForExistence(timeout:10));XCTAssertFalse(save.isEnabled)
        scrollTo(retry,requiresFullVisibility:false);retry.tap()
        XCTAssertTrue(guildHUD("Title updated.").waitForExistence(timeout:15))
        XCTAssertTrue(field.waitForExistence(timeout:15))
        expectation(for:NSPredicate(format:"value == %@","Kings Hand"),evaluatedWith:field);waitForExpectations(timeout:10)
        guildBack()
        let member=app.buttons["guild.member.22222222-2222-4222-8222-222222222222"]
        scrollTo(member,requiresFullVisibility:false)
        XCTAssertTrue(member.waitForExistence(timeout:10) && member.isHittable);XCTAssertTrue(member.label.contains("Kings Hand"))
        guildShot("Guild member saved trailing title")
        member.tap();XCTAssertTrue(field.waitForExistence(timeout:10));scrollTo(field)
        replaceGuildEditorField(field,old:"Kings Hand",new:"",emptyPlaceholder:"Optional")
        XCTAssertFalse(preview.exists,"Clearing a regular member's cosmetic title removes its preview")
        XCTAssertTrue(save.isEnabled);save.tap()
        XCTAssertTrue(guildHUD("Title updated.").waitForExistence(timeout:15))
        XCTAssertTrue(field.waitForExistence(timeout:15))
        expectation(for:NSPredicate(format:"value == %@","Optional"),evaluatedWith:field)
        waitForExpectations(timeout:10)
        XCTAssertFalse(save.isEnabled,"Confirmed clearing should leave no pending title mutation")
        XCTAssertFalse(preview.exists)
        guildBack();scrollTo(member,requiresFullVisibility:false)
        XCTAssertTrue(member.waitForExistence(timeout:10) && member.isHittable);XCTAssertFalse(member.label.contains("Kings Hand"))
    }

    func testGuildMemberTitleRoleIsolationAndAccessibility() {
        let field=openTitleMember("guild-member-title-admin",large:true)
        XCTAssertFalse(field.exists)
        let role=app.descendants(matching:.any)["guild.member.role"].firstMatch
        let title=app.descendants(matching:.any)["guild.member.title.read"].firstMatch
        scrollTo(role,requiresFullVisibility:false)
        XCTAssertTrue(role.waitForExistence(timeout:10) && role.isHittable)
        XCTAssertTrue(role.label.contains("Member") || role.staticTexts["Member"].exists)
        scrollTo(title,requiresFullVisibility:false)
        XCTAssertTrue(title.waitForExistence(timeout:10) && title.isHittable)
        XCTAssertTrue(title.label.contains("Owner") || title.staticTexts["Owner"].exists)
        XCTAssertFalse(field.exists,"A cosmetic Owner title must never grant the actual owner editor")
        XCTAssertFalse(app.buttons["guild.member.title.save"].exists)
        XCTAssertFalse(app.buttons["Promote to Admin"].exists)
        guildShot("Guild member separate cosmetic title accessibility")
        app.terminate()
        let selfField=openTitleMember("guild-member-title-self",selfMember:true)
        XCTAssertTrue(selfField.waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["Transfer Ownership"].exists)
        let selfSave=app.buttons["guild.member.title.save"]
        XCTAssertTrue(selfSave.exists);scrollTo(selfField);selfField.tap();selfField.typeText("King")
        XCTAssertTrue(selfSave.isEnabled);selfSave.tap()
        XCTAssertTrue(guildHUD("Title updated.").waitForExistence(timeout:15))
        guildBack()
        let selfRow=app.buttons["guild.member.11111111-1111-4111-8111-111111111111"]
        scrollTo(selfRow,requiresFullVisibility:false)
        XCTAssertTrue(selfRow.waitForExistence(timeout:10) && selfRow.isHittable)
        XCTAssertTrue(selfRow.label.contains("King"))
    }

    func testGuildMemberTitleConflictUnsupportedAndRevocation() {
        for scenario in ["guild-member-title-conflict","guild-member-title-unsupported","guild-member-title-revoked"] {
            let field=openTitleMember(scenario)
            XCTAssertTrue(field.waitForExistence(timeout:10));scrollTo(field)
            field.tap();field.typeText("Ranger")
            let save=app.buttons["guild.member.title.save"];XCTAssertTrue(save.isEnabled);save.tap()
            if scenario=="guild-member-title-conflict" {
                let reload=app.buttons["guild.member.title.reload"];XCTAssertTrue(reload.waitForExistence(timeout:10))
                XCTAssertFalse(save.isEnabled);scrollTo(reload);reload.tap()
                expectation(for:NSPredicate(format:"value == %@","Changed Elsewhere"),evaluatedWith:field);waitForExpectations(timeout:10)
                XCTAssertFalse(save.isEnabled)
            } else if scenario=="guild-member-title-unsupported" {
                XCTAssertTrue(app.staticTexts["Member titles aren’t available yet. Your changes are still here; try again later."].waitForExistence(timeout:10))
                XCTAssertEqual(field.value as? String,"Ranger");XCTAssertFalse(app.buttons["guild.retry"].exists)
            } else {
                expectation(for:NSPredicate(format:"exists == false"),evaluatedWith:field);waitForExpectations(timeout:10)
                XCTAssertFalse(app.buttons["guild.retry"].exists)
            }
            app.terminate()
        }
    }

    func testGuildIdentityPrimaryBadgeConsent() {
        launch("friends-management")
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let create=app.buttons["guild.empty.create"];XCTAssertTrue(create.waitForExistence(timeout:10));create.tap()
        let name=app.textFields["Guild Name"];XCTAssertTrue(name.waitForExistence(timeout:10))
        guildShot("Guild creation form")
        name.tap();name.typeText("Fixture Guild")
        XCTAssertFalse(app.buttons["guild.editor.save"].isEnabled)
        let tag=app.textFields["Guild Tag"];XCTAssertTrue(tag.waitForExistence(timeout:10));scrollTo(tag);tag.tap();tag.typeText("t")
        XCTAssertFalse(app.buttons["guild.editor.save"].isEnabled)
        tag.typeText("aken")
        let canonicalPreview=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.emblem.preview","Emblem preview, Oak symbol, Forest color, Shield shape")).firstMatch
        XCTAssertTrue(canonicalPreview.waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["Check Tag"].exists)
        app.buttons["guild.editor.save"].tap()
        let duplicate=app.staticTexts["guild.tag.error"]
        XCTAssertTrue(duplicate.waitForExistence(timeout:10))
        XCTAssertTrue(duplicate.label.contains("That tag is unavailable"))
        XCTAssertTrue(name.exists && tag.exists && app.buttons["guild.editor.save"].isEnabled)
        XCTAssertFalse(app.buttons["guild.sheet.retry"].exists,"A rejected tag is not an ambiguous write")
        tag.coordinate(withNormalizedOffset:CGVector(dx:0.99,dy:0.5)).tap()
        for _ in 0..<8 { if tag.value as? String == "Required" { break }; tag.typeText(XCUIKeyboardKey.delete.rawValue) }
        XCTAssertEqual(tag.value as? String,"Required");tag.typeText("FIX1")
        XCTAssertFalse(duplicate.exists)
        app.buttons["guild.editor.save"].tap();XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let row=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
        XCTAssertTrue(row.waitForExistence(timeout:10))
        XCTAssertTrue(row.label.contains("FIX1"));guildShot("Guild membership list");row.tap()
        let members=guildSegment("Members")
        XCTAssertTrue(members.waitForExistence(timeout:10))
        XCTAssertTrue(guildSegment("Feed").exists && guildSegment("Events").exists)
        XCTAssertFalse(app.buttons["Make Primary Guild"].exists)
        XCTAssertFalse(app.buttons["guild.manage.invite-friends"].exists)
        guildShot("Guild overview")
        let manage=app.buttons["guild.detail.manage"];XCTAssertTrue(manage.waitForExistence(timeout:10))
        XCTAssertEqual(app.buttons.matching(identifier:"guild.detail.manage").count,1)
        XCTAssertFalse(app.buttons["guild.detail.edit"].exists,"Edit must live inside More, not beside the native menu")
        members.tap()
        let addMember=app.buttons["guild.members.add"]
        let ownerRow=app.buttons["guild.member.11111111-1111-4111-8111-111111111111"]
        XCTAssertTrue(addMember.waitForExistence(timeout:10) && addMember.isHittable)
        XCTAssertTrue(ownerRow.waitForExistence(timeout:10));scrollTo(ownerRow,requiresFullVisibility:false)
        XCTAssertTrue(ownerRow.label.contains("Fixture User") && ownerRow.label.contains("Owner"))
        XCTAssertLessThan(addMember.frame.minY,ownerRow.frame.minY,"Add Members should precede membership rows")
        guildShot("Owner members and Add Members")
        addMember.tap()
        XCTAssertTrue(app.buttons["guild.manage.invite-friends"].waitForExistence(timeout:10))
        XCTAssertTrue(app.buttons["guild.manage.create-link"].exists)
        XCTAssertFalse(app.buttons["Leave & Relinquish Ownership"].exists,"Add Members is invitation-only")
        guildShot("Add Members invitation sheet")
        app.buttons["guild.members.add.close"].tap()
        XCTAssertTrue(ownerRow.waitForExistence(timeout:10))
        selectGuildSegment("Feed")
        XCTAssertTrue(manage.waitForExistence(timeout:10));manage.tap()
        XCTAssertTrue(app.buttons["guild.detail.edit"].waitForExistence(timeout:10))
        let manageAction=app.buttons["guild.manage.open"]
        XCTAssertTrue(manageAction.waitForExistence(timeout:10));manageAction.tap()
        let inviteFriends=app.buttons["guild.manage.invite-friends"]
        XCTAssertTrue(inviteFriends.waitForExistence(timeout:10))
        let createLink=app.buttons["guild.manage.create-link"]
        XCTAssertTrue(createLink.exists && createLink.isHittable)
        let leave=app.buttons["Leave & Relinquish Ownership"]
        XCTAssertTrue(leave.exists && leave.isHittable)
        XCTAssertEqual(leave.frame.midX,createLink.frame.midX,accuracy:1)
        let leaveLabel=leave.staticTexts["Leave & Relinquish Ownership"]
        if leaveLabel.exists { XCTAssertEqual(leaveLabel.frame.midX,leave.frame.midX,accuracy:2) }
        guildShot("Manage guild sheet");inviteFriends.tap()
        let invitePeer=app.buttons["guild.invite.friend.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(invitePeer.waitForExistence(timeout:10));guildShot("Invite friends chooser");invitePeer.tap()
        let prompt=app.alerts["Invite Fixture Friend to Fixture Guild?"]
        XCTAssertTrue(prompt.waitForExistence(timeout:10))
        XCTAssertTrue(prompt.buttons["Send Invitation"].exists)
        tapNativeAlertAction(prompt,label:"Cancel")
        XCTAssertTrue(invitePeer.waitForExistence(timeout:10) && invitePeer.isEnabled)
        invitePeer.tap();XCTAssertTrue(prompt.waitForExistence(timeout:10))
        tapNativeAlertAction(prompt,label:"Send Invitation")
        XCTAssertTrue(app.staticTexts["Fixture invitation interrupted"].waitForExistence(timeout:10))
        XCTAssertFalse(invitePeer.isEnabled)
        XCTAssertFalse(app.buttons["guild.refresh"].exists,"Ambiguous invitation must retain the original receipt")
        let retryInvite=app.buttons["guild.retry"]
        XCTAssertTrue(retryInvite.waitForExistence(timeout:10));retryInvite.tap()
        XCTAssertTrue(guildHUD("Invitation sent.").waitForExistence(timeout:10))
        expectation(for:NSPredicate(format:"label CONTAINS %@","Invited"),evaluatedWith:invitePeer);waitForExpectations(timeout:10)
        XCTAssertFalse(invitePeer.isEnabled,"Confirmed pending invitations cannot be duplicated")
        guildShot("Confirmed pending invitation")
        guildBack();XCTAssertTrue(inviteFriends.waitForExistence(timeout:10))
        app.buttons["guild.manage.close"].tap()
        XCTAssertTrue(manage.waitForExistence(timeout:10));manage.tap()
        let edit=app.buttons["guild.detail.edit"];XCTAssertTrue(edit.waitForExistence(timeout:10));edit.tap()
        XCTAssertFalse(app.buttons["guild.identity.open"].exists,"One editor includes all owner fields")
        let editName=app.textFields["Guild Name"],editDescription=app.textFields["guild.editor.description"]
        XCTAssertTrue(editName.waitForExistence(timeout:10) && editDescription.exists)
        XCTAssertEqual(editName.label,"Name")
        XCTAssertGreaterThan(editName.frame.minX,editDescription.frame.minX+12)
        XCTAssertFalse(app.buttons["guild.editor.save"].isEnabled);guildShot("Guild edit form")
        scrollTo(editDescription);editDescription.tap();editDescription.typeText("Updated guild notes")
        let rename=app.textFields["Guild Tag"];XCTAssertTrue(rename.waitForExistence(timeout:10))
        XCTAssertEqual(rename.value as? String,"FIX1")
        XCTAssertEqual(rename.label,"Tag")
        XCTAssertLessThan(editName.frame.midY,rename.frame.midY)
        scrollTo(rename);guildShot("Guild identity form")
        // The tag is right-aligned; tap the trailing text edge once, then
        // delete in a continuous native editing session.
        rename.coordinate(withNormalizedOffset:CGVector(dx:0.99,dy:0.5)).tap()
        for _ in 0..<8 {
            if (rename.value as? String ?? "") == "Required" { break }
            rename.typeText(XCUIKeyboardKey.delete.rawValue)
        }
        XCTAssertEqual(rename.value as? String,"Required")
        rename.typeText("RUNE")
        XCTAssertEqual(rename.value as? String,"RUNE")
        chooseEmblem("guild.emblem.color","Slate")
        let colorPreview=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.emblem.preview","Emblem preview, Oak symbol, Slate color, Shield shape")).firstMatch
        XCTAssertTrue(colorPreview.waitForExistence(timeout:10),"The native color selection must settle before opening Shape")
        chooseEmblem("guild.emblem.shape","Circle")
        let editedPreview = app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.emblem.preview","Emblem preview, Oak symbol, Slate color, Circle shape")).firstMatch
        XCTAssertTrue(editedPreview.waitForExistence(timeout:10))
        let unifiedSave=app.buttons["guild.editor.save"]
        revealCreateAction(unifiedSave);unifiedSave.tap()
        let change=app.buttons["Change Tag"];XCTAssertTrue(change.waitForExistence(timeout:10));change.tap()
        XCTAssertTrue(app.staticTexts["Fixture identity interrupted"].waitForExistence(timeout:10))
        XCTAssertTrue(rename.exists);XCTAssertEqual(rename.value as? String,"RUNE")
        XCTAssertTrue(editedPreview.exists,"Interrupted identity retains exact emblem fields")
        XCTAssertFalse(unifiedSave.isEnabled)
        XCTAssertEqual(editDescription.value as? String,"Updated guild notes","Atomic retry retains the metadata draft too")
        XCTAssertFalse(app.navigationBars["Edit Guild"].buttons.matching(identifier:"BackButton").firstMatch.exists)
        let unifiedRetry=app.buttons["guild.sheet.retry"];scrollTo(unifiedRetry);unifiedRetry.tap()
        XCTAssertTrue(members.waitForExistence(timeout:10))
        XCTAssertFalse(rename.exists,"Atomic success dismisses the single editor")
        XCTAssertTrue(app.staticTexts["Updated guild notes"].exists,"Metadata and identity were committed together")
        let beforeToast=members.frame
        manage.tap()
        let setPrimary=app.buttons["guild.primary.set"]
        XCTAssertTrue(setPrimary.waitForExistence(timeout:10));guildShot("Choose primary in Guild More menu");setPrimary.tap()
        let success=guildHUD("Primary guild selected.")
        XCTAssertTrue(success.waitForExistence(timeout:10))
        XCTAssertEqual(members.frame.minY,beforeToast.minY,accuracy:2,"Confirmation HUD must not reflow Guild content")
        XCTAssertTrue(members.isHittable,"Confirmation must not intercept navigation")
        guildShot("Confirmed primary selection HUD")
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:success)],timeout:5) == .completed)
        guildBack();XCTAssertTrue(row.waitForExistence(timeout:10))
        XCTAssertFalse(success.exists,"Success must not persist as a list row")
        expectation(for:NSPredicate(format:"value CONTAINS %@", "Primary"),evaluatedWith:row);waitForExpectations(timeout:10)
        guildShot("Primary marker in Guild list");guildBack()
        let visible=app.switches["account.guild-badge.visibility"]
        XCTAssertTrue(visible.waitForExistence(timeout:10));scrollTo(visible)
        XCTAssertTrue(visible.isEnabled)
        XCTAssertEqual(visible.value as? String,"0")
        guildShot("Profile badge visibility off")
        let actualSwitch=visible.switches.firstMatch
        XCTAssertTrue(actualSwitch.waitForExistence(timeout:10)&&actualSwitch.isHittable);actualSwitch.tap()
        expectation(for:NSPredicate(format:"value == %@","1"),evaluatedWith:visible);waitForExpectations(timeout:10)
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"enabled == true"),object:visible)],timeout:10) == .completed)
        guildShot("Profile badge visibility on")
        let ownBadge=app.descendants(matching:.any).matching(NSPredicate(format:"label CONTAINS %@","Guild tag RUNE, Oak symbol, Slate color, Circle shape")).firstMatch
        for _ in 0..<3 { if ownBadge.isHittable { break }; app.swipeDown() }
        XCTAssertTrue(ownBadge.waitForExistence(timeout:10));guildShot("Own profile badge")
        scrollTo(guilds);guilds.tap()
        XCTAssertTrue(members.waitForExistence(timeout:10),"Account opens the selected primary")
        openMyGuilds()
        let add=app.buttons["guild.add"];XCTAssertTrue(add.waitForExistence(timeout:10));add.tap()
        let joinMenu=app.buttons["guild.menu.join"];XCTAssertTrue(joinMenu.waitForExistence(timeout:10));joinMenu.tap();openGuildInvitationCode()
        let code=app.textFields["guild.join.code"];XCTAssertTrue(code.waitForExistence(timeout:10));code.tap();code.typeText("55555555-5555-4555-8555-555555555555")
        app.buttons["guild.join.preview"].tap()
        let join=app.buttons["guild.join.confirm"];XCTAssertTrue(join.waitForExistence(timeout:10));join.tap()
        XCTAssertTrue(app.buttons["guild.sheet.retry"].waitForExistence(timeout:10));app.buttons["guild.sheet.retry"].tap()
        let travel=app.buttons["guild.row.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(travel.waitForExistence(timeout:10));travel.tap()
        XCTAssertTrue(manage.waitForExistence(timeout:10))
        manage.tap()
        XCTAssertTrue(setPrimary.waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["guild.detail.edit"].exists,"Ordinary members cannot edit guild identity")
        setPrimary.tap()
        XCTAssertTrue(guildHUD("Primary guild selected.").waitForExistence(timeout:10));openMyGuilds()
        expectation(for:NSPredicate(format:"value CONTAINS %@","Primary"),evaluatedWith:travel);waitForExpectations(timeout:10)
        XCTAssertFalse((row.value as? String ?? "").contains("Primary"))
        guildShot("Switched primary within multiple memberships");closeMyGuilds();guildBack()
        XCTAssertTrue(visible.waitForExistence(timeout:10));scrollTo(visible)
        XCTAssertTrue(visible.isEnabled)
        XCTAssertEqual(visible.value as? String,"0","Switching primary must reset visibility")
        let travelBadge=app.descendants(matching:.any).matching(NSPredicate(format:"label CONTAINS %@","Guild tag TRVL, Moon symbol, Indigo color, Shield shape")).firstMatch
        XCTAssertFalse(travelBadge.exists,"Private selected badge must not appear in the Account hero")
        guildShot("Changed badge remains private")
        scrollTo(guilds);guilds.tap();XCTAssertTrue(guildSegment("Members").waitForExistence(timeout:10))
        openMyGuilds();XCTAssertTrue(travel.waitForExistence(timeout:10))
        scrollTo(travel);travel.press(forDuration:0.8)
        let clear=app.buttons["guild.primary.context.clear"]
        XCTAssertTrue(clear.waitForExistence(timeout:10));guildShot("Primary action in Guild row context menu");clear.tap()
        // Durable confirmation remains mandatory even if a slow AX snapshot
        // misses the three-second toast. A separate short scenario below
        // asserts the same context-menu removal's actual transient HUD.
        expectation(for:NSPredicate(format:"NOT (value CONTAINS %@)","Primary"),evaluatedWith:travel);waitForExpectations(timeout:10)
        closeMyGuilds();guildBack();XCTAssertTrue(visible.waitForExistence(timeout:10));scrollTo(visible)
        XCTAssertEqual(visible.value as? String,"0")
        XCTAssertFalse(visible.isEnabled)
        let noPrimary=app.staticTexts["account.guild-badge.no-primary"]
        scrollTo(noPrimary, requiresFullVisibility:false); XCTAssertTrue(noPrimary.exists)
    }
    func testAccountOpensPrimaryGuildAndBackKeepsFullList() {
        launch("guild-pending")
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let refresh=app.buttons["guild.refresh"]
        XCTAssertTrue(refresh.waitForExistence(timeout:10));refresh.tap()
        let accept=app.buttons["guild.invite.accept.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(accept.waitForExistence(timeout:10));accept.tap()
        let travel=app.buttons["guild.row.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(travel.waitForExistence(timeout:10))
        travel.press(forDuration:0.8)
        let set=app.buttons["guild.primary.context.set"]
        XCTAssertTrue(set.waitForExistence(timeout:10));set.tap()
        expectation(for:NSPredicate(format:"value CONTAINS %@", "Primary"),evaluatedWith:travel);waitForExpectations(timeout:10)
        guildBack()
        let badge=app.switches["account.guild-badge.visibility"]
        XCTAssertTrue(badge.waitForExistence(timeout:10));XCTAssertEqual(badge.value as? String,"0")
        scrollTo(guilds);guilds.tap()
        let members=guildSegment("Members")
        XCTAssertTrue(members.waitForExistence(timeout:10),"Account should directly reach the selected guild")
        XCTAssertTrue(app.staticTexts["Travel Guild"].exists)
        openMyGuilds()
        XCTAssertTrue(travel.waitForExistence(timeout:10)&&travel.isHittable)
        let add=app.buttons["guild.add"]
        XCTAssertTrue(add.exists&&add.isHittable)
        guildShot("My Guilds sheet from primary detail")
        closeMyGuilds()
        guildBack()
        XCTAssertTrue(guilds.waitForExistence(timeout:10),"Back from direct guild returns to Account")
        XCTAssertFalse(travel.exists || members.exists,"No hidden Guilds list may appear on Back")
        scrollTo(guilds);guilds.tap()
        XCTAssertTrue(members.waitForExistence(timeout:10))
        guildBack()
        XCTAssertTrue(guilds.waitForExistence(timeout:10))
    }

    func testAccountPrimaryFromLaterPageAndUnavailableFallback() {
        for (scenario,large) in [("guild-primary-route-paginated",false),("guild-primary-route-revoked",false),("guild-primary-route-revoked-warm",true)] {
            launch(scenario,largeText:large,holdPrimaryRoute:true)
            openAccount()
            let guilds=app.buttons["account.guilds"]
            let members=guildSegment("Members")
            let first=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
            // Hold the synthetic transport until the actual pending native
            // screen has been inspected. The regular UI never depends on this
            // diagnostic footer; without an explicit release the test fails.
            func releaseDetail() {
                let release=app.buttons["ui.release-primary-detail"]
                XCTAssertTrue(release.waitForExistence(timeout:10)&&release.isHittable)
                release.tap()
            }
            func enterWhilePending(_ depth:String) {
                scrollTo(guilds)
                XCTAssertTrue(guilds.isEnabled,"Account row remains actionable")
                XCTAssertFalse((guilds.value as? String ?? "").contains("Loading"))
                guilds.tap()
                XCTAssertTrue(app.scrollViews["guild.entry.viewport"].waitForExistence(timeout:2),"Native push must start before the delayed detail response")
                XCTAssertTrue(app.buttons["BackButton"].firstMatch.isHittable,"Native Back exists during a pending read")
                XCTAssertFalse(guilds.isHittable,"No Account row spinner or preflight stall")
                XCTAssertFalse(first.exists,"Do not present the intermediate list")
                XCTAssertFalse(members.exists)
                XCTAssertFalse(app.navigationBars["Guilds"].exists,"Do not install a transient title before the direct hub")
                XCTAssertFalse(guildHeader("Selected Guild").exists,"No stale private detail while reauthorizing")
                // Record one coherent AX snapshot before releasing the fixture
                // as evidence that the actual native pending screen was observed.
                let tree=XCTAttachment(string:app.debugDescription)
                tree.name="Pending native Guild destination AX tree";tree.lifetime = .keepAlways;add(tree)
                waitValue("ui.account-path-depths",depth,timeout:2)
            }
            if scenario=="guild-primary-route-paginated" {
                scrollTo(guilds);guildShot("Account Guilds native navigation row")
            }
            enterWhilePending("0,1,2")
            guildShot(scenario=="guild-primary-route-paginated" ? "Guild destination resolves after native push" : large ? "Guild destination resolving warm AX5" : "Guild destination before unavailable fallback")
            if scenario=="guild-primary-route-paginated" {
                // Leave an unresolved native destination, wait for the old
                // response, and prove that it cannot push a route afterwards.
                guildBack()
                XCTAssertTrue(guilds.waitForExistence(timeout:10))
                waitValue("ui.account-path-depths","0,1,2,1",timeout:10)
                releaseDetail() // deliver any abandoned response only after Back
                XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == true"),object:members)],timeout:5),.timedOut)
                enterWhilePending("0,1,2,1,2")
            }
            releaseDetail()
            if scenario != "guild-primary-route-revoked" {
                XCTAssertTrue(guildHeader("Selected Guild").waitForExistence(timeout:10),"Primary may be in a later list page")
                XCTAssertTrue(app.buttons["guild.detail.manage"].waitForExistence(timeout:10))
                XCTAssertFalse(first.exists)
                if !large {guildShot("Primary Guild after one native stack update")}
                else {
                    // Trigger real settled activity before the warm fixture
                    // revokes access; its empty state may be below AX5 header.
                    let settledFeed=app.staticTexts["No Guild Activity Yet"]
                    scrollTo(settledFeed,requiresFullVisibility:false)
                    XCTAssertTrue(settledFeed.exists && settledFeed.isHittable)
                }
                // The actual native gesture must go directly back to Account.
                let start=app.coordinate(withNormalizedOffset:CGVector(dx:0.01,dy:0.5))
                let finish=app.coordinate(withNormalizedOffset:CGVector(dx:0.80,dy:0.5))
                start.press(forDuration:0.01,thenDragTo:finish)
                XCTAssertTrue(guilds.waitForExistence(timeout:10),"Native swipe back must reach Account")
                XCTAssertFalse(first.exists || members.exists)
                let priorDepth=large ? "0,1,2,1" : "0,1,2,1,2,1"
                waitValue("ui.account-path-depths",priorDepth,timeout:10)
                // Warm reentry resolves the same owner freshly; AX5 scenario
                // revokes membership after the first rendered hub.
                enterWhilePending(priorDepth+",2")
                if large {guildShot("Guild warm revocation waits inside destination AX5")}
                releaseDetail()
                if !large {
                    XCTAssertTrue(guildHeader("Selected Guild").waitForExistence(timeout:10))
                    XCTAssertTrue(app.buttons["guild.detail.manage"].waitForExistence(timeout:10))
                    guildBack();XCTAssertTrue(guilds.waitForExistence(timeout:10))
                    continue
                }
            }
            XCTAssertTrue(app.staticTexts["That guild is no longer available."].waitForExistence(timeout:10))
            XCTAssertTrue(first.waitForExistence(timeout:10));scrollTo(first,requiresFullVisibility:false)
            XCTAssertTrue(first.isHittable)
            XCTAssertFalse(members.exists,"Revoked primary must not reopen")
            XCTAssertFalse(guildHeader("Selected Guild").exists)
            guildBack();XCTAssertTrue(guilds.waitForExistence(timeout:10))
        }
    }

    func testAccountPrimaryKnownIdentityStableDuringNativeEntryAndWarmSections() {
        launch("guild-primary-route-known",holdPrimaryRoute:true)
        openAccount()
        let guilds=app.buttons["account.guilds"]
        let badge=app.switches["account.guild-badge.visibility"]
        scrollTo(badge,requiresFullVisibility:false)
        XCTAssertTrue(badge.waitForExistence(timeout:10),"Account has its same-owner verified primary list")
        let name=guildHeader("Selected Guild")
        let picker=guildPicker
        let actualMore=app.buttons["guild.detail.manage"]
        let actualPost=app.buttons["guild.feed.new-post"]
        let privateMember=app.buttons["guild.member.22222222-2222-4222-8222-222222222222"]
        let inviteToolbar=app.buttons["guild.members.add.toolbar"]
        let inviteRow=app.buttons["guild.members.add"]
        let empty=app.staticTexts["No Guild Activity Yet"]
        let emptyEvents=app.staticTexts["No Upcoming Guild Events"]
        let createEvent=app.buttons["guild.event.create"]
        for visit in 0..<3 {
            scrollTo(guilds);guilds.tap()
            // Detail response is held independently by the fixture, so this
            // proves the native entry was presented before actual authorization.
            XCTAssertTrue(name.waitForExistence(timeout:2),"Native primary identity appears on the first destination, before the detail response")
            XCTAssertTrue(picker.exists && guildSegment("Feed").isSelected)
            XCTAssertFalse(guildSegment("Members").isEnabled)
            XCTAssertFalse(app.navigationBars["Guilds"].exists)
            XCTAssertTrue(app.buttons["BackButton"].firstMatch.isHittable)
            XCTAssertFalse(guilds.isHittable)
            XCTAssertTrue(app.buttons["guild.entry.more"].exists)
            XCTAssertFalse(app.buttons["guild.entry.more"].isEnabled)
            XCTAssertTrue(app.buttons["guild.entry.new-post"].exists)
            XCTAssertFalse(app.buttons["guild.entry.new-post"].isEnabled)
            XCTAssertTrue(app.descendants(matching:.any)["guild.entry.loading"].firstMatch.exists)
            XCTAssertFalse(actualMore.exists || actualPost.exists || inviteToolbar.exists || privateMember.exists || empty.exists,
                           "A list identity is not a fresh role, member or activity authorization")
            let beforeName=name.frame,beforePicker=picker.frame
            if visit<2 {guildShot(visit==0 ? "Guild known primary resolving cold" : "Guild known primary resolving warm")}
            waitValue("ui.account-path-depths",visit==0 ? "0,1,2" : visit==1 ? "0,1,2,1,2" : "0,1,2,1,2,1,2",timeout:2)
            let release=app.buttons["ui.release-primary-detail"]
            XCTAssertTrue(release.waitForExistence(timeout:10) && release.isHittable);release.tap()
            if visit==2 {
                XCTAssertTrue(app.staticTexts["That guild is no longer available."].waitForExistence(timeout:10))
                XCTAssertFalse(name.exists || actualMore.exists || inviteToolbar.exists || privateMember.exists)
                break
            }
            XCTAssertTrue(actualMore.waitForExistence(timeout:10))
            XCTAssertTrue(empty.waitForExistence(timeout:10))
            XCTAssertTrue(name.exists && picker.exists)
            XCTAssertFalse(app.navigationBars["Guilds"].exists)
            XCTAssertEqual(name.frame.minY,beforeName.minY,accuracy:2,"No identity header jump when the actual Guild detail resolves")
            XCTAssertEqual(picker.frame.minY,beforePicker.minY,accuracy:2,"No selector jump when the actual Guild detail resolves")
            XCTAssertEqual(name.frame.height,beforeName.height,accuracy:2)
            XCTAssertEqual(picker.frame.height,beforePicker.height,accuracy:2)
            guildShot(visit==0 ? "Guild known primary settled cold" : "Guild known primary settled warm")

            if visit==0 {
                // A deliberate section switch remains in the same native
                // destination, reuses the settled Feed, and exposes one
                // invitation sheet from either authorized control.
                selectGuildSegment("Members")
                scrollTo(privateMember,requiresFullVisibility:false)
                XCTAssertTrue(privateMember.exists && privateMember.isHittable)
                XCTAssertTrue(inviteToolbar.exists && inviteToolbar.isEnabled)
                XCTAssertTrue(inviteRow.exists)
                XCTAssertFalse(actualPost.exists)
                waitValue("ui.guild-portrait-reads","1",timeout:10)
                waitForFixtureGuildPortrait(privateMember)
                guildShot("Guild Members initial portrait")
                inviteToolbar.tap()
                XCTAssertTrue(app.buttons["guild.manage.invite-friends"].waitForExistence(timeout:10))
                XCTAssertEqual(app.buttons.matching(identifier:"guild.members.add.close").count,1)
                app.buttons["guild.members.add.close"].tap()
                selectGuildSegment("Events")
                XCTAssertTrue(emptyEvents.waitForExistence(timeout:10))
                XCTAssertTrue(createEvent.exists)
                let restingName=name.frame,restingPicker=picker.frame
                func assertRestingChrome() {
                    XCTAssertTrue(name.exists && picker.exists)
                    XCTAssertEqual(guildPickers.count,1)
                    XCTAssertEqual(name.frame.minY,restingName.minY,accuracy:2)
                    XCTAssertEqual(picker.frame.minY,restingPicker.minY,accuracy:2)
                    XCTAssertEqual(picker.frame.width,restingPicker.width,accuracy:2)
                    XCTAssertEqual(picker.frame.height,restingPicker.height,accuracy:2)
                    let slot=app.collectionViews["guild.hub.list"].cells.element(boundBy:1)
                    XCTAssertTrue(slot.exists)
                    XCTAssertEqual(picker.frame.midY,slot.frame.midY,accuracy:4)
                    XCTAssertEqual(picker.frame.midX,slot.frame.midX,accuracy:4)
                    XCTAssertFalse(app.navigationBars["Selected Guild"].exists)
                }
                for _ in 0..<2 {
                    // The fixture holds each warm authorization read for
                    // eight seconds. Keep its prior empty state and don't
                    // lock another native segment behind that harmless read.
                    let feed=guildSegment("Feed")
                    XCTAssertTrue(feed.isEnabled && feed.isHittable);feed.tap()
                    XCTAssertTrue(empty.waitForExistence(timeout:2))
                    XCTAssertFalse(guildHubPlaceholder("guild.feed.loading.viewport").exists)
                    XCTAssertFalse(inviteToolbar.exists || createEvent.exists)
                    assertRestingChrome()
                    XCTAssertTrue(guildSegment("Events").isEnabled,
                                  "A warm read is not a mutation and cannot block the picker")
                    guildSegment("Events").tap()
                    XCTAssertTrue(emptyEvents.waitForExistence(timeout:2))
                    XCTAssertFalse(guildHubPlaceholder("guild.events.loading.viewport").exists)
                    XCTAssertFalse(actualPost.exists || inviteToolbar.exists)
                    assertRestingChrome()
                    XCTAssertTrue(guildSegment("Members").isEnabled)
                    guildSegment("Members").tap()
                    XCTAssertTrue(privateMember.waitForExistence(timeout:2) && privateMember.isHittable)
                    XCTAssertTrue(inviteToolbar.exists && inviteToolbar.isEnabled)
                    XCTAssertFalse(actualPost.exists || createEvent.exists)
                    assertRestingChrome()
                    // A stable exact read count is independent of hosted AX
                    // resolution time: query one coherent snapshot per sample.
                    let deadline=Date().addingTimeInterval(30)
                    var reads:String?
                    repeat {
                        if let snapshot=try? app.staticTexts["ui.guild-portrait-reads"].snapshot() {
                            reads=snapshot.value as? String
                            if reads=="1" {break}
                        }
                    } while Date()<deadline
                    XCTAssertEqual(reads,"1","Warm selection cannot issue another portrait read")
                    XCTAssertGreaterThan(fixtureGuildPortraitPixels(privateMember),300,"A warm member row must immediately draw its retained actual portrait, without an initials flash")
                }
                guildShot("Guild Members retained portrait after rapid switching")
                waitValue("ui.account-path-depths","0,1,2",timeout:2)
                guildShot("Guild Members repeated selection and toolbar add")
            }
            guildBack()
            XCTAssertTrue(guilds.waitForExistence(timeout:10),"Native Back returns directly to Account")
        }
        guildBack();XCTAssertTrue(guilds.waitForExistence(timeout:10))
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
    }

    func testGuildActivityDefinitiveDenialRequiresFreshMembershipAcrossSections() {
        launch("guild-primary-route-cross-section-denied")
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let post=app.staticTexts["Fixture authorized guild post"]
        let member=app.buttons["guild.member.22222222-2222-4222-8222-222222222222"]
        let membersAction=app.buttons["guild.members.add.toolbar"]
        let more=app.buttons["guild.detail.manage"]
        let error=guildHubPlaceholder("guild.events.error.viewport")
        XCTAssertTrue(post.waitForExistence(timeout:15))
        selectGuildSegment("Members")
        XCTAssertTrue(member.waitForExistence(timeout:10))
        waitValue("ui.guild-portrait-reads","1")
        waitForFixtureGuildPortrait(member)
        XCTAssertTrue(membersAction.isEnabled)
        selectGuildSegment("Events")
        XCTAssertTrue(error.waitForExistence(timeout:10))
        XCTAssertTrue(app.staticTexts["Guild Unavailable"].exists)
        XCTAssertFalse(app.buttons["guild.event.create"].isEnabled)
        XCTAssertFalse(more.isEnabled)
        XCTAssertFalse(member.exists || post.exists || membersAction.exists)
        guildShot("Guild activity denial clears prior authorized rows")

        // A user-requested change of segment requires a real detail request,
        // not the previous membership or the old member portrait. The fixture
        // first fails that request transiently while retaining the denial.
        selectGuildSegment("Members")
        XCTAssertTrue(guildSegment("Events").isSelected)
        XCTAssertFalse(member.exists || post.exists || membersAction.exists)
        let membershipError=app.staticTexts["Guild membership couldn’t be confirmed. Try again."]
        XCTAssertTrue(membershipError.waitForExistence(timeout:10))
        XCTAssertTrue(error.exists)
        XCTAssertFalse(more.isEnabled)
        guildShot("Guild activity denial remains after failed membership read")

        // Only the next successful exact-owner membership response unlocks
        // the selected member section, and its portrait is freshly acquired.
        selectGuildSegment("Members")
        XCTAssertFalse(member.exists || membersAction.exists)
        XCTAssertTrue(member.waitForExistence(timeout:10))
        XCTAssertTrue(membersAction.exists && membersAction.isEnabled)
        waitValue("ui.guild-portrait-reads","2")
        waitForFixtureGuildPortrait(member)
        XCTAssertTrue(more.isEnabled)
        guildShot("Guild membership freshly authorized after activity denial")

        // Another definitive activity denial followed by a definitive detail
        // denial must not restore any previous Feed, Members or action data.
        selectGuildSegment("Events")
        XCTAssertTrue(error.waitForExistence(timeout:10))
        selectGuildSegment("Feed")
        XCTAssertFalse(post.exists || member.exists || membersAction.exists)
        XCTAssertTrue(app.staticTexts["That guild is no longer available."].waitForExistence(timeout:10))
        XCTAssertFalse(post.exists || member.exists || membersAction.exists || app.buttons["guild.feed.new-post"].exists)
        guildShot("Guild membership revoked after cross-section denial")
        XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
    }

    func testAccountMyGuildsSwitchesWithoutChangingPrimary() {
        for large in [false,true] {
            launch("guild-primary-route-paginated",largeText:large,holdFirstGuildSwitch:true)
            openAccount()
            let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
            let members=guildSegment("Members")
            XCTAssertTrue(app.buttons["guild.detail.manage"].waitForExistence(timeout:10))
            XCTAssertTrue(guildHeader("Selected Guild").exists)
            // The detail accessibility tree confirms Members is initially
            // outside the viewport at AX5. Test the actual scroll reachability.
            scrollTo(members,requiresFullVisibility:false)
            XCTAssertTrue(members.exists && members.isHittable)
            for _ in 0..<3 where !guildHeader("Selected Guild").isHittable { app.swipeDown() }
            XCTAssertTrue(guildHeader("Selected Guild").exists)
            openMyGuilds()
            let first=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
            XCTAssertTrue(first.waitForExistence(timeout:10));scrollTo(first)
            guildShot(large ? "My Guilds selector AX5":"My Guilds selector standard")
            // Closing during a delayed detail read must not replace the
            // active guild or create a stale navigation push.
            first.tap()
            XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"enabled == false"),object:first)],timeout:3) == .completed)
            closeMyGuilds()
            // The controlled response is still held: AX lookups cannot consume
            // a short timer and accidentally turn this into a successful switch.
            let release=app.buttons["ui.release-first-guild-switch"]
            XCTAssertTrue(release.waitForExistence(timeout:10))
            XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@", "held"),object:release)],timeout:5) == .completed)
            XCTAssertTrue(guildHeader("Selected Guild").exists)
            release.tap()
            XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@", "released"),object:release)],timeout:5) == .completed)
            let changed=guildHeader("First page Guild")
            XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == true"),object:changed)],timeout:4),.timedOut)
            XCTAssertTrue(guildHeader("Selected Guild").exists)
            waitValue("ui.account-path-depths","0,1,2",timeout:10)
            openMyGuilds();XCTAssertTrue(first.waitForExistence(timeout:10));scrollTo(first);first.tap()
            // The target label also exists inside the picker while the delayed
            // response runs. First prove the actual modal is dismissed.
            let picker=app.navigationBars["My Guilds"]
            XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:picker)],timeout:12) == .completed)
            XCTAssertTrue(changed.waitForExistence(timeout:10)&&changed.isHittable)
            XCTAssertTrue(app.buttons["guild.detail.manage"].waitForExistence(timeout:10))
            waitValue("ui.account-path-depths","0,1,2",timeout:10)
            guildShot(large ? "Switched guild without changing primary AX5":"Switched guild without changing primary")
            openMyGuilds()
            XCTAssertTrue(first.waitForExistence(timeout:10));scrollTo(first)
            XCTAssertFalse(first.label.contains("Member") || first.label.contains("Primary"),"Roles and primary are not row subtitles")
            XCTAssertTrue((first.value as? String ?? "").contains("Currently viewing"))
            XCTAssertFalse((first.value as? String ?? "").contains("Primary"))
            let more=app.buttons["Load More Guilds"]
            XCTAssertTrue(more.waitForExistence(timeout:10));scrollTo(more);more.tap()
            let primaryRow=app.buttons["guild.row.44444444-4444-4444-8444-444444444444"]
            XCTAssertTrue(primaryRow.waitForExistence(timeout:10));scrollTo(primaryRow)
            XCTAssertTrue((primaryRow.value as? String ?? "").contains("Primary guild"))
            XCTAssertFalse((primaryRow.value as? String ?? "").contains("Currently viewing"))
            XCTAssertFalse(primaryRow.label.contains("Member") || primaryRow.label.contains("Primary"))
            guildShot(large ? "Primary crown remains original AX5":"Primary crown remains original")
            closeMyGuilds()
            // Background/resume revalidates the viewed non-primary guild,
            // without replacing it with the primary or displaying old data.
            backgroundRenfoAndResume()
            XCTAssertTrue(changed.waitForExistence(timeout:12))
            XCTAssertTrue(app.buttons["guild.detail.manage"].waitForExistence(timeout:10))
            guildBack();XCTAssertTrue(guilds.waitForExistence(timeout:10))
            scrollTo(guilds);guilds.tap()
            XCTAssertTrue(guildHeader("Selected Guild").waitForExistence(timeout:10),"New Account entry still selects unchanged primary")
            XCTAssertTrue(app.buttons["guild.detail.manage"].waitForExistence(timeout:10))
            guildBack();XCTAssertTrue(guilds.waitForExistence(timeout:10))
            app.terminate()
        }
    }

    func testGuildContextMenuClearPrimaryHUD() {
        launch("guild-pending")
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let refresh=app.buttons["guild.refresh"]
        XCTAssertTrue(refresh.waitForExistence(timeout:10));refresh.tap()
        let accept=app.buttons["guild.invite.accept.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(accept.waitForExistence(timeout:10));accept.tap()
        let travel=app.buttons["guild.row.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(travel.waitForExistence(timeout:10));scrollTo(travel);travel.press(forDuration:0.8)
        let set=app.buttons["guild.primary.context.set"]
        XCTAssertTrue(set.waitForExistence(timeout:10));set.tap()
        expectation(for:NSPredicate(format:"value CONTAINS %@","Primary"),evaluatedWith:travel);waitForExpectations(timeout:10)
        guildBack()
        let visibility=app.switches["account.guild-badge.visibility"]
        XCTAssertTrue(visibility.waitForExistence(timeout:10));scrollTo(visibility)
        XCTAssertTrue(visibility.isEnabled);XCTAssertEqual(visibility.value as? String,"0")
        let toggle=visibility.switches.firstMatch
        XCTAssertTrue(toggle.waitForExistence(timeout:10)&&toggle.isHittable);toggle.tap()
        expectation(for:NSPredicate(format:"value == %@","1"),evaluatedWith:visibility);waitForExpectations(timeout:10)
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"enabled == true"),object:visibility)],timeout:10) == .completed)
        scrollTo(guilds);guilds.tap();XCTAssertTrue(guildSegment("Members").waitForExistence(timeout:10))
        openMyGuilds();XCTAssertTrue(travel.waitForExistence(timeout:10))
        scrollTo(travel);travel.press(forDuration:0.8)
        let clear=app.buttons["guild.primary.context.clear"]
        XCTAssertTrue(clear.waitForExistence(timeout:10));clear.tap()
        let removed=guildHUD("Primary guild removed.")
        XCTAssertTrue(removed.waitForExistence(timeout:10),"Context-menu removal must show actual confirmed HUD")
        XCTAssertTrue(app.frame.contains(removed.frame))
        guildShot("Confirmed primary removal HUD")
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:removed)],timeout:6) == .completed)
        expectation(for:NSPredicate(format:"NOT (value CONTAINS %@)","Primary"),evaluatedWith:travel);waitForExpectations(timeout:10)
        guildShot("After primary removal HUD disappears")
        closeMyGuilds();guildBack();XCTAssertTrue(visibility.waitForExistence(timeout:10));scrollTo(visibility)
        XCTAssertEqual(visibility.value as? String,"0")
        XCTAssertFalse(visibility.isEnabled,"Removing primary must revoke badge visibility")
        let noPrimary=app.staticTexts["account.guild-badge.no-primary"]
        scrollTo(noPrimary, requiresFullVisibility:false); XCTAssertTrue(noPrimary.exists)
    }
    func testGuildIdentityHUDAtAccessibilitySize() {
        launch("guild-pending",largeText:true)
        openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let refresh=app.buttons["guild.refresh"]
        XCTAssertTrue(refresh.waitForExistence(timeout:10));scrollTo(refresh);refresh.tap()
        let accept=app.buttons["guild.invite.accept.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(accept.waitForExistence(timeout:10));scrollTo(accept);accept.tap()
        let travel=app.buttons["guild.row.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(travel.waitForExistence(timeout:10));scrollTo(travel);travel.tap()
        let manage=app.buttons["guild.detail.manage"];XCTAssertTrue(manage.waitForExistence(timeout:10));manage.tap()
        let setPrimary=app.buttons["guild.primary.set"]
        XCTAssertTrue(setPrimary.waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["guild.detail.edit"].exists)
        setPrimary.tap()
        let hud=guildHUD("Primary guild selected.")
        XCTAssertTrue(hud.waitForExistence(timeout:10))
        XCTAssertTrue(app.frame.contains(hud.frame),"Accessibility-sized HUD should fit entirely within screen")
        guildShot("Confirmed primary selection HUD at accessibility size")
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:hud)],timeout:6) == .completed)
        guildBack()
        expectation(for:NSPredicate(format:"value CONTAINS %@","Primary"),evaluatedWith:travel);waitForExpectations(timeout:10)
    }
    private func openDirectory(_ scenario:String,largeText:Bool=false) {
        launch(scenario,largeText:largeText);openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let join=app.buttons["guild.empty.join"];XCTAssertTrue(join.waitForExistence(timeout:10));join.tap()
        XCTAssertTrue(app.buttons["guild.directory.invite-code"].waitForExistence(timeout:10))
        XCTAssertFalse(app.textFields["guild.join.code"].exists)
    }
    private func directoryCard(_ id:String)->XCUIElement { app.buttons["guild.directory.card.\(id)"] }
    private func closeDirectorySheet() {
        // The stock iOS search mode replaces the navigation toolbar with
        // its own Close X. First dismiss that mode, then the actual sheet.
        XCTAssertTrue(app.searchFields.firstMatch.exists)
        let close=app.buttons.matching(NSPredicate(format:"identifier == %@ OR label ==[c] %@","guild.directory.close","Close"))
        XCTAssertTrue(close.firstMatch.waitForExistence(timeout:10))
        let visible=close.allElementsBoundByIndex.filter{$0.isEnabled && $0.isHittable}
        XCTAssertEqual(visible.count,1,"Exactly one visible native Close action in the current search context")
        guard let button=visible.first else { return };button.tap()
        let toolbar=app.buttons["guild.directory.close"]
        expectation(for:NSPredicate { _,_ in !self.app.searchFields.firstMatch.exists || (toolbar.exists && toolbar.isHittable) },evaluatedWith:nil)
        waitForExpectations(timeout:10)
        if app.searchFields.firstMatch.exists {
            XCTAssertTrue(toolbar.isEnabled && toolbar.isHittable);toolbar.tap()
        }
        expectation(for:NSPredicate { _,_ in !self.app.searchFields.firstMatch.exists },evaluatedWith:nil)
        waitForExpectations(timeout:10)
    }
    func testGuildDirectoryBrowseSearchRequestAndWithdraw() {
        openDirectory("guild-directory-browser")
        let retryRead=app.buttons["guild.directory.read-retry"]
        XCTAssertTrue(retryRead.waitForExistence(timeout:10));XCTAssertTrue(app.buttons["guild.directory.invite-code"].isEnabled)
        XCTAssertTrue(app.staticTexts["guild.directory.read-error"].exists,"Offline directory leaves invitation code available")
        guildShot("Guild directory offline recovery");scrollTo(retryRead,requiresFullVisibility:false);retryRead.tap()
        let rune=directoryCard("11111111-1111-4111-8111-111111111111")
        let travel=directoryCard("22222222-2222-4222-8222-222222222222")
        XCTAssertTrue(rune.waitForExistence(timeout:10));XCTAssertTrue(rune.label.contains("RUNE") && rune.label.contains("12 members"))
        let more=app.buttons["guild.directory.more"];XCTAssertTrue(more.waitForExistence(timeout:10));scrollTo(more);more.tap()
        XCTAssertTrue(travel.waitForExistence(timeout:10));XCTAssertTrue(rune.exists,"Cursor appends without replacing earlier card")
        guildShot("Guild directory paginated browse")
        let search=app.searchFields.firstMatch;XCTAssertTrue(search.waitForExistence(timeout:10));search.tap();search.typeText("Rune")
        XCTAssertEqual(search.value as? String,"Rune")
        expectation(for:NSPredicate(format:"exists == false"),evaluatedWith:travel);waitForExpectations(timeout:10)
        XCTAssertTrue(rune.waitForExistence(timeout:10));scrollTo(rune,requiresFullVisibility:false);rune.tap()
        let request=app.buttons["guild.directory.request"]
        XCTAssertTrue(request.waitForExistence(timeout:10));XCTAssertTrue(app.staticTexts["Friendly traveling faire guild"].exists)
        scrollTo(request,requiresFullVisibility:false)
        XCTAssertTrue(request.isEnabled && request.isHittable)
        XCTAssertEqual(request.frame.midX,app.frame.midX,accuracy:3,"The standalone request action is centered under guild identity")
        guildShot("Discoverable guild detail")
        XCTAssertGreaterThanOrEqual(request.frame.height,44,"The native capsule retains a genuine touch region")
        XCTAssertLessThanOrEqual(request.frame.height,50,"Standard text does not inflate the action")
        XCTAssertFalse(guildSegment("Feed").exists || guildSegment("Events").exists || guildSegment("Members").exists)
        XCTAssertFalse(app.descendants(matching:.any)["guild.directory.pending"].firstMatch.exists)
        scrollTo(request);request.tap()
        let retry=app.buttons["guild.directory.retry"];XCTAssertTrue(retry.waitForExistence(timeout:10));XCTAssertTrue(app.staticTexts["guild.directory.action-error"].exists)
        XCTAssertFalse(request.exists && request.isEnabled,"Unconfirmed request cannot be duplicated")
        // Leaving both the sheet and Guilds navigation must preserve the
        // Account-owned interrupted receipt, not create a fresh request ID.
        guildBack();closeDirectorySheet();guildBack()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let join=app.buttons["guild.empty.join"];XCTAssertTrue(join.waitForExistence(timeout:10));join.tap()
        XCTAssertTrue(retry.waitForExistence(timeout:10));scrollTo(retry);retry.tap()
        XCTAssertTrue(rune.waitForExistence(timeout:10));scrollTo(rune,requiresFullVisibility:false);rune.tap()
        let pending=app.descendants(matching:.any)["guild.directory.pending"].firstMatch
        XCTAssertTrue(pending.waitForExistence(timeout:10));XCTAssertFalse(request.exists)
        guildShot("Guild join request pending")
        guildBack()
        let requests=app.buttons["guild.directory.my-requests"];XCTAssertTrue(requests.waitForExistence(timeout:10));scrollTo(requests);requests.tap()
        let withdraw=app.buttons.matching(NSPredicate(format:"identifier BEGINSWITH %@","guild.directory.outgoing.withdraw.")).firstMatch
        XCTAssertTrue(withdraw.waitForExistence(timeout:10));scrollTo(withdraw);withdraw.tap()
        let prompt=app.alerts["Withdraw your join request?"];XCTAssertTrue(prompt.waitForExistence(timeout:10));tapNativeAlertAction(prompt,label:"Withdraw Request")
        XCTAssertTrue(app.descendants(matching:.any)["guild.directory.outgoing.empty"].firstMatch.waitForExistence(timeout:10))
        guildBack();XCTAssertTrue(rune.waitForExistence(timeout:10));scrollTo(rune,requiresFullVisibility:false);rune.tap()
        let menu=app.buttons["guild.directory.detail.menu"];XCTAssertTrue(menu.waitForExistence(timeout:10));menu.tap()
        app.buttons["guild.directory.hide"].tap();let hide=app.buttons["Hide Guild"];XCTAssertTrue(hide.waitForExistence(timeout:10));hide.tap()
        let hidden=app.buttons["guild.directory.hidden"];XCTAssertTrue(hidden.waitForExistence(timeout:10));scrollTo(hidden);hidden.tap()
        let unhide=app.buttons["guild.directory.unhide.11111111-1111-4111-8111-111111111111"]
        XCTAssertTrue(unhide.waitForExistence(timeout:10));scrollTo(unhide);unhide.tap()
        XCTAssertTrue(app.descendants(matching:.any)["guild.directory.hidden.empty"].firstMatch.waitForExistence(timeout:10))
        guildBack();XCTAssertTrue(rune.waitForExistence(timeout:10))
        closeDirectorySheet()
        XCTAssertTrue(app.staticTexts["No Guilds Yet"].waitForExistence(timeout:10),"Requests never become membership without approval")
    }
    func testGuildDirectoryPrivateRevocationAndReportRecovery() {
        openDirectory("guild-directory-privacy")
        let revoked=directoryCard("22222222-2222-4222-8222-222222222222")
        XCTAssertTrue(revoked.waitForExistence(timeout:10));scrollTo(revoked);revoked.tap()
        let error=app.staticTexts["guild.directory.read-error"]
        XCTAssertTrue(error.waitForExistence(timeout:10));XCTAssertTrue(error.label.contains("unavailable"))
        XCTAssertFalse(app.staticTexts["Travel Guild"].exists || app.buttons["guild.directory.request"].exists)
        guildBack()
        let rune=directoryCard("11111111-1111-4111-8111-111111111111")
        XCTAssertTrue(rune.waitForExistence(timeout:10));XCTAssertFalse(revoked.exists)
        scrollTo(rune);rune.tap()
        let menu=app.buttons["guild.directory.detail.menu"];XCTAssertTrue(menu.waitForExistence(timeout:10));menu.tap();app.buttons["guild.directory.report"].tap()
        let reason=app.buttons["guild.directory.report.reason"];XCTAssertTrue(reason.waitForExistence(timeout:10));reason.tap()
        let spam=app.buttons["Spam"];XCTAssertTrue(spam.waitForExistence(timeout:10));spam.tap()
        let submit=app.buttons["guild.directory.report.submit"];XCTAssertTrue(submit.isEnabled);submit.tap()
        let retry=app.buttons["guild.directory.report.retry"];XCTAssertTrue(retry.waitForExistence(timeout:10));XCTAssertFalse(submit.isEnabled)
        XCTAssertEqual(app.buttons.matching(identifier:"guild.directory.report.retry").count,1)
        XCTAssertFalse(app.buttons.matching(identifier:"guild.directory.retry").allElementsBoundByIndex.contains{$0.isHittable},"Underlying detail must not expose an actionable duplicate while the report sheet is presented")
        scrollTo(retry);retry.tap()
        let work=app.descendants(matching:.any)["guild.directory.report.working"].firstMatch
        let retryError=app.staticTexts["guild.directory.report.action-error"]
        let failedAgain=NSPredicate(format:"exists == true AND label CONTAINS %@","Fixture report retry interrupted again")
        XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:failedAgain,object:retryError)],timeout:10),.completed)
        XCTAssertTrue(retry.waitForExistence(timeout:10) && retry.isEnabled)
        XCTAssertTrue(submit.exists && !submit.isEnabled,"An unconfirmed retry must keep the report sheet open")
        XCTAssertFalse(work.exists)
        XCTAssertTrue(app.staticTexts["guild.directory.report.action-error"].exists)
        scrollTo(retry);retry.tap()
        expectation(for:NSPredicate(format:"exists == false"),evaluatedWith:submit);waitForExpectations(timeout:10)
        XCTAssertTrue(menu.waitForExistence(timeout:10))
        XCTAssertTrue(app.buttons["guild.directory.request"].exists,"Reporting does not join the guild")
    }
    func testGuildDirectoryAtAccessibilitySize() {
        openDirectory("guild-directory-privacy",largeText:true)
        let rune=directoryCard("11111111-1111-4111-8111-111111111111")
        // Large accessibility rows are lazy below the three utility rows.
        // Bring the actual discoverable card into view before requiring it.
        guildShot("Guild directory accessibility initial")
        scrollTo(rune,requiresFullVisibility:false)
        XCTAssertTrue(rune.waitForExistence(timeout:10) && rune.isHittable);XCTAssertGreaterThanOrEqual(rune.frame.height,44)
        XCTAssertTrue(rune.label.contains("Rune Guild") && rune.label.contains("RUNE") && rune.label.contains("12 members"))
        guildShot("Guild directory accessibility card");rune.tap()
        let request=app.buttons["guild.directory.request"]
        scrollTo(request,requiresFullVisibility:false)
        XCTAssertTrue(request.waitForExistence(timeout:10) && request.isHittable && request.isEnabled);XCTAssertGreaterThanOrEqual(request.frame.height,44)
        XCTAssertEqual(request.frame.midX,app.frame.midX,accuracy:5,"The centered action remains accessible when text grows")
        XCTAssertTrue(request.frame.minX>=app.frame.minX && request.frame.maxX<=app.frame.maxX)
        XCTAssertFalse(guildSegment("Feed").exists || guildSegment("Members").exists)
        guildShot("Guild directory accessibility request")
        guildBack();XCTAssertTrue(app.buttons["guild.directory.close"].waitForExistence(timeout:10))
    }
    func testGuildDirectoryQuerySurvivesAppSwitchWithoutStaleResults() {
        openDirectory("guild-directory-background")
        let search=app.searchFields.firstMatch;XCTAssertTrue(search.waitForExistence(timeout:10));search.tap();search.typeText("Rune")
        let original=directoryCard("11111111-1111-4111-8111-111111111111")
        let refreshed=directoryCard("22222222-2222-4222-8222-222222222222")
        XCTAssertTrue(original.waitForExistence(timeout:10));XCTAssertFalse(refreshed.exists)
        backgroundRenfoAndResume()
        XCTAssertTrue(search.waitForExistence(timeout:10));XCTAssertEqual(search.value as? String,"Rune")
        XCTAssertTrue(refreshed.waitForExistence(timeout:10));XCTAssertFalse(original.exists)
        guildShot("Guild directory restored query fresh results")
        closeDirectorySheet();guildBack()
        let signOut=app.buttons["Sign Out"];scrollTo(signOut);signOut.tap()
        XCTAssertTrue(app.buttons["account.sign-in"].waitForExistence(timeout:10));signIn()
        XCTAssertTrue(app.staticTexts["Fixture Second Account"].waitForExistence(timeout:10))
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let join=app.buttons["guild.empty.join"];XCTAssertTrue(join.waitForExistence(timeout:10));join.tap()
        XCTAssertTrue(app.descendants(matching:.any)["guild.directory.empty"].firstMatch.waitForExistence(timeout:10))
        XCTAssertFalse(original.exists || refreshed.exists,"The next authorized owner cannot see previous account's directory results")
        let newSearch=app.searchFields.firstMatch;XCTAssertTrue(newSearch.waitForExistence(timeout:10))
        XCTAssertNotEqual(newSearch.value as? String,"Rune","The next owner must start with a fresh query")
    }
    private func openDirectoryManager(_ scenario:String) {
        launch(scenario);openAccount()
        let guilds=app.buttons["account.guilds"];scrollTo(guilds);guilds.tap()
        let guild=app.buttons["guild.row.33333333-3333-4333-8333-333333333333"]
        XCTAssertTrue(guild.waitForExistence(timeout:10));guild.tap()
        let menu=app.buttons["guild.detail.manage"];XCTAssertTrue(menu.waitForExistence(timeout:10));menu.tap()
        let manage=app.buttons["guild.manage.open"];XCTAssertTrue(manage.waitForExistence(timeout:10));manage.tap()
        XCTAssertTrue(app.buttons["guild.directory.manager.requests"].waitForExistence(timeout:10))
    }
    func testGuildDirectoryOwnerOptInAndManagerDecisions() {
        openDirectoryManager("guild-directory-owner")
        let toggle=app.switches["guild.directory.visibility"]
        XCTAssertTrue(toggle.waitForExistence(timeout:10));scrollTo(toggle)
        XCTAssertEqual(toggle.value as? String,"0","Existing guilds remain private by default")
        XCTAssertTrue(toggle.isEnabled && toggle.isHittable)
        guildShot("Guild discovery private default")
        toggle.coordinate(withNormalizedOffset:CGVector(dx:0.87,dy:0.5)).tap()
        let retry=app.buttons["guild.directory.retry"];XCTAssertTrue(retry.waitForExistence(timeout:10));XCTAssertTrue(toggle.waitForExistence(timeout:10));XCTAssertFalse(toggle.isEnabled)
        scrollTo(retry);retry.tap()
        expectation(for:NSPredicate(format:"value == %@","1"),evaluatedWith:toggle);waitForExpectations(timeout:10)
        guildShot("Guild discovery confirmed owner opt in")
        let queue=app.buttons["guild.directory.manager.requests"];scrollTo(queue);queue.tap()
        let approve=app.buttons["guild.directory.approve.aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]
        let decline=app.buttons["guild.directory.decline.bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"]
        XCTAssertTrue(approve.waitForExistence(timeout:10));XCTAssertTrue(decline.exists)
        guildShot("Guild manager join requests")
        scrollTo(approve);approve.tap()
        let approval=app.alerts["Approve Fixture Applicant?"];XCTAssertTrue(approval.waitForExistence(timeout:10));tapNativeAlertAction(approval,label:"Approve Request")
        expectation(for:NSPredicate(format:"exists == false"),evaluatedWith:approve);waitForExpectations(timeout:10)
        XCTAssertTrue(decline.waitForExistence(timeout:10));scrollTo(decline);decline.tap()
        let rejection=app.alerts["Decline Fixture Other Applicant?"];XCTAssertTrue(rejection.waitForExistence(timeout:10));tapNativeAlertAction(rejection,label:"Decline Request")
        XCTAssertTrue(app.descendants(matching:.any)["guild.directory.manager.empty"].firstMatch.waitForExistence(timeout:10))
        guildBack();XCTAssertTrue(toggle.waitForExistence(timeout:10));scrollTo(toggle)
        XCTAssertEqual(toggle.value as? String,"1");toggle.coordinate(withNormalizedOffset:CGVector(dx:0.87,dy:0.5)).tap()
        let off=app.buttons["Stop Discovery"];XCTAssertTrue(off.waitForExistence(timeout:10));off.tap()
        expectation(for:NSPredicate(format:"value == %@","0"),evaluatedWith:toggle);waitForExpectations(timeout:10)
        XCTAssertTrue(app.buttons["guild.manage.create-link"].exists,"Turning discovery off preserves invitations")
    }
    func testGuildDirectoryAdminRevocationNeverExposesOwnerToggle() {
        openDirectoryManager("guild-directory-admin")
        XCTAssertFalse(app.switches["guild.directory.visibility"].exists)
        let queue=app.buttons["guild.directory.manager.requests"];scrollTo(queue);queue.tap()
        let approve=app.buttons["guild.directory.approve.aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]
        XCTAssertTrue(approve.waitForExistence(timeout:10));scrollTo(approve);approve.tap()
        let approval=app.alerts["Approve Fixture Applicant?"];XCTAssertTrue(approval.waitForExistence(timeout:10));tapNativeAlertAction(approval,label:"Approve Request")
        expectation(for:NSPredicate(format:"exists == false"),evaluatedWith:approve);waitForExpectations(timeout:10)
        XCTAssertFalse(app.staticTexts["Fixture Applicant"].exists)
        XCTAssertFalse(app.buttons["guild.directory.retry"].exists,"Definitive access revocation is not an ambiguous write")
    }

    /// Join now opens the native directory; invite-only joining remains a
    /// secondary explicit action, with the same old preview/accept screen.
    private func openGuildInvitationCode() {
        let invitation=app.buttons["guild.directory.invite-code"]
        XCTAssertTrue(invitation.waitForExistence(timeout:10))
        XCTAssertFalse(app.textFields["guild.join.code"].exists,"Invite code is an explicit secondary destination")
        scrollTo(invitation,requiresFullVisibility:false);XCTAssertTrue(invitation.isHittable);invitation.tap()
        XCTAssertTrue(app.textFields["guild.join.code"].waitForExistence(timeout:10))
    }

    func testGuildCodeRequiresExplicitPreviewAndJoin() {
        launch("friends-management")
        openAccount()
        let guilds = app.buttons["account.guilds"]
        scrollTo(guilds); guilds.tap()
        let start = app.buttons["guild.empty.join"]
        XCTAssertTrue(start.waitForExistence(timeout:10)); start.tap();openGuildInvitationCode()
        let code = app.textFields["guild.join.code"]
        XCTAssertTrue(code.waitForExistence(timeout:10)); code.tap(); code.typeText("55555555-5555-4555-8555-555555555555")
        let preview = app.buttons["guild.join.preview"]
        XCTAssertTrue(preview.waitForExistence(timeout:10)); preview.tap()
        let join = app.buttons["guild.join.confirm"]
        XCTAssertTrue(join.waitForExistence(timeout:10))
        XCTAssertTrue(app.staticTexts["Travel Guild"].exists)
        join.tap()
        XCTAssertTrue(app.staticTexts["Fixture join interrupted"].waitForExistence(timeout:10))
        XCTAssertTrue(code.exists && app.staticTexts["Travel Guild"].exists, "Join sheet retains preview and original request on interruption")
        XCTAssertFalse(join.isEnabled)
        XCTAssertFalse(app.buttons["guild.join.close"].isEnabled)
        app.buttons["guild.sheet.retry"].tap()
        let row = app.buttons["guild.row.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(row.waitForExistence(timeout:10))
        XCTAssertTrue(row.label.contains("Travel Guild"))
        XCTAssertFalse(code.exists, "Dismiss only after confirmed join")
        row.tap()
        let members=guildSegment("Members")
        XCTAssertTrue(members.waitForExistence(timeout:10));members.tap()
        let peer=app.buttons["guild.member.66666666-6666-4666-8666-666666666666"]
        XCTAssertTrue(peer.waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["guild.members.add"].exists,"Ordinary members cannot issue invitations")
        XCTAssertFalse(app.buttons["guild.members.add.toolbar"].exists,"Ordinary members must not receive the toolbar invitation action")
        XCTAssertTrue(peer.label.contains("Fixture Peer") && peer.label.contains("Owner"))
        guildShot("Guild members list");peer.tap()
        let report = app.buttons["guild.report.member.66666666-6666-4666-8666-666666666666"]
        scrollTo(report); report.tap()
        let submit = app.buttons["Submit Report"]
        XCTAssertTrue(submit.waitForExistence(timeout:10)); submit.tap()
        XCTAssertTrue(app.staticTexts["Fixture report interrupted"].waitForExistence(timeout:10))
        app.buttons["Retry Report"].tap()
        XCTAssertTrue(app.staticTexts["Report submitted for review"].waitForExistence(timeout:10))
        let block = app.buttons["Block Fixture Peer"]
        scrollTo(block); block.tap()
        app.buttons["Confirm"].tap()
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:block)],timeout:10) == .completed)
    }
    // Observe the rendered blue native pill, not just its accessibility or
    // layout frame: expanding the latter should not restyle the glass face.
    private func assertNeutralToolbarSymbol(_ button: XCUIElement, light: Bool) {
        XCTAssertTrue(button.waitForExistence(timeout:10) && button.isHittable)
        let enabled=NSPredicate(format:"enabled == true")
        XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:enabled,object:button)],timeout:15),.completed)
        let screenshot=XCUIScreen.main.screenshot().image
        // The center of a native symbol-only toolbar item contains the glyph,
        // not its glass rim or adjacent toolbar items.
        let crop=CGRect(x:button.frame.midX-12,y:button.frame.midY-10,width:24,height:20)
        let format=UIGraphicsImageRendererFormat();format.scale=2;format.opaque=true
        let image=UIGraphicsImageRenderer(size:crop.size,format:format).image { _ in
            screenshot.draw(in:CGRect(x:-crop.minX,y:-crop.minY,width:app.frame.width,height:app.frame.height))
        }
        guard let cg=image.cgImage else {XCTFail("Missing actual toolbar pixels");return}
        let width=cg.width,height=cg.height
        var bytes=[UInt8](repeating:0,count:width*height*4)
        let drew=bytes.withUnsafeMutableBytes { raw -> Bool in
            guard let context=CGContext(data:raw.baseAddress,width:width,height:height,bitsPerComponent:8,bytesPerRow:width*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else {return false}
            context.draw(cg,in:CGRect(x:0,y:0,width:width,height:height));return true
        }
        XCTAssertTrue(drew)
        var neutral=0,blue=0
        for i in stride(from:0,to:bytes.count,by:4) {
            let r=Int(bytes[i]),g=Int(bytes[i+1]),b=Int(bytes[i+2])
            if max(r,g,b)-min(r,g,b)<24 && (light ? max(r,g,b)<85 : min(r,g,b)>180) {neutral+=1}
            if b>130 && b-r>55 && g-r>30 {blue+=1}
        }
        XCTAssertGreaterThan(neutral,20,"The native toolbar glyph must render adaptive foreground pixels")
        XCTAssertLessThan(blue,8,"Ordinary toolbar symbols must not inherit the blue prominent-action tint")
        let attachment=XCTAttachment(string:"\(button.identifier) neutral=\(neutral), blue=\(blue), light=\(light)")
        attachment.name="Native toolbar neutral tint";attachment.lifetime = .keepAlways;add(attachment)
    }

    private func nativeBluePillHeight(_ button: XCUIElement) -> CGFloat {
        XCTAssertTrue(button.exists && button.isHittable)
        let screen = XCUIScreen.main.screenshot().image
        let crop = CGRect(x: button.frame.midX - 35, y: button.frame.midY - 32, width: 70, height: 64)
        let format = UIGraphicsImageRendererFormat(); format.scale = 1; format.opaque = true
        let image = UIGraphicsImageRenderer(size: crop.size, format: format).image { _ in
            screen.draw(in: CGRect(x: -crop.minX, y: -crop.minY, width: app.frame.width, height: app.frame.height))
        }
        guard let cg = image.cgImage else { XCTFail("Missing actual screenshot pixels"); return 0 }
        let width = cg.width, height = cg.height
        var bytes = [UInt8](repeating: 0, count: width * height * 4)
        let drew = bytes.withUnsafeMutableBytes { raw -> Bool in
            guard let context = CGContext(data: raw.baseAddress, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else { return false }
            context.draw(cg, in: CGRect(x: 0, y: 0, width: width, height: height)); return true
        }
        XCTAssertTrue(drew)
        let blueRows = (0..<height).filter { y in
            (0..<width).filter { x in
                let i = (y * width + x) * 4
                let r = Int(bytes[i]), g = Int(bytes[i+1]), b = Int(bytes[i+2])
                return b > 160 && g > 65 && b - r > 55 && g - r > 35
            }.count >= 4
        }
        guard let first = blueRows.first, let last = blueRows.last else { XCTFail("No rendered blue native pill"); return 0 }
        let measured = CGFloat(last - first + 1)
        XCTAssertGreaterThan(measured, 15)
        let attachment = XCTAttachment(string: "\(button.identifier): rendered blue height \(measured) pt, AX frame \(button.frame)")
        attachment.name = "Native glass visual geometry"; attachment.lifetime = .keepAlways; add(attachment)
        return measured
    }

    private func assertGuildOuterHitRegion(_ join: XCUIElement) {
        // Tap near both edges of the 44pt target, outside a compact 28pt
        // glass face, and verify exactly one actual sheet opens each time.
        for offset: CGFloat in [-21, 21] {
            XCTAssertTrue(join.waitForExistence(timeout:10) && join.isHittable)
            join.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                .withOffset(CGVector(dx: 0, dy: offset)).tap()
            let directory=app.buttons["guild.directory.invite-code"]
            XCTAssertTrue(directory.waitForExistence(timeout:10), "Expected outer hit at y-offset \(offset) to open Join Guild directory")
            XCTAssertEqual(app.buttons.matching(identifier:"guild.directory.close").count,1)
            XCTAssertFalse(app.textFields["guild.join.code"].exists)
            app.buttons["guild.directory.close"].tap()
            XCTAssertTrue(join.waitForExistence(timeout:10))
            XCTAssertFalse(directory.exists)
        }
    }

    private func assertGuildCompactActionStack(_ join: XCUIElement, _ create: XCUIElement) {
        XCTAssertTrue(join.isHittable && create.isHittable)
        XCTAssertGreaterThanOrEqual(join.frame.height, 43.9)
        XCTAssertGreaterThanOrEqual(create.frame.height, 43.9)
        let gap = create.frame.minY - join.frame.maxY
        XCTAssertGreaterThanOrEqual(gap, -0.1, "Native action hit regions must not overlap")
        XCTAssertLessThanOrEqual(gap, 4, "Keep secondary action adjacent without excess vertical space")
        XCTAssertEqual(join.frame.midX, create.frame.midX, accuracy: 1)
        let attachment = XCTAttachment(string: "Join AX frame \(join.frame); Create AX frame \(create.frame); target gap \(gap) pt")
        attachment.name = "Native compact action geometry"; attachment.lifetime = .keepAlways; add(attachment)
        assertGuildOuterHitRegion(join)
        for offset: CGFloat in [-21, 21] {
            XCTAssertTrue(create.waitForExistence(timeout:10) && create.isHittable)
            create.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                .withOffset(CGVector(dx: 0, dy: offset)).tap()
            let name = app.textFields["Guild Name"]
            XCTAssertTrue(name.waitForExistence(timeout:10), "Expected outer hit at y-offset \(offset) to open Create Guild")
            XCTAssertEqual(app.buttons.matching(identifier: "guild.editor.close").count, 1)
            app.buttons["guild.editor.close"].tap()
            XCTAssertTrue(create.waitForExistence(timeout:10))
            XCTAssertFalse(name.exists)
        }
    }

    func testGuildLandingCentersAndJoinValidation() {
        launch("friends-management")
        openAccount()
        let friends = app.buttons["account.friends"]; scrollTo(friends); friends.tap()
        let friendAction = app.buttons["friends.empty.add"]
        XCTAssertTrue(friendAction.waitForExistence(timeout:10))
        let stockPillHeight = nativeBluePillHeight(friendAction)
        let friendBack = app.navigationBars.buttons.matching(identifier: "BackButton").firstMatch
        let back = friendBack.exists ? friendBack : app.buttons.matching(identifier: "BackButton").firstMatch
        XCTAssertTrue(back.waitForExistence(timeout:10) && back.isHittable); back.tap()
        let guilds = app.buttons["account.guilds"]; scrollTo(guilds); guilds.tap()
        let join = app.buttons["guild.empty.join"]
        let description = "Find a guild, join with an invitation, or create your own. Guild membership doesn’t share your location."
        assertCenteredAccountPlaceholder(viewportID: "guild.empty.viewport", title: "No Guilds Yet", description: description, action: join)
        XCTAssertFalse(app.staticTexts["Invitations"].exists)
        XCTAssertFalse(app.staticTexts["No pending invitations"].exists)
        XCTAssertFalse(app.textFields["guild.join.code"].exists)
        let add = app.buttons["guild.add"]
        XCTAssertTrue(add.exists && add.isHittable)
        XCTAssertTrue(app.buttons["guild.empty.create"].isHittable)
        XCTAssertEqual(nativeBluePillHeight(join), stockPillHeight, accuracy: 2, "Join must render at the stock Add Friend height")
        assertGuildCompactActionStack(join, app.buttons["guild.empty.create"])
        let duo = ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"]?.contains("Duo") == true
        defer { XCUIDevice.shared.orientation = .portrait }
        if duo {
            XCUIDevice.shared.orientation = .landscapeLeft
            expectation(for: NSPredicate { _, _ in self.app.frame.width > self.app.frame.height }, evaluatedWith: app)
            waitForExpectations(timeout: 10)
            assertCenteredAccountPlaceholder(viewportID: "guild.empty.viewport", title: "No Guilds Yet", description: description, action: join)
            XCTAssertEqual(nativeBluePillHeight(join), stockPillHeight, accuracy: 2)
            assertGuildCompactActionStack(join, app.buttons["guild.empty.create"])
        }
        add.tap()
        let menuCreate = app.buttons.matching(NSPredicate(format: "label == %@ AND identifier != %@", "Create Guild", "guild.empty.create"))
        XCTAssertTrue(menuCreate.firstMatch.waitForExistence(timeout: 10))
        XCTAssertEqual(menuCreate.count, 1, "Select the actual native menu row, not the background action")
        XCTAssertTrue(menuCreate.firstMatch.isHittable); menuCreate.firstMatch.tap()
        XCTAssertTrue(app.textFields["Guild Name"].waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["guild.editor.save"].isEnabled)
        app.buttons["guild.editor.close"].tap()
        XCTAssertTrue(join.waitForExistence(timeout:10)); join.tap();openGuildInvitationCode()
        let code = app.textFields["guild.join.code"], preview = app.buttons["guild.join.preview"]
        XCTAssertTrue(code.waitForExistence(timeout:10)); XCTAssertFalse(preview.isEnabled)
        code.tap(); code.typeText("invalid")
        XCTAssertFalse(preview.isEnabled)
        XCTAssertFalse(app.buttons["guild.join.confirm"].exists)
        app.buttons["guild.join.close"].tap(); XCTAssertTrue(join.waitForExistence(timeout:10)); join.tap();openGuildInvitationCode()
        XCTAssertTrue(code.waitForExistence(timeout:10)); code.tap(); code.typeText("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
        XCTAssertTrue(preview.isEnabled); preview.tap()
        XCTAssertTrue(app.staticTexts["That invitation is unavailable. Check the code or ask for a new invitation."].waitForExistence(timeout:10))
        XCTAssertFalse(app.buttons["guild.join.confirm"].exists)
        app.buttons["guild.join.close"].tap(); XCTAssertTrue(join.waitForExistence(timeout:10)); join.tap();openGuildInvitationCode()
        XCTAssertTrue(code.waitForExistence(timeout:10)); XCTAssertEqual(code.value as? String, "Invitation code")
        code.tap(); code.typeText("https://web.renfo.app/#guild=55555555-5555-4555-8555-555555555555")
        preview.tap(); XCTAssertTrue(app.staticTexts["Travel Guild"].waitForExistence(timeout:10))
        XCTAssertTrue(app.buttons["guild.join.confirm"].exists)
        XCTAssertFalse(app.buttons["guild.row.44444444-4444-4444-8444-444444444444"].exists)
        code.tap(); code.typeText("x")
        XCTAssertFalse(preview.isEnabled)
        XCTAssertFalse(app.buttons["guild.join.confirm"].exists, "Editing a code invalidates an old preview")
        app.buttons["guild.join.close"].tap(); XCTAssertTrue(join.waitForExistence(timeout:10)); join.tap();openGuildInvitationCode()
        XCTAssertTrue(code.waitForExistence(timeout:10)); XCTAssertFalse(app.buttons["guild.join.confirm"].exists)
        code.tap(); code.typeText("55555555-5555-4555-8555-555555555555")
        preview.tap(); XCTAssertTrue(app.buttons["guild.join.confirm"].waitForExistence(timeout:10))
        backgroundRenfoAndResume()
        XCTAssertTrue(join.waitForExistence(timeout:10), "Backgrounding must clear private invitation preview")
        XCTAssertFalse(app.buttons["guild.join.confirm"].exists)
        XCTAssertFalse(app.textFields["guild.join.code"].exists)
    }

    func testGuildPendingInvitationAndRefreshRecovery() {
        launch("guild-pending")
        openAccount(); let guilds = app.buttons["account.guilds"]; scrollTo(guilds); guilds.tap()
        // Account can finish this genuine failed preload before navigation.
        // Either in-flight loading or the already-arrived error is valid, never
        // a false empty state. The dedicated cold test requires actual loading.
        let loading = app.scrollViews["guild.loading.viewport"]
        let failure = app.staticTexts["Guilds couldn’t refresh. Try again."]
        XCTAssertFalse(app.staticTexts["No Guilds Yet"].exists)
        expectation(for: NSPredicate { _, _ in loading.exists || failure.exists }, evaluatedWith: nil)
        waitForExpectations(timeout: 10)
        XCTAssertFalse(app.staticTexts["No Guilds Yet"].exists)
        XCTAssertTrue(failure.waitForExistence(timeout:10))
        XCTAssertFalse(app.staticTexts["No Guilds Yet"].exists)
        app.buttons["guild.refresh"].tap()
        let accept = app.buttons["guild.invite.accept.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(accept.waitForExistence(timeout:10) && accept.isHittable)
        XCTAssertTrue(app.staticTexts["Invitations"].exists)
        XCTAssertTrue(app.staticTexts["Travel Guild"].exists)
        XCTAssertTrue(app.buttons["guild.invite.decline.44444444-4444-4444-8444-444444444444"].exists)
        XCTAssertFalse(app.buttons["guild.row.44444444-4444-4444-8444-444444444444"].exists)
        accept.tap()
        XCTAssertTrue(app.buttons["guild.row.44444444-4444-4444-8444-444444444444"].waitForExistence(timeout:10))
        XCTAssertFalse(app.staticTexts["Invitations"].exists)
    }

    func testGuildInterruptedJoinResumesSameRequestAfterBackground() {
        launch("guild-interrupt")
        openAccount(); let guilds = app.buttons["account.guilds"]; scrollTo(guilds); guilds.tap()
        let join = app.buttons["guild.empty.join"]
        XCTAssertTrue(join.waitForExistence(timeout:10)); join.tap();openGuildInvitationCode()
        let code = app.textFields["guild.join.code"]
        XCTAssertTrue(code.waitForExistence(timeout:10)); code.tap(); code.typeText("55555555-5555-4555-8555-555555555555")
        app.buttons["guild.join.preview"].tap()
        let confirm = app.buttons["guild.join.confirm"]
        XCTAssertTrue(confirm.waitForExistence(timeout:10)); confirm.tap()
        XCTAssertTrue(app.descendants(matching: .any)["guild.sheet.busy"].waitForExistence(timeout:10))
        XCTAssertFalse(confirm.isEnabled)
        XCTAssertFalse(app.buttons["guild.join.close"].isEnabled)
        XCTAssertFalse(app.buttons["guild.sheet.retry"].exists, "Interrupt before the response, not after a known failure")
        backgroundRenfoAndResume()
        let retry = app.buttons["Retry Update"]
        XCTAssertTrue(retry.waitForExistence(timeout:10), "Same-owner recovery retains interrupted receipt")
        XCTAssertFalse(code.exists, "An old private preview must not return from background")
        XCTAssertFalse(app.buttons["guild.add"].isEnabled, "Do not allow another mutation before receipt recovery")
        retry.tap()
        let row = app.buttons["guild.row.44444444-4444-4444-8444-444444444444"]
        XCTAssertTrue(row.waitForExistence(timeout:10))
        XCTAssertTrue(row.isEnabled)
        XCTAssertEqual(app.buttons.matching(identifier:row.identifier).count,1)
        XCTAssertFalse(retry.exists)
    }

    func testGuildLandingAtAccessibilitySize() {
        launch("guild-empty", largeText: true)
        openAccount(); let guilds = app.buttons["account.guilds"]; scrollTo(guilds); guilds.tap()
        let join = app.buttons["guild.empty.join"]
        XCTAssertTrue(join.waitForExistence(timeout:10)); scrollTo(join)
        XCTAssertTrue(join.isHittable)
        let screenshot = XCTAttachment(screenshot: app.screenshot()); screenshot.name = "Guilds accessibility empty state"; screenshot.lifetime = .keepAlways; add(screenshot)
        join.tap();openGuildInvitationCode()
        let code = app.textFields["guild.join.code"]
        XCTAssertTrue(code.waitForExistence(timeout:10)); scrollTo(code)
        XCTAssertTrue(code.isHittable)
        XCTAssertFalse(app.buttons["guild.join.preview"].isEnabled)
        XCTAssertTrue(app.buttons["guild.join.close"].isHittable)
        app.buttons["guild.join.close"].tap()
        XCTAssertTrue(join.waitForExistence(timeout:10))
        let create=app.buttons["guild.empty.create"]
        scrollTo(create);XCTAssertTrue(create.isHittable);create.tap()
        let name=app.textFields["Guild Name"], tag=app.textFields["Guild Tag"]
        let description=app.textFields["guild.editor.description"]
        XCTAssertTrue(name.waitForExistence(timeout:10));scrollTo(name)
        XCTAssertTrue(name.isHittable);XCTAssertEqual(name.label,"Name")
        let nameFrame=name.frame
        XCTAssertGreaterThanOrEqual(nameFrame.height,44,"The sheet must inherit real accessibility text size, not standard text")
        guildShot("Guild labeled fields accessibility")
        scrollTo(tag)
        XCTAssertTrue(tag.isHittable);XCTAssertEqual(tag.label,"Tag")
        let tagFrame=tag.frame
        XCTAssertGreaterThanOrEqual(tagFrame.height,44)
        scrollTo(description,requiresFullVisibility:false)
        XCTAssertTrue(description.exists && description.isHittable)
        let fullRow=description.frame
        for frame in [nameFrame,tagFrame] {
            XCTAssertEqual(frame.minX,fullRow.minX,accuracy:2,"Accessibility field starts at the same native Form inset as Description")
            XCTAssertEqual(frame.width,fullRow.width,accuracy:2,"Accessibility input uses the full available Form row, not a horizontal label/input split")
        }
        let preview=app.descendants(matching:.any)["guild.emblem.preview"].firstMatch
        scrollTo(preview,requiresFullVisibility:false)
        XCTAssertTrue(preview.exists && preview.label.contains("Oak symbol, Forest color, Shield shape"))
        XCTAssertFalse(preview.label.contains("tag"))
        XCTAssertGreaterThan(preview.frame.width,fullRow.width,"Accessibility preview remains standalone on the Form canvas")
        guildShot("Guild standalone emblem accessibility")
        XCTAssertFalse(app.buttons["guild.editor.save"].isEnabled)
        app.buttons["guild.editor.close"].tap()
        XCTAssertTrue(join.waitForExistence(timeout:10))
    }

    func testPersonalFriendLinkPreviewAndReceiptRecovery() {
        launch("friends-management")
        openAccount()
        let friends=app.buttons["account.friends"]
        XCTAssertTrue(friends.waitForExistence(timeout:10));scrollTo(friends);friends.tap()
        XCTAssertTrue(app.staticTexts["No Friends Yet"].waitForExistence(timeout:10))
        app.buttons["friends.add"].tap()
        let open=app.buttons["friends.links.open"]
        XCTAssertTrue(open.waitForExistence(timeout:10));open.tap()
        XCTAssertTrue(app.navigationBars["Friend Links"].waitForExistence(timeout:10))
        let generate=app.buttons["friends.links.generate"]
        XCTAssertTrue(generate.waitForExistence(timeout:10));generate.tap()
        let qr=app.descendants(matching:.any)["friends.links.qr"].firstMatch
        XCTAssertTrue(qr.waitForExistence(timeout:10))
        let qrShot=XCTAttachment(screenshot:app.screenshot())
        qrShot.name="Personal Friend QR";qrShot.lifetime = .keepAlways;add(qrShot)
        let revoke=app.buttons["friends.links.revoke"]
        scrollTo(revoke);revoke.tap()
        XCTAssertTrue(app.staticTexts["Friend link revoked."].waitForExistence(timeout:10));XCTAssertFalse(qr.exists)
        let input=app.textFields["friends.links.input"], preview=app.buttons["friends.links.preview"]
        scrollTo(input);input.tap();input.typeText("https://web.renfo.app/#friend="+String(repeating:"a",count:32))
        scrollTo(preview);XCTAssertTrue(preview.isEnabled);preview.tap()
        let send=app.buttons["friends.links.send"]
        XCTAssertTrue(send.waitForExistence(timeout:10));XCTAssertTrue(app.staticTexts["Fixture Friend"].exists)
        let previewShot=XCTAttachment(screenshot:app.screenshot())
        previewShot.name="Friend link explicit preview";previewShot.lifetime = .keepAlways;add(previewShot)
        XCTAssertFalse(app.staticTexts["Friend request sent."].exists)
        scrollTo(send);send.tap()
        let retry=app.buttons["friends.links.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout:10));scrollTo(retry);retry.tap()
        XCTAssertTrue(app.staticTexts["Friend request sent."].waitForExistence(timeout:10))
        XCTAssertFalse(send.exists)
    }

    func testNativeTabsPersonalFriendLinkAtAccessibilitySize() {
        launch("friends-management",largeText:true,light:true,tabs:true)
        let people=renfoTab("People")
        XCTAssertTrue(people.waitForExistence(timeout:15));people.tap()
        let add=app.buttons["friends.add"]
        XCTAssertTrue(add.waitForExistence(timeout:15)&&add.isEnabled);add.tap()
        let open=app.buttons["friends.links.open"]
        XCTAssertTrue(open.waitForExistence(timeout:10)&&open.isHittable);open.tap()
        let generate=app.buttons["friends.links.generate"]
        XCTAssertTrue(generate.waitForExistence(timeout:10));scrollTo(generate,requiresFullVisibility:false);generate.tap()
        let qr=app.descendants(matching:.any)["friends.links.qr"].firstMatch
        XCTAssertTrue(qr.waitForExistence(timeout:10));scrollTo(qr,requiresFullVisibility:false)
        guildShot("Native People Friend QR accessibility")
        let share=app.buttons["friends.links.share"]
        scrollTo(share,requiresFullVisibility:false);XCTAssertTrue(share.exists&&share.isHittable)
        let revoke=app.buttons["friends.links.revoke"]
        scrollTo(revoke,requiresFullVisibility:false);XCTAssertTrue(revoke.isHittable);revoke.tap()
        XCTAssertTrue(app.staticTexts["Friend link revoked."].waitForExistence(timeout:10))
        let input=app.textFields["friends.links.input"],preview=app.buttons["friends.links.preview"]
        scrollTo(input,requiresFullVisibility:false);input.tap();input.typeText("https://web.renfo.app/#friend="+String(repeating:"a",count:32))
        scrollTo(preview,requiresFullVisibility:false);XCTAssertTrue(preview.isEnabled&&preview.isHittable);preview.tap()
        let send=app.buttons["friends.links.send"]
        XCTAssertTrue(send.waitForExistence(timeout:10));scrollTo(send,requiresFullVisibility:false);XCTAssertTrue(send.isHittable)
        XCTAssertFalse(app.staticTexts["Friend request sent."].exists)
        guildShot("Native People friend preview accessibility")
    }

    func testFriendsManagementRetriesSameRequestAndShowsBlockedState() {
        launch("friends-management")
        openAccount()
        let toggle = app.switches["friends.discovery.toggle"]
        XCTAssertTrue(toggle.waitForExistence(timeout: 10)); scrollTo(toggle)
        XCTAssertEqual(toggle.value as? String, "0", "Existing accounts must default to no partial discovery")
        // Native SwiftUI Toggle exposes its full AX row plus a separate
        // trailing UISwitch. Tap the real switch rather than the row center.
        // The standard native switch occupies the trailing part of this AX
        // row. Use its real physical target rather than the nested AX query
        // that stayed blocked on the hosted simulator for over 90 seconds.
        XCTAssertTrue(toggle.isEnabled && toggle.isHittable)
        let switchTarget=toggle.coordinate(withNormalizedOffset:CGVector(dx:0.87,dy:0.5))
        switchTarget.tap()
        expectation(for: NSPredicate(format: "value == %@", "1"), evaluatedWith: toggle)
        waitForExpectations(timeout: 10)
        XCTAssertTrue(toggle.isEnabled && toggle.isHittable)
        switchTarget.tap()
        expectation(for: NSPredicate(format: "value == %@", "0"), evaluatedWith: toggle)
        waitForExpectations(timeout: 10)
        let friends = app.buttons["account.friends"]
        XCTAssertTrue(friends.waitForExistence(timeout: 10))
        scrollTo(friends); friends.tap()
        XCTAssertTrue(app.staticTexts["No Friends Yet"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Incoming Requests"].exists)
        XCTAssertFalse(app.staticTexts["Sent Requests"].exists)
        assertCenteredAccountPlaceholder(viewportID: "friends.empty.viewport", title: "No Friends Yet",
            description: "Search by username. Adding a friend doesn't share your location.",
            action: app.buttons["friends.empty.add"])
        let duo = ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"]?.contains("Duo") == true
        defer { XCUIDevice.shared.orientation = .portrait }
        if duo {
            XCUIDevice.shared.orientation = .landscapeLeft
            expectation(for: NSPredicate { _, _ in self.app.frame.width > self.app.frame.height }, evaluatedWith: app)
            waitForExpectations(timeout: 10)
            assertCenteredAccountPlaceholder(viewportID: "friends.empty.viewport", title: "No Friends Yet",
                description: "Search by username. Adding a friend doesn't share your location.",
                action: app.buttons["friends.empty.add"])
        }
        app.buttons["friends.add"].tap()
        XCTAssertTrue(app.navigationBars["Add Friend"].waitForExistence(timeout: 10))
        let username = app.searchFields.firstMatch
        XCTAssertTrue(username.waitForExistence(timeout: 10))
        assertCenteredAccountPlaceholder(viewportID: "friends.search.empty.viewport", title: "Find a Friend",
            description: "Enter a Renfo username to search.")
        if duo {
            XCUIDevice.shared.orientation = .portrait
            expectation(for: NSPredicate { _, _ in self.app.frame.height >= self.app.frame.width }, evaluatedWith: app)
            waitForExpectations(timeout: 10)
            assertCenteredAccountPlaceholder(viewportID: "friends.search.empty.viewport", title: "Find a Friend",
                description: "Enter a Renfo username to search.")
        }
        XCTAssertTrue(username.waitForExistence(timeout: 10)); username.tap(); username.typeText("F")
        let other = app.buttons["friends.request.99999999-9999-4999-8999-999999999999"]
        let friendResult = app.buttons["friends.request.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(other.waitForExistence(timeout: 10), "One-character prefix returns multiple eligible accounts")
        XCTAssertTrue(friendResult.exists)
        username.typeText(XCUIKeyboardKey.delete.rawValue + " ")
        XCTAssertTrue(app.staticTexts["Find a Friend"].waitForExistence(timeout: 10), "Whitespace-only query returns the search placeholder")
        XCTAssertFalse(other.exists, "Clearing a query invalidates old results")
        username.typeText(XCUIKeyboardKey.delete.rawValue + "zz")
        XCTAssertTrue(app.staticTexts["No Results"].waitForExistence(timeout: 10))
        XCTAssertFalse(other.exists, "Old prefix results must clear with the new query")
        username.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 2) + "err")
        XCTAssertTrue(app.staticTexts["Fixture search unavailable"].waitForExistence(timeout: 10))
        app.buttons["friends.search.retry"].tap()
        XCTAssertTrue(app.staticTexts["No Results"].waitForExistence(timeout: 10))
        username.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 3) + "Fixture Friend\n")
        let request = app.buttons["friends.request.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(request.waitForExistence(timeout: 10)); request.tap()
        XCTAssertTrue(app.staticTexts["Fixture connection interrupted"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.buttons.matching(identifier: "friends.retry").count, 1, "Only the foreground Add Friend sheet may expose retry")
        app.buttons["friends.retry"].tap()
        XCTAssertTrue(app.staticTexts["Friend request sent."].waitForExistence(timeout: 10))
        closeAddFriendSheet()
        let cancel = app.buttons["friends.cancel.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(cancel.waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Sent Requests"].exists)
        XCTAssertFalse(app.staticTexts["Incoming Requests"].exists)
        XCTAssertFalse(app.buttons["friends.block.22222222-2222-4222-8222-222222222222"].exists)
        let row = app.buttons["friends.person.22222222-2222-4222-8222-222222222222"]
        scrollTo(row); row.tap()
        let menu = app.buttons["friends.detail.actions"]
        XCTAssertTrue(menu.waitForExistence(timeout: 10)); menu.tap()
        app.buttons["Block"].tap()
        let blockConfirmation = app.alerts["Block this account?"]
        XCTAssertTrue(blockConfirmation.waitForExistence(timeout: 10))
        tapNativeAlertAction(blockConfirmation, label: "Cancel")
        XCTAssertTrue(app.staticTexts["Request Sent"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Blocked"].exists, "Cancel must not mutate the friend state")
        XCTAssertTrue(menu.isHittable)
        menu.tap()
        app.buttons["Block"].tap()
        XCTAssertTrue(blockConfirmation.waitForExistence(timeout: 10))
        tapNativeAlertAction(blockConfirmation, label: "Block Fixture Friend")
        XCTAssertTrue(app.staticTexts["Blocked"].waitForExistence(timeout: 10))
        menu.tap()
        XCTAssertTrue(app.buttons["Unblock"].exists)
        app.buttons["Unblock"].tap()
        XCTAssertTrue(app.staticTexts["No Friends Yet"].waitForExistence(timeout: 10))
        XCTAssertFalse(cancel.exists)
    }

    func testFriendGuildBadgeReportRetriesWithoutGuildDisclosure() {
        launch("friends-guild-badge")
        openAccount()
        let friends=app.buttons["account.friends"];scrollTo(friends);friends.tap()
        let row=app.buttons["friends.person.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(row.waitForExistence(timeout:10));scrollTo(row)
        XCTAssertTrue(row.label.contains("Guild tag ALLY"),"Compact emblem keeps its accessible guild identity")
        XCTAssertFalse(app.staticTexts["ALLY"].exists,"Compact friend row shows emblem only")
        row.tap()
        let report=app.buttons["guild.report.badge.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(report.waitForExistence(timeout:10))
        let acceptedBadge=app.descendants(matching:.any).matching(NSPredicate(format:"identifier == %@ AND label CONTAINS %@","guild.profile.emblem","Guild tag ALLY, Moon symbol, Ocean color, Hexagon shape")).firstMatch
        XCTAssertTrue(acceptedBadge.waitForExistence(timeout:10))
        XCTAssertEqual(acceptedBadge.identifier,"guild.profile.emblem")
        XCTAssertLessThanOrEqual(acceptedBadge.frame.width,44,"Compact badge contains the emblem, not trailing tag text")
        guildShot("Accepted friend badge");scrollTo(report);report.tap()
        let submit=app.buttons["Submit Report"];XCTAssertTrue(submit.waitForExistence(timeout:10));submit.tap()
        XCTAssertTrue(app.staticTexts["Fixture report interrupted"].waitForExistence(timeout:10))
        app.buttons["Retry Report"].tap()
        XCTAssertTrue(app.staticTexts["Report submitted for review"].waitForExistence(timeout:10))
    }

    func testFaireProfilePrivacyRetryAndStopSharing() {
        launch("friends-accepted",socialProfile:true)
        openAccount()
        let row=app.buttons["account.faire-profile"];scrollTo(row);row.tap()
        let persona=app.textFields["profile.persona"];XCTAssertTrue(persona.waitForExistence(timeout:10))
        let sharing=app.switches["profile.share"],visits=app.switches["profile.share-visits"]
        scrollTo(sharing);XCTAssertEqual(sharing.value as? String,"0");XCTAssertFalse(visits.isEnabled)
        guildShot("Faire profile sharing defaults off")
        scrollTo(persona);persona.tap();persona.typeText("Fixture Baron")
        let keyboard=app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout:10),"Actual profile text entry must open the native keyboard")
        let done=app.buttons["profile.keyboard-done"]
        XCTAssertTrue(done.waitForExistence(timeout:10) && done.isEnabled && done.isHittable,"Native keyboard toolbar must provide a usable Done action")
        done.tap()
        XCTAssertTrue(keyboard.waitForNonExistence(timeout:10),"Keyboard must dismiss before scrolling to consent controls")
        XCTAssertEqual(persona.value as? String,"Fixture Baron")
        scrollTo(sharing)
        XCTAssertTrue(sharing.isHittable && sharing.isEnabled)
        XCTAssertEqual(sharing.value as? String,"0")
        guildShot("Faire profile editing keyboard dismissed")
        sharing.coordinate(withNormalizedOffset:CGVector(dx:0.87,dy:0.5)).tap()
        XCTAssertEqual(sharing.value as? String,"1")
        scrollTo(visits);XCTAssertTrue(visits.isEnabled)
        visits.coordinate(withNormalizedOffset:CGVector(dx:0.87,dy:0.5)).tap()
        XCTAssertEqual(visits.value as? String,"1")
        let save=app.buttons["profile.save"];XCTAssertTrue(save.isEnabled);save.tap()
        let retry=app.buttons["profile.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout:10),"Interrupted save must expose a real retry action")
        let failure=app.staticTexts["profile.error"]
        XCTAssertTrue(failure.waitForExistence(timeout:10))
        scrollTo(failure);XCTAssertTrue(failure.label.contains("Fixture save interrupted"))
        scrollTo(retry);XCTAssertTrue(retry.isEnabled && retry.isHittable)
        XCTAssertFalse(save.isEnabled)
        XCTAssertFalse(sharing.isEnabled)
        let hide=app.buttons["profile.hide"];scrollTo(hide);XCTAssertTrue(hide.isEnabled && hide.isHittable)
        scrollTo(retry)
        guildShot("Faire profile interrupted save recovery")
        retry.tap()
        let notice=app.staticTexts["profile.notice"]
        XCTAssertTrue(notice.waitForExistence(timeout:10));scrollTo(notice);XCTAssertTrue(notice.label.contains("Profile saved."))
        scrollTo(hide);XCTAssertTrue(hide.isEnabled && hide.isHittable);hide.tap()
        scrollTo(sharing)
        expectation(for:NSPredicate(format:"value == %@", "0"),evaluatedWith:sharing);waitForExpectations(timeout:10)
        XCTAssertEqual(visits.value as? String,"0");XCTAssertFalse(visits.isEnabled)
        // Stop Sharing must preserve the user's privately saved persona.
        scrollTo(persona);XCTAssertEqual(persona.value as? String,"Fixture Baron")
        scrollTo(sharing)
        guildShot("Faire profile sharing stopped")
    }
    func testFriendFaireProfilePurgesAfterRevocation() {
        launch("friends-accepted",socialProfile:true)
        openAccount()
        let friends=app.buttons["account.friends"];scrollTo(friends);friends.tap()
        let row=app.buttons["friends.person.22222222-2222-4222-8222-222222222222"];scrollTo(row);row.tap()
        let profile=app.buttons["friends.faire-profile"];scrollTo(profile);profile.tap()
        let persona=app.descendants(matching:.any).matching(identifier:"profile.peer.persona").firstMatch
        let visit=app.descendants(matching:.any).matching(identifier:"profile.peer.visit.7:2025").firstMatch
        scrollTo(persona,requiresFullVisibility:false);XCTAssertTrue(persona.waitForExistence(timeout:10))
        scrollTo(visit,requiresFullVisibility:false);XCTAssertTrue(visit.exists)
        guildShot("Friend shared historic Faire profile")
        backgroundRenfoAndResume()
        XCTAssertTrue(app.staticTexts["This profile is unavailable."].waitForExistence(timeout:10))
        XCTAssertFalse(persona.exists);XCTAssertFalse(visit.exists)
    }

    func testFriendsAcceptedRowOpensNativeDetailsAtAccessibilitySize() {
        launch("friends-accepted", largeText: true)
        openAccount()
        let friends=app.buttons["account.friends"]; scrollTo(friends); friends.tap()
        let row=app.buttons["friends.person.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["friends.remove.22222222-2222-4222-8222-222222222222"].exists)
        XCTAssertFalse(app.buttons["friends.block.22222222-2222-4222-8222-222222222222"].exists)
        XCTAssertFalse(app.staticTexts["Incoming Requests"].exists)
        XCTAssertFalse(app.staticTexts["Sent Requests"].exists)
        let listShot=XCTAttachment(screenshot:app.screenshot()); listShot.name="Native Friends list, accessibility size"; listShot.lifetime = .keepAlways; add(listShot)
        scrollTo(row); row.tap()
        let menu=app.buttons["friends.detail.actions"]; XCTAssertTrue(menu.waitForExistence(timeout: 10)); menu.tap()
        app.buttons["Remove Friend"].tap()
        let removeConfirmation = app.alerts["Remove this friend?"]
        XCTAssertTrue(removeConfirmation.waitForExistence(timeout: 10))
        tapNativeAlertAction(removeConfirmation, label: "Remove Fixture Friend")
        XCTAssertTrue(app.staticTexts["No Friends Yet"].waitForExistence(timeout: 10))
    }

    func testFriendsIncomingRequestAcceptsAndMovesToFriendList() {
        launch("friends-incoming")
        openAccount()
        let friends=app.buttons["account.friends"]; scrollTo(friends); friends.tap()
        let accept=app.buttons["friends.accept.22222222-2222-4222-8222-222222222222"]
        XCTAssertTrue(accept.waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Incoming Requests"].exists)
        XCTAssertFalse(app.staticTexts["Sent Requests"].exists)
        scrollTo(accept); accept.tap()
        XCTAssertTrue(app.staticTexts["Friend request accepted."].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Incoming Requests"].exists)
        XCTAssertFalse(accept.exists)
        XCTAssertTrue(app.buttons["friends.person.22222222-2222-4222-8222-222222222222"].exists)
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
        XCTAssertFalse(app.staticTexts["No Submissions Yet"].exists)
        let loading = XCTAttachment(screenshot: app.screenshot()); loading.name = "Submission history initial loading"; loading.lifetime = .keepAlways; add(loading)
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(app.navigationBars["Submission"].exists)
        XCTAssertTrue(app.staticTexts["Fixture proposal notes"].exists)
        XCTAssertFalse(app.buttons["Approve & Publish"].exists)
        app.navigationBars["Submission"].buttons.firstMatch.tap()
        XCTAssertTrue(row.waitForExistence(timeout: 3), "Returning from detail should keep the confirmed history")
        XCTAssertFalse(app.staticTexts["No Submissions Yet"].exists)
        XCTAssertFalse(app.staticTexts["Loading submissions…"].exists)
        let returned = XCTAttachment(screenshot: app.screenshot()); returned.name = "Submission history warm return"; returned.lifetime = .keepAlways; add(returned)
    }

    func testSubmissionDetailHidesPrivateSnapshotWhenAccessRevokedOnResume() {
        launch("history-denied-on-resume")
        let history = app.buttons["settings.my-submissions"]
        XCTAssertTrue(history.waitForExistence(timeout: 10)); history.tap()
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10)); row.tap()
        let privateNote = app.staticTexts["Fixture proposal notes"]
        XCTAssertTrue(privateNote.waitForExistence(timeout: 5))
        backgroundRenfoAndResume()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        XCTAssertTrue(app.staticTexts["Fixture history access revoked"].waitForExistence(timeout: 10))
        XCTAssertFalse(privateNote.exists, "Revoked history remained in the detail fallback")
        XCTAssertFalse(app.buttons["Approve & Publish"].exists)
        let denied = XCTAttachment(screenshot: app.screenshot())
        denied.name = "Submission detail access revoked on resume"; denied.lifetime = .keepAlways; add(denied)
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
        let badges = app.buttons["account.badges"]
        XCTAssertTrue(badges.waitForExistence(timeout:10)); scrollTo(badges); badges.tap()
        XCTAssertTrue(app.navigationBars["Badges"].waitForExistence(timeout:10))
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
    func testContributionInitialJournalCheckBlocksEditingAndSubmission() {
        launch("contribution-journal-loading")
        openCreate()
        let loading = app.staticTexts["Checking saved submission…"]
        XCTAssertTrue(loading.waitForExistence(timeout: 4))
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        let name = app.textFields["Name"]
        XCTAssertTrue(name.exists)
        XCTAssertFalse(name.isEnabled)
        let checking = XCTAttachment(screenshot: app.screenshot())
        checking.name = "Contribution journal loading locks form"; checking.lifetime = .keepAlways; add(checking)
        XCTAssertTrue(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:NSPredicate(format:"enabled == true"),object:name)],timeout:15) == .completed)
        XCTAssertFalse(app.buttons["Submit"].isEnabled)
        XCTAssertFalse(loading.exists)
        waitValue("ui.action-count", "0")
        let ready = XCTAttachment(screenshot: app.screenshot())
        ready.name = "Contribution journal confirmed empty"; ready.lifetime = .keepAlways; add(ready)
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
    private func openMapNearbyCheckIn(_ scenario:String) {
        launch(scenario)
        let checkIn=app.buttons["festival-map.check-in"]
        XCTAssertTrue(checkIn.waitForExistence(timeout:10),"The actual map check-in control must be present")
        XCTAssertTrue(checkIn.isHittable)
        checkIn.tap()
        XCTAssertTrue(app.navigationBars["Festival Check-In"].waitForExistence(timeout:10))
    }

    func testNearbyCheckInDiscoveryOrderingRetryAndFestivalDetailEntry() {
        openMapNearbyCheckIn("checkin-nearby-offline")
        let loading=app.descendants(matching:.any).matching(identifier:"checkin.nearby.loading").firstMatch
        XCTAssertTrue(loading.waitForExistence(timeout:3),"Discovery must show a real location-loading state")
        XCTAssertFalse(app.buttons["checkin.submit"].exists)
        guildShot("Festival nearby check-in loading")
        waitValue("ui.action-count","0")

        let nearest=app.buttons["checkin.nearby.901"], next=app.buttons["checkin.nearby.902"]
        XCTAssertTrue(nearest.waitForExistence(timeout:12) && next.waitForExistence(timeout:5))
        XCTAssertTrue(nearest.isHittable && next.isHittable)
        XCTAssertLessThan(nearest.frame.minY,next.frame.minY,"Distance, not name order, must determine nearby priority")
        for id in [903,904,905,906] {
            XCTAssertFalse(app.buttons["checkin.nearby.\(id)"].exists,"Inactive, discontinued, far and unknown-location candidates must not be suggested")
        }
        XCTAssertFalse(app.buttons["checkin.submit"].exists,"Multiple nearby festivals require an explicit choice")
        waitValue("ui.action-count","0")
        guildShot("Festival nearby check-in choices")
        nearest.tap()
        let submit=app.buttons["checkin.submit"]
        XCTAssertTrue(submit.waitForExistence(timeout:5))
        XCTAssertTrue(submit.isEnabled)
        waitValue("ui.action-count","0")
        scrollTo(submit);submit.tap()
        XCTAssertTrue(app.staticTexts["Fixture check-in unavailable. Try again."].waitForExistence(timeout:12))
        XCTAssertTrue(submit.isEnabled)
        waitValue("ui.action-count","1")
        guildShot("Festival nearby check-in retry")
        scrollTo(submit);submit.tap()
        XCTAssertTrue(app.staticTexts["Your festival visit was saved."].waitForExistence(timeout:12))
        XCTAssertFalse(submit.isEnabled)
        waitValue("ui.action-count","2")
        guildShot("Festival nearby check-in confirmed")
        app.navigationBars["Festival Check-In"].buttons["Close"].tap()

        // Reach this same festival from the actual map browsing sheet,
        // not a test-only detail or check-in launcher.
        var search=app.searchFields.firstMatch
        if !search.waitForExistence(timeout:3) || !search.isHittable {
            let grabber=app.buttons["Sheet Grabber"]
            XCTAssertTrue(grabber.waitForExistence(timeout:5))
            let start=grabber.coordinate(withNormalizedOffset:CGVector(dx:0.5,dy:0.5))
            start.press(forDuration:0.1,thenDragTo:start.withOffset(CGVector(dx:0,dy:-app.frame.height*0.28)))
            search=app.searchFields.firstMatch
        }
        XCTAssertTrue(search.waitForExistence(timeout:5))
        search.tap();search.typeText("Fixture Renaissance")
        let row=app.buttons.matching(NSPredicate(format:"label CONTAINS %@",festival)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout:10));scrollTo(row,requiresFullVisibility:false);row.tap()
        XCTAssertTrue(app.buttons["Directions"].waitForExistence(timeout:10))
        XCTAssertTrue(app.buttons["Directions"].isEnabled)
        let options=app.buttons["festival-detail.options"]
        XCTAssertTrue(options.waitForExistence(timeout:5));XCTAssertTrue(options.isHittable);options.tap()
        XCTAssertFalse(app.buttons["Open in Apple Maps"].exists,"Directions already provides the actual Maps action")
        let detailCheckIn=app.buttons.matching(NSPredicate(format:"identifier == %@ OR label == %@",
            "festival-detail.check-in","Check In")).firstMatch
        XCTAssertTrue(detailCheckIn.waitForExistence(timeout:5));XCTAssertTrue(detailCheckIn.isHittable)
        detailCheckIn.tap()
        XCTAssertTrue(app.navigationBars["Festival Check-In"].waitForExistence(timeout:10))
        let picker=app.descendants(matching:.any).matching(identifier:"checkin.festival.picker").firstMatch
        XCTAssertTrue(picker.waitForExistence(timeout:5))
        XCTAssertTrue(picker.label.contains(festival) || (picker.value as? String ?? "").contains(festival),
                      "The actual details entry must preselect its own festival")
        XCTAssertTrue(app.buttons["checkin.submit"].isEnabled)
        XCTAssertFalse(app.staticTexts["Nearby Festivals"].exists,"A detail check-in must not replace its selected festival with nearby discovery")
        waitValue("ui.action-count","2")
        guildShot("Festival detail preselected check-in")
        app.navigationBars["Festival Check-In"].buttons["Close"].tap()
    }

    func testNearbyCheckInPermissionDeniedAndNoCandidatesKeepManualChoice() {
        for scenario in ["checkin-nearby-denied","checkin-nearby-empty"] {
            openMapNearbyCheckIn(scenario)
            let picker=app.descendants(matching:.any).matching(identifier:"checkin.festival.picker").firstMatch
            if scenario == "checkin-nearby-denied" {
                let denied=app.staticTexts["checkin.nearby.error"]
                XCTAssertTrue(denied.waitForExistence(timeout:12))
                XCTAssertTrue(denied.label.contains("Allow location access"))
                let retry=app.buttons["checkin.nearby.refresh"]
                XCTAssertTrue(retry.waitForExistence(timeout:5));XCTAssertTrue(retry.isEnabled)
                guildShot("Festival nearby permission recovery")
                retry.tap()
                XCTAssertTrue(app.descendants(matching:.any).matching(identifier:"checkin.nearby.loading").firstMatch.waitForExistence(timeout:3))
                XCTAssertTrue(denied.waitForExistence(timeout:12))
            } else {
                XCTAssertTrue(app.staticTexts["No Active Festivals Nearby"].waitForExistence(timeout:12))
                guildShot("Festival nearby no eligible choices")
            }
            XCTAssertTrue(picker.waitForExistence(timeout:5))
            XCTAssertTrue(picker.isEnabled,"The manual choice remains available if location is denied or nothing qualifies")
            XCTAssertFalse(app.buttons["checkin.submit"].exists)
            XCTAssertFalse(app.buttons["checkin.nearby.901"].exists || app.buttons["checkin.nearby.902"].exists)
            waitValue("ui.action-count","0")
            app.navigationBars["Festival Check-In"].buttons["Close"].tap()
            XCTAssertEqual(app.staticTexts["ui.fixture-transport"].value as? String,"0")
            app.terminate()
        }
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
    func testExistingScheduleDraftReopensWithOriginalSeason() {
        launch("schedule-existing"); openFestivalEditor(); tapVisible("festival.edit-schedule")
        XCTAssertTrue(app.staticTexts["Fixture schedule unavailable"].waitForExistence(timeout: 5)); app.buttons["Retry"].tap()
        let picker = app.buttons["schedule.season-picker"]
        XCTAssertTrue(picker.waitForExistence(timeout: 10)); picker.tap(); app.buttons["Fixture existing season"].tap()
        enter("schedule.input.Source URL", "https://organizer.example.invalid/dates")
        enter("schedule.evidence-excerpt", "Fixture announcement.")
        XCTAssertTrue(app.buttons["Use Changes"].isEnabled); app.buttons["Use Changes"].tap()
        XCTAssertTrue(app.navigationBars["Edit Festival"].waitForExistence(timeout: 5))
        tapVisible("festival.edit-schedule")
        XCTAssertTrue(picker.waitForExistence(timeout: 10))
        // Native menu labels include the selected season; the value may be empty.
        XCTAssertEqual(picker.label, "Season, Fixture existing season")
        XCTAssertTrue(picker.staticTexts["Fixture existing season"].exists)
        XCTAssertFalse(picker.isEnabled)
        XCTAssertTrue(app.buttons["Use Changes"].isEnabled)
        guildShot("Existing schedule draft restored")
        app.navigationBars["Schedule"].buttons["Cancel"].tap()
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
    func testPublishedScheduleKeepsConfirmedOpeningsAcrossRefreshFailure() {
        launch("schedule-warm")
        let disclosure = app.buttons["schedule.disclosure"]
        XCTAssertTrue(disclosure.waitForExistence(timeout: 10)); disclosure.tap()
        XCTAssertTrue(app.staticTexts["Cancelled"].waitForExistence(timeout: 5))
        waitValue("ui.schedule-reads", "1")
        backgroundRenfoAndResume()
        waitValue("ui.schedule-reads", "2")
        XCTAssertTrue(app.staticTexts["Schedule may be outdated"].waitForExistence(timeout: 10))
        XCTAssertTrue(disclosure.exists)
        XCTAssertTrue(app.staticTexts["Cancelled"].exists, "Confirmed openings collapsed or disappeared during failed refresh")
        let stale = XCTAttachment(screenshot: app.screenshot())
        stale.name = "Festival schedule retained after refresh failure"; stale.lifetime = .keepAlways; add(stale)
        app.buttons["Retry schedule"].tap()
        waitValue("ui.schedule-reads", "3")
        XCTAssertTrue(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: disclosure)], timeout: 10) == .completed)
        XCTAssertFalse(app.staticTexts["Cancelled"].exists, "Confirmed empty refresh retained obsolete schedule")
        XCTAssertFalse(app.staticTexts["Schedule may be outdated"].exists)
        let cleared = XCTAttachment(screenshot: app.screenshot())
        cleared.name = "Festival schedule fresh empty result"; cleared.lifetime = .keepAlways; add(cleared)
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
        XCTAssertTrue(app.navigationBars["Account"].waitForExistence(timeout:10))
        let formerRole=app.staticTexts["Editor"]
        // The previous navigation stack can retain an accessibility element
        // with no activation point; assert no role exposure in visible Account.
        if formerRole.exists {
            XCTAssertTrue(formerRole.frame.isEmpty || !app.frame.intersects(formerRole.frame),"Previous Settings role must not appear in Account")
        }
        XCTAssertTrue(app.buttons["account.badges"].exists)
        XCTAssertFalse(app.buttons["\(festival), attended 2026, 2025"].exists)
        app.buttons["Edit"].tap()
        XCTAssertTrue(app.navigationBars["Edit Account"].waitForExistence(timeout:10))
        XCTAssertFalse(app.navigationBars["Account"].exists)
        app.buttons["Cancel"].tap()
        let badges = app.buttons["account.badges"]
        scrollTo(badges);badges.tap()
        XCTAssertTrue(app.navigationBars["Badges"].waitForExistence(timeout:10))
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
}
