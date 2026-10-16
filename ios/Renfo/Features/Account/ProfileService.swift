import Foundation

actor ProfileService {
    static let shared = ProfileService()
    private let client: APIClient
    private let baseURL: URL
    private var initializations: [String: Task<UserData, Error>] = [:]

    init(client: APIClient = .shared, baseURL: URL = RenfoAPIConfig.apiBaseURL) {
        self.client = client
        self.baseURL = baseURL
    }

    func initialize(accessToken: String) async throws -> UserData {
        if let pending = initializations[accessToken] { return try await pending.value }
        let pending = Task { try await self.profileRequest(method: "POST", accessToken: accessToken) }
        initializations[accessToken] = pending
        defer { initializations[accessToken] = nil }
        return try await pending.value
    }

    func read(accessToken: String) async throws -> UserData {
        try await profileRequest(method: "GET", accessToken: accessToken)
    }

    func updateUsername(_ username: String, accessToken: String) async throws -> UserData {
        let body = try JSONEncoder().encode(["username": username.trimmingCharacters(in: .whitespacesAndNewlines)])
        return try await profileRequest(method: "PATCH", accessToken: accessToken, body: body)
    }

    func updateAvatar(_ png: Data?, accessToken: String) async throws -> UserData {
        var headers = ["Authorization": "Bearer \(accessToken)", "Cache-Control": "no-cache"]
        var body: Data?
        if let png {
            guard !png.isEmpty, png.count <= 5 * 1024 * 1024 else {
                throw APIError.http(statusCode: 400, message: "Choose an image up to 5 MB.")
            }
            let boundary = "RenfoAvatar-\(UUID().uuidString)"
            headers["Content-Type"] = "multipart/form-data; boundary=\(boundary)"
            var multipart = Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"avatar\"; filename=\"avatar.png\"\r\nContent-Type: image/png\r\n\r\n".utf8)
            multipart.append(png)
            multipart.append(Data("\r\n--\(boundary)--\r\n".utf8))
            body = multipart
        }
        let response = try await client.request(
            url: baseURL.appending(path: "api/profile/avatar"),
            method: png == nil ? "DELETE" : "POST", headers: headers, body: body
        )
        return try client.decode(UserData.self, from: response)
    }

    private func profileRequest(method: String, accessToken: String, body: Data? = nil) async throws -> UserData {
        let response = try await client.request(
            url: baseURL.appending(path: "api/profile"), method: method,
            headers: ["Authorization": "Bearer \(accessToken)", "Cache-Control": "no-cache"], body: body
        )
        return try client.decode(UserData.self, from: response)
    }
}
