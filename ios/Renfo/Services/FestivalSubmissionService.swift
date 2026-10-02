import Foundation

struct FestivalEditSubmissionPayload: Encodable {
    let festivalId: Int
    let proposedChanges: [String: CodableValue]
    let submissionNotes: String
    var scheduleProposal: FestivalScheduleProposal? = nil
    var hasAssetUploads: Bool = false
}

enum CodableValue: Encodable {
    case string(String)
    case int(Int)
    case null

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let value):
            try container.encode(value)
        case .int(let value):
            try container.encode(value)
        case .null:
            try container.encodeNil()
        }
    }
}

final class FestivalSubmissionService {
    static let shared: FestivalSubmissionService = {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { return FestivalSubmissionService(defaults: UITestFixtures.contributionDefaults) }
        #endif
        return FestivalSubmissionService()
    }()

    private let apiClient: APIClient
    private let defaults: UserDefaults

    init(apiClient: APIClient = .shared, defaults: UserDefaults = .standard) {
        self.apiClient = apiClient
        self.defaults = defaults
    }

    struct Receipt: Codable {
        let key: UUID
        let body: Data
    }

    private func storageKey(userID: String, festivalID: Int) -> String {
        "renfo.edit.retry.\(userID).\(festivalID)"
    }

    func pending(userID: String, festivalID: Int) -> Receipt? {
        guard let data = defaults.data(forKey: storageKey(userID: userID, festivalID: festivalID)) else { return nil }
        return try? JSONDecoder().decode(Receipt.self, from: data)
    }

    func submitEdit(_ payload: FestivalEditSubmissionPayload, userID: String) async throws {
        let key = storageKey(userID: userID, festivalID: payload.festivalId)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let receipt = try pending(userID: userID, festivalID: payload.festivalId) ?? Receipt(key: UUID(), body: try encoder.encode(payload))
        defaults.set(try encoder.encode(receipt), forKey: key)
        do {
            _ = try await apiClient.request(
                url: RenfoAPIConfig.apiBaseURL.appending(path: "api/festival-edits"),
                method: "POST",
                headers: ["Idempotency-Key": receipt.key.uuidString],
                body: receipt.body,
                requiresAuth: true
            )
            defaults.removeObject(forKey: key)
        } catch {
            // These responses definitively reject the proposal. Transport failures,
            // auth interruptions and server failures keep the original retry receipt.
            if case APIError.http(let status, _) = error, [400, 404, 409, 422].contains(status) {
                defaults.removeObject(forKey: key)
            }
            throw error
        }
    }
}
