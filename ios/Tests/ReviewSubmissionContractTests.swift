import Foundation
import SwiftUI

@main struct ReviewSubmissionContractTests {
    static let key = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa"
    static let seasonID = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb"
    static func submission(_ kind: FestivalSubmission.Kind = .edit, schedule: Bool = false) -> FestivalSubmission {
        FestivalSubmission(key: key, kind: kind, festivalID: 1, festivalName: "Festival", status: "pending",
            createdAt: nil, reviewedAt: nil, notes: nil, reviewerNotes: nil,
            changes: schedule ? [:] : ["name": .string("New name")],
            schedule: schedule ? ["expectedVersion": .number(9), "seasonId": .string(seasonID)] : [:], assets: [])
    }
    static func row() -> String {
        """
        {"id":"\(key)","festivalId":1,"status":"pending","proposedChanges":{"name":"New name"},"submittedBy":"user-a","submitter":{"username":"Contributor"}}
        """
    }
    static func response(_ kind: FestivalSubmission.Kind, _ decision: MySubmissionsService.Decision) -> String {
        let record = "{\"id\":\"\(key)\",\"status\":\"\(decision.status)\"}"
        return kind == .schedule ? record : "{\"decision\":\"\(decision.status)\",\"submission\":\(record)}"
    }
    static func empty(_ req: URLRequest, delay: Double = 0) -> (Int, String, Double) {
        (200, req.url!.path.contains("schedule-submissions") ? "{\"items\":[],\"nextOffset\":null}" : "[]", delay)
    }
    @MainActor static func main() async throws {
        let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [SubmissionStubProtocol.self]
        let service = MySubmissionsService(client: APIClient(session: URLSession(configuration: config)), baseURL: URL(string: "https://example.test")!)
        SubmissionStubProtocol.reset { req in req.url!.path == "/api/admin/festival-edits" ? (200, "[\(row())]", 0) : empty(req) }
        let queue = try await service.submissions(accessToken: "reviewer-token", reviewer: true)
        let requests = SubmissionStubProtocol.captured()
        try expect(requests.count == 3 && requests.allSatisfy { $0.url!.path.contains("/admin/") && $0.value(forHTTPHeaderField: "Authorization") == "Bearer reviewer-token" }, "Queue not using reviewer endpoints/token")
        try expect(requests.filter { !$0.url!.path.contains("schedule-submissions") }.allSatisfy { $0.url!.query!.contains("status=all") }, "Admin listings silently defaulted to pending")
        try expect(queue.first?.submitter == "Contributor", "Lost submitter")
        print("PASS: reviewer queue endpoints, all-status reads and submitter identity")

        for kind in [FestivalSubmission.Kind.edit, .create, .schedule] {
            for choice in [MySubmissionsService.Decision.approve, .reject] {
                SubmissionStubProtocol.reset { _ in (200, response(kind, choice), 0) }
                try await service.review(submission(kind), decision: choice, notes: "Verified source", accessToken: "review-token")
                let req = SubmissionStubProtocol.captured()[0]
                let collection = kind == .schedule ? "/api/v1/admin/schedule-submissions" : "/api/admin/festival-\(kind == .edit ? "edits" : "creates")"
                try expect(req.httpMethod == "POST" && req.url!.path == "\(collection)/\(key)/\(choice.rawValue)", "Wrong review route")
                let json = try JSONSerialization.jsonObject(with: body(of: req)) as! [String: String]
                try expect(json == ["reviewNotes": "Verified source"] && req.value(forHTTPHeaderField: "Authorization") == "Bearer review-token", "Review rewrote proposal or lost auth")
            }
        }
        print("PASS: approve/reject contracts for edits, creates and standalone schedules")

        SubmissionStubProtocol.reset { _ in (409, "{\"error\":\"stale_schedule_version\",\"message\":\"The published schedule changed. Request a fresh proposal.\"}", 0) }
        do { try await service.review(submission(.schedule), decision: .approve, notes: "", accessToken: "token"); throw ContractFailure(message: "Expected conflict") }
        catch APIError.http(let status, let message) { try expect(status == 409 && message.contains("fresh proposal"), "Lost backend conflict message") }
        SubmissionStubProtocol.reset { _ in (403, "{\"error\":\"reviewer_role_required\"}", 0) }
        do { try await service.review(submission(), decision: .reject, notes: "", accessToken: "token"); throw ContractFailure(message: "Expected role denial") }
        catch APIError.http(let status, _) { try expect(status == 403, "Lost role denial") }
        print("PASS: backend conflict and role denial stay authoritative")

        SubmissionStubProtocol.reset { _ in (200, "{\"submission\":null}", 0) }
        do { try await service.review(submission(), decision: .approve, notes: "", accessToken: "token"); throw ContractFailure(message: "Accepted malformed success") }
        catch APIError.invalidResponse {}
        print("PASS: malformed successful review cannot report approval")

        let countCache = PendingReviewCountStore(load: { _ in throw APIError.invalidResponse })
        countCache.setAccount("account-a", reviewer: true)
        let store = MySubmissionsStore(reviewer: true, pendingCountStore: countCache, service: service, tokenProvider: { _ in "token" })
        SubmissionStubProtocol.reset { req in req.url!.path == "/api/admin/festival-edits" ? (200, "[\(row())]", 0) : empty(req) }
        await store.load(userID: "account-a")
        try expect(countCache.count == 1, "Reviewer queue did not update Settings count")
        SubmissionStubProtocol.reset { _ in (200, response(.edit, .approve), 0.05) }
        let first = Task { try await store.review(submission(), decision: .approve, notes: "", userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        do { try await store.review(submission(), decision: .reject, notes: "", userID: "account-a"); throw ContractFailure(message: "Accepted duplicate tap") }
        catch APIError.invalidResponse {}
        try await first.value
        try expect(countCache.count == nil, "Review retained stale Settings count")
        try expect(SubmissionStubProtocol.captured().count == 1 && store.items.first?.status == "approved" && store.needsReviewRefresh, "Double POST or stale pending after confirmed review")
        print("PASS: duplicate actions blocked; confirmed success updates status")

        SubmissionStubProtocol.reset { req in req.url!.path == "/api/admin/festival-edits" ? (200, "[\(row())]", 0) : empty(req) }
        await store.load(userID: "account-a")
        SubmissionStubProtocol.reset { _ in (503, "{\"message\":\"Response could not be confirmed\"}", 0) }
        do { try await store.review(submission(), decision: .approve, notes: "", userID: "account-a"); throw ContractFailure(message: "Expected uncertain error") }
        catch APIError.http {}
        do { try await store.review(submission(), decision: .approve, notes: "", userID: "account-a"); throw ContractFailure(message: "Retried before status read") }
        catch APIError.invalidResponse {}
        try expect(store.needsReviewRefresh && SubmissionStubProtocol.captured().count == 1, "Uncertain result automatically retried")
        print("PASS: uncertain response requires status refresh before another POST")

        let identity = SubmissionFixtureIdentity()
        let scoped = MySubmissionsStore(reviewer: true, service: service, tokenProvider: { try await identity.token($0) })
        SubmissionStubProtocol.reset { req in req.url!.path == "/api/admin/festival-edits" ? (200, "[\(row())]", 0) : empty(req) }
        await scoped.load(userID: "account-a")
        SubmissionStubProtocol.reset { _ in (200, response(.edit, .reject), 0.04) }
        let pending = Task { try await scoped.review(submission(), decision: .reject, notes: "", userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        await identity.switchAccount(); scoped.clear()
        do { try await pending.value; throw ContractFailure(message: "Published old review after account switch") }
        catch APIError.missingAuthToken {}
        try expect(scoped.items.isEmpty && !scoped.isReviewing, "Account switch leaked review result")
        print("PASS: account switch invalidates delayed review response")

        SubmissionStubProtocol.reset { req in
            if req.url!.path.contains("/dates") {
                return (200, "{\"items\":[{\"id\":12,\"start_date\":\"2026-10-10\",\"event_status\":\"cancelled\",\"theme\":\"Pirates\",\"minimum_age\":18}],\"nextOffset\":null}", 0)
            }
            return (200, "{\"scheduleVersion\":9,\"items\":[{\"id\":\"\(seasonID)\",\"label\":\"2026\",\"start_date\":\"2026-10-10\",\"date_status\":\"announced\"}],\"nextOffset\":null}", 0)
        }
        let comparison = try await service.comparison(submission(.schedule, schedule: true))
        try expect(comparison.approvalReady && comparison.schedule["season"]?.object["startDate"]?.text == "2026-10-10", "Published season mapping failed")
        let opening = comparison.schedule["dates"]!.array[0].object
        try expect(opening["status"]?.text == "cancelled" && opening["minimumAge"] == .number(18) && opening["id"] == .number(12), "Lost opening ID, cancellation or age")
        try expect(SubmissionStubProtocol.captured().allSatisfy { $0.httpMethod == "GET" && $0.value(forHTTPHeaderField: "Authorization") == nil }, "Public comparison unexpectedly sent auth")
        print("PASS: published schedule comparison preserves calendar fields, cancellation and restrictions")

        SubmissionStubProtocol.reset { _ in (200, "{\"scheduleVersion\":10,\"items\":[],\"nextOffset\":null}", 0) }
        let stale = try await service.comparison(submission(.schedule, schedule: true))
        try expect(!stale.approvalReady && stale.warning!.contains("fresh proposal"), "Stale/missing season enabled approval")
        print("PASS: stale version or missing target season disables approval")

        SubmissionStubProtocol.reset { req in
            let offset = URLComponents(url: req.url!, resolvingAgainstBaseURL: false)!.queryItems!.first { $0.name == "offset" }!.value!
            return (200, "{\"scheduleVersion\":\(offset == "0" ? 9 : 10),\"items\":[{\"id\":\"\(seasonID)\"}],\"nextOffset\":\(offset == "0" ? "100" : "null")}", 0)
        }
        do { _ = try await service.comparison(submission(.schedule, schedule: true)); throw ContractFailure(message: "Accepted mixed schedule versions") }
        catch APIError.invalidResponse {}
        print("PASS: comparison pagination rejects mixed versions")

        SubmissionStubProtocol.reset { _ in (200, "[{\"id\":1,\"name\":\"Published name\"}]", 0) }
        let listing = try await service.comparison(submission())
        try expect(listing.listing["name"]?.text == "Published name", "Listing baseline not loaded")
        let newFestival = try await service.comparison(submission(.create))
        try expect(newFestival.approvalReady && newFestival.listing.isEmpty, "New festival requires existing listing")
        print("PASS: live listing baseline and new-festival comparison")
        SubmissionStubProtocol.setHeaders(["X-Renfo-Data-State": "stale"])
        do { _ = try await service.comparison(submission()); throw ContractFailure(message: "Accepted stale listing feed") }
        catch APIError.http(let status, _) { try expect(status == 409, "Wrong stale listing error") }
        print("PASS: stale fallback listing cannot enable approval")
        SubmissionStubProtocol.reset { _ in (403, "{\"error\":\"reviewer_role_required\"}", 0) }
        await store.load(userID: "account-a")
        try expect(store.items.isEmpty && store.reviewAccessDenied && store.error!.contains("administrator"), "Denied queue retained private history or lost readable error")
        print("PASS: revoked reviewer access clears cached queue and disables actions")
    }
}
