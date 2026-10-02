#if DEBUG && targetEnvironment(simulator)
import Foundation
import SwiftUI
import Supabase

// Explicit UI-test launches only. No fixtures, storage overrides, or alternate
// entry point are compiled into Release builds or physical-device builds.
enum UITestFixtures {
    static let enabled = ProcessInfo.processInfo.arguments.contains("--renfo-ui-tests")
    static let scenario = ProcessInfo.processInfo.environment["RENFO_UI_TEST_SCENARIO"] ?? "guest"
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
}

private final class UITestURLProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    private static var profileReads = 0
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
        } else if method == "GET", url.host == RenfoAPIConfig.apiBaseURL.host {
            switch path {
            case "/api/festival-badges": body = UITestFixtures.badgesJSON
            case "/api/festival-edits", "/api/admin/festival-edits": body = UITestFixtures.submissionsJSON
            case "/api/festival-creates", "/api/admin/festival-creates": body = "[]"
            case "/api/v1/schedule-submissions", "/api/v1/admin/schedule-submissions": body = "{\"items\":[],\"nextOffset\":null}"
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
    override func stopLoading() { work?.cancel(); work = nil }
}

struct UITestRootView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @ObservedObject private var monitor = UITestNetworkMonitor.shared
    var body: some View {
        NavigationStack { SettingsView() }
            .safeAreaInset(edge: .bottom) {
                Text("UI fixture transport").font(.caption2)
                    .accessibilityIdentifier("ui.fixture-transport")
                    .accessibilityValue(String(monitor.unexpectedRequests))
            }
            .dynamicTypeSize(ProcessInfo.processInfo.arguments.contains("--renfo-ui-large-text") ? .accessibility5 : .large)
            .preferredColorScheme(ProcessInfo.processInfo.arguments.contains("--renfo-ui-light") ? .light : .dark)
            .task {
                if !["guest", "profile-retry"].contains(UITestFixtures.scenario) {
                    do { try await sessionStore.signIn(email: "fixture@example.invalid", password: "fixture-password") }
                    catch { sessionStore.accountErrorMessage = "UI fixture startup failed." }
                }
            }
    }
}
#endif
