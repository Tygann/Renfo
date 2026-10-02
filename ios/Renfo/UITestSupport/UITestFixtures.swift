#if DEBUG && targetEnvironment(simulator)
import Foundation
import SwiftUI
import Supabase

// Explicit UI-test launches only. No fixtures, storage overrides, or alternate
// entry point are compiled into Release builds or physical-device builds.
enum UITestFixtures {
    static let enabled = ProcessInfo.processInfo.arguments.contains("--renfo-ui-tests")
    static let scenario = ProcessInfo.processInfo.environment["RENFO_UI_TEST_SCENARIO"] ?? "guest"
    static let contributionDirectory: URL = {
        let raw = ProcessInfo.processInfo.environment["RENFO_UI_TEST_RUN_ID"] ?? ""
        let id = UUID(uuidString: raw) ?? UUID()
        return FileManager.default.temporaryDirectory.appending(path: "RenfoUITests/\(id.uuidString)")
    }()
    static let contributionDefaults = UserDefaults(suiteName: "RenfoUITests.\(contributionDirectory.lastPathComponent)")!
    static var savedContribution: FestivalContributionService.Pending? {
        let file = contributionDirectory.appending(path: "\(userID).edit.901.plist")
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? PropertyListDecoder().decode(FestivalContributionService.Pending.self, from: data)
    }
    static let resumingContribution = savedContribution != nil
    static let userID = "11111111-1111-4111-8111-111111111111"
    static let festivalName = "Fixture Renaissance Festival with a Long Name"
    static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [UITestURLProtocol.self]
        return URLSession(configuration: config)
    }()
    static func authClient() -> SupabaseClient {
        SupabaseClient(supabaseURL: URL(string: "https://auth.renfo.invalid")!, supabaseKey: "ui-fixture-key",
            options: .init(auth: .init(storage: UITestMemoryStorage(), autoRefreshToken: false, emitLocalSessionAsInitialSession: true), global: .init(session: session)))
    }
    static var festival: Festival {
        Festival(id: 901, name: festivalName, abbreviation: "", state: "TX", stateName: "Texas", modified: .distantPast)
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
    static var sessionJSON: String {
        """
        {"access_token":"ui-fixture-token","token_type":"bearer","expires_in":3600,"expires_at":\(Int(Date().timeIntervalSince1970) + 3600),"refresh_token":"ui-fixture-refresh","user":{"id":"\(userID)","aud":"authenticated","role":"authenticated","email":"fixture@example.invalid","app_metadata":{},"user_metadata":{},"created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z"}}
        """
    }
    static var profileJSON: String {
        """
        {"id":"\(userID)","username":"Fixture User","email":"fixture@example.invalid","role":"\(scenario == "reviewer" ? "editor" : "user")","avatar_url":null}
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
    @Published var requests = "0:0:0:0"
    @Published var journalPending = UITestFixtures.savedContribution != nil
    @Published var contributionKey = UITestFixtures.savedContribution?.key.uuidString ?? "none"
}

private final class UITestURLProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    private static var profileReads = 0
    private static var proposalKey = UITestFixtures.savedContribution?.key.uuidString
    private static var proposalBody = UITestFixtures.savedContribution?.body
    private static var proposalPosts = 0
    private static var logoPosts = 0
    private static var mapPosts = 0
    private static var scheduleVerified = false
    private var work: DispatchWorkItem?
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        guard let url = request.url else { return }
        let method = request.httpMethod ?? "GET"
        let path = url.path
        var status = 200
        var body: String
        if url.host == "auth.renfo.invalid", path == "/auth/v1/token", method == "POST" {
            body = UITestFixtures.sessionJSON
        } else if url.host == "auth.renfo.invalid", path == "/auth/v1/logout", method == "POST" {
            body = "{}"
        } else if url.host == RenfoAPIConfig.apiBaseURL.host, path == "/api/profile", ["GET", "POST"].contains(method) {
            Self.lock.lock(); Self.profileReads += 1; let read = Self.profileReads; Self.lock.unlock()
            if UITestFixtures.scenario == "profile-retry" && read == 1 {
                status = 503; body = "{\"message\":\"Fixture profile unavailable\"}"
            } else { body = UITestFixtures.profileJSON }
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
            case "/api/festival-badges": body = UITestFixtures.badgesJSON
            case "/api/festival-edits", "/api/admin/festival-edits": body = UITestFixtures.submissionsJSON
            case "/api/festival-creates", "/api/admin/festival-creates": body = "[]"
            case "/api/v1/schedule-submissions", "/api/v1/admin/schedule-submissions": body = "{\"items\":[],\"nextOffset\":null}"
            case "/api/v1/festivals/901/seasons": body = "{\"items\":[],\"nextOffset\":null,\"scheduleVersion\":14}"
            case "/api/festivals": body = "[{\"id\":901,\"website\":\"https://published.example.invalid\"}]"
            default: status = 599; body = "{\"message\":\"Unexpected UI fixture request\"}"
            }
        } else {
            status = 599; body = "{\"message\":\"UI fixtures block this request\"}"
        }
        if status == 599 { Task { @MainActor in UITestNetworkMonitor.shared.unexpectedRequests += 1 } }
        // Give loading-state assertions a deterministic window without contacting a server.
        let delay = UITestFixtures.scenario == "slow-history" && path.contains("festival-edits") ? 2.0 : 0.1
        let resultStatus = status, resultBody = body
        let item = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: resultStatus, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!, cacheStoragePolicy: .notAllowed)
            self.client?.urlProtocol(self, didLoad: Data(resultBody.utf8))
            self.client?.urlProtocolDidFinishLoading(self)
        }
        work = item
        DispatchQueue.global().asyncAfter(deadline: .now() + delay, execute: item)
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
    private var contributions: Bool { UITestFixtures.scenario.hasPrefix("contribution-") }
    var body: some View {
        NavigationStack {
            if contributions {
                List {
                    Button("Edit Fixture Festival") { showEditor = true }
                        .accessibilityIdentifier("ui.edit-festival").disabled(!ready)
                    if ready { Text("Fixture ready").accessibilityIdentifier("ui.fixture-ready") }
                }.navigationTitle("Festival UI Tests")
            } else { SettingsView() }
        }
        .sheet(isPresented: $showEditor) {
            FestivalEditView(festival: UITestFixtures.festival)
                .safeAreaInset(edge: .bottom) { footer(editor: true) }
        }
        .safeAreaInset(edge: .bottom) { footer(editor: false) }
        .onChange(of: showEditor) { _, _ in monitor.journalPending = UITestFixtures.savedContribution != nil }
        .dynamicTypeSize(ProcessInfo.processInfo.arguments.contains("--renfo-ui-large-text") ? .accessibility5 : .large)
        .preferredColorScheme(ProcessInfo.processInfo.arguments.contains("--renfo-ui-light") ? .light : .dark)
        .task {
            _ = UITestFixtures.resumingContribution
            do {
                if !["guest", "profile-retry"].contains(UITestFixtures.scenario) {
                    try await sessionStore.signIn(email: "fixture@example.invalid", password: "fixture-password")
                }
                if UITestFixtures.scenario == "contribution-upload-retry" { try await UITestFixtures.prepareUploads() }
                monitor.journalPending = UITestFixtures.savedContribution != nil
                ready = true
            } catch { monitor.unexpectedRequests += 1 }
        }
    }
    private func footer(editor: Bool) -> some View {
        VStack(spacing: 0) {
            Text("UI fixture transport").accessibilityIdentifier(editor ? "ui.editor-transport" : "ui.fixture-transport")
                .accessibilityValue(String(monitor.unexpectedRequests))
            if contributions {
                HStack {
                    Text("Requests").accessibilityIdentifier("ui.contribution-requests").accessibilityValue(monitor.requests)
                    Text("Receipt").accessibilityIdentifier("ui.contribution-key").accessibilityValue(monitor.contributionKey)
                    Text("Journal").accessibilityIdentifier("ui.journal-state")
                        .accessibilityValue(monitor.journalPending ? "1" : "0")
                }
            }
        }.font(.caption2)
    }
}
#endif
