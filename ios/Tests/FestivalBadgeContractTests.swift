import Foundation
import SwiftUI

// Compile the production badge store independently of Supabase. Network tokens
// are supplied by the tests; this fixture only satisfies its default provider.
final class AuthService {
    static let shared = AuthService()
    func currentSession() async -> FixtureSession? { nil }
}
struct FixtureSession {
    struct User { let id: UUID }
    let user: User
    let expiresAt: Double
    let accessToken: String
}

@main
struct FestivalBadgeContractTests {
    static func badge(_ year: Int, artwork: Bool = true) -> String {
        """
        {"festivalId":1,"festival":{"id":1,"name":"Texas Renaissance Festival","state":"TX","abbreviation":"TRF","logoKey":"festivals/1/logo.png"\(artwork ? ",\"badgeKey\":\"badges/texas-enamel-v1.png\"" : "")},"attendanceYears":[\(year)],"earnedCount":1,"firstEarnedAt":"\(year)-10-10T15:00:00Z","lastEarnedAt":"\(year)-10-10T15:00:00Z","checkIns":[{"id":"visit-\(year)","attendanceYear":\(year),"checkedInAt":"\(year)-10-10T15:00:00Z","checkedInLocalDate":"\(year)-10-10","distanceMiles":0.1,"validationMethod":"geofence"}]}
        """
    }
    static func response(_ created: Bool) -> String {
        """
        {"created":\(created),"checkIn":{"id":"visit-2026","attendanceYear":2026,"checkedInAt":"2026-10-10T15:00:00Z","checkedInLocalDate":"2026-10-10","distanceMiles":0.1,"validationMethod":"geofence"},"badge":\(badge(2026))}
        """
    }

