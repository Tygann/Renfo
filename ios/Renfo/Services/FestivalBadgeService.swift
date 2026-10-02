import Foundation

actor FestivalBadgeService {
    static let shared = FestivalBadgeService()
    private let client: APIClient
    private let baseURL: URL
    init(client: APIClient = .shared, baseURL: URL = RenfoAPIConfig.apiBaseURL) {
        self.client = client; self.baseURL = baseURL
    }

    func badges(accessToken: String) async throws -> [EarnedFestivalBadge] {
        let response = try await client.request(url: baseURL.appending(path: "api/festival-badges"),
            headers: ["Authorization": "Bearer \(accessToken)", "Cache-Control": "no-cache"])
        return try client.decode([EarnedFestivalBadge].self, from: response)
    }

    func checkIn(_ payload: FestivalCheckInPayload, accessToken: String) async throws -> FestivalCheckInResult {
        let response = try await client.request(url: baseURL.appending(path: "api/festival-check-ins"), method: "POST",
            headers: ["Authorization": "Bearer \(accessToken)"], body: JSONEncoder().encode(payload))
        return try client.decode(FestivalCheckInResult.self, from: response)
    }

    nonisolated static func artworkURL(key: String?, width: Int = 780) -> URL? {
        guard let key = key?.trimmingCharacters(in: .whitespacesAndNewlines),
              key.hasPrefix("badges/"), !key.contains(".."), !key.contains("?"), !key.contains("#") else { return nil }
        return RenfoAPIConfig.assetsBaseURL.appending(path: "cdn-cgi/image/width=\(width),format=auto,onerror=redirect/\(key)")
    }
}
