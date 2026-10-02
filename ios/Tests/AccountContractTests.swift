import Foundation

@main
struct AccountContractTests {
    static let profile = """
    {"id":"11111111-1111-4111-8111-111111111111","username":"Renfo User","email":"user@example.com","role":"user","avatar_url":"/api/avatars/11111111-1111-4111-8111-111111111111?v=etag"}
    """

    static func main() async throws {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [AccountStubProtocol.self]
        let client = APIClient(session: URLSession(configuration: configuration))
        let service = ProfileService(client: client, baseURL: URL(string: "https://example.test")!)

        AccountStubProtocol.reset(body: profile)
        async let first = service.initialize(accessToken: "account-a")
        async let second = service.initialize(accessToken: "account-a")
        let (one, two) = try await (first, second)
        try expect(one.id == two.id, "Initialization returned different profiles")
        try expect(AccountStubProtocol.captured().count == 1, "Concurrent initialization was not coalesced")
        let initialization = AccountStubProtocol.captured()[0]
        try expect(initialization.httpMethod == "POST" && initialization.url?.path == "/api/profile", "Wrong initialization route")
        try expect(initialization.value(forHTTPHeaderField: "Authorization") == "Bearer account-a", "Missing scoped bearer token")
        print("PASS: concurrent profile initialization")

        AccountStubProtocol.reset(body: profile)
        let loaded = try await service.read(accessToken: "account-b")
        try expect(AccountStubProtocol.captured()[0].httpMethod == "GET", "Wrong read method")
        try expect(AccountStubProtocol.captured()[0].value(forHTTPHeaderField: "Authorization") == "Bearer account-b", "Read reused another account's token")
        try expect(loaded.resolvedAvatarURL?.host == RenfoAPIConfig.apiBaseURL.host, "Relative avatar used the wrong origin")
        try expect(loaded.resolvedAvatarURL?.query == "v=etag", "Avatar version was lost")
        print("PASS: profile read and versioned relative avatar")

        AccountStubProtocol.reset(body: profile)
        _ = try await service.updateUsername("  New Username  ", accessToken: "account-b")
        let update = AccountStubProtocol.captured()[0]
        let updates = try JSONSerialization.jsonObject(with: body(of: update)) as! [String: String]
        try expect(update.httpMethod == "PATCH", "Wrong username update method")
        try expect(updates == ["username": "New Username"], "Profile update contains fields besides username")
        print("PASS: username-only update")

        AccountStubProtocol.reset(body: profile)
        let image = Data([137, 80, 78, 71, 13, 10, 26, 10])
        _ = try await service.updateAvatar(image, accessToken: "account-a")
        let upload = AccountStubProtocol.captured()[0]
        let contentType = upload.value(forHTTPHeaderField: "Content-Type") ?? ""
        let multipart = body(of: upload)
        let text = String(decoding: multipart, as: UTF8.self)
        try expect(upload.httpMethod == "POST" && upload.url?.path == "/api/profile/avatar", "Wrong avatar upload route")
        try expect(contentType.hasPrefix("multipart/form-data; boundary="), "Upload was sent as JSON")
        let boundary = String(contentType.dropFirst("multipart/form-data; boundary=".count))
        try expect(text.contains("name=\"avatar\"; filename=\"avatar.png\"") && text.contains("Content-Type: image/png"), "Wrong avatar form field")
        try expect(multipart.range(of: image) != nil && text.hasSuffix("\r\n--\(boundary)--\r\n"), "Malformed multipart body")
        print("PASS: multipart avatar upload")

        AccountStubProtocol.reset(body: profile)
        _ = try await service.updateAvatar(nil, accessToken: "account-a")
        let removal = AccountStubProtocol.captured()[0]
        try expect(removal.httpMethod == "DELETE" && body(of: removal).isEmpty, "Avatar removal had an unexpected body")
        print("PASS: avatar removal")

        AccountStubProtocol.reset(body: profile)
        do {
            _ = try await service.updateAvatar(Data(repeating: 0, count: 5 * 1024 * 1024 + 1), accessToken: "account-a")
            throw ContractFailure(message: "Oversized avatar was accepted")
        } catch APIError.http(let status, _) { try expect(status == 400, "Wrong oversize error") }
        try expect(AccountStubProtocol.captured().isEmpty, "Oversized avatar was uploaded")
        print("PASS: oversized avatar rejection")

        AccountStubProtocol.reset(status: 409, body: "{\"message\":\"That username is already taken.\"}")
        do {
            _ = try await service.updateUsername("taken", accessToken: "account-a")
            throw ContractFailure(message: "Username conflict was ignored")
        } catch APIError.http(let status, let message) {
            try expect(status == 409 && message == "That username is already taken.", "Conflict message was lost")
        }
        print("PASS: username conflict")

        AccountStubProtocol.reset(body: "<html>Unavailable</html>")
        do {
            _ = try await service.read(accessToken: "account-a")
            throw ContractFailure(message: "Invalid response was treated as a profile")
        } catch APIError.decoding { }
        print("PASS: malformed successful response rejection")
        print("8 account contract checks passed")
    }
}
