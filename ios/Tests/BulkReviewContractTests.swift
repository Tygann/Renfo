import Foundation
import SwiftUI

@main struct BulkReviewContractTests {
    static func rows(_ count: Int) -> String {
        "[" + (1...count).map { n in
            "{\"id\":\"aaaaaaaa-aaaa-4aaa-aaaa-\(String(format: "%012d", n))\",\"festivalId\":\(n),\"status\":\"pending\",\"submittedBy\":\"user-\(n % 2)\",\"submitter\":{\"username\":\"Same Name\"},\"proposedChanges\":{\"name\":\"New \(n)\"}}"
        }.joined(separator: ",") + "]"
    }
    static func response(_ req: URLRequest, mixed: Bool = false) throws -> String {
        let payload = try JSONSerialization.jsonObject(with: body(of: req)) as! [String: Any]
        let items = payload["items"] as! [[String: Any]]
        let results = items.enumerated().map { index, item -> [String: Any] in
            ["type": item["type"]!, "id": item["id"]!, "approved": !mixed || index != 0, "message": "Conflict"]
        }
        return String(data: try JSONSerialization.data(withJSONObject: ["results": results]), encoding: .utf8)!
    }
    @MainActor static func main() async throws {
        let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [SubmissionStubProtocol.self]
        let service = MySubmissionsService(client: APIClient(session: URLSession(configuration: config)), baseURL: URL(string: "https://example.test")!)
        let store = MySubmissionsStore(reviewer: true, service: service, tokenProvider: { _ in "token" })
        func load(_ count: Int = 7) async {
            SubmissionStubProtocol.reset { req in
                (200, req.url!.path == "/api/admin/festival-edits" ? rows(count) : req.url!.path.contains("schedule-submissions") ? "{\"items\":[],\"nextOffset\":null}" : "[]", 0)
            }
            await store.load(userID: "account-a")
        }
        func comparisons(delay: Double = 0) {
            SubmissionStubProtocol.reset { _ in
                (200, "[" + (1...7).map { "{\"id\":\($0),\"name\":\"Published\"}" }.joined(separator: ",") + "]", delay)
            }
        }
        await load()
        try expect(store.items.count == 7 && store.items.first?.submitterID != nil, "Lost contributor IDs")
        let sources = ReviewQueueFilter.sources(store.items)
        try expect(sources.count == 2 && Set(sources.map(\.name)).count == 2, "Duplicate names merged contributors")
        var filter = ReviewQueueFilter(); filter.source = "user-1"; filter.search = "7"
        try expect(filter.scoped(store.items).count == 4 && filter.visible(store.items, status: "pending", name: { $0.changes["name"]!.text }).count == 1, "Counts or contributor search scope wrong")
        filter.type = "schedule"
        try expect(filter.scoped(store.items).isEmpty, "Type filter ignored")
        print("PASS: stable contributor identity, duplicate labels, scoped counts and search/type filters")
        let overlap = [store.items[0], store.items[0]]
        try expect(ReviewQueueFilter.overlap(overlap), "Overlapping festival proposals accepted")
        print("PASS: overlapping festival targets detected")
        let ids = Set(store.items.map(\.id))
        comparisons(delay: 0.02)
        let canceled = Task { try await store.prepareBulk(ids, userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        store.cancelBulkPreparation()
        do { try await canceled.value; throw ContractFailure(message: "Dismissed preparation became ready") } catch is CancellationError {}
        try expect(!store.bulkReady(ids), "Canceled plan retained")
        print("PASS: sheet dismissal invalidates in-flight preparation")
        comparisons(delay: 0.02)
        let taskCanceled = Task { try await store.prepareBulk(ids, userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        taskCanceled.cancel()
        do { try await taskCanceled.value; throw ContractFailure(message: "Canceled task became ready") } catch { try expect(taskCanceled.isCancelled, "Unexpected preparation error") }
        try expect(!store.bulkReady(ids), "Canceled task retained plan")
        print("PASS: task cancellation prevents approval readiness")
        comparisons(); SubmissionStubProtocol.setHeaders(["X-Renfo-Data-State": "stale"])
        do { try await store.prepareBulk(ids, userID: "account-a"); throw ContractFailure(message: "Stale comparison enabled bulk") } catch APIError.http(let code, _) { try expect(code == 409, "Wrong stale response") }
        try expect(!store.bulkReady(ids) && SubmissionStubProtocol.captured().allSatisfy { $0.httpMethod == "GET" }, "Stale preflight enabled writes")
        print("PASS: stale published comparison blocks bulk approval before writes")
        comparisons(); try await store.prepareBulk(ids, userID: "account-a")
        SubmissionStubProtocol.reset { req in (200, try! response(req, mixed: true), 0) }
        try await store.approveBulk(ids, notes: "Checked", userID: "account-a")
        let batches = SubmissionStubProtocol.captured()
        let sizes = try batches.map { try (JSONSerialization.jsonObject(with: body(of: $0)) as! [String: Any])["items"] as! [[String: Any]] }.map(\.count)
        try expect(sizes == [5, 2] && batches.allSatisfy { $0.httpMethod == "POST" && $0.url!.path == "/api/admin/submissions/approve-batch" && $0.value(forHTTPHeaderField: "Authorization") == "Bearer token" }, "Wrong batch sizing, route or auth")
        try expect(store.bulkOutcomes.count == 7 && store.bulkOutcomes.filter { $0.state == .failed }.count == 2 && store.items.filter { $0.status == "approved" }.count == 5 && store.needsReviewRefresh, "Mixed results lost or statuses wrong")
        do { try await store.approveBulk(ids, notes: "", userID: "account-a"); throw ContractFailure(message: "Repeated approval allowed") } catch APIError.invalidResponse {}
        print("PASS: five-item chunks, scoped POST, per-item failures and repeat-action gate")
        await load(); comparisons(); try await store.prepareBulk(ids, userID: "account-a")
        SubmissionStubProtocol.reset { _ in (503, "{\"message\":\"Lost response\"}", 0) }
        try await store.approveBulk(ids, notes: "", userID: "account-a")
        try expect(SubmissionStubProtocol.captured().count == 1 && store.bulkOutcomes.filter { $0.state == .uncertain }.count == 5 && store.bulkOutcomes.filter { $0.state == .notAttempted }.count == 2, "Uncertain batch continued or misreported")
        await store.load(userID: "account-a")
        try expect(store.needsReviewRefresh && !store.bulkReady(ids), "Failed refresh enabled approval")
        print("PASS: uncertainty stops remaining batches; failed refresh keeps approval locked")
        await load(); comparisons(); try await store.prepareBulk(ids, userID: "account-a")
        SubmissionStubProtocol.reset { _ in (200, "{\"results\":[]}", 0) }
        try await store.approveBulk(ids, notes: "", userID: "account-a")
        try expect(store.bulkOutcomes.filter { $0.state == .uncertain }.count == 5 && SubmissionStubProtocol.captured().count == 1, "Malformed response accepted")
        print("PASS: malformed success cannot report approval or continue")
        await load(); comparisons(); try await store.prepareBulk(ids, userID: "account-a")
        SubmissionStubProtocol.reset { req in (200, try! response(req), 0.04) }
        let pending = Task { try await store.approveBulk(ids, notes: "", userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        store.clear()
        do { try await pending.value; throw ContractFailure(message: "Old account result published") } catch APIError.missingAuthToken {}
        try expect(store.items.isEmpty && store.bulkOutcomes.isEmpty && SubmissionStubProtocol.captured().count == 1, "Account change leaked results or sent more batches")
        print("PASS: account change discards delayed results and prevents subsequent batches")
        await load(); comparisons(); try await store.prepareBulk(ids, userID: "account-a")
        SubmissionStubProtocol.reset { _ in (403, "{}", 0) }
        try await store.approveBulk(ids, notes: "", userID: "account-a")
        try expect(store.reviewAccessDenied && store.items.isEmpty && SubmissionStubProtocol.captured().count == 1, "Revoked access retained private queue")
        print("PASS: revoked reviewer access clears queue and stops approvals")
        SubmissionStubProtocol.reset { _ in (200, "{}", 0) }
        do { _ = try await service.approveBatch(Array(overlap) + Array(overlap) + Array(overlap), notes: "", accessToken: "token"); throw ContractFailure(message: "Oversized batch sent") } catch APIError.invalidResponse {}
        do { _ = try await service.approveBatch([overlap[0]], notes: String(repeating: "😀", count: 1001), accessToken: "token"); throw ContractFailure(message: "Oversized UTF16 notes sent") } catch APIError.invalidResponse {}
        try expect(SubmissionStubProtocol.captured().isEmpty, "Invalid request reached server")
        print("PASS: invalid batch sizes and API-compatible note limits rejected before networking")
    }
}
