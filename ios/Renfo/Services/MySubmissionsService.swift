import Foundation

actor MySubmissionsService {
    static let shared = MySubmissionsService()
    private let client: APIClient
    private let baseURL: URL
    init(client: APIClient = .shared, baseURL: URL = RenfoAPIConfig.apiBaseURL) {
        self.client = client; self.baseURL = baseURL
    }

    func submissions(accessToken: String) async throws -> [FestivalSubmission] {
        async let edits = listing(.edit, accessToken: accessToken)
        async let creates = listing(.create, accessToken: accessToken)
        async let schedules = schedules(accessToken: accessToken)
        let items = try await edits + creates + schedules
        return items.sorted {
            if $0.createdDate != $1.createdDate { return ($0.createdDate ?? .distantPast) > ($1.createdDate ?? .distantPast) }
            return $0.id < $1.id
        }
    }

    private func listing(_ kind: FestivalSubmission.Kind, accessToken: String) async throws -> [FestivalSubmission] {
        var items: [String: FestivalSubmission] = [:]
        var offset = 0
        while true {
            try Task.checkCancellation()
            let response = try await read("api/festival-\(kind == .edit ? "edits" : "creates")", offset: offset, token: accessToken)
            let page = try client.decode([FestivalSubmissionRow].self, from: response)
            let count = items.count
            for row in page { items[row.id] = row.submission(kind) }
            if !page.isEmpty && items.count == count { throw APIError.invalidResponse }
            if page.count < 100 { return Array(items.values) }
            offset += 100
        }
    }

    private struct SchedulePage: Decodable { let items: [ScheduleSubmissionRow]; let nextOffset: Int? }
    private func schedules(accessToken: String) async throws -> [FestivalSubmission] {
        var items: [String: FestivalSubmission] = [:]
        var offset = 0
        while true {
            try Task.checkCancellation()
            let response = try await read("api/v1/schedule-submissions", offset: offset, token: accessToken)
            let page = try client.decode(SchedulePage.self, from: response)
            let count = items.count
            for row in page.items { items[row.id] = row.submission }
            if !page.items.isEmpty && items.count == count { throw APIError.invalidResponse }
            guard let next = page.nextOffset else { return Array(items.values) }
            guard next > offset else { throw APIError.invalidResponse }
            offset = next
        }
    }

    private func read(_ path: String, offset: Int, token: String) async throws -> APIResponse {
        var url = URLComponents(url: baseURL.appending(path: path), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "limit", value: "100"), URLQueryItem(name: "offset", value: String(offset))]
        return try await client.request(url: url.url!, headers: ["Authorization": "Bearer \(token)", "Cache-Control": "no-cache"])
    }

    func asset(_ asset: SubmissionAsset, submission: FestivalSubmission, accessToken: String) async throws -> Data {
        // Only send credentials to this submission's API-owned preview route.
        let route = "api/submission-assets/\(submission.kind.rawValue)/\(submission.key.lowercased())/\(asset.assetType)"
        guard UUID(uuidString: submission.key) != nil, ["logo", "map", "camp"].contains(asset.assetType),
              asset.previewPath == "/\(route)" else { throw APIError.invalidURL }
        let response = try await client.request(url: baseURL.appending(path: route), headers: ["Authorization": "Bearer \(accessToken)"])
        return response.data
    }
}