    @MainActor static func main() async throws {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [AccountStubProtocol.self]
        let client = APIClient(session: URLSession(configuration: config))
        let service = FestivalBadgeService(client: client, baseURL: URL(string: "https://example.test")!)
        let store = FestivalBadgeStore(service: service, tokenProvider: { "token-\($0)" })
        AccountStubProtocol.reset(body: "[\(badge(2025))]")
        await store.setAccount("account-a")
        try expect(store.hasLoaded && store.badges.count == 1 && store.badges[0].years == [2025], "Earned list did not load")
        let read = AccountStubProtocol.captured()[0]
        try expect(read.url?.path == "/api/festival-badges" && read.httpMethod == "GET", "Wrong badge endpoint")
        try expect(read.value(forHTTPHeaderField: "Authorization") == "Bearer token-account-a", "Read lost account-scoped token")
        try expect(store.badges[0].festival.badgeKey == "badges/texas-enamel-v1.png", "Lost API artwork assignment")
        print("PASS: authenticated earned history and API-owned artwork assignment")

        let now = ISO8601DateFormatter().date(from: "2026-10-10T15:00:00Z")!
        let payload = FestivalCheckInPayload(festivalID: 1, latitude: 30.25902, longitude: -95.83062,
            accuracy: 8, now: now, timezone: TimeZone(identifier: "America/Chicago")!)
        AccountStubProtocol.reset(status: 201, body: response(true))
        let result = try await store.checkIn(payload, expectedUserID: "account-a")
        let request = AccountStubProtocol.captured()[0]
        let json = try JSONSerialization.jsonObject(with: body(of: request)) as! [String: Any]
        try expect(request.httpMethod == "POST" && request.url?.path == "/api/festival-check-ins", "Wrong check-in endpoint")
        try expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer token-account-a", "Check-in reused another account token")
        try expect(json["festivalId"] as? Int == 1 && json["accuracyMeters"] as? Double == 8, "Missing target or accuracy")
        try expect(json["latitude"] as? Double == 30.25902 && json["longitude"] as? Double == -95.83062, "Location changed")
        try expect(json["clientCheckedInAt"] as? String == "2026-10-10T15:00:00Z" && json["timezoneOffsetMinutes"] as? Int == 300, "Wrong timestamp or timezone offset sign")
        try expect(json["userId"] == nil && json.count == 6, "Unexpected identity or fields in payload")
        try expect(result.created && store.badges[0].years == [2026, 2025] && store.badges[0].earnedCount == 2, "Check-in lost historical attendance")
        try expect(store.badges[0].checkIns.count == 2 && store.badges[0].firstEarnedAt.hasPrefix("2025"), "Check-in dates/history lost")
        print("PASS: check-in wire contract, timezone direction and historical-year retention")

        AccountStubProtocol.reset(body: response(false))
        let repeatVisit = try await store.checkIn(payload, expectedUserID: "account-a")
        try expect(!repeatVisit.created && store.badges[0].checkIns.count == 2, "Duplicate check-in duplicated history")
        print("PASS: already-earned response preserves one record per year")

        AccountStubProtocol.reset(status: 409, body: "{\"error\":\"festival_not_active\",\"message\":\"Check-in is only available during this festival.\"}")
        do {
            _ = try await store.checkIn(payload, expectedUserID: "account-a")
            throw ContractFailure(message: "Expected eligibility rejection")
        } catch APIError.http(let status, let message) {
            try expect(status == 409 && message == "Check-in is only available during this festival.", "Lost API eligibility message")
        }
        try expect(store.badges[0].years == [2026, 2025], "Rejection fabricated attendance")
        AccountStubProtocol.reset(status: 403, body: "{\"error\":\"festival_too_far\",\"message\":\"You are not close enough to this festival to check in.\"}")
        do {
            _ = try await store.checkIn(payload, expectedUserID: "account-a")
            throw ContractFailure(message: "Expected distance rejection")
        } catch APIError.http(let status, let message) {
            try expect(status == 403 && message.contains("not close enough"), "Lost API distance message")
        }
        print("PASS: backend date and distance rejections remain authoritative")

        let noArtwork = try JSONDecoder().decode(EarnedFestivalBadge.self, from: Data(badge(2025, artwork: false).utf8))
        try expect(FestivalBadgeService.artworkURL(key: noArtwork.festival.badgeKey) == nil, "Missing artwork did not select fallback")
        let url = FestivalBadgeService.artworkURL(key: "badges/texas-enamel-v1.png", width: 276)!
        try expect(url.host == RenfoAPIConfig.assetsBaseURL.host && url.path.contains("width=276") && url.path.hasSuffix("badges/texas-enamel-v1.png"), "Wrong R2/CDN image URL")
        try expect(FestivalBadgeService.artworkURL(key: "badges/../other.png") == nil, "Unsafe artwork path accepted")
        print("PASS: remote artwork URL and missing-artwork fallback")

        AccountStubProtocol.reset(body: "[\(badge(2025))]")
        AccountStubProtocol.onRequest = { Task { @MainActor in await store.setAccount(nil) } }
        await store.load()
        try expect(store.userID == nil && store.badges.isEmpty && !store.hasLoaded, "Late response repopulated signed-out history")
        AccountStubProtocol.reset(body: response(true))
        do {
            _ = try await store.checkIn(payload, expectedUserID: "account-a")
            throw ContractFailure(message: "Signed-out request accepted")
        } catch APIError.missingAuthToken { }
        try expect(AccountStubProtocol.captured().isEmpty, "Signed-out check-in sent network request")
        print("PASS: sign-out invalidates delayed reads and blocks check-in requests")

        AccountStubProtocol.reset(status: 503, body: #"{"message":"Offline"}"#)
        await store.setAccount("account-b")
        try expect(!store.hasLoaded && store.badges.isEmpty && store.error != nil, "First failure must not masquerade as a confirmed empty list")
        await store.loadIfNeeded()
        try expect(AccountStubProtocol.captured().count == 1, "Opening a failed badge list must preserve explicit Retry")
        AccountStubProtocol.reset(body: "[]")
        await store.load()
        try expect(store.hasLoaded && store.badges.isEmpty && store.error == nil, "Confirmed empty list must be distinguishable from cold failure")
        AccountStubProtocol.reset(status: 503, body: #"{"message":"Offline"}"#)
        await store.load()
        try expect(store.hasLoaded && store.badges.isEmpty && store.error != nil, "Refresh failure lost confirmed empty snapshot")
        AccountStubProtocol.reset(status: 401, body: "{}")
        await store.load()
        try expect(!store.hasLoaded && store.badges.isEmpty && store.error != nil, "Authorization denial must invalidate cached badge history")
        print("PASS: confirmed empty badge snapshots, explicit recovery and authorization invalidation")

        AccountStubProtocol.reset(body: "not json")
        do { _ = try await service.badges(accessToken: "test"); throw ContractFailure(message: "Malformed list accepted") }
        catch APIError.decoding { }
        print("PASS: malformed successful badge response is rejected")
        print("All 8 badge/check-in contract checks passed.")
    }
}
