import Foundation

// Standalone request-contract tests against the production APIClient/ProfileService.
// URLProtocol intercepts every request; these tests never contact a real account.
final class AccountStubProtocol: URLProtocol, @unchecked Sendable {
    static let lock = NSLock()
    static var requests: [URLRequest] = []
    static var responseStatus = 200
    static var responseBody = ""
    static var onRequest: (() -> Void)?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        Self.lock.lock()
        Self.requests.append(request)
        let status = Self.responseStatus
        let body = Data(Self.responseBody.utf8)
        let onRequest = Self.onRequest
        Self.lock.unlock()
        onRequest?()
        // Delay lets concurrent initialization calls exercise coalescing.
        DispatchQueue.global().asyncAfter(deadline: .now() + 0.02) { [self] in
            let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: body)
            client?.urlProtocolDidFinishLoading(self)
        }
    }
    override func stopLoading() {}

    static func reset(status: Int = 200, body: String) {
        lock.lock()
        defer { lock.unlock() }
        requests = []
        responseStatus = status
        responseBody = body
        onRequest = nil
    }

    static func captured() -> [URLRequest] {
        lock.lock()
        defer { lock.unlock() }
        return requests
    }
}

struct ContractFailure: Error { let message: String }
func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
    if !condition() { throw ContractFailure(message: message) }
}

func body(of request: URLRequest) -> Data {
    if let data = request.httpBody { return data }
    guard let stream = request.httpBodyStream else { return Data() }
    stream.open()
    defer { stream.close() }
    var result = Data()
    var buffer = [UInt8](repeating: 0, count: 4096)
    while stream.hasBytesAvailable {
        let count = stream.read(&buffer, maxLength: buffer.count)
        if count <= 0 { break }
        result.append(contentsOf: buffer.prefix(count))
    }
    return result
}
