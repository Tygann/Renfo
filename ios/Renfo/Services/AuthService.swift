import AuthenticationServices
import Foundation
import Supabase

final class AuthService {
    static let shared = AuthService()

    let client: SupabaseClient
    private var authStateTask: Task<Void, Never>?

    init(client: SupabaseClient? = nil) {
        self.client = client ?? SupabaseClient(
            supabaseURL: RenfoAPIConfig.supabaseURL,
            supabaseKey: RenfoAPIConfig.supabasePublishableKey
        )

        Task {
            await APIClient.shared.setAuthTokenProvider { [weak self] in
                await self?.currentAccessToken()
            }
        }
    }

    func currentSession() async -> Session? {
        if let currentSession = client.auth.currentSession {
            return currentSession
        }
        return try? await client.auth.session
    }

    func currentAccessToken() async -> String? {
        await currentSession()?.accessToken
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

    func ensureProfile(
        for session: Session,
        appleCredential: ASAuthorizationAppleIDCredential? = nil
    ) async throws {
        let user = session.user
        let email = normalizedEmail(user.email ?? appleCredential?.email ?? "")
        let username = derivedUsername(from: user, appleCredential: appleCredential)

        struct ProfilePayload: Encodable {
            let id: String
            let email: String?
            let username: String?
        }

        let payload = ProfilePayload(
            id: user.id.uuidString,
            email: email.isEmpty ? nil : email,
            username: username.isEmpty ? nil : username
        )

        _ = try await client
            .from("profiles")
            // Sign-in defaults only create a missing profile. Existing account
            // settings must survive subsequent Apple sign-ins.
            .upsert(payload, onConflict: "id", ignoreDuplicates: true)
            .execute()
    }

    func fetchCurrentProfile() async throws -> UserData? {
        guard let userID = await currentSession()?.user.id.uuidString else { return nil }

        return try await client
            .from("profiles")
            .select("id,username,email,firstName,lastName,role")
            .eq("id", value: userID)
            .single()
            .execute()
            .value
    }

    func updateCurrentUsername(_ username: String) async throws -> UserData {
        guard let userID = await currentSession()?.user.id.uuidString else {
            throw APIError.missingAuthToken
        }

        return try await client
            .from("profiles")
            .update(["username": username])
            .eq("id", value: userID)
            .select("id,username,email,firstName,lastName,role")
            .single()
            .execute()
            .value
    }

    func deleteCurrentUserAccount() async throws {
        _ = try await client.rpc("delete_user").execute()
        try await client.auth.signOut()
    }

    private func normalizedEmail(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private func derivedUsername(
        from user: User,
        appleCredential: ASAuthorizationAppleIDCredential?
    ) -> String {
        let metadata = user.userMetadata
        let explicit = [
            metadata["username"]?.stringValue,
            metadata["display_name"]?.stringValue,
            metadata["name"]?.stringValue,
        ]
        .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
        .first(where: { $0.isEmpty == false })

        if let explicit {
            return explicit
        }

        if let fullName = appleCredential?.fullName {
            let joined = [fullName.givenName, fullName.familyName]
                .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { $0.isEmpty == false }
                .joined(separator: " ")
            if joined.isEmpty == false {
                return joined
            }
        }

        let email = normalizedEmail(user.email ?? "")
        if let prefix = email.split(separator: "@").first, prefix.isEmpty == false {
            return String(prefix)
        }

        return ""
    }
}
