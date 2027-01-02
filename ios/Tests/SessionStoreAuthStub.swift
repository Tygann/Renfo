import Foundation

// Minimal auth fixtures for compiling the unchanged SessionStore logic on macOS.
// Profile/network behavior uses the real production services and URLProtocol.
struct Session {
    struct User {
        let id: UUID
        let email: String?
        var newEmail: String? { nil }
    }
    let user: User
    let accessToken: String
    var isExpired = false
}

final class AuthService: @unchecked Sendable {
    static let shared = AuthService()
    var session: Session?
    var handler: (@MainActor (Session?) async -> Void)?
    func observeAuthState(_ handler: @escaping @MainActor (Session?) async -> Void) { self.handler = handler }
    func currentSession() async -> Session? { session }
    func currentAccessToken() async -> String? { session?.isExpired == false ? session?.accessToken : nil }
    func refreshSession() async throws -> Session { session! }
    func signIn(email: String, password: String) async throws -> Session {
        session = Session(user: .init(id: UUID(uuidString: "11111111-1111-4111-8111-111111111111")!, email: email), accessToken: "test-token")
        return session!
    }
    func signInWithApple(idToken: String) async throws -> Session { try await signIn(email: "test@example.com", password: "") }
    func signOut() async throws {
        await MainActor.run { SocialNotificationRegistration.shared.recordAuthOperation("auth-sign-out", owner: self.session?.user.id.uuidString) }
        session = nil; await handler?(nil)
    }
    func deleteCurrentUserAccount() async throws {
        await MainActor.run { SocialNotificationRegistration.shared.recordAuthOperation("auth-delete", owner: self.session?.user.id.uuidString) }
        try await signOut()
    }
    func updateCurrentPassword(_ password: String, expectedUserID: String) async throws {}
    func updateCurrentEmail(_ email: String, expectedUserID: String) async throws {}
    @MainActor func emitCurrentSession() async { await handler?(session) }
}

@MainActor
enum GuildEventReminder {
    static var cancelledOwners:[String]=[]
    static var keptOwners:[String]=[]
    static func cancelOwner(_ owner:String) async {cancelledOwners.append(owner)}
    static func cancelOtherOwners(_ owner:String) async {keptOwners.append(owner)}
}

// Host harness boundary only: the real registration implementation uses iOS
// UIApplication, APNs and Keychain. Record the exact lifecycle contract here;
// the app target compiles the real implementation and UI tests verify its gate.
@MainActor
final class SocialNotificationRegistration {
    static let shared = SocialNotificationRegistration()
    private(set) var calls: [String] = []
    private(set) var owner: String?
    func resetTrace() { calls = [] }
    func accountChanged(to next: String?) {
        owner = next
        calls.append("account:" + (next ?? "nil"))
    }
    func disableBeforeSignOut(owner expected: String?) async {
        calls.append("disable:" + (expected ?? "nil"))
        await Task.yield()
        calls.append("disabled:" + (expected ?? "nil"))
    }
    func recordAuthOperation(_ operation: String, owner: String?) {
        calls.append(operation + ":" + (owner ?? "nil"))
    }
}
