import AuthenticationServices
import Foundation
import Supabase

final class AuthService {
    static let shared: AuthService = {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { return AuthService(client: UITestFixtures.authClient()) }
        #endif
        return AuthService()
    }()

    let client: SupabaseClient
    private var authStateTask: Task<Void, Never>?

    init(client: SupabaseClient? = nil) {
        self.client = client ?? SupabaseClient(
            supabaseURL: RenfoAPIConfig.supabaseURL,
            supabaseKey: RenfoAPIConfig.supabasePublishableKey,
            options: .init(auth: .init(emitLocalSessionAsInitialSession: true))
        )

        Task { [weak self] in
            await APIClient.shared.setAuthTokenProvider { [weak self] in
                await self?.currentAccessToken()
            }
        }
    }

    func currentSession() async -> Session? {
        // Keep the account visible offline, but never use an expired token for
        // API requests through currentAccessToken().
        (try? await client.auth.session) ?? client.auth.currentSession
    }

    func currentAccessToken() async -> String? {
        guard let session = try? await client.auth.session, !session.isExpired else { return nil }
        return session.accessToken
    }

    func refreshSession() async throws -> Session {
        try await client.auth.refreshSession()
    }

    func observeAuthState(_ handler: @escaping @MainActor (Session?) async -> Void) {
        authStateTask?.cancel()
        authStateTask = Task {
            for await (_, session) in client.auth.authStateChanges {
                await handler(session)
            }
        }
    }

    func signInWithApple(idToken: String) async throws -> Session {
        try await client.auth.signInWithIdToken(
            credentials: .init(provider: .apple, idToken: idToken)
        )
    }

    func signOut() async throws {
        try await client.auth.signOut()
    }

    func signIn(email: String, password: String) async throws -> Session {
        try await client.auth.signIn(email: normalizedEmail(email), password: password)
    }

    func updateCurrentPassword(_ password: String, expectedUserID: String) async throws {
        try await requireUser(expectedUserID)
        _ = try await client.auth.update(user: UserAttributes(password: password))
    }

    func updateCurrentEmail(_ email: String, expectedUserID: String) async throws {
        try await requireUser(expectedUserID)
        _ = try await client.auth.update(user: UserAttributes(email: normalizedEmail(email)))
    }

    private func requireUser(_ expectedUserID: String) async throws {
        guard let session = await currentSession(), session.user.id.uuidString == expectedUserID else {
            throw APIError.missingAuthToken
        }
    }

    func deleteCurrentUserAccount() async throws {
        _ = try await client.rpc("delete_user").execute()
        try await client.auth.signOut()
    }

    private func normalizedEmail(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

}
