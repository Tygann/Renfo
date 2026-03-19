import AuthenticationServices
import SwiftUI
import Supabase

@MainActor
final class SessionStore: ObservableObject {
    @Published var isSignedIn = false
    @Published var userID: String?
    @Published var userEmail: String?
    @Published var userName: String?
    @Published var userRole: String?
    @Published var isLoading = false

    private let authService: AuthService

    init(authService: AuthService = .shared) {
        self.authService = authService

        authService.observeAuthState { [weak self] session in
            guard let self else { return }
            await self.applySession(session)
        }

        Task {
            await refreshSession()
        }
    }

    func refreshSession() async {
        isLoading = true
        let session = await authService.currentSession()
        await applySession(session)
    }

    func signInWithApple(result: Result<ASAuthorization, Error>) {
        guard
            case .success(let authorization) = result,
            let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
            let tokenData = credential.identityToken,
            let idToken = String(data: tokenData, encoding: .utf8)
        else {
            return
        }

        Task {
            isLoading = true
            do {
                let session = try await authService.signInWithApple(idToken: idToken)
                try await authService.ensureProfile(for: session, appleCredential: credential)
                await applySession(session)
            } catch {
                clearSession()
                isLoading = false
                print("signInWithApple error: \(error)")
            }
        }
    }

    func signOut() {
        Task {
            isLoading = true
            do {
                try await authService.signOut()
            } catch {
                print("signOut error: \(error)")
                clearSession()
                isLoading = false
            }
        }
    }

    func updateUserName(_ username: String) async throws {
        isLoading = true
        defer { isLoading = false }

        let profile = try await authService.updateCurrentUsername(username)
        applyProfile(profile)
        isSignedIn = true
    }

    func deleteUserAccount() async {
        isLoading = true
        do {
            try await authService.deleteCurrentUserAccount()
            clearSession()
        } catch {
            print("deleteUserAccount error: \(error)")
        }
        isLoading = false
    }

    func currentAccessToken() async -> String? {
        await authService.currentAccessToken()
    }

    private func applySession(_ session: Session?) async {
        guard let session else {
            clearSession()
            isLoading = false
            return
        }

        userID = session.user.id.uuidString
        userEmail = session.user.email
        isSignedIn = true

        do {
            try await authService.ensureProfile(for: session)
            if let profile = try await authService.fetchCurrentProfile() {
                applyProfile(profile)
            }
        } catch {
            print("applySession profile sync error: \(error)")
        }

        isLoading = false
    }

    private func applyProfile(_ profile: UserData) {
        userID = profile.id
        userEmail = profile.email ?? userEmail
        userName = profile.username
        userRole = profile.role
    }

    private func clearSession() {
        isSignedIn = false
        userID = nil
        userEmail = nil
        userName = nil
        userRole = nil
    }
}
