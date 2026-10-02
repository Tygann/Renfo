import Foundation
import SwiftUI

final class AuthService {
    static let shared = AuthService()
    func currentSession() async -> FixtureSession? { nil }
}
struct FixtureSession {
    struct User { let id: UUID }
    let user: User
    let expiresAt: Double
    let accessToken: String
}

final class SubmissionStubProtocol: URLProtocol, @unchecked Sendable {
    static let lock = NSLock()
    static var requests: [URLRequest] = []
    static var headers: [String: String] = [:]
    static var responder: (URLRequest) -> (Int, String, Double) = { _ in (200, "[]", 0) }
    static func reset(_ response: @escaping (URLRequest) -> (Int, String, Double)) {
        lock.lock(); defer { lock.unlock() }
        requests = []; headers = [:]; responder = response
    }
    static func setHeaders(_ value: [String: String]) { lock.lock(); defer { lock.unlock() }; headers = value }
    static func captured() -> [URLRequest] {
        lock.lock(); defer { lock.unlock() }; return requests
    }
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        Self.lock.lock()
        Self.requests.append(request)
        let respond = Self.responder
        let headers = Self.headers
        Self.lock.unlock()
        let (status, body, delay) = respond(request)
        DispatchQueue.global().asyncAfter(deadline: .now() + delay) { [self] in
            client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: headers)!, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data(body.utf8))
            client?.urlProtocolDidFinishLoading(self)
        }
    }
    override func stopLoading() {}
}

actor SubmissionFixtureIdentity {
    private var userID = "account-a"
    func switchAccount() { userID = "account-b" }
    func token(_ expected: String) throws -> String {
        guard expected == userID else { throw APIError.missingAuthToken }
        return "fixture-token"
    }
}
