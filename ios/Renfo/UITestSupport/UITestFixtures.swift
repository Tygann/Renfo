#if DEBUG && targetEnvironment(simulator)
import Foundation
import SwiftUI
import Supabase
import CoreLocation

// Explicit UI-test launches only. No fixtures, storage overrides, or alternate
// entry point are compiled into Release builds or physical-device builds.
enum UITestFixtures {
    static let enabled = ProcessInfo.processInfo.arguments.contains("--renfo-ui-tests")
    static let scenario = ProcessInfo.processInfo.environment["RENFO_UI_TEST_SCENARIO"] ?? "guest"
    static let tabsLayout = enabled && ProcessInfo.processInfo.environment["RENFO_UI_TEST_TABS"] == "1"
    static let tabsMapMarker = tabsLayout && ProcessInfo.processInfo.environment["RENFO_UI_TABS_MAP_MARKER"] == "1"
    static let tabsEmptyFriends = tabsLayout && ProcessInfo.processInfo.environment["RENFO_UI_TABS_EMPTY_FRIENDS"] == "1"
    static let tabsFriendHub = tabsLayout && ProcessInfo.processInfo.environment["RENFO_UI_TABS_FRIEND_HUB"] == "1"
    static let tabsFriendFocus = tabsLayout && ProcessInfo.processInfo.environment["RENFO_UI_TABS_FRIEND_FOCUS"] == "1"
    static let holdFirstGuildSwitch = enabled && scenario == "guild-primary-route-paginated" && ProcessInfo.processInfo.environment["RENFO_UI_HOLD_FIRST_GUILD_SWITCH"] == "1"
    static let holdWeatherResponse = enabled && ProcessInfo.processInfo.environment["RENFO_UI_WEATHER_STABILITY"] == "1"
    static let holdPrimaryRoute = enabled && scenario.hasPrefix("guild-primary-route-") && ProcessInfo.processInfo.environment["RENFO_UI_HOLD_PRIMARY_ROUTE"] == "1"
    static let contributionDirectory: URL = {
        let raw = ProcessInfo.processInfo.environment["RENFO_UI_TEST_RUN_ID"] ?? ""
        let id = UUID(uuidString: raw) ?? UUID()
        return FileManager.default.temporaryDirectory.appending(path: "RenfoUITests/\(id.uuidString)")
    }()
    static let contributionDefaults:UserDefaults = {
        let defaults=UserDefaults(suiteName:"RenfoUITests.\(contributionDirectory.lastPathComponent)")!
        if scenario=="festival-distance-persisted" {defaults.set("distance",forKey:"sortOption")}
        if tabsLayout {defaults.set(1,forKey:"defaultView")}
        return defaults
    }()
    static var savedContribution: FestivalContributionService.Pending? {
        let scope = scenario.hasPrefix("creation-") ? "create.0" : "edit.901"
        let file = contributionDirectory.appending(path: "\(userID).\(scope).plist")
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? PropertyListDecoder().decode(FestivalContributionService.Pending.self, from: data)
    }
    static let resumingContribution = savedContribution != nil
    static let userID = "11111111-1111-4111-8111-111111111111"
    static var unifiedEditorDetailReads: Int { UITestURLProtocol.unifiedEditorDetailReadCount() }
    @MainActor static func recordAccountPathDepth(_ depth:Int) {
        guard enabled,scenario.hasPrefix("guild-primary-route-") else{return}
        let monitor=UITestNetworkMonitor.shared
        if monitor.accountPathDepths.last != depth {monitor.accountPathDepths.append(depth)}
        if holdPrimaryRoute { UITestURLProtocol.recordPrimaryRouteDepth(depth) }
    }
    static let festivalName = "Fixture Renaissance Festival with a Long Name"
    static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [UITestURLProtocol.self]
        return URLSession(configuration: config)
    }()
    static func authClient() -> SupabaseClient {
        _ = URLProtocol.registerClass(UITestURLProtocol.self)
        return SupabaseClient(supabaseURL: URL(string: "https://auth.renfo.invalid")!, supabaseKey: "ui-fixture-key",
            options: .init(auth: .init(storage: UITestMemoryStorage(), autoRefreshToken: false, emitLocalSessionAsInitialSession: true), global: .init(session: session)))
    }
    static var festival: Festival {
        var result=Festival(id: 901, name: festivalName, abbreviation: "", state: "TX", stateName: "Texas", modified: .distantPast, badgeKey: scenario == "badge-gallery" ? "badges/fixture-artwork.png" : nil)
        if tabsMapMarker {result.latitude=30.003;result.longitude = -97.006}
        if scenario == "attendance" {result.discontinued=false}
        if tabsFriendFocus {result.latitude=30.2;result.longitude = -97.2}
        return result
    }
    static var catalogFilterFestivals:[Festival] {
        var ash=festival;ash.name="Ashen Faire";ash.city="Denton";ash.state="TX";ash.stateName="TX"
        ash.latitude=30.01;ash.longitude = -97.01;ash.dateBegin="2099-01-01";ash.dateEnd="2099-02-01";ash.discontinued=false
        var birch=ash;birch.id=903;birch.name="Birch Faire";birch.city="Salem";birch.state="OR";birch.stateName="Oregon"
        birch.latitude=30.03;birch.longitude = -96.99;birch.dateBegin="2000-01-01";birch.dateEnd="2000-02-01"
        var closed=birch;closed.id=904;closed.name="Closed Faire";closed.city="Olympia";closed.state="WA";closed.stateName="Washington"
        closed.latitude=29.99;closed.longitude = -96.98;closed.discontinued=true
        return [ash,birch,closed]
    }
    static func prepareUploads() async throws {
        guard savedContribution == nil else { return }
        let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/wAAAABJRU5ErkJggg==")!
        let body = try JSONEncoder().encode(FestivalEditSubmissionPayload(festivalId: 901,
            proposedChanges: ["website": .string("https://organizer.example.invalid")], submissionNotes: "", hasAssetUploads: true))
        do {
            try await FestivalContributionService.shared.submit(body: body,
                uploads: [.init(kind: .logo, filename: "Fixture.png", contentType: "image/png", data: png),
                          .init(kind: .map, filename: "Fixture-map.png", contentType: "image/png", data: png)],
                userID: userID, kind: .edit, festivalID: 901, tokenProvider: { _ in "ui-fixture-token" })
        } catch APIError.http(503, _) {
            guard let saved = savedContribution, saved.submissionID != nil,
                  saved.uploads.map(\.kind) == [.map] else { throw APIError.invalidResponse }
            return
        }
        throw APIError.invalidResponse
    }
    static func validScheduleBody(_ data: Data) -> Bool {
        guard let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              payload["festivalId"] as? Int == 901,
              let schedule = payload["scheduleProposal"] as? [String: Any],
              schedule["expectedVersion"] as? Int == 14,
              let season = schedule["season"] as? [String: Any],
              season["label"] as? String == "Fixture 2027 Season", season["year"] as? Int == 2027,
              season["timezone"] as? String == "America/Chicago",
              let dates = schedule["dates"] as? [[String: Any]], dates.count == 1,
              let first = dates[0]["startDate"] as? String, first.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil,
              dates[0]["endDate"] as? String == first,
              let time = dates[0]["openingTime"] as? String, time.range(of: #"^\d{2}:\d{2}:\d{2}$"#, options: .regularExpression) != nil,
              dates[0]["closingTime"] is NSNull,
              let evidence = schedule["evidence"] as? [[String: Any]], evidence.count == 1,
              evidence[0]["url"] as? String == "https://organizer.example.invalid/dates",
              evidence[0]["excerpt"] as? String == "Fixture announcement." else { return false }
        return true
    }
    static var cropImage: UIImage {
        UIGraphicsImageRenderer(size: CGSize(width: 900, height: 600)).image { context in
            UIColor.systemGreen.setFill(); context.fill(CGRect(x: 0, y: 0, width: 900, height: 600))
            UIColor.systemYellow.setFill(); context.fill(CGRect(x: 300, y: 0, width: 300, height: 600))
            UIColor.systemBlue.setFill(); context.fill(CGRect(x: 600, y: 0, width: 300, height: 600))
        }
    }
    static let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/wAAAABJRU5ErkJggg==")!
    static let seasonID = "33333333-3333-4333-8333-333333333333"
    static let createID = "44444444-4444-4444-8444-444444444444"
    static var seasonsJSON: String {
        """
        {"items":[{"id":"\(seasonID)","label":"Fixture existing season","year":2027,"start_date":"2027-10-09","end_date":"2027-10-10","date_status":"confirmed","event_status":"scheduled","schedule_completeness":"complete","timezone":"America/Chicago","needs_review":false}],"nextOffset":null,"scheduleVersion":14}
        """
    }
    static var openingsJSON: String {
        """
        {"items":[{"id":77,"start_date":"2027-10-09","end_date":"2027-10-09","opening_time":"10:00:00","closing_time":null,"event_type":"general_admission","event_status":"\(["schedule-display", "schedule-warm"].contains(scenario) ? "cancelled" : "scheduled")","admission_type":"unknown","theme":"Fixture opening"}],"nextOffset":null}
        """
    }
    static var nearbyCheckInFestivals: [Festival] {
        let day=DateFormatter()
        day.calendar=Calendar.current;day.locale=Locale(identifier:"en_US_POSIX");day.dateFormat="yyyy-MM-dd"
        let start=day.string(from:Date().addingTimeInterval(-172800))
        let end=day.string(from:Date().addingTimeInterval(172800))
        var nearest=festival
        nearest.id=901;nearest.name=festivalName;nearest.latitude=30;nearest.longitude = -97
        nearest.dateBegin=start;nearest.dateEnd=end;nearest.discontinued=false
        var second=nearest
        second.id=902;second.name="A Nearby Fixture Faire";second.latitude=30.005
        var closed=nearest
        closed.id=903;closed.name="Closed Fixture Faire";closed.dateBegin="2000-01-01";closed.dateEnd="2000-01-02"
        var discontinued=nearest
        discontinued.id=904;discontinued.name="Discontinued Fixture Faire";discontinued.discontinued=true
        var far=nearest
        far.id=905;far.name="Far Fixture Faire";far.latitude=31
        var unknown=nearest
        unknown.id=906;unknown.name="Unknown Location Fixture Faire";unknown.latitude=nil
        if scenario == "checkin-nearby-empty" { return [closed,discontinued,far,unknown] }
        return [second,closed,discontinued,far,unknown,nearest]
    }

    static func location() throws -> CLLocation {
        if scenario == "people-denied-map" { throw FixtureFailure(message: "Location permission is denied. You can still use Renfo without sharing.") }
        if ["checkin-denied", "checkin-nearby-denied"].contains(scenario) { throw FixtureFailure(message: "Allow location access for Renfo in Settings to check in.") }
        if scenario == "checkin-timeout" { throw FixtureFailure(message: "Location took too long. Try again outdoors with Location Services enabled.") }
        return CLLocation(coordinate: .init(latitude: 30, longitude: -97), altitude: 0, horizontalAccuracy: 5, verticalAccuracy: 5, timestamp: Date())
    }
    private struct FixtureFailure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }
    static func prepareCreate() async throws {
        guard savedContribution == nil else { return }
        let body = try JSONEncoder().encode(FestivalCreateSubmissionPayload(proposedFestival: ["name": .string("Fixture New Festival"), "address": .string("123 Fixture Lane"), "city": .string("Austin"), "state": .string("TX"), "zip": .string("78701")], submissionNotes: ""))
        do {
            try await FestivalContributionService.shared.submit(body: body, uploads: [.init(kind: .map, filename: "Fixture-map.png", contentType: "image/png", data: png)], userID: userID, kind: .create, festivalID: nil, tokenProvider: { _ in "ui-fixture-token" })
        } catch APIError.http(503, _) {
            guard savedContribution?.uncertainCreate == true else { throw APIError.invalidResponse }
            return
        }
        throw APIError.invalidResponse
    }
    static var sessionJSON: String {
        """
        {"access_token":"ui-fixture-token","token_type":"bearer","expires_in":3600,"expires_at":\(Int(Date().timeIntervalSince1970) + 3600),"refresh_token":"ui-fixture-refresh","user":{"id":"\(userID)","aud":"authenticated","role":"authenticated","email":"fixture@example.invalid","app_metadata":{},"user_metadata":{},"created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z"}}
        """
    }
    static var profileJSON: String {
        """
        {"id":"\(userID)","username":"Fixture User","email":"fixture@example.invalid","role":"\(scenario == "badge-gallery" ? "admin" : scenario.hasPrefix("review") ? "editor" : "user")","avatar_url":null}
        """
    }
    static var submissionsJSON: String {
        """
        [{"id":"22222222-2222-4222-8222-222222222222","festivalId":901,"festival":{"name":"\(festivalName)"},"status":"pending","createdAt":"2026-10-01T12:00:00Z","submittedBy":"\(userID)","submitter":{"username":"Fixture User"},"proposedChanges":{"website":"https://organizer.example.invalid"},"submissionNotes":"Fixture proposal notes","assets":[]}]
        """
    }
    static var badgesJSON: String {
        """
        [{"festivalId":901,"festival":{"id":901,"name":"\(festivalName)","state":"TX","abbreviation":""},"attendanceYears":[2026,2025],"earnedCount":2,"firstEarnedAt":"2025-10-10T15:00:00Z","lastEarnedAt":"2026-10-10T15:00:00Z","checkIns":[{"id":"fixture-2026","attendanceYear":2026,"checkedInAt":"2026-10-10T15:00:00Z","checkedInLocalDate":"2026-10-10","validationMethod":"geofence"},{"id":"fixture-2025","attendanceYear":2025,"checkedInAt":"2025-10-10T15:00:00Z","checkedInLocalDate":"2025-10-10","validationMethod":"geofence"}]}]
        """
    }
}

private final class UITestMemoryStorage: AuthLocalStorage, @unchecked Sendable {
    private let lock = NSLock()
    private var values: [String: Data] = [:]
    func store(key: String, value: Data) throws { lock.lock(); defer { lock.unlock() }; values[key] = value }
    func retrieve(key: String) throws -> Data? { lock.lock(); defer { lock.unlock() }; return values[key] }
    func remove(key: String) throws { lock.lock(); defer { lock.unlock() }; values[key] = nil }
}

@MainActor private final class UITestNetworkMonitor: ObservableObject {
    static let shared = UITestNetworkMonitor()
    @Published var unexpectedRequests = 0
    @Published var tagChecks = ""
    @Published var scheduleReads = 0
    @Published var weatherReads = 0
    @Published var notificationAvailabilityReads=0
    @Published var accountPathDepths:[Int] = []
    @Published var firstGuildSwitchGate = "waiting"
    @Published var actions = 0
    @Published var socialFriendReads = 0
    @Published var socialFriendCompleted = 0
    @Published var socialGuildReads = 0
    @Published var socialGuildCompleted = 0
    @Published var badgeIntentWrites = 0
    @Published var guildPortraitReads = 0
    @Published var requests = "0:0:0:0"
    @Published var journalPending = UITestFixtures.savedContribution != nil
    @Published var contributionKey = UITestFixtures.savedContribution?.key.uuidString ?? "none"
    @Published var distanceSettingsRequests=0
}

/// Simulator-only diagnostic, separate from the browser and its toolbar.
/// The UI test proves the native submenu remains usable while heading
/// notifications actually advance, not just with an idle fake location.
private struct UITestMenuHeadingProbe: View {
    @ObservedObject private var location = LocationManager.shared
    var body: some View {
        Text("Fixture heading samples")
            .font(.caption2)
            .accessibilityIdentifier("ui.fixture-heading-samples")
            .accessibilityValue(String(location.fixtureMenuHeadingSamples))
    }
}

/// Safe injected CoreLocation outcomes and native Settings interception for
/// the actual FestivalView. Only synthetic simulator scenarios expose this.
private struct UITestCatalogLocationControls:View {
    @ObservedObject private var location=LocationManager.shared
    @ObservedObject private var monitor=UITestNetworkMonitor.shared
    var body:some View {
        VStack(spacing:2) {
            Text("Location permission requests").accessibilityIdentifier("ui.catalog-permission-requests")
                .accessibilityValue(String(location.fixtureCatalogAuthorizationRequests))
            Text("Location fix requests").accessibilityIdentifier("ui.catalog-location-requests")
                .accessibilityValue(String(location.fixtureCatalogLocationRequests))
            Text("Location settings requests").accessibilityIdentifier("ui.catalog-settings-requests")
                .accessibilityValue(String(monitor.distanceSettingsRequests))
            if UITestFixtures.scenario=="festival-distance-permission" {
                HStack {
                    Button("Allow") {location.fixtureSetCatalogAuthorization(.authorizedWhenInUse)}
                        .accessibilityIdentifier("ui.catalog.allow")
                    Button("Deny") {location.fixtureSetCatalogAuthorization(.denied)}
                        .accessibilityIdentifier("ui.catalog.deny")
                    Button("Fail") {location.fixtureFailCatalogLocation()}
                        .accessibilityIdentifier("ui.catalog.fail")
                    Button("Fix") {location.fixtureDeliverCatalogLocation()}
                        .accessibilityIdentifier("ui.catalog.fix")
                        .accessibilityValue(location.catalogCoordinate == nil ? "No fix" : "Valid fix")
                }.buttonStyle(.borderless)
            }
        }.font(.caption2).dynamicTypeSize(.large)
    }
}

