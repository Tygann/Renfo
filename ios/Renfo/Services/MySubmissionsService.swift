import Foundation

actor MySubmissionsService {
    static let shared = MySubmissionsService()
    private let client: APIClient
    private let baseURL: URL
    init(client: APIClient = .shared, baseURL: URL = RenfoAPIConfig.apiBaseURL) {
        self.client = client; self.baseURL = baseURL
    }

    func submissions(accessToken: String, reviewer: Bool = false) async throws -> [FestivalSubmission] {
        async let edits = listing(.edit, accessToken: accessToken, reviewer: reviewer)
        async let creates = listing(.create, accessToken: accessToken, reviewer: reviewer)
        async let schedules = schedules(accessToken: accessToken, reviewer: reviewer)
        let items = try await edits + creates + schedules
        return items.sorted {
            if $0.createdDate != $1.createdDate { return ($0.createdDate ?? .distantPast) > ($1.createdDate ?? .distantPast) }
            return $0.id < $1.id
        }
    }

    private func listing(_ kind: FestivalSubmission.Kind, accessToken: String, reviewer: Bool) async throws -> [FestivalSubmission] {
        var items: [String: FestivalSubmission] = [:]
        var offset = 0
        while true {
            try Task.checkCancellation()
            let response = try await read("api/\(reviewer ? "admin/" : "")festival-\(kind == .edit ? "edits" : "creates")", offset: offset, token: accessToken, reviewer: reviewer)
            let page = try client.decode([FestivalSubmissionRow].self, from: response)
            let count = items.count
            for row in page { items[row.id] = row.submission(kind) }
            if !page.isEmpty && items.count == count { throw APIError.invalidResponse }
            if page.count < 100 { return Array(items.values) }
            offset += 100
        }
    }

    private struct SchedulePage: Decodable { let items: [ScheduleSubmissionRow]; let nextOffset: Int? }
    private func schedules(accessToken: String, reviewer: Bool) async throws -> [FestivalSubmission] {
        var items: [String: FestivalSubmission] = [:]
        var offset = 0
        while true {
            try Task.checkCancellation()
            let response = try await read("api/v1/\(reviewer ? "admin/" : "")schedule-submissions", offset: offset, token: accessToken, reviewer: reviewer)
            let page = try client.decode(SchedulePage.self, from: response)
            let count = items.count
            for row in page.items { items[row.id] = row.submission }
            if !page.items.isEmpty && items.count == count { throw APIError.invalidResponse }
            guard let next = page.nextOffset else { return Array(items.values) }
            guard next > offset else { throw APIError.invalidResponse }
            offset = next
        }
    }

    private func read(_ path: String, offset: Int, token: String, reviewer: Bool) async throws -> APIResponse {
        var url = URLComponents(url: baseURL.appending(path: path), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "limit", value: "100"), URLQueryItem(name: "offset", value: String(offset))]
        if reviewer && !path.contains("schedule-submissions") { url.queryItems!.append(URLQueryItem(name: "status", value: "all")) }
        return try await client.request(url: url.url!, headers: ["Authorization": "Bearer \(token)", "Cache-Control": "no-cache"])
    }

    enum Decision: String, Identifiable { case approve, reject
        var id: String { rawValue }
        var status: String { self == .approve ? "approved" : "rejected" }
    }
    func review(_ submission: FestivalSubmission, decision: Decision, notes: String, accessToken: String) async throws {
        guard UUID(uuidString: submission.key) != nil, submission.status == "pending" else { throw APIError.invalidResponse }
        let collection = submission.kind == .schedule ? "api/v1/admin/schedule-submissions" : "api/admin/festival-\(submission.kind == .edit ? "edits" : "creates")"
        let response = try await client.request(url: baseURL.appending(path: "\(collection)/\(submission.key)/\(decision.rawValue)"), method: "POST",
            headers: ["Authorization": "Bearer \(accessToken)"], body: JSONEncoder().encode(["reviewNotes": notes]))
        let result = try client.decode([String: SubmissionValue].self, from: response)
        let row = submission.kind == .schedule ? result : result["submission"]?.object ?? [:]
        guard row["id"]?.nonemptyString?.lowercased() == submission.key.lowercased(), row["status"]?.nonemptyString == decision.status else { throw APIError.invalidResponse }
    }

    func approveBatch(_ submissions: [FestivalSubmission], notes: String, accessToken: String) async throws -> [BulkApprovalResponse.Result] {
        guard (1...5).contains(submissions.count), notes.utf16.count <= 2000,
              Set(submissions.map(\.id)).count == submissions.count,
              submissions.allSatisfy({ UUID(uuidString: $0.key) != nil && $0.status == "pending" }) else { throw APIError.invalidResponse }
        struct Item: Encodable { let type: String; let id: String; let reviewNotes: String }
        struct Body: Encodable { let items: [Item] }
        let items = submissions.map { Item(type: $0.kind.rawValue, id: $0.key.lowercased(), reviewNotes: notes) }
        let response = try await client.request(url: baseURL.appending(path: "api/admin/submissions/approve-batch"), method: "POST",
            headers: ["Authorization": "Bearer \(accessToken)"], body: JSONEncoder().encode(Body(items: items)))
        let results = try client.decode(BulkApprovalResponse.self, from: response).results
        guard results.count == items.count, zip(results, items).allSatisfy({ $0.type == $1.type && $0.id == $1.id }) else { throw APIError.invalidResponse }
        return results
    }

    private struct ComparisonPage: Decodable {
        let items: [[String: SubmissionValue]]
        let nextOffset: Int?
        let scheduleVersion: Int?
    }
    private func publishedPages(_ path: String) async throws -> (rows: [[String: SubmissionValue]], version: Int?) {
        var rows: [[String: SubmissionValue]] = []
        var offset = 0
        var version: Int?
        while true {
            try Task.checkCancellation()
            var url = URLComponents(url: baseURL.appending(path: path), resolvingAgainstBaseURL: false)!
            url.queryItems = [URLQueryItem(name: "limit", value: "100"), URLQueryItem(name: "offset", value: String(offset))]
            let response = try await client.request(url: url.url!, headers: ["Cache-Control": "no-cache"])
            let page = try client.decode(ComparisonPage.self, from: response)
            if offset == 0 { version = page.scheduleVersion }
            else if version != page.scheduleVersion { throw APIError.invalidResponse }
            rows += page.items
            guard let next = page.nextOffset else { return (rows, version) }
            guard next > offset, !page.items.isEmpty else { throw APIError.invalidResponse }
            offset = next
        }
    }
    func comparison(_ submission: FestivalSubmission) async throws -> SubmissionComparison {
        if submission.kind == .create { return SubmissionComparison() }
        guard let id = submission.festivalID else { throw APIError.invalidResponse }
        var result = SubmissionComparison()
        if !submission.changes.isEmpty {
            let response = try await client.request(url: baseURL.appending(path: "api/festivals"), headers: ["Cache-Control": "no-cache"])
            guard response.response.value(forHTTPHeaderField: "X-Renfo-Data-State") != "stale" else {
                throw APIError.http(statusCode: 409, message: "The published listing is temporarily stale. Refresh before approving.")
            }
            let rows = try client.decode([[String: SubmissionValue]].self, from: response)
            guard let current = rows.first(where: { $0["id"] == .number(Double(id)) }) else {
                throw APIError.http(statusCode: 404, message: "The published festival could not be found.")
            }
            result.listing = current
        }
        if !submission.schedule.isEmpty {
            let collection = try await publishedPages("api/v1/festivals/\(id)/seasons")
            guard let version = collection.version else { throw APIError.invalidResponse }
            result.seasons = collection.rows
            let seasonID = submission.schedule["seasonId"]?.nonemptyString
            let current = collection.rows.first { $0["id"]?.nonemptyString?.lowercased() == seasonID?.lowercased() }
            if let seasonID, let current {
                guard UUID(uuidString: seasonID) != nil else { throw APIError.invalidResponse }
                let openings = try await publishedPages("api/v1/seasons/\(seasonID)/dates")
                let seasonKeys = ["label", "year", "startDate", "endDate", "dateStatus", "eventStatus", "scheduleCompleteness", "timezone", "ticketUrl"]
                let season = SubmissionComparison.camelCase(current).filter { seasonKeys.contains($0.key) }
                let dates = openings.rows.map { row -> SubmissionValue in
                    var row = SubmissionComparison.camelCase(row)
                    row["status"] = row.removeValue(forKey: "eventStatus")
                    let keys = ["id", "startDate", "endDate", "openingTime", "closingTime", "lastEntryTime", "eventType", "icon", "theme", "themeDescription", "status", "minimumAge", "admissionType", "ticketUrl"]
                    return .object(row.filter { keys.contains($0.key) })
                }
                result.schedule = ["season": .object(season), "dates": .array(dates)]
            }
            if submission.schedule["expectedVersion"] != .number(Double(version)) || (seasonID != nil && current == nil) {
                result.warning = "The published schedule changed. Reject this submission and request a fresh proposal based on the current schedule."
            }
        }
        return result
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
