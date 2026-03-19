import Foundation

enum APIError: LocalizedError {
    case invalidURL
    case invalidResponse
    case offline
    case missingAuthToken
    case http(statusCode: Int, message: String)
    case decoding(Error)
    case transport(Error)

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid API URL."
        case .invalidResponse:
            return "Invalid API response."
        case .offline:
            return "You appear to be offline."
        case .missingAuthToken:
            return "Sign in again before retrying."
        case .http(_, let message):
            return message
        case .decoding(let error):
            return "Failed to decode API response: \(error.localizedDescription)"
        case .transport(let error):
            return error.localizedDescription
        }
    }
}