private final class UITestURLProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    private static var profileReads = 0
    private static var socialProfileRevision=0
    private static var socialProfilePersona=""
    private static var socialProfileShared=false
    private static var socialProfileVisits=false
    private static var socialProfileSaveID:String?
    private static var socialProfileWrites=0
    private static var socialProfilePeerReads=0
    private static var proposalKey = UITestFixtures.savedContribution?.key.uuidString
    private static var proposalBody = UITestFixtures.savedContribution?.body
    private static var proposalPosts = 0
    private static var logoPosts = 0
    private static var mapPosts = 0
    private static var scheduleVerified = false
    private static var actions = 0
    private static var username = "Fixture User"
    private static var hasAvatar = false
    private static var avatarPosts = 0
    private static var usernamePatches = 0
    private static var historyReads = 0
    private static var checkInPosts = 0
    private static var friendRequestID: String?
    private static var titleValue: String?
    private static var titleAttempts = 0
    private static var titleReceipt: [String:Any]?
    private static var titleOwnValue: String?
    private static var titleRevoked = false
    private static var guildRequestID: String?
    private static var guildRequests = 0
    private static var guildTagChecks: [String:Int] = [:]
    private static var directorySearches: [String:Int] = [:]
    private static var directoryRequestID: String?
    private static var directoryRequestAttempts=0
    private static var directoryPending=false
    private static var directoryHidden=false
    private static var directoryRevoked=false
    private static var directoryReportID:String?
    private static var directoryReportAttempts=0
    private static var directoryDiscoverable=false
    private static var directoryVisibilityID:String?
    private static var directoryVisibilityAttempts=0
    private static var directoryApproved=false
    private static var directoryDeclined=false
    private static var directoryAdminRevoked=false
    private static var guildRejectedRequestID:String?
    private static var guildPrimary: String?
    private static var guildBadgeVisible = false
    private static var guildTag = "FIX1"
    private static var guildName = "Fixture Guild"
    private static var guildDescription = ""
    private static var guildEditReceiptBody: Data?
    private static var unifiedPostWriteDetailReads = 0
    private static var unifiedWrites = 0
    private static var unifiedRevalidationDetailReads = 0
    private static var unifiedEditorDetailReads = 0
    static func unifiedEditorDetailReadCount() -> Int {
        lock.lock();defer { lock.unlock() };return unifiedEditorDetailReads
    }
    private static var guildInviteRequestID:String?
    private static var guildInviteRequests=0
    private static var guildInvitePending=false
    private static var guildIdentityRequestID: String?
    private static var guildIdentityRequests = 0
    private static var guildCrest = "oak"
    private static var guildEmblemColor = "forest"
    private static var guildEmblemShape = "shield"
    private static var guildJoined = false
    private static var guildListReads = 0
    private static var guildPostCreateRefreshFailed = false
    private static var guildPreviewed = false
    private static var guildAcceptRequestID: String?
    private static var guildAcceptRequests = 0
    private static var guildDirectResponded = false
    private static var guildPeerBlocked = false
    private static var guildAnnouncementEnabled=false
    private static var guildAnnouncementRevision=0
    private static var guildAnnouncementFirstID:String?
    private static var guildAnnouncementWrites=0
    private static var guildFeedTransitionReads = 0
    private static var guildFeedCreateID: String?
    private static var guildFeedCreateRequestID: String?
    private static var guildFeedCreateRequests = 0
    private static var guildPhotoID:String?
    private static var guildPhotoBytes:Data?
    private static var guildPhotoUploadRequests=0
    private static var guildPhotoPostID:String?
    private static var guildPhotoPostReceipt:String?
    private static var guildPhotoPostRequests=0
    private static var guildReaction: String?
    private static var guildReactionRequests = 0
    private static var guildReactionFirstRequestID: String?
    private static var guildEventTransitionReads = 0
    private static var coordinationRSVP:String?
    private static var coordinationShared=false
    private static var guildReportRequests = 0
    private static var guildReportRequestID: String?
    private static var attendanceReads=0
    private static var attendanceMine:String?
    private static var attendanceRequests:[String:String]=[:]
    private static var attendanceInterrupted=false
    private static var friendRequests = 0
    private static var friendStatus: String?
    private static var friendDiscoverable = false
    private static var friendSearchErrors = 0
    private static var resumedSearches = 0
    private static var socialFriendReads = 0
    private static var socialGuildReads = 0
    private static var socialSignIns = 0
    private static var privacyBadgeReads = 0
    private static var privacyDiscoveryWrites = 0
    private static var privacyBadgeWrites = 0
    private static var privacyBadgeRequestID: String?
    private static var badgeIntentKeys=Set<String>()
    private static var badgeIntentPrimarySwitched=false
    private static let socialOtherOwner = "88888888-8888-4888-8888-888888888888"
    private static var meetupID: String?
    private static var partyMeetingRevision="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    private static var partyArrivalRevision="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    private static var partyMeetingPoint:[String:Any]?
    private static var partyPointWrites=0
    private static var partyArrived=false
    private static var meetupSharing = false
    private static var peopleSharing = false
    private static var tabsAvailabilityReads = 0
    private static var fixtureMessageID: String?
    private static var fixtureMessageSends=0
    private static var fixtureMessageRead=false
    private static var fixtureMessageMuted=false
    private static var fixtureMessageReported=false
    private static var tabsFriendAccepted = false
    private static var tabsFocusRevoked=false
    static func revokeFixtureFriendFocus() {lock.lock();tabsFocusRevoked=true;lock.unlock()}
    private static var tabsFriendAcceptReceipt: String?
    private static var partyPreviewed = false
    private static var partyInvited = false
    private static var statuses: [String: String] = [:]
    private static var scheduleReads = 0
    private static func profile() -> String {
        lock.lock(); defer { lock.unlock() }
        var object = (try! JSONSerialization.jsonObject(with: Data(UITestFixtures.profileJSON.utf8))) as! [String: Any]
        object["username"] = username
        if (UITestFixtures.scenario.hasPrefix("social-navigation-") || UITestFixtures.scenario.hasPrefix("account-privacy-") || UITestFixtures.scenario == "guild-directory-background"), socialSignIns > 1 {
            object["id"] = socialOtherOwner
            object["username"] = "Fixture Second Account"
        }
        if hasAvatar {
            object["avatar_url"] = "https://assets.renfo.invalid/avatar.png"
        }
        return String(decoding: try! JSONSerialization.data(withJSONObject: object), as: UTF8.self)
    }
    private static func history() -> String {
        lock.lock(); defer { lock.unlock() }
        var rows = (try! JSONSerialization.jsonObject(with: Data(UITestFixtures.submissionsJSON.utf8))) as! [[String: Any]]
        if UITestFixtures.scenario == "review-bulk" {
            var second = rows[0]; second["id"] = "55555555-5555-4555-8555-555555555555"; second["festivalId"] = 902; second["festival"] = ["name": "Fixture Second Festival"]
            rows.append(second)
        }
        for i in rows.indices {
            let id = rows[i]["id"] as! String
            rows[i]["status"] = statuses[id] ?? (UITestFixtures.scenario == "history-feedback" ? "rejected" : "pending")
            if rows[i]["status"] as? String != "pending" { rows[i]["reviewNotes"] = "Fixture reviewer feedback" }
        }
        return String(decoding: try! JSONSerialization.data(withJSONObject: rows), as: UTF8.self)
    }
    private static func creates() -> String {
        guard UITestFixtures.scenario == "creation-recovery" else { return "[]" }
        let row: [String: Any] = ["id": UITestFixtures.createID, "status": "pending", "createdAt": ISO8601DateFormatter().string(from: Date()), "submittedBy": UITestFixtures.userID, "proposedChanges": ["name": "Fixture New Festival", "address": "123 Fixture Lane"], "submissionNotes": ""]
        return String(decoding: try! JSONSerialization.data(withJSONObject: [row]), as: UTF8.self)
    }
    private var work: DispatchWorkItem?
    private var socialRead: (path: String, number: Int)?
    private var socialAvailability = false
    private var guildFeedTransitionDelay: Double?
    private var guildEventTransitionDelay: Double?
    private var tagCheckDelay: Double?
    private var primaryRouteDelay: Double?
    private var badgeIntentDelay:Double?
    private static var primaryRouteVisited=false
    private static var knownPrimaryDetailReads=0
    // This controlled test transport is enabled only by the one native-entry
    // selector. Real app timeouts and the ordinary switcher tests stay intact.
    private var holdPrimaryDetail=false
    private static var primaryRouteDepth=0
    private static var primaryRouteReleased=false
    private static var firstGuildSwitchStarted=false
    private static var heldPrimaryDetails:[DispatchWorkItem]=[]
    private static var weatherReleased=false
    private static var weatherReads=0
    private static var heldWeatherResponses:[DispatchWorkItem]=[]
    static func releaseWeatherResponse() {
        lock.lock();weatherReleased=true
        let items=heldWeatherResponses;heldWeatherResponses=[];lock.unlock()
        for item in items {DispatchQueue.global().async(execute:item)}
    }
    private static func enqueueWeatherResponse(_ item:DispatchWorkItem)->Bool {
        lock.lock();defer{lock.unlock()}
        guard !weatherReleased else{return false}
        heldWeatherResponses.append(item);return true
    }
    static func recordPrimaryRouteDepth(_ depth:Int) {
        lock.lock();defer{lock.unlock()}
        if depth==2 && primaryRouteDepth != 2 {primaryRouteReleased=false}
        primaryRouteDepth=depth
    }
    static func releasePrimaryDetails() {
        lock.lock();primaryRouteReleased=true
        let work=heldPrimaryDetails;heldPrimaryDetails=[];lock.unlock()
        for item in work {DispatchQueue.global().async(execute:item)}
    }
    private static func enqueuePrimaryDetail(_ item:DispatchWorkItem)->Bool {
        lock.lock();defer{lock.unlock()}
        guard !primaryRouteReleased else{return false}
        heldPrimaryDetails.append(item);return true
    }
    private var directoryOffline=false
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        guard let url = request.url else { return }
        let method = request.httpMethod ?? "GET"
        if method=="GET",["guild-primary-route-known","guild-primary-route-cross-section-denied"].contains(UITestFixtures.scenario),
           url.host == RenfoAPIConfig.apiBaseURL.host,url.path=="/api/avatars/22222222-2222-4222-8222-222222222222" {
            Task { @MainActor in UITestNetworkMonitor.shared.guildPortraitReads += 1 }
            client?.urlProtocol(self,didReceive:HTTPURLResponse(url:url,statusCode:200,httpVersion:nil,headerFields:["Content-Type":"image/png","Cache-Control":"no-store"])!,cacheStoragePolicy:.notAllowed)
            // Distinct synthetic pink portrait; no real avatar, and no
            // HTTP cache. Native raster proof verifies the actual decoded
            // image rather than merely observing the network counter.
            let portrait=Data(base64Encoded:"iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGUlEQVR4nGN8pzyFgRTARJLqUQ2jGoaUBgA6uwHF96K89gAAAABJRU5ErkJggg==")!
            client?.urlProtocol(self,didLoad:portrait)
            client?.urlProtocolDidFinishLoading(self)
            return
        }
        if method=="GET",UITestFixtures.scenario=="friends-management",ProcessInfo.processInfo.environment["RENFO_UI_GUILD_PHOTO"]=="1",
           url.host == RenfoAPIConfig.apiBaseURL.host,url.path.hasPrefix("/api/guild-photo/"),request.value(forHTTPHeaderField:"Authorization")=="Bearer ui-fixture-token" {
            Self.lock.lock()
            let permitted=Self.guildPhotoPostRequests==2 && url.lastPathComponent==Self.guildPhotoID
            Self.lock.unlock()
            if permitted {
                let bytes=Data(base64Encoded:"UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoIAAgAAUAmJaACdLoAA5gA/vNpl9ahGHM5v/tof/rQ//Wh/2QAAA==")!
                client?.urlProtocol(self,didReceive:HTTPURLResponse(url:url,statusCode:200,httpVersion:nil,headerFields:["Content-Type":"image/webp","Cache-Control":"private, no-store"])!,cacheStoragePolicy:.notAllowed)
                client?.urlProtocol(self,didLoad:bytes);client?.urlProtocolDidFinishLoading(self);return
            }
        }
        if method == "GET", (url.host == "assets.renfo.invalid" && url.path == "/avatar.png") || (UITestFixtures.scenario == "badge-gallery" && url.host == RenfoAPIConfig.assetsBaseURL.host && url.lastPathComponent == "fixture-artwork.png") {
            client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "image/png"])!, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: UITestFixtures.png)
            client?.urlProtocolDidFinishLoading(self)
            return
        }
        let path = url.path
        var status = 200
        var body: String
        if url.host == "auth.renfo.invalid", path == "/auth/v1/token", method == "POST" {
            if UITestFixtures.scenario.hasPrefix("social-navigation-") || UITestFixtures.scenario.hasPrefix("account-privacy-") || UITestFixtures.scenario == "guild-directory-background" {
                Self.lock.lock()
                if URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.contains(where: { $0.name == "grant_type" && $0.value == "password" }) == true {
                    Self.socialSignIns += 1
                }
                let otherOwner = Self.socialSignIns > 1
                Self.lock.unlock()
                body = otherOwner ? UITestFixtures.sessionJSON.replacingOccurrences(of: UITestFixtures.userID, with: Self.socialOtherOwner) : UITestFixtures.sessionJSON
            } else { body = UITestFixtures.sessionJSON }
        } else if url.host == "auth.renfo.invalid", path == "/auth/v1/logout", method == "POST" {
            body = "{}"
        } else if url.host == RenfoAPIConfig.apiBaseURL.host, path == "/api/profile", ["GET", "POST"].contains(method) {
            Self.lock.lock(); Self.profileReads += 1; let read = Self.profileReads; Self.lock.unlock()
            if UITestFixtures.scenario == "profile-retry" && read == 1 {
                status = 503; body = "{\"message\":\"Fixture profile unavailable\"}"
            } else { body = Self.profile() }
        } else if url.host == "auth.renfo.invalid", path == "/auth/v1/user", method == "PUT", UITestFixtures.scenario == "account-password" {
            let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any]
            if object?["password"] as? String != "fixture-new-password" { status = 599 }
            body = String(decoding: try! JSONSerialization.data(withJSONObject: (try! JSONSerialization.jsonObject(with: Data(UITestFixtures.sessionJSON.utf8)) as! [String: Any])["user"]!), as: UTF8.self)
            recordAction()
        } else if url.host == RenfoAPIConfig.apiBaseURL.host, request.value(forHTTPHeaderField: "Authorization") == "Bearer ui-fixture-token",
                  ["PATCH", "POST", "DELETE"].contains(method), let response = fixtureAction(path: path, method: method) {
            status = response.0; body = response.1
        } else if method == "POST", url.host == RenfoAPIConfig.apiBaseURL.host,
                  ["contribution-schedule", "contribution-edit-retry", "contribution-upload-retry"].contains(UITestFixtures.scenario),
                  request.value(forHTTPHeaderField: "Authorization") == "Bearer ui-fixture-token" {
            Self.lock.lock()
            if path == "/api/festival-edits", let key = request.value(forHTTPHeaderField: "Idempotency-Key"), UUID(uuidString: key) != nil {
                let data = requestData()
                if let prior = Self.proposalKey, (prior != key || Self.proposalBody != data) {
                    status = 599; body = "{\"message\":\"Retry changed the original proposal\"}"
                } else {
                    Self.proposalKey = key; Self.proposalBody = data; Self.proposalPosts += 1
                    if UITestFixtures.scenario == "contribution-schedule" {
                        Self.scheduleVerified = UITestFixtures.validScheduleBody(data)
                        if !Self.scheduleVerified { status = 599 }
                    }
                    if UITestFixtures.scenario == "contribution-edit-retry", !UITestFixtures.resumingContribution, Self.proposalPosts == 1 {
                        status = 503; body = "{\"message\":\"Fixture response interrupted\"}"
                    } else { body = "{\"id\":\"\(key)\",\"status\":\"pending\"}" }
                }
            } else if let key = Self.proposalKey, path.lowercased() == "/api/festival-edits/\(key.lowercased())/assets",
                      UITestFixtures.scenario == "contribution-upload-retry" {
                let multipart = String(decoding: requestData(), as: UTF8.self)
                let kind: String
                if multipart.contains("\r\n\r\nlogo\r\n") { kind = "logo"; Self.logoPosts += 1 }
                else if multipart.contains("\r\n\r\nmap\r\n") { kind = "map"; Self.mapPosts += 1 }
                else { kind = "unexpected"; status = 599 }
                if kind == "map", !UITestFixtures.resumingContribution, Self.mapPosts == 1 {
                    status = 503; body = "{\"message\":\"Fixture map upload interrupted\"}"
                } else {
                    body = "{\"assetType\":\"\(kind)\",\"status\":\"uploaded\",\"previewPath\":\"/api/submission-assets/edit/\(key.lowercased())/\(kind)\"}"
                }
            } else { status = 599; body = "{\"message\":\"Unexpected fixture write\"}" }
            let counts = "\(Self.proposalPosts):\(Self.logoPosts):\(Self.mapPosts):\(Self.scheduleVerified ? 1 : 0)"
            let key = Self.proposalKey ?? "none"
            Self.lock.unlock()
            Task { @MainActor in
                UITestNetworkMonitor.shared.requests = counts
                UITestNetworkMonitor.shared.contributionKey = key
            }
        } else if method == "GET", url.host == RenfoAPIConfig.apiBaseURL.host {
            switch path {
            case "/api/festival-badges":
                Self.lock.lock(); Self.privacyBadgeReads += 1
                let first = Self.privacyBadgeReads == 1, other = Self.socialSignIns > 1
                Self.lock.unlock()
                if UITestFixtures.scenario == "account-privacy-empty" {
                    status = first ? 503 : 200
                    body = first ? #"{"message":"Fixture badges unavailable"}"# : "[]"
                } else if UITestFixtures.scenario == "account-privacy-recovery" && other { body = "[]" }
                else { body = UITestFixtures.badgesJSON }
            case "/api/festival-edits", "/api/admin/festival-edits":
                Self.lock.lock(); Self.historyReads += 1; let read = Self.historyReads; Self.lock.unlock()
                if UITestFixtures.scenario == "history-retry", read == 1 { status = 503; body = "{\"message\":\"Fixture history unavailable\"}" }
                else if UITestFixtures.scenario == "history-denied-on-resume", read > 1 { status = 403; body = "{\"message\":\"Fixture history access revoked\"}" }
                else { body = Self.history() }
            case "/api/festival-creates", "/api/admin/festival-creates": body = Self.creates()
            case "/api/v1/schedule-submissions", "/api/v1/admin/schedule-submissions": body = "{\"items\":[],\"nextOffset\":null}"
            case "/api/v1/festivals/901/seasons":
                Self.lock.lock(); Self.scheduleReads += 1; let read = Self.scheduleReads; Self.lock.unlock()
                Task { @MainActor in UITestNetworkMonitor.shared.scheduleReads = read }
                if UITestFixtures.scenario == "schedule-existing", read == 1 { status = 503; body = "{\"message\":\"Fixture schedule unavailable\"}" }
                else if UITestFixtures.scenario == "schedule-warm" && read == 2 { status = 503; body = "{\"message\":\"Fixture schedule unavailable\"}" }
                else if ["schedule-existing", "schedule-display"].contains(UITestFixtures.scenario) || (UITestFixtures.scenario == "schedule-warm" && read == 1) { body = UITestFixtures.seasonsJSON }
                else { body = "{\"items\":[],\"nextOffset\":null,\"scheduleVersion\":14}" }
            case let datePath where datePath.lowercased() == "/api/v1/seasons/\(UITestFixtures.seasonID)/dates": body = UITestFixtures.openingsJSON
            case "/api/weather":
                if UITestFixtures.holdWeatherResponse {
                    Self.lock.lock();Self.weatherReads += 1;let read=Self.weatherReads;Self.lock.unlock()
                    Task { @MainActor in UITestNetworkMonitor.shared.weatherReads = read }
                    body = #"{"currentWeather":{"temperature":72,"conditionCode":"Clear","metadata":{"units":"us"}},"forecastDaily":{"metadata":{"units":"us"},"days":[{"forecastStart":"2027-01-01","temperatureMax":76,"temperatureMin":62,"conditionCode":"Clear","precipitationChance":0.1}]}}"#
                } else {body="{}"}
            case "/api/festivals": body = "[{\"id\":901,\"website\":\"https://published.example.invalid\"},{\"id\":902,\"website\":\"https://published.example.invalid\"}]"
            default: status = 599; body = "{\"message\":\"Unexpected UI fixture request\"}"
            }
        } else {
            status = 599; body = "{\"message\":\"UI fixtures block this request\"}"
        }
        if status == 599 { Task { @MainActor in UITestNetworkMonitor.shared.unexpectedRequests += 1 } }
        // Give loading-state assertions a deterministic window without contacting a server.
        let delay = badgeIntentDelay ?? primaryRouteDelay ?? guildEventTransitionDelay ?? guildFeedTransitionDelay ?? tagCheckDelay ?? (socialRead != nil ? (UITestFixtures.scenario == "social-navigation-cold" && socialRead?.number == 1 ? 8.0 : 6.0) : socialAvailability ? 3.0
            : UITestFixtures.scenario == "guild-interrupt" && path == "/api/guilds" && status == 503 ? 5.0
            : UITestFixtures.scenario == "guild-pending" && path == "/api/guilds" && status == 503 ? 2.0
            : UITestFixtures.scenario == "slow-history" && path.contains("festival-edits") ? 8.0 : 0.1)
        let resultStatus = status, resultBody = body
        let item = DispatchWorkItem { [weak self] in
            guard let self else { return }
            if self.directoryOffline || (UITestFixtures.scenario == "social-navigation-cold" && self.socialRead?.number == 1) {
                self.client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
            } else {
                self.client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: resultStatus, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!, cacheStoragePolicy: .notAllowed)
                self.client?.urlProtocol(self, didLoad: Data(resultBody.utf8))
                self.client?.urlProtocolDidFinishLoading(self)
            }
            if let read = self.socialRead {
                Task { @MainActor in
                    let monitor = UITestNetworkMonitor.shared
                    if read.path == "/api/friends" { monitor.socialFriendCompleted = max(monitor.socialFriendCompleted, read.number) }
                    else { monitor.socialGuildCompleted = max(monitor.socialGuildCompleted, read.number) }
                }
            }
        }
        work = item
        if path == "/api/weather" && UITestFixtures.holdWeatherResponse && Self.enqueueWeatherResponse(item) {return}
        if holdPrimaryDetail && Self.enqueuePrimaryDetail(item) {
            if UITestFixtures.holdFirstGuildSwitch {
                Task { @MainActor in UITestNetworkMonitor.shared.firstGuildSwitchGate = "held" }
            }
            return
        }
        DispatchQueue.global().asyncAfter(deadline: .now() + (holdPrimaryDetail ? 0.1 : delay), execute: item)
    }
    private func recordAction() {
        Self.lock.lock(); Self.actions += 1; let count = Self.actions; Self.lock.unlock()
        Task { @MainActor in UITestNetworkMonitor.shared.actions = count }
    }
    private func fixtureAction(path: String, method: String) -> (Int, String)? {
        let scenario = UITestFixtures.scenario
        if scenario=="attendance",path=="/api/attendance",method=="POST" {
            guard let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
                  let op=object["op"] as? String,object["festivalId"] as? Int==901 else{return (599,"{}")}
            Self.lock.lock();defer{Self.lock.unlock()}
            let slot:[String:Any]=["seasonId":UITestFixtures.seasonID,"openingId":NSNull()]
            let season=slot.merging(["label":"Fixture season","startDate":"2027-10-09","endDate":"2027-10-10"]){a,_ in a}
            let friend=slot.merging(["id":"22222222-2222-4222-8222-222222222222","username":"Fixture Friend"]){a,_ in a}
            if op=="list" {
                guard Set(object.keys)==["op","festivalId"] else{return (599,"{}")}
                Self.attendanceReads+=1
                if Self.attendanceReads==1{return (503,#"{"message":"Fixture attendance unavailable"}"#)}
            } else {
                guard let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil,
                      (object["seasonId"] as? String)?.lowercased()==UITestFixtures.seasonID,
                      object["openingId"] == nil else{return (599,"{}")}
                let digest:String
                if op=="set" {
                    guard let scope=object["visibility"] as? String,["private","friends"].contains(scope),
                        object["startDate"] as? String=="2027-10-09",object["endDate"] as? String=="2027-10-10" else{return (599,"{}")}
                    digest="set:"+scope
                    if let prior=Self.attendanceRequests[rid] {guard prior==digest else{return (599,"{}")}}
                    else {
                        // First private write commits, then transport fails. The retry
                        // must reuse the exact receipt rather than submitting again.
                        guard !(scope=="private" && Self.attendanceInterrupted) else{return (599,"{}")}
                        Self.attendanceRequests[rid]=digest;Self.attendanceMine=scope
                        if scope=="private" {
                            Self.attendanceInterrupted=true
                            return (503,#"{"message":"Fixture attendance update interrupted"}"#)
                        }
                    }
                } else if op=="remove" {
                    guard Self.attendanceMine=="friends" else{return (599,"{}")}
                    digest="remove";Self.attendanceRequests[rid]=digest;Self.attendanceMine=nil
                } else{return (599,"{}")}
            }
            let mine=Self.attendanceMine.map { value in [slot.merging(["visibility":value]){a,_ in a}] } ?? []
            let result:[String:Any]=["choices":[season],"mine":mine,"friends":[friend]]
            return (200,String(decoding:try! JSONSerialization.data(withJSONObject:result),as:UTF8.self))
        }
        if ["friends-meetups-map", "people-granted-map", "people-denied-map", "party-invite-preview"].contains(scenario), path == "/api/people", method == "POST" {
            guard let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any], let op = object["op"] as? String else { return (599, "{}") }
            Self.lock.lock(); defer { Self.lock.unlock() }
            let id = "22222222-2222-4222-8222-222222222222"
            let rev = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            let formatter = ISO8601DateFormatter(); let now = Date()
            switch op {
            case "state": break
            case "start":
                guard scenario == "people-granted-map", object["targetId"] as? String == id, object["revision"] as? String == rev else { return (599, "{}") }
                Self.peopleSharing = true
            case "location":
                guard Self.peopleSharing, object["targetId"] as? String == id, object["revision"] as? String == rev, object["latitude"] as? Double == 30, object["longitude"] as? Double == -97 else { return (599, "{}") }
            case "stop":
                guard object["targetId"] as? String == id else { return (599, "{}") }; Self.peopleSharing = false
            case "stop_all": Self.peopleSharing = false
            default: return (599, "{}")
            }
            if UITestFixtures.tabsEmptyFriends {
                guard op=="state" || op=="stop_all" else{return (599,"{}")}
                let empty:[String:Any]=["members":[] as [Any],"serverNow":formatter.string(from:now)]
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:empty),as:UTF8.self))
            }
            let incoming = ["people-granted-map","people-denied-map"].contains(scenario) && !(UITestFixtures.tabsFriendFocus && Self.tabsFocusRevoked)
            let location: Any = incoming ? ["latitude":30.001,"longitude":-97.001,"expiresAt":formatter.string(from:now.addingTimeInterval(20))] : NSNull()
            let member: [String:Any] = ["id":id,"alias":"Fixture Friend","sharing":incoming,"location":location,"revision":rev,"nearbyRevision":rev,
              "leaseUntil":Self.peopleSharing ? formatter.string(from:now.addingTimeInterval(35)) as Any : NSNull(),
              "grantUntil":Self.peopleSharing ? formatter.string(from:now.addingTimeInterval(14400)) as Any : NSNull()]
            var visibleMembers=[member]
            if UITestFixtures.tabsFriendHub {
                var quiet=member;quiet["id"]="77777777-7777-4777-8777-777777777777";quiet["alias"]="Quiet Friend";quiet["sharing"]=false;quiet["location"]=NSNull();quiet["leaseUntil"]=NSNull();quiet["grantUntil"]=NSNull()
                visibleMembers.append(quiet)
                if Self.tabsFriendAccepted {var accepted=quiet;accepted["id"]="88888888-8888-4888-8888-888888888888";accepted["alias"]="Incoming Friend";visibleMembers.append(accepted)}
            }
            let result: [String:Any] = ["members":visibleMembers,"serverNow":formatter.string(from:now)]
            return (200,String(decoding:try! JSONSerialization.data(withJSONObject:result),as:UTF8.self))
        }
        if scenario=="friends-management",UITestFixtures.tabsLayout,path=="/api/meetups",method=="POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
           Set(object.keys)==["op"],object["op"] as? String=="list" {
            return (200,#"{"groups":[],"invitations":[]}"#)
        }
        if ["friends-meetups-map", "people-granted-map", "people-denied-map", "party-invite-preview"].contains(scenario), path == "/api/meetups", method == "POST" {
            guard let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any], let op = object["op"] as? String else { return (599, "{}") }
            Self.lock.lock(); defer { Self.lock.unlock() }
            let formatter = ISO8601DateFormatter(); let now = Date()
            let mine = "33333333-3333-4333-8333-333333333333", peer = "44444444-4444-4444-8444-444444444444"
            let inviteID = "55555555-5555-4555-8555-555555555555", invitedGroup = "66666666-6666-4666-8666-666666666666"
            let name = scenario == "party-invite-preview" ? "Fixture Party" : "Fixture Meetup"
            if op == "list" {
                let invitations: [[String:Any]] = scenario == "party-invite-preview" && Self.meetupID == nil ? [["id":inviteID,"groupId":invitedGroup,"name":name,"invitedBy":"Fixture Friend","expiresAt":formatter.string(from:now.addingTimeInterval(600))]] : []
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["groups":[] as [String],"invitations":invitations]),as:UTF8.self))
            }
            if op == "preview" {
                guard scenario == "party-invite-preview", object["inviteId"] as? String == inviteID, Self.meetupID == nil else { return (599, "{}") }
                Self.partyPreviewed = true
                let result: [String:Any] = ["id":invitedGroup,"inviteId":inviteID,"name":name,"expiresAt":formatter.string(from:now.addingTimeInterval(600)),"serverNow":formatter.string(from:now),"members":[["id":peer,"alias":"Fixture Friend","sharing":false,"location":NSNull()]]]
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:result),as:UTF8.self))
            }
            if op == "join" {
                guard Self.partyPreviewed, object["inviteId"] as? String == inviteID, Self.meetupID == nil else { return (599,"{}") }
                Self.meetupID = invitedGroup
            } else if op == "create" {
                guard scenario == "friends-meetups-map", object["name"] as? String == "Fixture Meetup", let id = object["groupId"] as? String, UUID(uuidString: id) != nil, Self.meetupID == nil else { return (599, "{}") }; Self.meetupID = id
            } else {
                guard let id = Self.meetupID, object["groupId"] as? String == id else { return (599, "{}") }
            }
            guard let id = Self.meetupID else { return (599, "{}") }
            let revision = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            if ["coordination","set_rendezvous","clear_rendezvous","set_arrival"].contains(op) {
                let owner=scenario != "party-invite-preview"
                if op=="coordination" {guard Set(object.keys)==["op","groupId"] else{return(599,"{}")}}
                if op=="set_rendezvous" {
                    guard owner,Set(object.keys)==["op","groupId","expectedMeetingRevision","label","latitude","longitude"],
                          object["expectedMeetingRevision"] as? String==revision,
                          object["label"] as? String=="Fixture Gate",let lat=object["latitude"] as? Double,let lon=object["longitude"] as? Double,
                          abs(lat)<=90,abs(lon)<=180,(lat*100000).rounded()/100000==lat,(lon*100000).rounded()/100000==lon,!Self.meetupSharing else{return(599,"{}")}
                    Self.partyPointWrites+=1
                    if let saved=Self.partyMeetingPoint {
                        guard saved["latitude"] as? Double==lat,saved["longitude"] as? Double==lon,Self.partyPointWrites==2 else{return(599,"{}")}
                    } else {
                        Self.partyMeetingPoint=["label":"Fixture Gate","latitude":lat,"longitude":lon]
                        Self.partyMeetingRevision="cccccccc-cccc-4ccc-8ccc-cccccccccccc"
                        return (503,#"{"message":"Fixture meeting spot response interrupted"}"#)
                    }
                }
                if op=="set_arrival" {
                    guard Set(object.keys)==["op","groupId","expectedMeetingRevision","expectedArrivalRevision","arrived"],Self.partyMeetingPoint != nil,
                          object["expectedMeetingRevision"] as? String==Self.partyMeetingRevision,
                          object["expectedArrivalRevision"] as? String==Self.partyArrivalRevision,
                          let arrived=object["arrived"] as? Bool,!Self.meetupSharing else{return(599,"{}")}
                    Self.partyArrived=arrived;Self.partyArrivalRevision=UUID().uuidString.lowercased()
                }
                if op=="clear_rendezvous" {
                    guard owner,Set(object.keys)==["op","groupId","expectedMeetingRevision"],
                          object["expectedMeetingRevision"] as? String==Self.partyMeetingRevision else{return(599,"{}")}
                    Self.partyMeetingPoint=nil;Self.partyArrived=false;Self.partyMeetingRevision=UUID().uuidString.lowercased()
                }
                let result:[String:Any]=["groupId":id,"memberId":mine,"isOwner":owner,"meetingRevision":Self.partyMeetingRevision,
                    "arrivalRevision":Self.partyArrivalRevision,"serverNow":formatter.string(from:now),"expiresAt":formatter.string(from:now.addingTimeInterval(14400)),
                    "rendezvous":Self.partyMeetingPoint.map{$0 as Any} ?? NSNull(),
                    "members":[["id":mine,"alias":"Fixture User","arrived":Self.partyArrived],["id":peer,"alias":"Fixture Friend","arrived":false]]]
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:result),as:UTF8.self))
            }
            if op == "invite" {
                guard object["targetId"] as? String == "22222222-2222-4222-8222-222222222222", (object["inviteToken"] as? String)?.count == 32, !Self.partyInvited, !Self.meetupSharing else { return (599, "{}") }
                Self.partyInvited = true
            }
            if op == "start" { guard object["revision"] as? String == revision, (Self.partyInvited || scenario == "party-invite-preview") else { return (599,"{}") }; Self.meetupSharing = true }
            if op == "location" { guard Self.meetupSharing, object["revision"] as? String == revision, object["latitude"] as? Double == 30, object["longitude"] as? Double == -97 else { return (599, "{}") } }
            if op == "stop" { Self.meetupSharing = false }
            let location: Any = Self.meetupSharing && op == "location" ? ["latitude":30.001,"longitude":-97.001,"expiresAt":formatter.string(from:now.addingTimeInterval(20))] : NSNull()
            let members: [[String: Any]] = [["id":mine,"alias":"Fixture User","sharing":Self.meetupSharing,"location":NSNull()],["id":peer,"alias":"Fixture Friend","sharing":Self.meetupSharing,"location":location]]
            let result: [String: Any] = ["id":id,"name":name,"isOwner":scenario != "party-invite-preview","memberId":mine,"revision":revision,"nearbyRevision":revision,"serverNow":formatter.string(from:now),"expiresAt":formatter.string(from:now.addingTimeInterval(14400)),"leaseUntil":Self.meetupSharing ? formatter.string(from:now.addingTimeInterval(35)) as Any : NSNull(),"members":members]
            return (200,String(decoding:try! JSONSerialization.data(withJSONObject:result),as:UTF8.self))
        }
        if scenario.hasPrefix("guild-primary-route-"), path == "/api/guilds", method == "POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],let op=object["op"] as? String {
            let first="33333333-3333-4333-8333-333333333333", primary="44444444-4444-4444-8444-444444444444"
            let firstGuild:[String:Any]=["id":first,"name":"First page Guild","description":"","role":"member","tag":"PAGE","crest":"oak"]
            let crossDenied=scenario=="guild-primary-route-cross-section-denied"
            let known=scenario=="guild-primary-route-known" || crossDenied
            let primaryGuild:[String:Any]=["id":primary,"name":"Selected Guild","description":known ? "A stable fixture identity across navigation.":"","role":known ? "owner":"member","tag":"MAIN","crest":"moon"]
            func response(_ value:[String:Any])->(Int,String) {
                (200,String(decoding:try! JSONSerialization.data(withJSONObject:value),as:UTF8.self))
            }
            Self.lock.lock();let visited=Self.primaryRouteVisited;Self.lock.unlock()
            let unavailable=scenario=="guild-primary-route-revoked" || (scenario=="guild-primary-route-revoked-warm" && visited)
            switch op {
            case "list":
                if known {
                    return response(["guilds":[primaryGuild,firstGuild],"invites":[],"hasMoreGuilds":false,"primaryGuildId":primary,"badgeVisible":false])
                }
                if object["after"] as? String == first {
                    return response(["guilds":[primaryGuild],"invites":[],"hasMoreGuilds":false,"primaryGuildId":primary,"badgeVisible":false])
                }
                return response(["guilds":[firstGuild],"invites":[],"hasMoreGuilds":true,"primaryGuildId":primary,"badgeVisible":false])
            case "detail":
                guard let id=object["guildId"] as? String,[primary,first].contains(id) else { return (599,"{}") }
                // Long enough to verify the native destination before the
                // response, not merely observe the settled screen afterwards.
                primaryRouteDelay=id==primary ? 5 : 3
                holdPrimaryDetail=id==primary && UITestFixtures.holdPrimaryRoute
                if id==first && UITestFixtures.holdFirstGuildSwitch {
                    Self.lock.lock()
                    let shouldHold = !Self.firstGuildSwitchStarted
                    Self.firstGuildSwitchStarted = true
                    Self.lock.unlock()
                    holdPrimaryDetail = shouldHold
                }
                if known,id==primary {
                    Self.lock.lock();Self.knownPrimaryDetailReads += 1;let reads=Self.knownPrimaryDetailReads;Self.lock.unlock()
                    if crossDenied {
                        if reads==2 {return (503,#"{"message":"Fixture membership confirmation temporarily unavailable"}"#)}
                        if reads>=4 {return (404,#"{"message":"Guild unavailable"}"#)}
                    } else if reads>=3 {return (404,#"{"message":"Guild unavailable"}"#)}
                    let members:[[String:Any]]=[
                        ["id":UITestFixtures.userID,"username":"Fixture Primary Owner","role":"owner"],
                        ["id":"22222222-2222-4222-8222-222222222222","username":"Fixture Private Member","role":"member","avatar_url":"/api/avatars/22222222-2222-4222-8222-222222222222"]
                    ]
                    return response(["guild":primaryGuild,"members":members,"pendingInvites":[],"primaryGuildId":primary,"badgeVisible":false])
                }
                if unavailable && id==primary { return (404,#"{"message":"Guild unavailable"}"#) }
                return response(["guild":id==primary ? primaryGuild:firstGuild,"members":[],"pendingInvites":[],"primaryGuildId":primary,"badgeVisible":false])
            case "own_badge":return response(["badge":NSNull()])
            default:return (599,"{}")
            }
        }
        if scenario.hasPrefix("social-navigation-"), ["/api/friends", "/api/guilds"].contains(path), method == "POST",
           let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any],
           let op = object["op"] as? String, Set(object.keys) == ["op"] {
            if path == "/api/friends", op == "discoverability" { return (200, #"{"discoverable":false}"#) }
            if path == "/api/friends", op == "availability" {
                socialAvailability = true
                return (200, #"{"enabled":true}"#)
            }
            if op == "list" {
                Self.lock.lock()
                let otherOwner = Self.socialSignIns > 1
                let populated = scenario == "social-navigation-populated" && !otherOwner
                let count: Int
                if path == "/api/friends" { Self.socialFriendReads += 1; count = Self.socialFriendReads }
                else { Self.socialGuildReads += 1; count = Self.socialGuildReads }
                Self.lock.unlock()
                socialRead = (path, count)
                Task { @MainActor in
                    let monitor = UITestNetworkMonitor.shared
                    if path == "/api/friends" { monitor.socialFriendReads = max(monitor.socialFriendReads, count) }
                    else { monitor.socialGuildReads = max(monitor.socialGuildReads, count) }
                }
                if count == 2 && !otherOwner && scenario != "social-navigation-cold" { return (503, #"{"message":"Fixture social refresh unavailable"}"#) }
                if path == "/api/friends" {
                    return (200, populated
                        ? #"{"people":[{"id":"22222222-2222-4222-8222-222222222222","username":"Fixture Cached Friend","status":"friend"}],"blocked":[]}"#
                        : #"{"people":[],"blocked":[]}"#)
                }
                return (200, populated
                    ? #"{"guilds":[{"id":"33333333-3333-4333-8333-333333333333","name":"Fixture Cached Guild","description":"","role":"member","tag":"CACH","crest":"oak"}],"invites":[],"hasMoreGuilds":false}"#
                    : #"{"guilds":[],"invites":[],"hasMoreGuilds":false}"#)
            }
        }
        if path == "/api/guild-directory", method == "POST" {
            guard let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any], let op=object["op"] as? String else { return (599,"{}") }
            Self.lock.lock();defer { Self.lock.unlock() }
            let firstID="11111111-1111-4111-8111-111111111111",secondID="22222222-2222-4222-8222-222222222222"
            let managerID="33333333-3333-4333-8333-333333333333"
            let reqA="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",reqB="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
            let first:[String:Any]=["id":firstID,"name":"Rune Guild","tag":"RUNE","crest":"moon","emblemColor":"ocean","emblemShape":"hexagon","memberCount":12]
            let second:[String:Any]=["id":secondID,"name":scenario=="guild-directory-background" ? "Rune Travelers":"Travel Guild","tag":scenario=="guild-directory-background" ? "RUNT":"TRVL","crest":"oak","emblemColor":"forest","emblemShape":"shield","memberCount":4]
            let applicantA:[String:Any]=["joinRequestId":reqA,"applicantId":"44444444-4444-4444-8444-444444444444","username":"Fixture Applicant","createdAt":"2026-12-29T12:00:00Z"]
            let applicantB:[String:Any]=["joinRequestId":reqB,"applicantId":"55555555-5555-4555-8555-555555555555","username":"Fixture Other Applicant","createdAt":"2026-12-29T12:00:00Z"]
            let browser=scenario=="guild-directory-browser",privacy=scenario=="guild-directory-privacy",background=scenario=="guild-directory-background"
            let manager=scenario=="guild-directory-owner",admin=scenario=="guild-directory-admin"
            func response(_ value:[String:Any])->(Int,String) { (200,String(decoding:try! JSONSerialization.data(withJSONObject:value),as:UTF8.self)) }
            func page(_ items:[[String:Any]],_ more:Bool=false)->(Int,String) { response(["items":items,"hasMore":more]) }
            func ack(_ guild:String)->(Int,String) { response(["ok":true,"guildId":guild]) }
            func validReceipt()->String? { guard let value=object["requestId"] as? String,UUID(uuidString:value) != nil else{return nil};return value.lowercased() }
            let guild=object["guildId"] as? String
            switch op {
            case "search":
                guard let query=object["query"] as? String, normalizedGuildDirectoryQuery(query)==query,
                      Set(object.keys)==(object["after"]==nil ? Set(["op","query"]) : Set(["op","query","after"])) else{return (599,"{}")}
                if !browser && !privacy && !background { return page([]) }
                if background && Self.socialSignIns>1 { return page([]) }
                Self.directorySearches[query,default:0] += 1
                if browser && query=="" && Self.directorySearches[query]==1 { directoryOffline=true;return page([]) }
                if let after=object["after"] as? String {
                    guard query=="",after==firstID else{return (599,"{}")}
                    return page(Self.directoryRevoked ? [] : [second])
                }
                var cards:[[String:Any]]=[]
                if background && query=="rune" { return page(Self.directorySearches[query]==1 ? [first] : [second]) }
                if query=="" {
                    if !Self.directoryHidden { cards.append(first) }
                    if !Self.directoryRevoked && privacy { cards.append(second) }
                    return page(cards,browser && !Self.directoryHidden && !Self.directoryRevoked)
                }
                if query=="rune" || query=="run" { if !Self.directoryHidden { cards.append(first) } }
                return page(cards)
            case "detail":
                guard Set(object.keys)==["op","guildId"],(browser || privacy || background) else{return (599,"{}")}
                if privacy && guild==secondID { Self.directoryRevoked=true;return (404,#"{"message":"That guild or request is unavailable."}"#) }
                guard guild==firstID,!Self.directoryHidden else{return (404,#"{"message":"That guild or request is unavailable."}"#)}
                var card=first;card["description"]="Friendly traveling faire guild"
                return response(["guild":card,"joinRequestId":Self.directoryPending ? (Self.directoryRequestID.map{$0 as Any} ?? NSNull()) : NSNull()])
            case "my_requests":
                guard Set(object.keys)==["op"] else{return (599,"{}")}
                if Self.directoryPending,let pending=Self.directoryRequestID {return page([["joinRequestId":pending,"createdAt":"2026-12-29T12:00:00Z","guild":first]])}
                return page([])
            case "hidden":
                guard Set(object.keys)==["op"] else{return (599,"{}")}
                return page(Self.directoryHidden ? [first] : [])
            case "visibility":
                guard Set(object.keys)==["op","guildId"],guild != nil,!admin else{return (599,"{}")}
                return response(["discoverable":manager && Self.directoryDiscoverable])
            case "pending":
                guard Set(object.keys)==["op","guildId"],guild==managerID,(manager || admin) else{return (599,"{}")}
                if Self.directoryAdminRevoked {return (404,#"{"message":"That guild or request is unavailable."}"#)}
                let items=admin ? [applicantA] : Self.directoryDiscoverable ? [Self.directoryApproved ? nil : applicantA,Self.directoryDeclined ? nil : applicantB].compactMap{$0}:[]
                return page(items)
            case "request":
                guard browser,guild==firstID,Set(object.keys)==["op","guildId","requestId"],let rid=validReceipt(),Self.directoryRequestID==nil || Self.directoryRequestID==rid else{return (599,"{}")}
                Self.directoryRequestID=rid;Self.directoryRequestAttempts+=1;Self.directoryPending=true
                if Self.directoryRequestAttempts==1{return (503,#"{"message":"Fixture join request interrupted"}"#)}
                guard Self.directoryRequestAttempts==2 else{return (599,"{}")};return ack(firstID)
            case "withdraw":
                guard browser,guild==firstID,Set(object.keys)==["op","guildId","requestId","joinRequestId"],let rid=validReceipt(),rid != Self.directoryRequestID,object["joinRequestId"] as? String==Self.directoryRequestID,Self.directoryPending else{return (599,"{}")}
                Self.directoryPending=false;return ack(firstID)
            case "hide","unhide":
                guard browser,guild==firstID,Set(object.keys)==["op","guildId","requestId"],validReceipt() != nil,Self.directoryHidden != (op=="hide") else{return (599,"{}")}
                Self.directoryHidden=op=="hide";Self.directoryPending=false;return ack(firstID)
            case "report":
                guard privacy,guild==firstID,Set(object.keys)==["op","guildId","requestId","reason"],object["reason"] as? String=="spam",let rid=validReceipt(),Self.directoryReportID==nil || Self.directoryReportID==rid else{return (599,"{}")}
                Self.directoryReportID=rid;Self.directoryReportAttempts+=1
                if Self.directoryReportAttempts==1{return (503,#"{"message":"Fixture directory report interrupted"}"#)}
                if Self.directoryReportAttempts==2{return (503,#"{"message":"Fixture report retry interrupted again"}"#)}
                guard Self.directoryReportAttempts==3 else{return (599,"{}")};return ack(firstID)
            case "set_discoverable":
                guard manager,guild==managerID,Set(object.keys)==["op","guildId","requestId","discoverable"],let rid=validReceipt(),let visible=object["discoverable"] as? Bool else{return (599,"{}")}
                Self.directoryVisibilityAttempts+=1
                if visible {
                    guard Self.directoryVisibilityID==nil || Self.directoryVisibilityID==rid else{return (599,"{}")}
                    Self.directoryVisibilityID=rid;Self.directoryDiscoverable=true
                    if Self.directoryVisibilityAttempts==1{return (503,#"{"message":"Fixture discovery update interrupted"}"#)}
                    guard Self.directoryVisibilityAttempts==2 else{return (599,"{}")}
                } else {
                    guard Self.directoryVisibilityAttempts==3,rid != Self.directoryVisibilityID else{return (599,"{}")}
                    Self.directoryDiscoverable=false
                }
                return ack(managerID)
            case "approve","decline":
                guard (manager || admin),guild==managerID,Set(object.keys)==["op","guildId","requestId","joinRequestId"],validReceipt() != nil,let pending=object["joinRequestId"] as? String else{return (599,"{}")}
                if admin { Self.directoryAdminRevoked=true;return (404,#"{"message":"That guild or request is unavailable."}"#) }
                if op=="approve" {guard pending==reqA,!Self.directoryApproved else{return (599,"{}")};Self.directoryApproved=true}
                else {guard pending==reqB,!Self.directoryDeclined else{return (599,"{}")};Self.directoryDeclined=true}
                return ack(managerID)
            default:return (599,"{}")
            }
        }
        if scenario.hasPrefix("guild-member-title-"),path=="/api/guilds",method=="POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
           let op=object["op"] as? String {
            Self.lock.lock();defer{Self.lock.unlock()}
            let id="33333333-3333-4333-8333-333333333333",peer="22222222-2222-4222-8222-222222222222"
            let role=scenario=="guild-member-title-admin" || Self.titleRevoked ? "admin":"owner"
            let guild:[String:Any]=["id":id,"name":"Title Fixture Guild","description":"","role":role,"tag":"TITL","crest":"oak"]
            func response(_ value:[String:Any])->(Int,String){(200,String(decoding:try! JSONSerialization.data(withJSONObject:value),as:UTF8.self))}
            if op=="own_badge",Set(object.keys)==["op"] {return response(["badge":NSNull()])}
            if op=="list",Set(object.keys)==["op"] {return response(["guilds":[guild],"invites":[],"hasMoreGuilds":false,"primaryGuildId":id])}
            if op=="detail",object["guildId"] as? String==id,Set(object.keys)==["op","guildId"] {
                var mine:[String:Any]=["id":UITestFixtures.userID,"username":"Fixture User","role":role]
                var other:[String:Any]=["id":peer,"username":"Fixture Title Member","role":"member"]
                if let title=Self.titleOwnValue {mine["title"]=title}
                if let title=Self.titleValue {other["title"]=title}
                if scenario=="guild-member-title-admin" {other["title"]="Owner"}
                return response(["guild":guild,"members":[mine,other],"pendingInvites":[],"canClaim":false])
            }
            if op=="set_member_title",role=="owner",object["guildId"] as? String==id,
               Set(object.keys)==["op","guildId","targetId","requestId","title","expectedTitle"],
               let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil,
               let target=object["targetId"] as? String,[peer,UITestFixtures.userID].contains(target),
               let value=object["title"],let expected=object["expectedTitle"] {
                let title=value as? String,previous=expected as? String
                guard (title != nil || value is NSNull),(previous != nil || expected is NSNull) else{return (599,"{}")}
                Self.titleAttempts+=1
                if scenario=="guild-member-title-unsupported" {return (400,#"{"message":"Invalid Guilds request."}"#)}
                if scenario=="guild-member-title-revoked" {Self.titleRevoked=true;return (403,#"{"message":"Forbidden"}"#)}
                if scenario=="guild-member-title-conflict",Self.titleAttempts==1 {
                    Self.titleValue="Changed Elsewhere";return (409,#"{"message":"Guild member title changed. Refresh and try again."}"#)
                }
                if scenario=="guild-member-title-owner",Self.titleAttempts==2 {
                    guard let receipt=Self.titleReceipt,NSDictionary(dictionary:receipt).isEqual(to:object) else{return (599,"{}")}
                    return response(["ok":true,"guildId":id])
                }
                if scenario=="guild-member-title-owner",Self.titleAttempts==3 {
                    // A real clear requires a new idempotency receipt, exact previous
                    // title, the same member, and an explicit JSON null.
                    guard target==peer,previous=="Kings Hand",value is NSNull,
                          let receipt=Self.titleReceipt,let originalID=receipt["requestId"] as? String,
                          rid != originalID else{return (599,"{}")}
                }
                guard previous==(target==peer ? Self.titleValue : Self.titleOwnValue), title==nil || GuildMemberTitle.valid(title!) else{return (599,"{}")}
                if target==peer {Self.titleValue=title} else {Self.titleOwnValue=title}
                if scenario=="guild-member-title-owner",Self.titleAttempts==1 {
                    Self.titleReceipt=object;return (503,#"{"message":"Fixture title receipt interrupted"}"#)
                }
                return response(["ok":true,"guildId":id])
            }
            return (599,"{}")
        }
        if scenario.hasPrefix("guild-directory-"),path=="/api/guilds",method=="POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],let op=object["op"] as? String {
            Self.lock.lock();defer {Self.lock.unlock()}
            let manager=scenario=="guild-directory-owner",admin=scenario=="guild-directory-admin",id="33333333-3333-4333-8333-333333333333"
            let role=manager ? "owner" : Self.directoryAdminRevoked ? "member":"admin"
            let guild:[String:Any]=["id":id,"name":"Fixture Gate Guild","description":"","role":role,"tag":"GATE","crest":"oak","emblemColor":"forest","emblemShape":"shield"]
            func response(_ value:[String:Any])->(Int,String){(200,String(decoding:try! JSONSerialization.data(withJSONObject:value),as:UTF8.self))}
            if op=="own_badge" {return response(["badge":NSNull()])}
            if op=="list" {return response(["guilds":manager || admin ? [guild]:[],"invites":[],"hasMoreGuilds":false])}
            if op=="detail",(manager || admin),object["guildId"] as? String==id {
                var members:[[String:Any]]=[["id":UITestFixtures.userID,"username":"Fixture User","role":role]]
                if Self.directoryApproved { members.append(["id":"44444444-4444-4444-8444-444444444444","username":"Fixture Applicant","role":"member"]) }
                return response(["guild":guild,"members":members,"pendingInvites":[],"canClaim":false])
            }
            return (599,"{}")
        }
        if path == "/api/guilds", method == "POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
           object["op"] as? String == "tag_availability" {
            guard ["guild-emblem-old-server","guild-emblem-unclaimed","friends-management","guild-create-recovery","account-privacy-empty","guild-tag-availability","guild-unified-owner","guild-unified-admin","guild-unified-unclaimed","guild-unified-old-server"].contains(scenario),
                  Set(object.keys) == ["op","tag"], let tag=object["tag"] as? String,
                  validGuildTag(tag), tag == tag.uppercased() else { return (599,"{}") }
            Self.lock.lock(); defer { Self.lock.unlock() }
            // A current claimed tag must not spend shared quota on a check.
            if scenario == "guild-emblem-unclaimed", Self.guildIdentityRequests > 0, tag == "CLAM" { return (599,"{}") }
            if ["guild-unified-admin","guild-unified-old-server"].contains(scenario),tag == "FIX1" { return (599,"{}") }
            Self.guildTagChecks[tag,default:0] += 1
            if scenario == "guild-tag-availability" {
                let reads = Self.guildTagChecks.sorted { $0.key < $1.key }.map { "\($0.key):\($0.value)" }.joined(separator:",")
                Task { @MainActor in UITestNetworkMonitor.shared.tagChecks = reads }
            }
            if scenario == "guild-tag-availability" {
                if tag == "SLOW" { tagCheckDelay = 8; return (200,#"{"available":false}"#) }
                if tag == "FAIL", Self.guildTagChecks[tag] == 1 { return (503,#"{"message":"Fixture availability unavailable"}"#) }
                if tag == "ABUSY" { return (200,#"{"available":false}"#) }
            }
            // TAKEN is deliberately reported available here: another actor can
            // claim the tag between the advisory check and authoritative create.
            return (200,#"{"available":true}"#)
        }
        if scenario == "guild-tag-availability", path == "/api/guilds", method == "POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any] {
            if object["op"] as? String == "list" { return (200,#"{"guilds":[],"invites":[],"hasMoreGuilds":false}"#) }
            if object["op"] as? String == "own_badge" { return (200,#"{"badge":null}"#) }
            return (599,"{}")
        }
        if scenario.hasPrefix("account-privacy-"), ["/api/friends", "/api/guilds"].contains(path), method == "POST",
           let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any],
           let op = object["op"] as? String {
            Self.lock.lock(); defer { Self.lock.unlock() }
            let other = Self.socialSignIns > 1
            let header = scenario == "account-privacy-header"
            let badgeIntent = scenario == "account-privacy-badge-intent"
            let populated = (scenario == "account-privacy-recovery" || header || badgeIntent) && !other
            let visibleHeader = header && !other
            let id = badgeIntent && Self.badgeIntentPrimarySwitched ? "44444444-4444-4444-8444-444444444444" : "33333333-3333-4333-8333-333333333333"
            func response(_ value: [String:Any]) -> (Int,String) {
                (200,String(decoding:try! JSONSerialization.data(withJSONObject:value),as:UTF8.self))
            }
            if path == "/api/friends" {
                switch op {
                case "availability": return response(["enabled":true])
                case "list": return response(["people":[] as [String],"blocked":[] as [String]])
                case "discoverability": return response(["discoverable":!other && Self.friendDiscoverable])
                case "set_discoverability":
                    guard !other, let value = object["discoverable"] as? Bool else { return (599,"{}") }
                    Self.privacyDiscoveryWrites += 1
                    Self.friendDiscoverable = value
                    if Self.privacyDiscoveryWrites == 1 { return (503,#"{"message":"Fixture discovery interrupted"}"#) }
                    return response(["discoverable":value])
                default: return (599,"{}")
                }
            }
            switch op {
            case "list":
                let guild: [String:Any] = ["id":id,"name":"Fixture Privacy Guild","description":"","role":"member","tag":"PRIV","crest":"oak"]
                return response(["guilds":populated ? [guild] : [],"invites":[] as [String],
                    "hasMoreGuilds":false,"primaryGuildId":populated ? id as Any : NSNull(),"badgeVisible":populated && (visibleHeader || Self.guildBadgeVisible)])
            case "own_badge":
                return response(["badge":populated && (visibleHeader || Self.guildBadgeVisible) ? ["tag":"PRIV","crest":"oak"] as Any : NSNull()])
            case "set_badge_visibility":
                guard populated,!header, object["guildId"] as? String == id, let key = object["requestId"] as? String,
                      UUID(uuidString:key) != nil, let visible = object["visible"] as? Bool else { return (599,"{}") }
                Self.privacyBadgeWrites += 1
                if badgeIntent {
                    let write=Self.privacyBadgeWrites
                    Task { @MainActor in UITestNetworkMonitor.shared.badgeIntentWrites=write }
                    badgeIntentDelay=7.5
                    if write==4 {
                        guard Self.privacyBadgeRequestID == key,!visible else{return (599,"{}")}
                    } else {
                        guard Self.badgeIntentKeys.insert(key).inserted else{return (599,"{}")}
                    }
                    switch write {
                    case 1:
                        guard visible else{return (599,"{}")}
                        Self.guildBadgeVisible=true
                    case 2:
                        guard !visible else{return (599,"{}")}
                        return (409,#"{"message":"Fixture badge change rejected"}"#)
                    case 3:
                        guard !visible else{return (599,"{}")}
                        Self.privacyBadgeRequestID=key
                        Self.guildBadgeVisible=false
                        return (503,#"{"message":"Fixture badge update interrupted"}"#)
                    case 4:
                        Self.guildBadgeVisible=false
                    case 5:
                        guard visible else{return (599,"{}")}
                        // Old receipt succeeded, then the primary changed and
                        // server consent was reset before the refetch.
                        Self.badgeIntentPrimarySwitched=true;Self.guildBadgeVisible=false
                    case 6:
                        guard visible else{return (599,"{}")}
                        Self.guildBadgeVisible=true
                    default:return (599,"{}")
                    }
                    return response(["ok":true])
                }
                if Self.privacyBadgeWrites == 1 {
                    Self.privacyBadgeRequestID = key; Self.guildBadgeVisible = visible
                    return (503,#"{"message":"Fixture badge update interrupted"}"#)
                }
                guard Self.privacyBadgeWrites == 2 ? Self.privacyBadgeRequestID == key : Self.privacyBadgeRequestID != key else { return (599,"{}") }
                Self.guildBadgeVisible = visible
                return response(["ok":true])
            default: return (599,"{}")
            }
        }
        if ["guild-emblem-old-server","guild-emblem-unclaimed"].contains(scenario),
           path == "/api/guilds", method == "POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
           let op=object["op"] as? String {
            Self.lock.lock(); defer { Self.lock.unlock() }
            let id="33333333-3333-4333-8333-333333333333"
            func response(_ value:[String:Any]) -> (Int,String) {
                (200,String(decoding:try! JSONSerialization.data(withJSONObject:value),as:UTF8.self))
            }
            if op == "own_badge" { return response(["badge":NSNull()]) }
            if scenario == "guild-emblem-old-server" {
                if op == "list" { return response(["guilds":[] as [String],"invites":[] as [String],"hasMoreGuilds":false]) }
                guard op == "create_with_emblem", object["tag"] as? String == "OLD1",
                      object["name"] as? String == "Fixture Old Server", object["crest"] as? String == "moon",
                      object["emblemColor"] as? String == "ocean", object["emblemShape"] as? String == "hexagon",
                      let rid=object["requestId"] as? String, UUID(uuidString:rid) != nil,
                      Self.guildRequests == 0 else { return (599,"{}") }
                Self.guildRequests += 1
                return (400,#"{"message":"Invalid Guilds request."}"#)
            }
            var guild:[String:Any] = ["id":id,"name":"Fixture Unclaimed Guild","description":"","role":"owner"]
            if Self.guildIdentityRequests > 0 {
                guild["tag"]="CLAM";guild["crest"]="sun";guild["emblemColor"]="crimson";guild["emblemShape"]="circle"
            }
            if op == "list" { return response(["guilds":[guild],"invites":[] as [String],"hasMoreGuilds":false,"badgeVisible":false]) }
            if op == "detail", object["guildId"] as? String == id {
                return response(["guild":guild,"members":[["id":UITestFixtures.userID,"username":"Fixture User","role":"owner"]],
                    "pendingInvites":[] as [String],"canClaim":false,"badgeVisible":false])
            }
            guard op == "edit_guild_details", object["guildId"] as? String == id,
                  Set(object.keys)==["op","guildId","requestId","name","description","expectedName","expectedDescription","identity"],
                  object["name"] as? String == "Fixture Unclaimed Guild", object["description"] as? String == "",
                  object["expectedName"] as? String == "Fixture Unclaimed Guild", object["expectedDescription"] as? String == "",
                  let identity=object["identity"] as? [String:Any], Set(identity.keys)==["tag","crest","emblemColor","emblemShape","expectedTag"],
                  identity["expectedTag"] is NSNull, identity["tag"] as? String == "CLAM",
                  identity["crest"] as? String == "sun", identity["emblemColor"] as? String == "crimson", identity["emblemShape"] as? String == "circle",
                  let rid=object["requestId"] as? String, UUID(uuidString:rid) != nil,
                  Self.guildIdentityRequestID == nil || Self.guildIdentityRequestID == rid,
                  let requestBytes=try? JSONSerialization.data(withJSONObject:object,options:.sortedKeys),
                  Self.guildEditReceiptBody == nil || Self.guildEditReceiptBody == requestBytes else { return (599,"{}") }
            Self.guildEditReceiptBody=requestBytes
            Self.guildIdentityRequestID=rid; Self.guildIdentityRequests += 1
            if Self.guildIdentityRequests == 1 { return (503,#"{"message":"Fixture emblem claim interrupted"}"#) }
            return response(["ok":true,"guildId":id])
        }
        if ["guild-unified-owner","guild-unified-admin","guild-unified-unclaimed","guild-unified-old-server","guild-unified-landing-recovery","guild-unified-revalidation"].contains(scenario),
           path == "/api/guilds", method == "POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],let op=object["op"] as? String {
            Self.lock.lock(); defer { Self.lock.unlock() }
            let id="33333333-3333-4333-8333-333333333333"
            let admin=scenario == "guild-unified-admin"
            let unclaimed=scenario == "guild-unified-unclaimed"
            let oldServer=scenario == "guild-unified-old-server"
            func response(_ value:[String:Any]) -> (Int,String) {
                (200,String(decoding:try! JSONSerialization.data(withJSONObject:value),as:UTF8.self))
            }
            // Revocation happens on the next fresh detail read after the admin
            // committed its first edit and reopened. List/detail never expose
            // an unauthorized identity write.
            if op == "detail" {
                Self.unifiedEditorDetailReads += 1
                if Self.unifiedWrites > 0 { Self.unifiedPostWriteDetailReads += 1 }
            }
            let revalidation=scenario == "guild-unified-revalidation"
            if revalidation && op == "detail" {
                Self.unifiedRevalidationDetailReads += 1
                if Self.unifiedRevalidationDetailReads == 2 {
                    // Simulate a delayed stale read while the user switches
                    // apps again. A fresh generation must never consume it.
                    tagCheckDelay=8
                    return response(["guild":["id":id,"name":"Stale revoked guild","description":"","role":"member"],"members":[],"pendingInvites":[]])
                }
                if Self.unifiedRevalidationDetailReads == 3 {
                    return (503,#"{"message":"Fixture fresh read unavailable"}"#)
                }
            }
            let role=admin ? (Self.unifiedPostWriteDetailReads >= 2 ? "member" : "admin") : "owner"
            var guild:[String:Any] = ["id":id,"name":Self.guildName,"description":Self.guildDescription,"role":role]
            if !unclaimed {
                guild["tag"]=Self.guildTag;guild["crest"]=Self.guildCrest;guild["emblemColor"]=Self.guildEmblemColor;guild["emblemShape"]=Self.guildEmblemShape
            }
            switch op {
            case "list": return response(["guilds":[guild],"invites":[],"hasMoreGuilds":false,"badgeVisible":false])
            case "detail": return response(["guild":guild,"members":[],"pendingInvites":[],"canClaim":false])
            case "own_badge": return response(["badge":NSNull()])
            case "edit_guild_details":
                guard object["guildId"] as? String == id, role != "member",
                      let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil,
                      let name=object["name"] as? String,let description=object["description"] as? String,
                      let expectedName=object["expectedName"] as? String,let expectedDescription=object["expectedDescription"] as? String else { return (599,"{}") }
                if scenario == "guild-unified-landing-recovery" {
                    guard Set(object.keys)==["op","guildId","requestId","name","description","expectedName","expectedDescription"],
                          rid.lowercased()=="55555555-5555-4555-8555-555555555555",expectedName=="Fixture Guild",expectedDescription=="",
                          name=="Recovered Guild",description=="Recovered notes",Self.unifiedWrites==0 else { return (599,"{}") }
                    Self.unifiedWrites += 1;Self.guildName=name;Self.guildDescription=description
                    return response(["ok":true,"guildId":id])
                }
                if admin || unclaimed || oldServer || revalidation {
                    guard Set(object.keys)==["op","guildId","requestId","name","description","expectedName","expectedDescription"],
                          expectedName==Self.guildName,expectedDescription==Self.guildDescription,
                          name=="Fixture Guild Updated",description=="",Self.unifiedWrites==0,
                          !revalidation || Self.unifiedRevalidationDetailReads >= 4 else { return (599,"{}") }
                    Self.unifiedWrites += 1
                    if oldServer { return (400,#"{"message":"Invalid Guilds request."}"#) }
                    Self.guildName=name
                    return response(["ok":true,"guildId":id])
                }
                guard Set(object.keys)==["op","guildId","requestId","name","description","expectedName","expectedDescription","identity"],
                      let identity=object["identity"] as? [String:Any],Set(identity.keys)==["tag","crest","emblemColor","emblemShape","expectedTag","expectedCrest","expectedEmblemColor","expectedEmblemShape"],
                      identity["expectedTag"] as? String=="FIX1",identity["expectedCrest"] as? String=="oak",identity["expectedEmblemColor"] as? String=="forest",identity["expectedEmblemShape"] as? String=="shield",
                      identity["tag"] as? String=="RUNE",identity["crest"] as? String=="moon",identity["emblemColor"] as? String=="ocean",identity["emblemShape"] as? String=="hexagon",
                      description=="Unified notes" else { return (599,"{}") }
                Self.unifiedWrites += 1
                if Self.unifiedWrites==1 {
                    guard expectedName=="Fixture Guild",expectedDescription=="",name=="Fixture Guild Draft" else { return (599,"{}") }
                    Self.guildName="Concurrent Guild";Self.guildDescription="Concurrent notes"
                    return (409,#"{"message":"Refresh Guilds before trying again."}"#)
                }
                guard expectedName=="Concurrent Guild",expectedDescription=="Concurrent notes",name=="Fixture Guild Updated",Self.unifiedWrites==2 else { return (599,"{}") }
                Self.guildName=name;Self.guildDescription=description;Self.guildTag="RUNE";Self.guildCrest="moon";Self.guildEmblemColor="ocean";Self.guildEmblemShape="hexagon"
                return response(["ok":true,"guildId":id])
            default: return (599,"{}")
            }
        }
        // Account loads its own badge across all signed-in UI scenarios. Most
        // fixtures have no selected/visible guild, so return the real empty shape.
        if path == "/api/guilds", method == "POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
           object["op"] as? String == "own_badge", Set(object.keys) == ["op"] {
            Self.lock.lock();defer {Self.lock.unlock()}
            let badge:Any = Self.guildBadgeVisible
                ? (Self.guildPrimary=="44444444-4444-4444-8444-444444444444"
                    ? ["tag":"TRVL","crest":"moon"] : ["tag":Self.guildTag,"crest":Self.guildCrest,"emblemColor":Self.guildEmblemColor,"emblemShape":Self.guildEmblemShape]) as Any
                : NSNull()
            return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["badge":badge]),as:UTF8.self))
        }
        if ["friends-management", "guild-pending", "guild-empty", "guild-create-recovery", "guild-interrupt"].contains(scenario), path == "/api/guilds", method == "POST" {
            guard let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any],
                  let op = object["op"] as? String, object["location"] == nil else { return (599, "{}") }
            Self.lock.lock(); defer { Self.lock.unlock() }
            let id = "33333333-3333-4333-8333-333333333333"
            let shortHub=scenario=="friends-management" && ProcessInfo.processInfo.environment["RENFO_UI_GUILD_HUB_SHORT"] == "1"
            let guild: [String:Any] = ["id":id,"name":Self.guildName,"description":shortHub ? "A place for faire friends." : Self.guildDescription,"role":"owner","tag":Self.guildTag,"crest":Self.guildCrest,"emblemColor":Self.guildEmblemColor,"emblemShape":Self.guildEmblemShape]
            let joinID = "44444444-4444-4444-8444-444444444444"
            let joinCode = "55555555-5555-4555-8555-555555555555"
            let joinGuild: [String:Any] = ["id":joinID,"name":"Travel Guild","description":"Across fairs","role":"member","tag":"TRVL","crest":"moon"]
            if op == "set_primary" {
                let chosen = object["guildId"] as? String
                guard chosen == nil || (chosen == id && Self.guildRequests>0) || (chosen==joinID && Self.guildJoined) else { return (599,"{}") }
                Self.guildPrimary=chosen; Self.guildBadgeVisible=false
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"guildId":id]),as:UTF8.self))
            }
            if op == "set_badge_visibility", let primary=Self.guildPrimary, object["guildId"] as? String==primary, let visible=object["visible"] as? Bool {
                Self.guildBadgeVisible=visible
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"guildId":id]),as:UTF8.self))
            }
            if op == "invite" {
                guard object["guildId"] as? String==id, object["targetId"] as? String=="22222222-2222-4222-8222-222222222222",
                      let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil,
                      Self.guildInviteRequestID == nil || Self.guildInviteRequestID == rid else{return (599,"{}")}
                Self.guildInviteRequestID=rid;Self.guildInviteRequests += 1;Self.guildInvitePending=true
                if Self.guildInviteRequests==1{return (503,#"{"message":"Fixture invitation interrupted"}"#)}
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"guildId":id]),as:UTF8.self))
            }
            if op == "edit_guild_details" {
                guard object["guildId"] as? String == id,
                      Set(object.keys)==["op","guildId","requestId","name","description","expectedName","expectedDescription","identity"],
                      object["expectedName"] as? String == "Fixture Guild", object["expectedDescription"] as? String == "",
                      object["name"] as? String == "Fixture Guild", object["description"] as? String == "Updated guild notes",
                      let identity=object["identity"] as? [String:Any], Set(identity.keys)==["tag","crest","emblemColor","emblemShape","expectedTag","expectedCrest","expectedEmblemColor","expectedEmblemShape"],
                      identity["expectedTag"] as? String == "FIX1", identity["expectedCrest"] as? String == "oak",
                      identity["expectedEmblemColor"] as? String == "forest", identity["expectedEmblemShape"] as? String == "shield",
                      identity["tag"] as? String == "RUNE", identity["crest"] as? String == "oak",
                      identity["emblemColor"] as? String == "slate", identity["emblemShape"] as? String == "circle",
                      let rid=object["requestId"] as? String, UUID(uuidString:rid) != nil,
                      Self.guildIdentityRequestID == nil || Self.guildIdentityRequestID == rid,
                      let requestBytes=try? JSONSerialization.data(withJSONObject:object,options:.sortedKeys),
                      Self.guildEditReceiptBody == nil || Self.guildEditReceiptBody == requestBytes else { return (599,"{}") }
                Self.guildEditReceiptBody=requestBytes
                Self.guildIdentityRequestID=rid; Self.guildIdentityRequests += 1
                Self.guildDescription="Updated guild notes"
                Self.guildTag="RUNE"; Self.guildCrest="oak";Self.guildEmblemColor="slate";Self.guildEmblemShape="circle"
                if Self.guildIdentityRequests == 1 { return (503,#"{"message":"Fixture identity interrupted"}"#) }
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"guildId":id]),as:UTF8.self))
            }
            if op == "list" {
                Self.guildListReads += 1
                if scenario == "guild-pending", Self.guildListReads == 1 {
                    return (503, #"{"message":"Fixture guild list interrupted"}"#)
                }
                if scenario == "guild-create-recovery", Self.guildRequests >= 2, !Self.guildPostCreateRefreshFailed {
                    Self.guildPostCreateRefreshFailed = true
                    return (503, #"{"message":"Fixture guild list interrupted after confirmation"}"#)
                }
                var rows = Self.guildRequests == 0 ? [] : [guild]
                if Self.guildJoined { rows.append(joinGuild) }
                let pending: [[String:Any]] = scenario == "guild-pending" && !Self.guildDirectResponded
                    ? [["id":joinID,"name":"Travel Guild","description":"Across fairs"]] : []
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["guilds":rows,"invites":pending,"hasMoreGuilds":false,"primaryGuildId":Self.guildPrimary.map { $0 as Any } ?? NSNull(),"badgeVisible":Self.guildBadgeVisible]),as:UTF8.self))
            }
            if op == "preview_link" {
                let token = (object["token"] as? String)?.lowercased()
                if token == "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" {
                    Self.guildPreviewed = false
                    return (404, #"{"message":"Fixture invitation unavailable"}"#)
                }
                guard token == joinCode else { return (599,"{}") }
                Self.guildPreviewed = true
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["invite":["id":joinID,"name":"Travel Guild","description":"Across fairs","expiresAt":"2027-01-01T00:00:00Z"]]),as:UTF8.self))
            }
            if op == "accept_link" {
                guard Self.guildPreviewed, (object["token"] as? String)?.lowercased() == joinCode,
                      object["guildId"] as? String == joinID,
                      let rid=object["requestId"] as? String, UUID(uuidString:rid) != nil,
                      Self.guildAcceptRequestID == nil || Self.guildAcceptRequestID == rid else { return (599,"{}") }
                Self.guildAcceptRequestID = rid; Self.guildAcceptRequests += 1; Self.guildJoined = true
                if Self.guildAcceptRequests == 1 { return (503, #"{"message":"Fixture join interrupted"}"#) }
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"guildId":joinID]),as:UTF8.self))
            }
            if op == "accept" || op == "decline" {
                guard scenario == "guild-pending", !Self.guildDirectResponded, object["guildId"] as? String == joinID,
                      let rid=object["requestId"] as? String, UUID(uuidString:rid) != nil else { return (599,"{}") }
                Self.guildDirectResponded = true; Self.guildJoined = op == "accept"
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"guildId":joinID]),as:UTF8.self))
            }
            if op == "create_with_emblem" {
                guard let rid=object["requestId"] as? String, UUID(uuidString:rid) != nil,
                      object["name"] as? String=="Fixture Guild",object["crest"] as? String=="oak",
                      object["emblemColor"] as? String=="forest",object["emblemShape"] as? String=="shield" else { return (599,"{}") }
                if object["tag"] as? String=="TAKEN", Self.guildRequests == 0 {
                    Self.guildRejectedRequestID=rid
                    return (409,#"{"message":"That tag is unavailable. Choose another."}"#)
                }
                guard object["tag"] as? String=="FIX1", Self.guildRejectedRequestID != rid,
                      Self.guildRequestID == nil || Self.guildRequestID == rid else { return (599,"{}") }
                Self.guildRequestID=rid;Self.guildRequests += 1
                if Self.guildRequests == 1 { return (503, #"{"message":"Fixture connection interrupted"}"#) }
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"guildId":id]),as:UTF8.self))
            }
            if op == "detail", object["guildId"] as? String == id {
                var members:[[String:Any]]=[["id":UITestFixtures.userID,"username":"Fixture User","role":"owner"]]
                if scenario=="friends-management", ProcessInfo.processInfo.environment["RENFO_UI_GUILD_HUB_SCROLL"] == "1" {
                    for index in 1...16 {
                        members.append(["id":String(format:"99999999-9999-4999-8999-%012d",index),"username":"Fixture Guild Member \(index)","role":"member"])
                    }
                }
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["guild":guild,"members":members,"pendingInvites":Self.guildInvitePending ? [["id":"22222222-2222-4222-8222-222222222222","username":"Fixture Friend"]] : [],"canClaim":false,"primaryGuildId":Self.guildPrimary.map { $0 as Any } ?? NSNull(),"badgeVisible":Self.guildBadgeVisible]),as:UTF8.self))
            }
            let peer = "66666666-6666-4666-8666-666666666666"
            if op == "detail", object["guildId"] as? String == joinID, Self.guildJoined {
                let members: [[String:Any]] = Self.guildPeerBlocked ? [] : [["id":peer,"username":"Fixture Peer","role":"owner"]]
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["guild":joinGuild,"members":members,"pendingInvites":[] as [String],"canClaim":false,"hasMoreMembers":false,"primaryGuildId":Self.guildPrimary.map { $0 as Any } ?? NSNull(),"badgeVisible":Self.guildBadgeVisible]),as:UTF8.self))
            }
            if op == "block_member", object["guildId"] as? String == joinID, object["targetId"] as? String == peer, Self.guildJoined {
                Self.guildPeerBlocked = true
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"guildId":joinID]),as:UTF8.self))
            }
            return (599,"{}")
        }
        if scenario=="friends-guild-badge",path=="/api/guild-report",method=="POST" {
            guard let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
                  object["op"] as? String=="report_badge",object["guildId"]==nil,
                  object["targetId"] as? String=="22222222-2222-4222-8222-222222222222",
                  object["observedTag"] as? String=="ALLY",object["reason"] as? String=="harassment",
                  let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil else{return (599,"{}")}
            Self.lock.lock();defer {Self.lock.unlock()}
            guard Self.guildReportRequestID==nil || Self.guildReportRequestID==rid else{return (599,"{}")}
            Self.guildReportRequestID=rid;Self.guildReportRequests += 1
            if Self.guildReportRequests==1{return (503,#"{"message":"Fixture report interrupted"}"#)}
            return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"id":rid]),as:UTF8.self))
        }
        if path == "/api/guilds", method == "POST",
           let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any],
           object["op"] as? String == "list", Set(object.keys) == ["op"] {
            return (200, #"{"guilds":[],"invites":[],"hasMoreGuilds":false}"#)
        }
        if scenario == "friends-management", path == "/api/guild-report", method == "POST" {
            guard let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any],
                  object["guildId"] as? String == "44444444-4444-4444-8444-444444444444",
                  object["kind"] as? String == "member", object["targetId"] as? String == "66666666-6666-4666-8666-666666666666",
                  object["reason"] as? String == "harassment",
                  let rid = object["requestId"] as? String, UUID(uuidString:rid) != nil
            else { return (599,"{}") }
            Self.lock.lock(); defer { Self.lock.unlock() }
            guard Self.guildReportRequestID == nil || Self.guildReportRequestID == rid else { return (599,"{}") }
            Self.guildReportRequestID = rid; Self.guildReportRequests += 1
            if Self.guildReportRequests == 1 { return (503,#"{"message":"Fixture report interrupted"}"#) }
            return (200,#"{"ok":true,"id":"77777777-7777-4777-8777-777777777777"}"#)
        }
        // Feed is now the default activity on every authorized Guild hub.
        // Only the explicit synthetic guild IDs and the read-only list op
        // are accepted in the other existing test scenarios.
        if path == "/api/guild-feed",method == "POST",scenario != "friends-management",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
           Set(object.keys)==["op","guildId"],object["op"] as? String=="list",
           let id=object["guildId"] as? String {
            let first="33333333-3333-4333-8333-333333333333",second="44444444-4444-4444-8444-444444444444"
            if scenario=="guild-primary-route-cross-section-denied",id==second {
                return (200,#"{"items":[{"id":"66666666-6666-4666-8666-666666666666","authorId":"22222222-2222-4222-8222-222222222222","username":"Fixture Private Member","body":"Fixture authorized guild post","createdAt":"2026-12-29T16:00:00Z","revision":1,"canEdit":false,"canDelete":false,"kind":"post","pinned":false}]}"#)
            }
            if scenario=="guild-primary-route-known",id==second {
                // A warm Feed visit must retain its verified empty state
                // while the next owner-scoped read is genuinely pending.
                Self.lock.lock();Self.guildFeedTransitionReads+=1;let read=Self.guildFeedTransitionReads;Self.lock.unlock()
                guildFeedTransitionDelay=read==1 ? 0.2 : 8
                return (200,#"{"items":[]}"#)
            }
            if ["guild-primary-route-paginated","guild-primary-route-revoked-warm"].contains(scenario),[first,second].contains(id) {
                if id==second {Self.lock.lock();Self.primaryRouteVisited=true;Self.lock.unlock()}
                return (200,#"{"items":[]}"#)
            }
            if scenario=="guild-primary-route-revoked",id==first {return (200,#"{"items":[]}"#)}
            if scenario.hasPrefix("guild-member-title-"),id==first {return (200,#"{"items":[]}"#)}
            if ["guild-directory-owner","guild-directory-admin","guild-emblem-unclaimed",
                "guild-unified-owner","guild-unified-admin","guild-unified-unclaimed","guild-unified-revalidation",
                "guild-unified-old-server","guild-unified-landing-recovery"].contains(scenario), id==first {
                return (200,#"{"items":[]}"#)
            }
            if ["guild-pending","guild-create-recovery","guild-interrupt","guild-empty"].contains(scenario) {
                Self.lock.lock();defer{Self.lock.unlock()}
                if (id==first && Self.guildRequests>0)||(id==second && Self.guildJoined) {
                    return (200,#"{"items":[]}"#)
                }
            }
            return (599,"{}")
        }
        if scenario == "friends-management", path == "/api/guild-feed", method == "POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
           Set(object.keys)==["op","guildId"], object["op"] as? String=="list",
           object["guildId"] as? String=="44444444-4444-4444-8444-444444444444" {
            Self.lock.lock();defer{Self.lock.unlock()}
            return Self.guildJoined ? (200,#"{"items":[]}"#):(599,"{}")
        }
        if scenario=="friends-management",ProcessInfo.processInfo.environment["RENFO_UI_GUILD_PHOTO"]=="1",path=="/api/guild-photo",method=="POST" {
            guard let url=request.url,let query=URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems,
                query.first(where:{$0.name=="guildId"})?.value=="33333333-3333-4333-8333-333333333333",
                let id=query.first(where:{$0.name=="photoId"})?.value,UUID(uuidString:id) != nil,
                request.value(forHTTPHeaderField:"Content-Type")=="image/jpeg" else{return (599,"{}")}
            let data=requestData()
            guard data.count>3,data[0]==255,data[1]==216 else{return (599,"{}")}
            Self.lock.lock();defer{Self.lock.unlock()}
            guard Self.guildPhotoID==nil || (Self.guildPhotoID==id && Self.guildPhotoBytes==data) else{return (599,"{}")}
            Self.guildPhotoID=id;Self.guildPhotoBytes=data;Self.guildPhotoUploadRequests+=1
            if Self.guildPhotoUploadRequests==1{return (503,#"{"message":"Fixture photo upload interrupted"}"#)}
            guard Self.guildPhotoUploadRequests==2 else{return (599,"{}")}
            return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"id":id]),as:UTF8.self))
        }
        if scenario=="friends-management",ProcessInfo.processInfo.environment["RENFO_UI_GUILD_ANNOUNCEMENTS"]=="1",path=="/api/guild-announcements",method=="POST" {
            guard let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
                let op=object["op"] as? String,object["guildId"] as? String=="33333333-3333-4333-8333-333333333333" else{return (599,"{}")}
            Self.lock.lock();defer{Self.lock.unlock()}
            let epoch="2027-01-01T00:00:00+00:00"
            if op=="enable" {
                guard let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil,
                    object["revision"] as? Int==0,object["membershipEpoch"] as? String==epoch,
                    Self.guildAnnouncementFirstID==nil||Self.guildAnnouncementFirstID==rid else{return (599,"{}")}
                Self.guildAnnouncementFirstID=rid;Self.guildAnnouncementWrites+=1
                Self.guildAnnouncementEnabled=true;Self.guildAnnouncementRevision=1
                if Self.guildAnnouncementWrites==1{return (503,#"{"message":"Fixture preference interrupted"}"#)}
                guard Self.guildAnnouncementWrites==2 else{return (599,"{}")}
            } else if op=="disable" {
                guard let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil,rid != Self.guildAnnouncementFirstID else{return (599,"{}")}
                Self.guildAnnouncementEnabled=false;Self.guildAnnouncementRevision=2
            } else if op != "read" {return (599,"{}")}
            let response:[String:Any]=["enabled":Self.guildAnnouncementEnabled,"revision":Self.guildAnnouncementRevision,"membershipEpoch":epoch]
            return (200,String(decoding:try! JSONSerialization.data(withJSONObject:response),as:UTF8.self))
        }
        if scenario == "friends-management", path == "/api/guild-feed", method == "POST" {
            guard let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any], let op=object["op"] as? String,
                  object["guildId"] as? String=="33333333-3333-4333-8333-333333333333" else{return (599,"{}")}
            Self.lock.lock(); defer { Self.lock.unlock() }
            if op=="list" {
                if ProcessInfo.processInfo.environment["RENFO_UI_GUILD_HUB_SHORT"] == "1" { return (200,#"{"items":[]}"#) }
                if ProcessInfo.processInfo.environment["RENFO_UI_GUILD_FEED_TRANSITIONS"] == "1" {
                    Self.guildFeedTransitionReads += 1
                    let read = Self.guildFeedTransitionReads
                    // Leave enough time for hosted AX and screenshot sampling
                    // before the first simulated response; remain below the
                    // actual 10-second request timeout.
                    guildFeedTransitionDelay = read == 1 ? 9.0 : read == 2 ? 0.2 : 6.0
                    if read == 1 { return (503,#"{"message":"Fixture feed temporarily unavailable"}"#) }
                    return (200,#"{"items":[]}"#)
                }
                var posts:[[String:Any]] = [ ["id":"66666666-6666-4666-8666-666666666666","authorId":"22222222-2222-4222-8222-222222222222","username":"Fixture Member","body":"Meet at the pavilion","createdAt":"2026-12-29T16:00:00Z","revision":1,"canEdit":false,"canDelete":true,"canPin":true,"kind":"post","pinned":true] ]
                if ProcessInfo.processInfo.environment["RENFO_UI_GUILD_REACTIONS"] == "1" {
                    let mine = Self.guildReaction
                    posts[0]["reactions"] = ["like": mine == "like" ? 1 : 0,
                                              "love": mine == "love" ? 1 : 0,
                                              "cheer": mine == "cheer" ? 1 : 0,
                                              "mine": mine.map { $0 as Any } ?? NSNull()]
                }
                if ProcessInfo.processInfo.environment["RENFO_UI_GUILD_HUB_SCROLL"] == "1" {
                    for index in 1...8 {
                        let id=String(format:"88888888-8888-4888-8888-%012d",index)
                        posts.append(["id":id,"authorId":"22222222-2222-4222-8222-222222222222","username":"Fixture Member",
                            "body":"Fixture guild update \(index)","createdAt":"2026-12-29T16:00:00Z","revision":1,
                            "canEdit":false,"canDelete":true,"canPin":true,"kind":"post","pinned":false])
                    }
                }
                if Self.guildPhotoPostRequests==2,let id=Self.guildPhotoPostID,let photo=Self.guildPhotoID {
                    posts.append(["id":id,"authorId":"11111111-1111-4111-8111-111111111111","username":"Fixture User","body":"Fixture photo post","createdAt":"2026-12-29T17:00:00Z","revision":1,"canEdit":true,"canDelete":true,"canPin":true,"kind":"post","pinned":false,"photoId":photo])
                }
                if Self.guildFeedCreateRequests == 2, let id=Self.guildFeedCreateID {
                    posts.append(["id":id,"authorId":"11111111-1111-4111-8111-111111111111","username":"Fixture User","body":"Fixture new post","createdAt":"2026-12-29T17:00:00Z","revision":1,"canEdit":true,"canDelete":true,"canPin":true,"kind":"post","pinned":false])
                }
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["items":posts]),as:UTF8.self))
            }
            if op=="comments" { return (200,#"{"items":[]}"#) }
            if op == "react", ProcessInfo.processInfo.environment["RENFO_UI_GUILD_REACTIONS"] == "1",
               let rid=object["requestId"] as? String, UUID(uuidString:rid) != nil,
               let id=object["itemId"] as? String, id == "66666666-6666-4666-8666-666666666666",
               let reaction=object["reaction"] as? String, ["like","love","cheer","none"].contains(reaction) {
                Self.guildReactionRequests += 1
                if Self.guildReactionRequests == 1 {
                    guard reaction == "like" else {return (599,"{}")}
                    Self.guildReactionFirstRequestID=rid;Self.guildReaction=reaction
                    return (503,#"{"message":"Fixture reaction interrupted"}"#)
                }
                if Self.guildReactionRequests == 2 {
                    guard rid == Self.guildReactionFirstRequestID,reaction == "like" else {return (599,"{}")}
                } else {
                    guard rid != Self.guildReactionFirstRequestID,
                          (Self.guildReactionRequests == 3 && reaction == "love") || (Self.guildReactionRequests == 4 && reaction == "none") else {return (599,"{}")}
                }
                Self.guildReaction = reaction == "none" ? nil : reaction
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"id":id]),as:UTF8.self))
            }
            if op=="create",ProcessInfo.processInfo.environment["RENFO_UI_GUILD_PHOTO"]=="1",object["body"] as? String=="Fixture photo post" {
                guard let rid=object["requestId"] as? String,let id=object["itemId"] as? String,
                    UUID(uuidString:rid) != nil,UUID(uuidString:id) != nil,
                    Self.guildPhotoUploadRequests==2,object["photoId"] as? String==Self.guildPhotoID,
                    Self.guildPhotoPostReceipt==nil||(Self.guildPhotoPostReceipt==rid&&Self.guildPhotoPostID==id) else{return (599,"{}")}
                Self.guildPhotoPostReceipt=rid;Self.guildPhotoPostID=id;Self.guildPhotoPostRequests+=1
                if Self.guildPhotoPostRequests==1{return (503,#"{"message":"Fixture photo post interrupted"}"#)}
                guard Self.guildPhotoPostRequests==2 else{return (599,"{}")}
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"id":id]),as:UTF8.self))
            }
            if op=="create", let rid=object["requestId"] as? String, let id=object["itemId"] as? String,
               object["body"] as? String == "Fixture new post" {
                guard Self.guildFeedCreateRequestID == nil || Self.guildFeedCreateRequestID == rid,
                      Self.guildFeedCreateID == nil || Self.guildFeedCreateID == id,
                      Self.guildFeedCreateRequests < 2 else { return (599,"{}") }
                Self.guildFeedCreateID=id; Self.guildFeedCreateRequestID=rid; Self.guildFeedCreateRequests += 1
                if Self.guildFeedCreateRequests == 1 { return (503,#"{"message":"Fixture post interrupted"}"#) }
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"id":id]),as:UTF8.self))
            }
            return (599,"{}")
        }
        if ["guild-primary-route-known","guild-primary-route-cross-section-denied"].contains(scenario),path=="/api/guild-events",method=="POST",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],
           Set(object.keys)==["op","guildId"],object["op"] as? String=="list",
           object["guildId"] as? String=="44444444-4444-4444-8444-444444444444" {
            Self.lock.lock();Self.guildEventTransitionReads+=1;let read=Self.guildEventTransitionReads;Self.lock.unlock()
            if scenario=="guild-primary-route-cross-section-denied" {
                guildEventTransitionDelay=0.2
                return read==1 ? (403,#"{"message":"Fixture activity access denied"}"#) : (404,#"{"message":"Fixture membership revoked"}"#)
            }
            guildEventTransitionDelay=read==1 ? 0.2 : 8
            return (200,#"{"items":[]}"#)
        }
        if scenario=="friends-management",path=="/api/guild-events",method=="POST" {
            guard let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],let op=object["op"] as? String,object["guildId"] as? String=="33333333-3333-4333-8333-333333333333" else{return (599,"{}")}
            var event:[String:Any]=["id":"77777777-7777-4777-8777-777777777777","title":"Campfire","festivalId":1,"festivalName":"Mock Festival One","startsAt":ISO8601DateFormatter().string(from:Date().addingTimeInterval(86400)),"endsAt":ISO8601DateFormatter().string(from:Date().addingTimeInterval(97200)),"timezone":"America/Chicago","meetingSpot":"Camp pavilion","cancelled":false,"revision":1,"canManage":true,"canReport":false,"response":NSNull(),"counts":["going":0,"maybe":0,"notGoing":0]]
            if ProcessInfo.processInfo.environment["RENFO_UI_GUILD_EVENT_COORDINATION"]=="1" {
                Self.lock.lock();defer{Self.lock.unlock()}
                let eventID="77777777-7777-4777-8777-777777777777"
                if op=="rsvp" {
                    guard object["itemId"] as? String==eventID,
                        let response=object["response"] as? String,["going","maybe","not_going"].contains(response),
                        let shared=object["shareResponse"] as? Bool,
                        let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil else{return (599,"{}")}
                    Self.coordinationRSVP=response;Self.coordinationShared=shared
                    Self.actions += 1; let count=Self.actions
                    Task { @MainActor in UITestNetworkMonitor.shared.actions=count }
                    return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"id":eventID]),as:UTF8.self))
                } else if op=="clear_rsvp" {
                    guard object["itemId"] as? String==eventID,
                        let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil else{return (599,"{}")}
                    Self.coordinationRSVP=nil;Self.coordinationShared=false
                    Self.actions += 1; let count=Self.actions
                    Task { @MainActor in UITestNetworkMonitor.shared.actions=count }
                    return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["ok":true,"id":eventID]),as:UTF8.self))
                }
                event["response"]=Self.coordinationRSVP.map{$0 as Any} ?? NSNull()
                event["shareResponse"]=Self.coordinationShared
                event["meetingPoint"]=["latitude":30.0,"longitude":-97.0]
                var attendees:[[String:Any]]=[["id":"22222222-2222-4222-8222-222222222222","username":"Fixture Friend","response":"going"]]
                if Self.coordinationShared,let response=Self.coordinationRSVP {
                    attendees.append(["id":UITestFixtures.userID,"username":"Fixture User","response":response])
                }
                event["attendees"]=attendees;event["moreAttendees"]=false
                event["counts"]=["going":1+(Self.coordinationRSVP=="going" ? 1:0),"maybe":Self.coordinationRSVP=="maybe" ? 1:0,"notGoing":Self.coordinationRSVP=="not_going" ? 1:0]
            }
            if op=="list" {
                if ProcessInfo.processInfo.environment["RENFO_UI_GUILD_HUB_SHORT"] == "1" { return (200,#"{"items":[]}"#) }
                if ProcessInfo.processInfo.environment["RENFO_UI_GUILD_EVENTS_TRANSITIONS"] == "1" {
                    Self.lock.lock(); Self.guildEventTransitionReads += 1
                    let read = Self.guildEventTransitionReads; Self.lock.unlock()
                    // Hosted XCTest can spend more than six seconds resolving the
                    // first visible loading state's native accessibility geometry.
                    // Keep that first synthetic read pending long enough to prove
                    // actual pixels before delivering the same exact failure.
                    guildEventTransitionDelay = read == 1 ? 25.0 : 6.0
                    if read == 1 || read == 3 { return (503,#"{"message":"Fixture events temporarily unavailable"}"#) }
                    if read == 5 { return (403,#"{"message":"Fixture membership revoked"}"#) }
                    return (200,#"{"items":[]}"#)
                }
                if ProcessInfo.processInfo.environment["RENFO_UI_GUILD_HUB_SCROLL"] == "1" {
                    var events=[event]
                    for index in 1...8 {
                        var item=event
                        item["id"]=String(format:"77777777-7777-4777-8777-%012d",index)
                        item["title"]="Fixture guild event \(index)"
                        events.append(item)
                    }
                    return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["items":events]),as:UTF8.self))
                }
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["items":[event]]),as:UTF8.self))
            }
            if op=="detail" {return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["event":event]),as:UTF8.self))}
            return (599,"{}")
        }
        if path == "/api/notification-device",method=="POST",
           ProcessInfo.processInfo.environment["RENFO_UI_NOTIFICATIONS"]=="1",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any] {
            guard object["op"] as? String=="available",["development","production"].contains(object["environment"] as? String ?? ""),Set(object.keys)==["op","environment"] else{return (599,"{}")}
            Task {@MainActor in UITestNetworkMonitor.shared.notificationAvailabilityReads+=1}
            return (200,#"{"available":false}"#)
        }
        if path == "/api/messages",method=="POST",
           ProcessInfo.processInfo.environment["RENFO_UI_MESSAGES"]=="1",
           let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],let op=object["op"] as? String {
            let guild=scenario.hasPrefix("guild-primary-route-")
            let target=guild ? "44444444-4444-4444-8444-444444444444" : "22222222-2222-4222-8222-222222222222"
            let peer="22222222-2222-4222-8222-222222222222",message="33333333-3333-4333-8333-333333333333"
            let sent="2027-01-01T02:00:00Z"
            func response(_ value:[String:Any])->(Int,String) {(200,String(decoding:try! JSONSerialization.data(withJSONObject:value),as:UTF8.self))}
            Self.lock.lock();defer {Self.lock.unlock()}
            if op=="inbox" {
                guard Set(object.keys)==["op"] else{return (599,"{}")}
                return response(["items":[["id":"99999999-9999-4999-8999-999999999999","kind":"friend","targetId":target,"title":"Fixture Friend","latestAt":sent,"muted":Self.fixtureMessageMuted,"unread":!Self.fixtureMessageRead]],"hasMore":false])
            }
            guard object["kind"] as? String==(guild ? "guild":"friend"),object["targetId"] as? String==target else{return (599,"{}")}
            let incoming:[String:Any]=["id":message,"authorId":peer,"username":"Fixture Friend","body":"Fixture incoming message","sentAt":sent,"mine":false]
            switch op {
            case "list":
                if ProcessInfo.processInfo.environment["RENFO_UI_MESSAGES_REVOKE"]=="1",Self.fixtureMessageRead {return (404,#"{"message":"Conversation unavailable"}"#)}
                var items=[incoming]
                if let id=Self.fixtureMessageID {items.insert(["id":id,"authorId":UITestFixtures.userID,"username":"Fixture User","body":"Fixture reply","sentAt":"2027-01-01T02:01:00Z","mine":true],at:0)}
                return response(["items":items,"hasMore":false,"muted":Self.fixtureMessageMuted,"unread":!Self.fixtureMessageRead])
            case "read":
                guard let id=object["messageId"] as? String,id==message || id==Self.fixtureMessageID else{return (599,"{}")}
                Self.fixtureMessageRead=true;return response(["ok":true,"id":id])
            case "send":
                guard object["body"] as? String=="Fixture reply",let id=object["messageId"] as? String,UUID(uuidString:id) != nil,Self.fixtureMessageID==nil || Self.fixtureMessageID==id else{return (599,"{}")}
                Self.fixtureMessageID=id;Self.fixtureMessageSends+=1
                if Self.fixtureMessageSends==1 {return (503,#"{"message":"Fixture send interrupted"}"#)}
                guard Self.fixtureMessageSends==2 else{return (599,"{}")}
                return response(["ok":true,"id":id])
            case "mute":
                guard let value=object["muted"] as? Bool else{return (599,"{}")}
                Self.fixtureMessageMuted=value;return response(["ok":true,"muted":value])
            case "report":
                guard object["messageId"] as? String==message,object["reason"] as? String=="harassment" else{return (599,"{}")}
                Self.fixtureMessageReported=true;return response(["ok":true,"id":"88888888-8888-4888-8888-888888888888"])
            default:return (599,"{}")
            }
        }
        if path == "/api/friends", method == "POST",
           let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any],
           object["op"] as? String == "availability" {
            if UITestFixtures.tabsLayout && scenario == "people-granted-map" &&
               ProcessInfo.processInfo.environment["RENFO_UI_TABS_RETRY"] == "1" {
                Self.lock.lock(); Self.tabsAvailabilityReads += 1; let read = Self.tabsAvailabilityReads; Self.lock.unlock()
                if read == 1 { socialAvailability = true; return (503, #"{"message":"Fixture People unavailable"}"#) }
            }
            let people = ["friends-meetups-map", "people-granted-map", "people-denied-map", "party-invite-preview"].contains(scenario)
            return (200, people ? "{\"enabled\":true,\"peopleEnabled\":true}" : (["friends-management", "friends-accepted", "friends-incoming", "friends-guild-badge", "friends-search-resume"].contains(scenario) ? "{\"enabled\":true}" : "{\"enabled\":false}"))
        }
        if ["friends-meetups-map", "people-granted-map", "people-denied-map", "party-invite-preview"].contains(scenario), path == "/api/friends", method == "POST" {
            if UITestFixtures.tabsEmptyFriends {
                guard let request=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],let op=request["op"] as? String else{return (599,"{}")}
                if op=="list" {return (200,#"{"people":[],"blocked":[]}"#)}
                if op=="search" {return (200,#"{"candidates":[]}"#)}
                return (599,"{}")
            }
            if UITestFixtures.tabsFriendHub {
                guard let request=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],let op=request["op"] as? String else{return (599,"{}")}
                Self.lock.lock();defer {Self.lock.unlock()}
                if op=="accept" {
                    guard request["targetId"] as? String=="88888888-8888-4888-8888-888888888888",let receipt=request["requestId"] as? String,UUID(uuidString:receipt) != nil,Self.tabsFriendAcceptReceipt==nil || Self.tabsFriendAcceptReceipt==receipt else{return (599,"{}")}
                    Self.tabsFriendAcceptReceipt=receipt;Self.tabsFriendAccepted=true
                } else if op != "list" {return (599,"{}")}
                let roster:[[String:Any]]=[["id":"22222222-2222-4222-8222-222222222222","username":"Fixture Friend","status":"friend"],["id":"77777777-7777-4777-8777-777777777777","username":"Quiet Friend","status":"friend"],["id":"88888888-8888-4888-8888-888888888888","username":"Incoming Friend","status":Self.tabsFriendAccepted ? "friend" : "incoming"]]
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["people":roster,"blocked":[] as [Any]]),as:UTF8.self))
            }
            return (200, "{\"people\":[{\"id\":\"22222222-2222-4222-8222-222222222222\",\"username\":\"Fixture Friend\",\"status\":\"friend\"}],\"blocked\":[]}")
        }
        if ["friends-management", "friends-accepted", "friends-incoming", "friends-guild-badge", "friends-search-resume"].contains(scenario), path == "/api/friends", method == "POST" {
            guard let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any],
                  let operation = object["op"] as? String else { return (599, "{}") }
            let id = "22222222-2222-4222-8222-222222222222"
            Self.lock.lock(); defer { Self.lock.unlock() }
            func person(_ status: String) -> [String: Any] {
                var result:[String:Any] = ["id":id,"username":"Fixture Friend","status":status]
                if scenario=="friends-guild-badge" && status=="friend" && operation != "search" { result["guildBadge"]=["tag":"ALLY","crest":"moon","emblemColor":"ocean","emblemShape":"hexagon"] }
                return result
            }
            if ["friends-accepted", "friends-incoming", "friends-guild-badge"].contains(scenario) && Self.friendRequests == 0 {
                Self.friendStatus = scenario == "friends-incoming" ? "incoming" : "friend"
                Self.friendRequests = 1
            }
            if scenario=="friends-management",Self.guildRequests>0,operation=="list",Self.friendRequests==0 {
                Self.friendStatus="friend";Self.friendRequests=1
            }
            if operation == "discoverability" {
                return (200, "{\"discoverable\":\(Self.friendDiscoverable)}")
            }
            if operation == "set_discoverability" {
                guard let value = object["discoverable"] as? Bool else { return (599, "{}") }
                Self.friendDiscoverable = value
                return (200, "{\"discoverable\":\(value)}")
            }
            if operation == "search" {
                guard let raw = object["username"] as? String, !raw.isEmpty, raw == raw.trimmingCharacters(in: .whitespacesAndNewlines) else { return (599, "{}") }
                let query = raw.lowercased()
                if scenario == "friends-search-resume" {
                    guard query == "f" else { return (599,"{}") }
                    Self.resumedSearches += 1
                    return Self.resumedSearches == 1
                        ? (200,#"{"candidates":[{"id":"22222222-2222-4222-8222-222222222222","username":"Fixture Friend","status":"none"}]}"#)
                        : (200,#"{"candidates":[{"id":"99999999-9999-4999-8999-999999999999","username":"Fixture Other","status":"none"}]}"#)
                }
                if query == "err" {
                    Self.friendSearchErrors += 1
                    if Self.friendSearchErrors == 1 { return (503, "{\"message\":\"Fixture search unavailable\"}") }
                }
                var candidates: [[String: Any]] = []
                if "fixture friend".hasPrefix(query), Self.friendStatus != "blocked" {
                    candidates.append(person(Self.friendStatus ?? "none"))
                }
                if "fixture other".hasPrefix(query) {
                    candidates.append(["id":"99999999-9999-4999-8999-999999999999","username":"Fixture Other","status":"none"])
                }
                return (200, String(decoding: try! JSONSerialization.data(withJSONObject: ["candidates":candidates]), as: UTF8.self))
            }
            if scenario == "friends-management", ["issue_link", "preview_link", "revoke_link"].contains(operation) {
                if operation == "revoke_link" {
                    guard Set(object.keys)==["op"] else { return (599,"{}") }
                    return (200,#"{"revoked":true}"#)
                }
                guard Set(object.keys)==["op","linkToken"], let token=object["linkToken"] as? String,
                    token.count==32, token.unicodeScalars.allSatisfy({"0123456789abcdef".unicodeScalars.contains($0)}) else { return (599,"{}") }
                if operation=="preview_link" && token != String(repeating:"a",count:32) {
                    return (404,#"{"message":"Fixture friend link unavailable"}"#)
                }
                let formatter=ISO8601DateFormatter()
                let now=Date()
                var result:[String:Any]=["serverNow":formatter.string(from:now),"expiresAt":formatter.string(from:now.addingTimeInterval(540))]
                if operation=="preview_link" { result["candidate"]=person(Self.friendStatus ?? "none") }
                return (200,String(decoding:try! JSONSerialization.data(withJSONObject:result),as:UTF8.self))
            }
            if operation == "lookup" {
                guard object["username"] as? String == "Fixture Friend" else { return (599, "{}") }
                return (200, String(decoding: try! JSONSerialization.data(withJSONObject: ["candidate": person(Self.friendStatus ?? "none")]), as: UTF8.self))
            }
            if operation == "request" || operation == "request_link" {
                if operation == "request_link" {
                    guard scenario=="friends-management", Set(object.keys)==["op","linkToken","targetId","requestId"],
                          object["linkToken"] as? String == String(repeating:"a", count:32) else { return (599,"{}") }
                } else { guard object["username"] as? String == "Fixture Friend" else { return (599,"{}") } }
                guard object["targetId"] as? String == id, let key = object["requestId"] as? String,
                      UUID(uuidString: key) != nil, Self.friendRequestID == nil || Self.friendRequestID == key else { return (599, "{}") }
                Self.friendRequestID = key; Self.friendRequests += 1; Self.friendStatus = "outgoing"
                if Self.friendRequests == 1 { return (503, "{\"message\":\"Fixture connection interrupted\"}") }
            } else if operation == "block" {
                guard object["targetId"] as? String == id, object["username"] == nil, let key=object["requestId"] as? String, UUID(uuidString:key) != nil else { return (599, "{}") }
                Self.friendStatus = "blocked"
            }
            else if operation == "accept" {
                guard object["targetId"] as? String == id, Self.friendStatus == "incoming", let key=object["requestId"] as? String, UUID(uuidString:key) != nil else { return (599, "{}") }
                Self.friendStatus="friend"
            } else if operation == "unblock" || operation == "remove" {
                guard object["targetId"] as? String == id, let key=object["requestId"] as? String, UUID(uuidString:key) != nil else { return (599, "{}") }
                Self.friendStatus=nil
            } else if operation != "list" { return (599, "{}") }
            let people = Self.friendStatus.flatMap { $0 == "blocked" ? nil : person($0) }.map { [$0] } ?? []
            let blocked = Self.friendStatus == "blocked" ? [person("blocked")] : []
            return (200, String(decoding: try! JSONSerialization.data(withJSONObject: ["people": people, "blocked": blocked]), as: UTF8.self))
        }
        if scenario=="friends-accepted",ProcessInfo.processInfo.environment["RENFO_UI_SOCIAL_PROFILE"]=="1",path=="/api/social-profile",method=="POST" {
            guard let object=try? JSONSerialization.jsonObject(with:requestData()) as? [String:Any],let op=object["op"] as? String else{return (599,"{}")}
            Self.lock.lock();defer{Self.lock.unlock()}
            if op=="friend" {
                guard object["targetId"] as? String=="22222222-2222-4222-8222-222222222222" else{return (599,"{}")}
                Self.socialProfilePeerReads+=1
                if Self.socialProfilePeerReads>1{return (404,#"{"message":"This profile is unavailable."}"#)}
                return (200,#"{"profile":{"revision":1,"persona":"Fixture Baron","interests":"Music","homeFaire":null,"favoriteFaires":[],"visits":[{"id":7,"name":"Historical Faire","year":2025}]}}"#)
            }
            if op=="save" {
                guard let rid=object["requestId"] as? String,UUID(uuidString:rid) != nil,
                    object["revision"] as? Int==0,object["persona"] as? String=="Fixture Baron",
                    object["shareProfile"] as? Bool==true,object["shareVisitHistory"] as? Bool==true,
                    object["homeFaireId"] is NSNull, (object["favoriteFaireIds"] as? [Int])?.isEmpty==true else{return (599,"{}")}
                guard Self.socialProfileSaveID==nil||Self.socialProfileSaveID==rid else{return (599,"{}")}
                Self.socialProfileSaveID=rid;Self.socialProfileWrites+=1
                Self.socialProfileRevision=1;Self.socialProfilePersona="Fixture Baron";Self.socialProfileShared=true;Self.socialProfileVisits=true
                if Self.socialProfileWrites==1{return (503,#"{"message":"Fixture save interrupted"}"#)}
                guard Self.socialProfileWrites==2 else{return (599,"{}")}
            } else if op=="hide" {
                Self.socialProfileRevision+=1;Self.socialProfileShared=false;Self.socialProfileVisits=false
            } else if op != "read" {return (599,"{}")}
            let profile:[String:Any]=["revision":Self.socialProfileRevision,"persona":Self.socialProfilePersona,"interests":"","homeFaire":NSNull(),
                "favoriteFaires":[],"shareProfile":Self.socialProfileShared,"shareVisitHistory":Self.socialProfileVisits]
            return (200,String(decoding:try! JSONSerialization.data(withJSONObject:["profile":profile]),as:UTF8.self))
        }
        if scenario == "account-save", path == "/api/profile", method == "PATCH" {
            let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any]
            guard object?["username"] as? String == "Fixture Updated" else { return (599, "{}") }
            Self.lock.lock(); Self.usernamePatches += 1; let first = Self.usernamePatches == 1
            if !first { Self.username = "Fixture Updated" }; Self.lock.unlock()
            recordAction()
            return first ? (503, "{\"message\":\"Fixture save unavailable\"}") : (200, Self.profile())
        }
        if scenario == "account-avatar", path == "/api/profile/avatar", ["POST", "DELETE"].contains(method) {
            Self.lock.lock(); Self.avatarPosts += 1; let first = method == "POST" && Self.avatarPosts == 1
            if !first { Self.hasAvatar = method == "POST" }; Self.lock.unlock()
            recordAction()
            return first ? (503, "{\"message\":\"Fixture photo unavailable\"}") : (200, Self.profile())
        }
        if scenario.hasPrefix("checkin-"), path == "/api/festival-check-ins", method == "POST" {
            guard !["checkin-denied", "checkin-timeout", "checkin-guest", "checkin-nearby-denied", "checkin-nearby-empty"].contains(scenario),
                  let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any], object["festivalId"] as? Int == 901,
                  object["latitude"] as? Double == 30, object["longitude"] as? Double == -97, object["accuracyMeters"] as? Double == 5 else { return (599, "{}") }
            Self.lock.lock(); Self.checkInPosts += 1; let first = Self.checkInPosts == 1; Self.lock.unlock()
            recordAction()
            if scenario == "checkin-retry", first { return (409, "{\"message\":\"Fixture festival is not open\"}") }
            if scenario == "checkin-nearby-offline", first { return (503, "{\"message\":\"Fixture check-in unavailable. Try again.\"}") }
            let badges = try! JSONSerialization.jsonObject(with: Data(UITestFixtures.badgesJSON.utf8)) as! [[String: Any]]
            let checkins = badges[0]["checkIns"] as! [[String: Any]]
            let result: [String: Any] = ["created": scenario != "checkin-duplicate", "checkIn": checkins[0], "badge": badges[0]]
            return (200, String(decoding: try! JSONSerialization.data(withJSONObject: result), as: UTF8.self))
        }
        if scenario == "creation-form", path == "/api/festival-creates", method == "POST" {
            guard let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any], let fields = object["proposedFestival"] as? [String: Any], ["name", "address", "city", "state", "zip"].allSatisfy({ !(fields[$0] as? String ?? "").isEmpty }) else { return (599, "{}") }
            recordAction(); return (200, "{\"id\":\"\(UITestFixtures.createID)\",\"status\":\"pending\"}")
        }
        if scenario.hasPrefix("creation-recovery"), path == "/api/festival-creates", method == "POST" {
            recordAction(); return (503, "{\"message\":\"Fixture create response interrupted\"}")
        }
        if scenario == "creation-recovery", path.lowercased() == "/api/festival-creates/\(UITestFixtures.createID)/assets", method == "POST" {
            guard String(decoding: requestData(), as: UTF8.self).contains("\r\n\r\nmap\r\n") else { return (599, "{}") }
            recordAction(); return (200, "{\"assetType\":\"map\",\"status\":\"uploaded\",\"previewPath\":\"/api/submission-assets/create/\(UITestFixtures.createID)/map\"}")
        }
        if scenario.hasPrefix("review-"), method == "POST" {
            if path == "/api/admin/submissions/approve-batch", scenario == "review-bulk" {
                guard let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any], let items = object["items"] as? [[String: Any]], items.count == 2 else { return (599, "{}") }
                var results: [[String: Any]] = []
                Self.lock.lock()
                for (index, item) in items.enumerated() {
                    let id = item["id"] as! String
                    if index == 0 { Self.statuses[id] = "approved" }
                    results.append(["type": "edit", "id": id, "approved": index == 0, "message": index == 0 ? "Approved" : "Fixture version conflict"])
                }
                Self.lock.unlock(); recordAction()
                return (200, String(decoding: try! JSONSerialization.data(withJSONObject: ["results": results]), as: UTF8.self))
            }
            let id = "22222222-2222-4222-8222-222222222222"
            if path == "/api/admin/festival-edits/\(id)/approve" || path == "/api/admin/festival-edits/\(id)/reject" {
                guard let object = try? JSONSerialization.jsonObject(with: requestData()) as? [String: Any], object["reviewNotes"] as? String == "Fixture review decision" else { return (599, "{}") }
                let status = path.hasSuffix("/approve") ? "approved" : "rejected"
                Self.lock.lock(); Self.statuses[id] = status; Self.lock.unlock(); recordAction()
                return (200, "{\"submission\":{\"id\":\"\(id)\",\"status\":\"\(status)\"}}")
            }
        }
        return nil
    }
    private func requestData() -> Data {
        if let body = request.httpBody { return body }
        guard let stream = request.httpBodyStream else { return Data() }
        stream.open(); defer { stream.close() }
        var body = Data(), buffer = [UInt8](repeating: 0, count: 4096)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            guard count > 0 else { break }
            body.append(contentsOf: buffer.prefix(count))
        }
        return body
    }
    override func stopLoading() { work?.cancel(); work = nil }
}

struct UITestRootView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @ObservedObject private var monitor = UITestNetworkMonitor.shared
    @State private var ready = false
    @State private var showEditor = false
    @State private var showCreate = false
    @State private var showCheckIn = false
    @State private var link: FestivalLink?
    @State private var search = ""
    @State private var selectedFestival: Festival?
    @EnvironmentObject private var dataManager: DataManager
    private var usesMapFixture:Bool {
        UITestFixtures.tabsLayout || ["adaptive-browser", "festival-filter-map", "friends-meetups-map", "people-granted-map", "people-denied-map", "party-invite-preview"].contains(UITestFixtures.scenario)
        || UITestFixtures.scenario.hasPrefix("checkin-nearby-")
    }
    private var contributions: Bool { UITestFixtures.scenario.hasPrefix("contribution-") || UITestFixtures.scenario.hasPrefix("creation-") || UITestFixtures.scenario == "attachments" || UITestFixtures.scenario == "schedule-existing" }
    var body: some View {
        Group {
            if usesMapFixture {
                ContentView().defaultAppStorage(UITestFixtures.contributionDefaults)
            } else {
                AccountNavigationStack {
                    if contributions {
                        List {
                            Button("Add Fixture Festival") { showCreate = true }.accessibilityIdentifier("ui.create-festival").disabled(!ready)
                            Button("Edit Fixture Festival") { showEditor = true }
                                .accessibilityIdentifier("ui.edit-festival").disabled(!ready)
                            if ready { Text("Fixture ready").accessibilityIdentifier("ui.fixture-ready") }
                        }.navigationTitle("Festival UI Tests")
                    } else if UITestFixtures.scenario.hasPrefix("checkin-") {
                        Button("Open Check-In") { showCheckIn = true }.disabled(!ready)
                        if ready { Text("Fixture ready").accessibilityIdentifier("ui.fixture-ready") }
                    } else if ["schedule-display", "schedule-empty", "schedule-warm"].contains(UITestFixtures.scenario) {
                        Form { Section { FestivalScheduleView(festival: UITestFixtures.festival) } }
                    } else if UITestFixtures.scenario == "links" {
                        List {
                            Button("Open Fixture Link") { link = FestivalLink(url: URL(string: "renfo://f/901")!) }
                            Button("Open Missing Link") { link = FestivalLink(url: URL(string: "renfo://f/missing-fixture")!) }
                        }
                    } else if ["festival-search","festival-search-parity","festival-filter-empty","festival-catalog-retry","festival-catalog-stale"].contains(UITestFixtures.scenario) || UITestFixtures.scenario.hasPrefix("festival-distance") {
                        FestivalView(searchText: $search, detailFestival: $selectedFestival, festivalLink: $link)
                            .if(UITestFixtures.scenario.hasPrefix("festival-distance") || ["festival-search-parity","festival-filter-empty"].contains(UITestFixtures.scenario)) { view in
                                view.defaultAppStorage(UITestFixtures.contributionDefaults)
                            }
                    } else { SettingsView() }
                }
            }
        }
        .sheet(isPresented: $showEditor) {
            FestivalEditView(festival: UITestFixtures.festival)
                .safeAreaInset(edge: .bottom) { footer(editor: true) }
        }
        .sheet(isPresented: $showCreate) { FestivalCreateView().safeAreaInset(edge: .bottom) { footer(editor: true) } }
        .sheet(isPresented: $showCheckIn) { FestivalCheckInView(festivals: [UITestFixtures.festival], selectedFestivalID: 901).safeAreaInset(edge: .bottom) { footer(editor: true) } }
        .fullScreenCover(item: $link) { FestivalLinkView(link: $0).safeAreaInset(edge: .bottom) { footer(editor: true) } }
        .onOpenURL { if let incoming = FestivalLink(url: $0) { link = incoming } }
        .safeAreaInset(edge: .bottom) {
            if !usesMapFixture { footer(editor: false) }
        }
        .overlay(alignment: .bottom) {
            if usesMapFixture {
                VStack(spacing: 2) {
                    if ProcessInfo.processInfo.environment["RENFO_UI_FESTIVAL_MENU_HEADING_NOISE"] == "1" {
                        UITestMenuHeadingProbe()
                    }
                    if UITestFixtures.scenario.hasPrefix("checkin-nearby-") {
                        Text("UI fixture action count").font(.caption2)
                            .accessibilityIdentifier("ui.action-count")
                            .accessibilityValue(String(monitor.actions))
                    }
                    if UITestFixtures.tabsFriendFocus {
                        Button("Revoke Fixture Grant"){UITestURLProtocol.revokeFixtureFriendFocus()}
                            .buttonStyle(.borderedProminent).accessibilityIdentifier("ui.revoke-friend-focus")
                    }
                    if UITestFixtures.holdWeatherResponse {
                        HStack {
                            Text("Weather reads").accessibilityIdentifier("ui.weather-reads").accessibilityValue(String(monitor.weatherReads))
                            Button("Release fixture weather") { UITestURLProtocol.releaseWeatherResponse() }
                                .buttonStyle(.borderedProminent).accessibilityIdentifier("ui.release-weather")
                        }
                        .font(.caption2)
                        .padding(.bottom, 60)
                    }
                    Text("UI fixture transport")
                        .font(.caption2)
                        .accessibilityIdentifier("ui.fixture-transport")
                        .accessibilityValue(String(monitor.unexpectedRequests))
                }
            }
        }
        .onChange(of: showCreate) { _, _ in monitor.journalPending = UITestFixtures.savedContribution != nil }
        .onChange(of: showEditor) { _, _ in monitor.journalPending = UITestFixtures.savedContribution != nil }
        .if(UITestFixtures.scenario.hasPrefix("festival-distance")) { view in
            view.environment(\.openURL,OpenURLAction { url in
                if url.absoluteString == UIApplication.openSettingsURLString {
                    monitor.distanceSettingsRequests += 1
                    return .handled
                }
                return .discarded
            })
        }
        .dynamicTypeSize(ProcessInfo.processInfo.arguments.contains("--renfo-ui-large-text") ? .accessibility5 : .large)
        .preferredColorScheme(ProcessInfo.processInfo.arguments.contains("--renfo-ui-light") ? .light : .dark)
        .task {
            _ = UITestFixtures.resumingContribution
            do {
                if !["guest", "profile-retry", "checkin-guest"].contains(UITestFixtures.scenario) {
                    try await sessionStore.signIn(email: "fixture@example.invalid", password: "fixture-password")
                }
                if UITestFixtures.scenario == "contribution-upload-retry" { try await UITestFixtures.prepareUploads() }
                if UITestFixtures.scenario.hasPrefix("creation-recovery") { try await UITestFixtures.prepareCreate() }
                monitor.journalPending = UITestFixtures.savedContribution != nil
                ready = true
            } catch { monitor.unexpectedRequests += 1 }
        }
    }
    private func footer(editor: Bool) -> some View {
        VStack(spacing: 0) {
            Text("UI fixture transport").accessibilityIdentifier(editor ? "ui.editor-transport" : "ui.fixture-transport")
                .accessibilityValue(String(monitor.unexpectedRequests))
            if ["schedule-display", "schedule-empty", "schedule-warm"].contains(UITestFixtures.scenario) { Text("Schedule reads").accessibilityIdentifier("ui.schedule-reads").accessibilityValue(String(monitor.scheduleReads)) }
            if UITestFixtures.scenario == "guild-tag-availability" { Text("Tag checks").accessibilityIdentifier("ui.tag-checks").accessibilityValue(monitor.tagChecks) }
            if ProcessInfo.processInfo.environment["RENFO_UI_NOTIFICATIONS"]=="1" {
                Text("Notification availability checks").accessibilityIdentifier("ui.notification-availability-reads")
                    .accessibilityValue(String(monitor.notificationAvailabilityReads))
            }
            // The AX5 Guild empty fixture uses only the transport invariant.
            // Two unrelated counters visually covered the bottom Create action
            // on hosted iPhone; preserve the actual native viewport and check.
            if !(["guild-empty","guild-directory-privacy"].contains(UITestFixtures.scenario) && ProcessInfo.processInfo.arguments.contains("--renfo-ui-large-text")) {
                Text("Actions").accessibilityIdentifier("ui.action-count").accessibilityValue(String(monitor.actions))
                Text("Account state").accessibilityIdentifier("ui.account-state").accessibilityValue("\(sessionStore.userName ?? "guest"):\(sessionStore.avatarURL == nil ? 0 : 1)")
            }
            if UITestFixtures.scenario=="account-privacy-badge-intent" {
                Text("Badge requests").accessibilityIdentifier("ui.badge-intent-writes")
                    .accessibilityValue(String(monitor.badgeIntentWrites))
            }
            if ["festival-distance-permission","festival-distance-persisted","festival-distance-restricted"].contains(UITestFixtures.scenario) {
                UITestCatalogLocationControls()
            }
            if UITestFixtures.holdFirstGuildSwitch {
                Button("Release fixture switch") {
                    UITestURLProtocol.releasePrimaryDetails()
                    monitor.firstGuildSwitchGate = "released"
                }
                .accessibilityIdentifier("ui.release-first-guild-switch")
                .accessibilityValue(monitor.firstGuildSwitchGate)
                .font(.caption2).dynamicTypeSize(.large)
            }
            if UITestFixtures.holdWeatherResponse {
                HStack {
                    Text("Weather reads").accessibilityIdentifier("ui.weather-reads").accessibilityValue(String(monitor.weatherReads))
                    Button("Release fixture weather") { UITestURLProtocol.releaseWeatherResponse() }
                        .accessibilityIdentifier("ui.release-weather")
                }
            }
            if UITestFixtures.holdPrimaryRoute {
                Button("Release fixture details") { UITestURLProtocol.releasePrimaryDetails() }
                    .accessibilityIdentifier("ui.release-primary-detail")
            }
            if UITestFixtures.scenario.hasPrefix("guild-primary-route-") {
                HStack {
                    Text("Account navigation depth").accessibilityIdentifier("ui.account-path-depths")
                        .accessibilityValue(monitor.accountPathDepths.map{String($0)}.joined(separator:","))
                    if ["guild-primary-route-known","guild-primary-route-cross-section-denied"].contains(UITestFixtures.scenario) {
                        Text("Portrait reads").accessibilityIdentifier("ui.guild-portrait-reads")
                            .accessibilityValue(String(monitor.guildPortraitReads))
                    }
                }
            }
            if UITestFixtures.scenario.hasPrefix("social-navigation-") {
                HStack(spacing: 6) {
                    Text("Friends reads").accessibilityIdentifier("ui.social-friends").accessibilityValue("\(monitor.socialFriendReads):\(monitor.socialFriendCompleted)")
                    Text("Guild reads").accessibilityIdentifier("ui.social-guilds").accessibilityValue("\(monitor.socialGuildReads):\(monitor.socialGuildCompleted)")
                }
            }
            if contributions {
                HStack {
                    Text("Requests").accessibilityIdentifier("ui.contribution-requests").accessibilityValue(monitor.requests)
                    Text("Receipt").accessibilityIdentifier("ui.contribution-key").accessibilityValue(monitor.contributionKey)
                    Text("Journal").accessibilityIdentifier("ui.journal-state")
                        .accessibilityValue(monitor.journalPending ? "1" : "0")
                }
            }
        }.font(.caption2)
            // Debug-only instrumentation should not occupy an AX5-sized third
            // of the app viewport. The actual tested app retains AX5 text;
            // other fixtures keep their existing layout.
            .if(UITestFixtures.scenario.hasPrefix("guild-")) { $0.dynamicTypeSize(.large) }
    }
}
#endif
