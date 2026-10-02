import Foundation

@main
struct ScheduleSubmissionTests {
    static func main() async throws {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [AccountStubProtocol.self]
        let client = APIClient(session: URLSession(configuration: config))
        await client.setAuthTokenProvider { "test-user-token" }
        let suite = "renfo-schedule-tests-\(UUID())"
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let service = FestivalSubmissionService(apiClient: client, defaults: defaults)
        let repository = FestivalScheduleRepository(client: client)
        let seasonID = UUID()
        AccountStubProtocol.reset(body: """
        {"scheduleVersion":7,"items":[{"id":"\(seasonID)","label":"Autumn","year":2026,"start_date":"2026-10-10","end_date":"2026-10-11","date_status":"confirmed","event_status":"scheduled","schedule_completeness":"complete","timezone":"America/Chicago","needs_review":false,"origin":"reviewed","ticket_url":"https://example.org/tickets"}],"nextOffset":100}
        """)
        AccountStubProtocol.onRequest = {
            AccountStubProtocol.lock.lock()
            AccountStubProtocol.responseBody = "{\"scheduleVersion\":7,\"items\":[],\"nextOffset\":null}"
            AccountStubProtocol.lock.unlock()
        }
        let collection = try await repository.collection(festivalID: 1)
        try expect(collection.scheduleVersion == 7 && collection.items.count == 1, "Lost aggregate version or season pages")
        try expect(AccountStubProtocol.captured().count == 2 && AccountStubProtocol.captured().last?.url?.query?.contains("offset=100") == true, "Missing season pagination")
        var proposal = FestivalScheduleProposal(festivalId: 1, seasonId: seasonID, expectedVersion: collection.scheduleVersion,
            season: ScheduleSeasonDraft(collection.items[0]))
        try expect(proposal.season.year == 2026 && proposal.season.ticketUrl == "https://example.org/tickets", "Existing season fields were discarded")
        print("PASS: season pagination preserves version, year and ticket URL")

        let fixture = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
        struct Fixture: Decodable { let openings: [FestivalOpening] }
        proposal.dates = try JSONDecoder().decode(Fixture.self, from: fixture).openings.map(ScheduleOpeningDraft.init)
        proposal.season.endDate = "2026-11-29"
        proposal.dates[0].icon = nil
        proposal.dates[0].status = "cancelled"
        proposal.season.scheduleCompleteness = "partial"
        var evidence = ScheduleEvidenceDraft()
        evidence.url = "https://example.org/announcement"; evidence.excerpt = "Fixture announcement only."
        proposal.evidence = [evidence]
        let payload = FestivalEditSubmissionPayload(festivalId: 1, proposedChanges: ["name": .string("Updated name")], submissionNotes: "Review both parts", scheduleProposal: proposal)
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(payload)) as! [String: Any]
        let aggregate = json["scheduleProposal"] as! [String: Any]
        let openings = aggregate["dates"] as! [[String: Any]]
        try expect(openings.count == 17 && openings.first?["id"] as? Int == 1 && openings.first?["status"] as? String == "cancelled", "Lost or removed existing openings")
        try expect(openings.first?["icon"] is NSNull && openings.first?["localID"] == nil, "Icon clearing or local identity leaked into the contract")
        try expect(aggregate["seasonId"] as? String == seasonID.uuidString && aggregate["expectedVersion"] as? Int == 7, "Missing optimistic version or season target")
        try expect(proposal.missingRequiredInput == nil, "Complete form incorrectly blocked")
        try JSONEncoder().encode(proposal).write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
        print("PASS: unified proposal retains opening IDs, cancellation and explicit icon clearing")

        AccountStubProtocol.reset(status: 503, body: "{\"error\":\"unavailable\"}")
        do { try await service.submitEdit(payload, userID: "user-a"); throw ContractFailure(message: "Expected server failure") }
        catch APIError.http(let status, _) { try expect(status == 503, "Wrong response") }
        let first = AccountStubProtocol.captured()[0]
        try expect(first.httpMethod == "POST" && first.url?.path == "/api/festival-edits", "Wrong unified endpoint")
        try expect(first.value(forHTTPHeaderField: "Authorization") == "Bearer test-user-token", "Missing auth")
        try expect(service.pending(userID: "user-a", festivalID: 1) != nil && service.pending(userID: "user-b", festivalID: 1) == nil, "Retry is not account-scoped")
        let restored = FestivalSubmissionService(apiClient: client, defaults: defaults)
        AccountStubProtocol.reset(body: "{\"id\":\"saved\"}")
        let changed = FestivalEditSubmissionPayload(festivalId: 1, proposedChanges: ["name": .string("Different draft")], submissionNotes: "Changed")
        try await restored.submitEdit(changed, userID: "user-a")
        let retried = AccountStubProtocol.captured()[0]
        try expect(body(of: first) == body(of: retried), "Retry changed the original body")
        try expect(first.value(forHTTPHeaderField: "Idempotency-Key") == retried.value(forHTTPHeaderField: "Idempotency-Key") && UUID(uuidString: first.value(forHTTPHeaderField: "Idempotency-Key") ?? "") != nil, "Retry changed idempotency key")
        try expect(restored.pending(userID: "user-a", festivalID: 1) == nil, "Success retained pending request")
        print("PASS: durable uncertain retry preserves exact body and key across service restoration")

        AccountStubProtocol.reset(status: 409, body: "{\"error\":\"stale_schedule_version\"}")
        do { try await restored.submitEdit(payload, userID: "user-a"); throw ContractFailure(message: "Expected conflict") }
        catch APIError.http(let status, _) { try expect(status == 409, "Wrong conflict status") }
        try expect(restored.pending(userID: "user-a", festivalID: 1) == nil, "Definitive rejection retained an uncertain receipt")
        print("PASS: version conflict requires reassessment rather than automatic version replacement")
    }
}
