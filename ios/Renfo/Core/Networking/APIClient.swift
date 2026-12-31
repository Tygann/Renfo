import Foundation

struct APIResponse {
    let data: Data
    let response: HTTPURLResponse
}

actor APIClient {
    static let shared: APIClient = {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { return APIClient(session: UITestFixtures.session) }
        #endif
        return APIClient()
    }()

    private let session: URLSession
    private var authTokenProvider: (@Sendable () async -> String?)?

    init(session: URLSession = .shared) {
        self.session = session
    }

    func setAuthTokenProvider(_ provider: (@Sendable () async -> String?)?) {
        authTokenProvider = provider
    }

    func request(
        url: URL,
        method: String = "GET",
        headers: [String: String] = [:],
        body: Data? = nil,
        requiresAuth: Bool = false,
        timeoutInterval: TimeInterval? = nil,
        cachePolicy: URLRequest.CachePolicy = .useProtocolCachePolicy
    ) async throws -> APIResponse {
        var request = URLRequest(url: url, cachePolicy: cachePolicy)
        if let timeoutInterval { request.timeoutInterval = timeoutInterval }
        #if DEBUG && targetEnvironment(simulator)
        // Only the explicit synthetic UI test holds a fixture response while
        // XCTest snapshots the native destination, which can take many seconds
        // on an overloaded runner. Production requests retain their real timeout.
        if UITestFixtures.holdPrimaryRoute && url.path == "/api/guilds" {request.timeoutInterval=180}
        #endif
        request.httpMethod = method
        request.httpBody = body

        for (key, value) in headers {
            request.setValue(value, forHTTPHeaderField: key)
        }

        if body != nil, request.value(forHTTPHeaderField: "Content-Type") == nil {
            request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        }

        if requiresAuth {
            guard let token = await authTokenProvider?(), token.isEmpty == false else {
                throw APIError.missingAuthToken
            }
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        do {
            let (data, rawResponse) = try await session.data(for: request)
            guard let response = rawResponse as? HTTPURLResponse else {
                throw APIError.invalidResponse
            }

            if response.statusCode == 304 || (200...299).contains(response.statusCode) {
                return APIResponse(data: data, response: response)
            }

            throw APIError.http(
                statusCode: response.statusCode,
                message: Self.errorMessage(from: data, fallback: "Request failed with status \(response.statusCode).")
            )
        } catch let error as APIError {
            throw error
        } catch let error as URLError {
            if error.code == .notConnectedToInternet || error.code == .networkConnectionLost {
                throw APIError.offline
            }
            throw APIError.transport(error)
        } catch {
            throw APIError.transport(error)
        }
    }

    nonisolated func decode<T: Decodable>(
        _ type: T.Type,
        from response: APIResponse,
        using decoder: JSONDecoder = JSONDecoder()
    ) throws -> T {
        do {
            return try decoder.decode(T.self, from: response.data)
        } catch {
            throw APIError.decoding(error)
        }
    }

    private static func errorMessage(from data: Data, fallback: String) -> String {
        guard data.isEmpty == false else { return fallback }

        if
            let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let message = object["message"] as? String ?? object["error"] as? String,
            message.isEmpty == false
        {
            return message
        }

        if let string = String(data: data, encoding: .utf8)?
            .trimmingCharacters(in: .whitespacesAndNewlines),
           string.isEmpty == false
        {
            return string
        }

        return fallback
    }
}
