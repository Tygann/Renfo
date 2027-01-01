import Foundation
import SwiftUI

@main struct MySubmissionsContractTests {
    static let key = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa"
    static func row(_ index: Int, created: String = "2026-01-01T00:00:00Z") -> String {
        """
        {"id":"edit-\(index)","festivalId":1,"festival":{"name":"Texas"},"status":"approved","createdAt":"\(created)","reviewedAt":"2026-02-01T00:00:00.123Z","reviewNotes":"Published with correction","submissionNotes":"Organizer announcement","proposedChanges":{"name":"Texas","discontinued":false,"latitude":30.25902,"description":null,"futureField":"kept"},"scheduleProposal":{"season":{"label":"2026 Season","dateStatus":"announced"},"dates":[{"id":12,"startDate":"2026-10-10","theme":"Pirates"}],"evidence":[{"url":"https://example.org","excerpt":"Open Saturdays"}]},"assets":[]}
        """
    }
    static func schedule(_ id: String) -> String {
        """
        {"id":"\(id)","festival_id":17,"status":"pending","created_at":"2026-10-01T00:00:00Z","review_notes":null,"proposal":{"season":{"label":"2027"},"dates":[],"submissionNotes":"Web proposal"}}
        """
    }
    static func empty(_ request: URLRequest, delay: Double = 0) -> (Int, String, Double) {
        (200, request.url!.path.contains("schedule-submissions") ? "{\"items\":[],\"nextOffset\":null}" : "[]", delay)
    }
    @MainActor static func main() async throws {
        let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [SubmissionStubProtocol.self]
        let service = MySubmissionsService(client: APIClient(session: URLSession(configuration: config)), baseURL: URL(string: "https://example.test")!)
        SubmissionStubProtocol.reset { req in
            let offset = URLComponents(url: req.url!, resolvingAgainstBaseURL: false)!.queryItems!.first { $0.name == "offset" }!.value!
            switch req.url!.path {
            case "/api/festival-edits": return (200, offset == "0" ? "[" + (0..<100).map { row($0) }.joined(separator: ",") + "]" : "[\(row(100))]", 0)
            case "/api/festival-creates": return (200, "[\(row(0, created: "2026-09-01T00:00:00Z"))]", 0)
            default: return (200, offset == "0" ? "{\"items\":[\(schedule("schedule-a"))],\"nextOffset\":5}" : "{\"items\":[\(schedule("schedule-b"))],\"nextOffset\":null}", 0)
            }
        }
        let items = try await service.submissions(accessToken: "scoped-token")
        try expect(items.count == 104 && Set(items.map(\.id)).count == 104, "Lost pages or kind-scoped identity")
        try expect(items.first?.kind == .schedule, "Not sorted newest first")
        let requests = SubmissionStubProtocol.captured()
        try expect(requests.count == 5 && requests.allSatisfy { $0.httpMethod == "GET" && $0.value(forHTTPHeaderField: "Authorization") == "Bearer scoped-token" }, "Wrong authenticated read contract")
        try expect(requests.contains { $0.url?.query?.contains("offset=5") == true }, "Ignored schedule nextOffset")
        try expect(requests.allSatisfy { $0.url?.query?.contains("limit=100") == true && $0.url?.query?.contains("status=") != true }, "Did not read all statuses")
        let edit = items.first { $0.kind == .edit }!
        try expect(edit.reviewerNotes == "Published with correction" && edit.schedule["dates"]?.array.count == 1, "Lost reviewer notes or embedded opening")
        try expect(edit.changes["discontinued"]?.text == "No" && edit.changes["latitude"]?.text == "30.25902" && edit.changes["description"] == .null && edit.changes["futureField"]?.text == "kept", "Lost optional/historical fields")
        try expect(edit.createdDate != nil && FestivalSubmission.date(edit.reviewedAt) != nil, "Timestamp parsing failed")
        try expect(items.first?.notes == "Web proposal", "Did not normalize standalone notes")
        print("PASS: three API contracts, all pages/statuses, newest ordering, scoped IDs and proposal fidelity")

        SubmissionStubProtocol.reset { req in
            req.url!.path == "/api/festival-edits" ? (200, "[" + (0..<100).map { row($0) }.joined(separator: ",") + "]", 0) : empty(req)
        }
        do { _ = try await service.submissions(accessToken: "token"); throw ContractFailure(message: "Accepted repeating listing page") }
        catch APIError.invalidResponse {}
        print("PASS: repeating array pagination fails without hanging or silently truncating")

        SubmissionStubProtocol.reset { req in
            req.url!.path.contains("schedule-submissions") ? (200, "{\"items\":[\(schedule("a"))],\"nextOffset\":0}", 0) : empty(req)
        }
        do { _ = try await service.submissions(accessToken: "token"); throw ContractFailure(message: "Accepted backward schedule offset") }
        catch APIError.invalidResponse {}
        print("PASS: schedule pagination must move forward")

        SubmissionStubProtocol.reset { _ in (403, "{\"message\":\"Sign in again to view submissions.\"}", 0) }
        let store = MySubmissionsStore(service: service, tokenProvider: { "token-\($0)" })
        await store.load(userID: "account-a")
        try expect(store.items.isEmpty && store.error == "Sign in again to view submissions." && !store.isLoading, "Lost auth error or stuck loading")
        SubmissionStubProtocol.reset { req in empty(req) }
        await store.load(userID: "account-a")
        try expect(store.items.isEmpty && store.error == nil && !store.isLoading, "Empty state/retry failed")
        print("PASS: API errors, retry and empty history")

        try expect(store.hasLoaded && store.owner == "account-a", "Confirmed empty history must be distinguishable from first load")
        SubmissionStubProtocol.reset { req in req.url!.path == "/api/festival-edits" ? (200, "[\(row(1))]", 0.08) : empty(req, delay: 0.08) }
        let first = Task { await store.load(userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        try expect(store.hasLoaded && store.isLoading && store.items.isEmpty, "Confirmed empty state disappeared during refresh")
        await store.load(userID: "account-a")
        await first.value
        try expect(SubmissionStubProtocol.captured().count == 3 && store.items.count == 1, "Concurrent same-account history reads duplicated work")
        SubmissionStubProtocol.reset { _ in (503, "{\"message\":\"Temporary history outage\"}", 0) }
        await store.load(userID: "account-a")
        try expect(store.hasLoaded && store.items.count == 1 && store.error != nil && !store.isLoading, "Transient refresh discarded confirmed same-owner history")
        SubmissionStubProtocol.reset { _ in (403, "{\"message\":\"Sign in again to view submissions.\"}", 0) }
        await store.load(userID: "account-a")
        try expect(!store.hasLoaded && store.items.isEmpty && store.error != nil, "Authorization loss retained private history")
        SubmissionStubProtocol.reset { req in req.url!.path == "/api/festival-edits" ? (200, "[\(row(1))]", 0) : empty(req) }
        await store.load(userID: "account-a")
        SubmissionStubProtocol.reset { req in empty(req, delay: 0.08) }
        let other = Task { await store.load(userID: "account-b") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        try expect(store.owner == "account-b" && store.items.isEmpty && !store.hasLoaded, "Other-account history visible during account switch")
        await other.value
        try expect(store.hasLoaded && store.items.isEmpty, "New account confirmed empty did not settle")
        print("PASS: confirmed empty, coalesced reads, stale recovery, authorization and account isolation")


        SubmissionStubProtocol.reset { req in req.url!.path == "/api/festival-edits" ? (200, "[\(row(1))]", 0.08) : empty(req, delay: 0.08) }
        let pending = Task { await store.load(userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        store.clear()
        await pending.value
        try expect(store.items.isEmpty && store.error == nil && !store.isLoading, "Old account response repopulated history")
        print("PASS: clearing account invalidates in-flight history")

        SubmissionStubProtocol.reset { req in req.url!.path == "/api/festival-edits" ? (200, "[\(row(1))]", 0.04) : empty(req, delay: 0.04) }
        let canceled = Task { await store.load(userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        canceled.cancel(); await canceled.value
        try expect(store.items.isEmpty && !store.isLoading, "Canceled load published data or left spinner")
        print("PASS: cancellation does not publish stale history")

        let identity = SubmissionFixtureIdentity()
        let scoped = MySubmissionsStore(service: service, tokenProvider: { try await identity.token($0) })
        SubmissionStubProtocol.reset { req in req.url!.path == "/api/festival-edits" ? (200, "[\(row(1))]", 0.04) : empty(req, delay: 0.04) }
        let switched = Task { await scoped.load(userID: "account-a") }
        while SubmissionStubProtocol.captured().isEmpty { try await Task.sleep(nanoseconds: 1_000_000) }
        await identity.switchAccount()
        await switched.value
        try expect(scoped.items.isEmpty && !scoped.isLoading, "Token account changed during read but published old history")
        print("PASS: account-scoped token is revalidated after the request")

        let asset = SubmissionAsset(id: "asset", assetType: "logo", status: "uploaded", originalFilename: nil, previewPath: "/api/submission-assets/edit/\(key)/logo")
        let submission = FestivalSubmission(key: key, kind: .edit, festivalID: 1, festivalName: nil, status: "pending", createdAt: nil, reviewedAt: nil, notes: nil, reviewerNotes: nil, changes: [:], schedule: [:], assets: [asset])
        SubmissionStubProtocol.reset { _ in (200, "preview-bytes", 0) }
        let bytes = try await service.asset(asset, submission: submission, accessToken: "asset-token")
        try expect(String(data: bytes, encoding: .utf8) == "preview-bytes", "Lost preview")
        try expect(SubmissionStubProtocol.captured().first?.value(forHTTPHeaderField: "Authorization") == "Bearer asset-token", "Preview not authenticated")
        for type in ["map", "camp"] {
            let map = SubmissionAsset(id: type, assetType: type, status: "uploaded", originalFilename: nil,
                previewPath: "/api/submission-assets/edit/\(key)/\(type)")
            _ = try await service.asset(map, submission: submission, accessToken: "asset-token")
        }
        let unsafe = SubmissionAsset(id: "unsafe", assetType: "logo", status: "uploaded", originalFilename: nil, previewPath: "https://outside.test/photo")
        do { _ = try await service.asset(unsafe, submission: submission, accessToken: "secret"); throw ContractFailure(message: "Followed outside preview path") }
        catch APIError.invalidURL {}
        try expect(SubmissionStubProtocol.captured().count == 3, "Unsafe preview made a request")
        print("PASS: authenticated preview route is pinned to submission; outside paths rejected")

        SubmissionStubProtocol.reset { _ in (200, "{\"wrong\":true}", 0) }
        do { _ = try await service.submissions(accessToken: "token"); throw ContractFailure(message: "Accepted malformed response") }
        catch APIError.decoding {}
        print("PASS: malformed success cannot masquerade as empty history")
    }
}
