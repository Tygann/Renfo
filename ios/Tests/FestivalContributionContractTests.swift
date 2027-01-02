import Foundation

actor ContributionIdentity {
    let original: String
    var changed = false
    init(_ user: String) { original = user }
    func change() { changed = true }
    func token(_ expected: String) throws -> String {
        guard expected == original, !changed else { throw APIError.missingAuthToken }
        return "fixture-scoped-token"
    }
}

@main
struct FestivalContributionContractTests {
    static func main() async throws {
        let user = UUID().uuidString, other = UUID().uuidString
        let folder = FileManager.default.temporaryDirectory.appending(path: "renfo-contributions-\(UUID())")
        defer { try? FileManager.default.removeItem(at: folder) }
        let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [SubmissionStubProtocol.self]
        let client = APIClient(session: URLSession(configuration: config))
        let service = FestivalContributionService(client: client, directory: folder)
        let identity = ContributionIdentity(user)
        let token: @Sendable (String) async throws -> String = { try await identity.token($0) }
        let fields: [String: CodableValue] = ["name": .string("Fixture Faire"), "address": .string("1 Fixture Rd"), "city": .string("Austin"), "state": .string("TX"), "zip": .string("78701"), "latitude": .string("30.1"), "longitude": .string("-97.2"), "dateBegin": .string("2026-10-10"), "timeBegin": .string("09:00:00")]
        let payload = try JSONEncoder().encode(FestivalCreateSubmissionPayload(proposedFestival: fields, submissionNotes: "Fixture source"))
        if CommandLine.arguments.count > 1 { try payload.write(to: URL(fileURLWithPath: CommandLine.arguments[1])) }
        let logo = FestivalUpload(kind: .logo, filename: "hostile\"\r\nheader.png", contentType: "image/png", data: Data([1, 2, 3]))
        let map = FestivalUpload(kind: .map, filename: "Map.jpg", contentType: "image/jpeg", data: Data([4, 5, 6]))
        let createID = UUID()
        SubmissionStubProtocol.reset { request in
            if request.url!.path.hasSuffix("/assets") {
                let content = String(decoding: body(of: request), as: UTF8.self)
                let kind = content.contains("\r\nlogo\r\n") ? "logo" : "map"
                return (201, "{\"assetType\":\"\(kind)\",\"status\":\"uploaded\",\"previewPath\":\"/api/submission-assets/create/\(createID.uuidString.lowercased())/\(kind)\"}", 0)
            }
            return (201, "{\"id\":\"\(createID)\",\"status\":\"pending\"}", 0)
        }
        try await service.submit(body: payload, uploads: [logo, map], userID: user, kind: .create, festivalID: nil, tokenProvider: token)
        let requests = SubmissionStubProtocol.captured()
        try expect(requests.count == 3 && requests[0].url?.path == "/api/festival-creates" && body(of: requests[0]) == payload, "Wrong create payload or route")
        try expect(requests.allSatisfy { $0.value(forHTTPHeaderField: "Authorization") == "Bearer fixture-scoped-token" && $0.httpMethod == "POST" }, "Wrong scoped credentials")
        try expect(requests[0].value(forHTTPHeaderField: "Idempotency-Key") == nil, "Create pretends unsupported idempotency")
        let multipart = String(decoding: body(of: requests[1]), as: UTF8.self)
        try expect(multipart.contains("name=\"assetType\"") && multipart.contains("filename=\"logo.png\"") && !multipart.contains("hostile") && requests[1].value(forHTTPHeaderField: "Content-Type")!.hasPrefix("multipart/form-data; boundary="), "Unsafe multipart or lost fields")
        let completed = try await service.pending(userID: user, kind: .create, festivalID: nil)
        try expect(completed == nil, "Completed proposal retained files")
        print("PASS: create, scoped auth, sequential multipart uploads and cleanup")

        SubmissionStubProtocol.reset { _ in (503, "{\"error\":\"uncertain\"}", 0) }
        do { try await service.submit(body: payload, uploads: [map], userID: user, kind: .create, festivalID: nil, tokenProvider: token); throw ContractFailure(message: "Expected uncertainty") } catch APIError.http(let code, _) { try expect(code == 503, "Wrong failure") }
        let restored = FestivalContributionService(client: client, directory: folder)
        let uncertain = try await restored.pending(userID: user, kind: .create, festivalID: nil)
        let isolated = try await restored.pending(userID: other, kind: .create, festivalID: nil)
        try expect(uncertain?.uncertainCreate == true && uncertain?.uploads == [map] && isolated == nil, "Uncertain create not durable/account-scoped")
        do { try await restored.submit(body: payload, uploads: [], userID: user, kind: .create, festivalID: nil, tokenProvider: token); throw ContractFailure(message: "Repeated uncertain create") } catch ContributionError.message { }
        try expect(SubmissionStubProtocol.captured().count == 1, "Uncertain create duplicated POST")
        print("PASS: uncertain creation survives restart and blocks duplicate creation")

        let createdAt = ISO8601DateFormatter().string(from: Date())
        SubmissionStubProtocol.reset { request in
            if request.url!.path == "/api/festival-creates" {
                return (200, "[{\"id\":\"\(createID)\",\"status\":\"pending\",\"createdAt\":\"\(createdAt)\",\"submissionNotes\":\"Fixture source\",\"proposedChanges\":{\"name\":\"Fixture Faire\",\"address\":\"1 Fixture Rd\"}}]", 0)
            }
            return (200, request.url!.path.contains("schedule-submissions") ? "{\"items\":[],\"nextOffset\":null}" : "[]", 0)
        }
        let candidates = try await restored.recoveryCandidates(userID: user, tokenProvider: token)
        try expect(candidates.count == 1, "Failed owned-create reconciliation")
        try await restored.recover(candidates[0], userID: user, tokenProvider: token)
        SubmissionStubProtocol.reset { _ in (201, "{\"assetType\":\"map\",\"status\":\"uploaded\",\"previewPath\":\"/api/submission-assets/create/\(createID.uuidString.lowercased())/map\"}", 0) }
        try await restored.submit(body: Data(), uploads: [], userID: user, kind: .create, festivalID: nil, tokenProvider: token)
        try expect(SubmissionStubProtocol.captured().count == 1 && SubmissionStubProtocol.captured()[0].url!.path.hasSuffix("/assets"), "Recovery created another proposal")
        print("PASS: user-confirmed recovery attaches files to existing owned proposal")

        SubmissionStubProtocol.reset { request in
            if request.url!.path.hasSuffix("/assets") {
                let kind = String(decoding: body(of: request), as: UTF8.self).contains("\r\nlogo\r\n") ? "logo" : "map"
                if kind == "map" { return (503, "{\"error\":\"upload interrupted\"}", 0) }
                return (201, "{\"assetType\":\"logo\",\"status\":\"uploaded\",\"previewPath\":\"/api/submission-assets/create/\(createID.uuidString.lowercased())/logo\"}", 0)
            }
            return (201, "{\"id\":\"\(createID)\",\"status\":\"pending\"}", 0)
        }
        do { try await service.submit(body: payload, uploads: [logo, map], userID: user, kind: .create, festivalID: nil, tokenProvider: token); throw ContractFailure(message: "Expected partial upload") } catch APIError.http { }
        let partial = try await restored.pending(userID: user, kind: .create, festivalID: nil)
        try expect(partial?.submissionID == createID && partial?.uploads == [map], "Lost submission or retained completed upload")
        SubmissionStubProtocol.reset { _ in (201, "{\"assetType\":\"map\",\"status\":\"uploaded\",\"previewPath\":\"/api/submission-assets/create/\(createID.uuidString.lowercased())/map\"}", 0) }
        try await restored.submit(body: Data(), uploads: [], userID: user, kind: .create, festivalID: nil, tokenProvider: token)
        try expect(SubmissionStubProtocol.captured().count == 1, "Partial retry repeated completed work")
        print("PASS: partial upload retry retains only remaining file and original submission ID")

        let editBody = try JSONEncoder().encode(FestivalEditSubmissionPayload(festivalId: 42, proposedChanges: [:], submissionNotes: "", hasAssetUploads: true))
        SubmissionStubProtocol.reset { _ in (503, "{\"error\":\"uncertain\"}", 0) }
        do { try await service.submit(body: editBody, uploads: [map], userID: user, kind: .edit, festivalID: 42, tokenProvider: token); throw ContractFailure(message: "Expected edit uncertainty") } catch APIError.http { }
        let first = SubmissionStubProtocol.captured()[0]
        let editID = first.value(forHTTPHeaderField: "Idempotency-Key")!
        SubmissionStubProtocol.reset { request in
            if request.url!.path.hasSuffix("/assets") { return (201, "{\"assetType\":\"map\",\"status\":\"uploaded\",\"previewPath\":\"/api/submission-assets/edit/\(editID.lowercased())/map\"}", 0) }
            return (201, "{\"id\":\"\(editID)\",\"status\":\"pending\"}", 0)
        }
        try await restored.submit(body: payload, uploads: [], userID: user, kind: .edit, festivalID: 42, tokenProvider: token)
        let retry = SubmissionStubProtocol.captured()[0]
        let json = try JSONSerialization.jsonObject(with: body(of: retry)) as! [String: Any]
        try expect(body(of: first) == body(of: retry) && retry.value(forHTTPHeaderField: "Idempotency-Key") == editID && json["hasAssetUploads"] as? Bool == true, "Asset-only edit retry changed original request")
        print("PASS: asset-only edits retain idempotent original request and attachments")

        SubmissionStubProtocol.reset { _ in (400, "{\"message\":\"Invalid ZIP\"}", 0) }
        do { try await service.submit(body: payload, uploads: [], userID: user, kind: .create, festivalID: nil, tokenProvider: token); throw ContractFailure(message: "Expected rejection") } catch APIError.http(let code, let message) { try expect(code == 400 && message == "Invalid ZIP", "Lost API validation") }
        let rejected = try await service.pending(userID: user, kind: .create, festivalID: nil)
        try expect(rejected == nil, "Definitive rejection blocked correction")
        print("PASS: definitive validation rejection permits corrected resubmission")

        SubmissionStubProtocol.reset { _ in (201, "{\"id\":\"wrong\"}", 0) }
        do { try await service.submit(body: payload, uploads: [logo], userID: user, kind: .create, festivalID: nil, tokenProvider: token); throw ContractFailure(message: "Expected malformed result") } catch APIError.decoding { }
        let malformed = try await service.pending(userID: user, kind: .create, festivalID: nil)
        try expect(malformed?.uncertainCreate == true, "Malformed success allowed duplicate create")
        try await service.discard(userID: user, kind: .create, festivalID: nil)
        print("PASS: malformed create response preserves uncertainty and selected files")

        for invalid in [FestivalUpload(kind: .logo, filename: "x", contentType: "application/pdf", data: Data([1])), FestivalUpload(kind: .logo, filename: "x", contentType: "image/png", data: Data()), FestivalUpload(kind: .logo, filename: "x", contentType: "image/png", data: Data(repeating: 1, count: 5 * 1024 * 1024 + 1))] {
            do { try invalid.validate(); throw ContractFailure(message: "Invalid upload accepted") } catch ContributionError.message { }
        }
        print("PASS: unsupported, empty and oversized assets are rejected")

        SubmissionStubProtocol.reset { request in
            if request.url!.path.hasSuffix("/assets") { return (200, "{\"assetType\":\"map\",\"status\":\"uploaded\",\"previewPath\":\"https://untrusted.example/file\"}", 0) }
            return (201, "{\"id\":\"\(createID)\",\"status\":\"pending\"}", 0)
        }
        do { try await service.submit(body: payload, uploads: [map], userID: user, kind: .create, festivalID: nil, tokenProvider: token); throw ContractFailure(message: "Accepted unrelated upload response") } catch APIError.invalidResponse { }
        let invalidResult = try await service.pending(userID: user, kind: .create, festivalID: nil)
        try expect(invalidResult?.uploads.count == 1, "Invalid upload response removed retry")
        try await service.discard(userID: user, kind: .create, festivalID: nil)
        print("PASS: upload acknowledgement must match original asset and preview route")

        let store = FestivalContributionStore(kind: .create, service: service, tokenProvider: token)
        SubmissionStubProtocol.reset { _ in (503, "{\"message\":\"Uncertain fixture\"}", 0) }
        let beforeLoad = await store.submit(body: payload, userID: user)
        try expect(!beforeLoad && SubmissionStubProtocol.captured().isEmpty, "Unconfirmed journal allowed a new submission")
        await store.load(userID: user)
        let ready = await store.isReady(userID: user)
        try expect(ready, "Confirmed empty journal did not unlock the form")
        let uncertainStore = await store.submit(body: payload, userID: user)
        try expect(!uncertainStore && SubmissionStubProtocol.captured().count == 1, "Expected uncertain create with a saved receipt")
        let prematureRetry = await store.submit(body: payload, userID: user)
        try expect(!prematureRetry && SubmissionStubProtocol.captured().count == 1, "Fresh form silently retried an existing receipt")
        SubmissionStubProtocol.reset { _ in (503, "{\"message\":\"Fixture history unavailable\"}", 0) }
        await store.findCandidates(userID: user)
        let failedLookup = await store.candidatesLoaded
        try expect(!failedLookup, "Failed lookup was presented as a confirmed empty search")
        SubmissionStubProtocol.reset { req in (200, req.url!.path.contains("schedule-submissions") ? "{\"items\":[],\"nextOffset\":null}" : "[]", 0) }
        await store.findCandidates(userID: user)
        let confirmedLookup = await store.candidatesLoaded
        let emptyMatches = await store.candidates.isEmpty
        try expect(confirmedLookup && emptyMatches, "Successful empty recovery lookup did not settle")
        await store.load(userID: other)
        let originalBlocked = await store.submit(body: payload, userID: user)
        try expect(!originalBlocked, "Different owner could reuse a prior loaded journal")
        await store.load(userID: user)
        await store.discard(userID: user)
        print("PASS: initial journal gate, explicit retry, honest recovery results and account scope")

        SubmissionStubProtocol.reset { _ in (400, "{\"message\":\"Correct the details\"}", 0) }
        let failed = await store.submit(body: payload, userID: user)
        let failureMessage = store.error
        try expect(!failed && failureMessage == "Correct the details", "Store lost validation feedback")
        SubmissionStubProtocol.reset { _ in (201, "{\"id\":\"\(createID)\",\"status\":\"pending\"}", 0) }
        let corrected = await store.submit(body: payload, userID: user)
        let correctionMessage = store.error
        try expect(corrected && correctionMessage == nil, "Validation failure permanently blocked correction")
        print("PASS: form store allows corrected submissions after API validation failure")

        let journalURL = folder.appending(path: "\(user).create.0.plist")
        try Data("corrupt".utf8).write(to: journalURL)
        await store.load(userID: user)
        let blocked = await store.submit(body: payload, userID: user)
        let unavailable = store.journalUnavailable
        try expect(!blocked && unavailable && SubmissionStubProtocol.captured().count == 1, "Unreadable receipt silently overwritten")
        await store.discard(userID: user)
        print("PASS: unreadable saved receipt blocks accidental duplicate creation")

        SubmissionStubProtocol.reset { _ in (201, "{\"id\":\"\(createID)\",\"status\":\"pending\"}", 0.15) }
        let work = Task { try await service.submit(body: payload, uploads: [logo, map], userID: user, kind: .create, festivalID: nil, tokenProvider: token) }
        try await Task.sleep(nanoseconds: 40_000_000)
        do { try await service.submit(body: payload, uploads: [], userID: user, kind: .create, festivalID: nil, tokenProvider: token); throw ContractFailure(message: "Concurrent duplicate accepted") } catch ContributionError.message { }
        await identity.change()
        do { try await work.value; throw ContractFailure(message: "Old account continued uploads") } catch APIError.missingAuthToken { }
        let switched = try await service.pending(userID: user, kind: .create, festivalID: nil)
        try expect(SubmissionStubProtocol.captured().count == 1 && switched?.submissionID == createID && switched?.uploads.count == 2, "Account switch sent old files or lost receipt")
        print("PASS: concurrent requests blocked and account switch stops remaining uploads")
    }
}
