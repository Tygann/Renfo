import Foundation

struct FestivalEditSubmissionPayload: Encodable {
    let festivalId: Int
    let proposedChanges: [String: CodableValue]
    let submissionNotes: String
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
    static let shared = FestivalSubmissionService()

    private let apiClient: APIClient

    init(apiClient: APIClient = .shared) {
        self.apiClient = apiClient
    }

    func submitEdit(_ payload: FestivalEditSubmissionPayload) async throws {
        let body = try JSONEncoder().encode(payload)
        _ = try await apiClient.request(
            url: RenfoAPIConfig.apiBaseURL.appending(path: "api/festival-edits"),
            method: "POST",
            body: body,
            requiresAuth: true
        )
    }
}
