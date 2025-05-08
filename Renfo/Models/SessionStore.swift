import SwiftUI
import AuthenticationServices
import Supabase

/// A single source of truth for Supabase authentication and user profile.
class SessionStore: ObservableObject {
    // MARK: - Published state
    @Published var isSignedIn: Bool = false
    @Published var userID: String?
    @Published var userEmail: String?
    @Published var userName: String?
    @Published var userRole: String?
    @Published var isLoading: Bool = false
    
    // MARK: - Dependencies
    private let client = supabase
    
    // MARK: - Initialization
    init() {
        Task {
            await observeAuthState()
        }
    }
    
    /// Load the current session and profile on launch.
    @MainActor
    private func observeAuthState() async {
        isLoading = true
        do {
            let session = try await client.auth.session
            let uid = session.user.id.uuidString
            self.userID = uid
            self.isSignedIn = true
            await fetchUserProfile(uid)
            isLoading = false
        } catch {
            print("Auth state load error:", error)
            self.isSignedIn = false
            isLoading = false
        }
    }
    
    // MARK: - Native Apple Sign In
    func signInWithApple(result: Result<ASAuthorization, Error>) {
        guard
            case .success(let auth) = result,
            let cred = auth.credential as? ASAuthorizationAppleIDCredential,
            let tokenData = cred.identityToken,
            let idToken = String(data: tokenData, encoding: .utf8)
        else {
            print("Apple credential error")
            return
        }
        Task { @MainActor in
            isLoading = true
            do {
                let session = try await client.auth.signInWithIdToken(
                    credentials: .init(provider: .apple, idToken: idToken)
                )
                let uid = session.user.id.uuidString
                self.userID     = uid
                self.isSignedIn = true
                await fetchUserProfile(uid)
            } catch {
                print("Apple signIn error:", error)
            }
            isLoading = false
        }
    }
    
    // MARK: - Profile Upsert & Fetch
    @MainActor
    private func fetchUserProfile(_ id: String) async {
        do {
            let profile: UserData = try await client
                .from("profiles")
                .select()
                .eq("id", value: id)
                .single()
                .execute()
                .value
            self.userEmail = profile.email
            self.userName  = profile.username
            self.userRole  = profile.role
        } catch {
            print("Profile fetch error:", error)
        }
    }
    
    @MainActor
    private func clearSession() {
        isSignedIn = false
        userID      = nil
        userEmail   = nil
        userName    = nil
        userRole    = nil
    }

    // MARK: - Sign Out
    func signOut() {
        Task { @MainActor in
            isLoading = true
            do {
                try await client.auth.signOut()
                clearSession()
            } catch {
                print("Sign out error:", error)
            }
            isLoading = false
        }
    }
    
    /// Deletes the user on the server side via the `delete_user` Postgres function, then signs out locally.
    func deleteUserAccount() async {
        Task { @MainActor in
            isLoading = true
            do {
                _ = try await client.rpc("delete_user").execute()
                print("User account deleted server-side.")
                try await client.auth.signOut()
                clearSession()
            } catch {
                print("Account deletion error:", error)
            }
            isLoading = false
        }
    }
}
