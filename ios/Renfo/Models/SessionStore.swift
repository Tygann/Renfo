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
//        // Check if we're in the SwiftUI preview environment
//        #if DEBUG
//        if ProcessInfo.processInfo.environment["XCODE_RUNNING_FOR_PREVIEWS"] == "1" {
//            // Bypass session check in preview
//            self.isSignedIn = true
//            self.userRole = "Admin"
//            return
//        }
//        #endif

        // Regular initialization for the app
        Task {
            await observeAuthState()
        }
    }
    
    /// Load the current session and profile on launch.
    @MainActor
    private func observeAuthState() async {
        print("🔍 observeAuthState: starting")
        isLoading = true
        do {
            let session = try await client.auth.session
            let uid = session.user.id.uuidString
            print("🔍 observeAuthState: got session for user \(uid)")
            self.userID = uid
            self.isSignedIn = true
            do {
                try await fetchUserProfile(uid)
            } catch {
                print("❕ observeAuthState: no profile found, skipping: \(error)")
            }
            isLoading = false
        } catch {
            print("❌ observeAuthState error:", error)
            self.isSignedIn = false
            isLoading = false
        }
    }
    
    // MARK: - Native Apple Sign In
    func signInWithApple(result: Result<ASAuthorization, Error>) {
        print("🔑 signInWithApple: received result \(result)")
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
            print("🔑 signInWithApple: beginning token exchange")
            isLoading = true
            do {
                // Exchange Apple token for Supabase session
                let session = try await client.auth.signInWithIdToken(
                    credentials: .init(provider: .apple, idToken: idToken)
                )
                let uid = session.user.id.uuidString
                print("🔑 signInWithApple: token exchange succeeded, user \(uid)")
                self.userID     = uid
                self.isSignedIn = true

                // Ensure profile row exists (app‐managed upsert)
                let email = session.user.email ?? ""
                if let appleEmail = cred.email, let appleFullName = cred.fullName {
                    // First login: upsert full profile
                    print("📤 signInWithApple: first login upserting full profile for \(uid)")
                    try await upsertUserProfile(id: uid, email: appleEmail, fullName: appleFullName)
                } else {
                    // Subsequent login: minimal upsert to update only email
                    struct MinimalProfile: Encodable {
                        let id: String
                        let email: String
                    }
                    let minimalPayload = MinimalProfile(id: uid, email: email)
                    _ = try await client
                        .from("profiles")
                        .upsert(minimalPayload, onConflict: "id")
                        .execute()
                    print("📤 signInWithApple: minimal upsert complete")
                }

                // Fetch latest profile
                do {
                    try await fetchUserProfile(uid)
                } catch {
                    print("❕ signInWithApple: fetchUserProfile error:", error)
                }
            } catch {
                print("❌ signInWithApple error:", error)
            }
            isLoading = false
        }
    }

    // MARK: - Profile Upsert
    @MainActor
    private func upsertUserProfile(id: String, email: String, fullName: PersonNameComponents?) async throws {
        // Construct payload
        let first = fullName?.givenName ?? ""
        let last  = fullName?.familyName ?? ""
        let username = "\(first) \(last)".trimmingCharacters(in: .whitespaces)

        struct Payload: Encodable {
            let id: String
            let email: String
            let firstName: String
            let lastName: String
            let username: String
        }
        let payload = Payload(id: id, email: email, firstName: first, lastName: last, username: username)

        print("📤 upsertUserProfile: sending payload \(payload)")
        _ = try await client
            .from("profiles")
            .upsert(payload, onConflict: "id")
            .execute()
        print("📤 upsertUserProfile: complete")
    }
    
    // MARK: - Profile Upsert & Fetch
    @MainActor
    private func fetchUserProfile(_ id: String) async throws {
        print("📥 fetchUserProfile: fetching id \(id)")
        let profile: UserData = try await client
            .from("profiles")
            .select()
            .eq("id", value: id)
            .single()
            .execute()
            .value
        print("📥 fetchUserProfile: got profile \(profile)")
        self.userEmail = profile.email
        self.userName  = profile.username
        self.userRole  = profile.role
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
            print("🚪 signOut: starting")
            isLoading = true
            do {
                try await client.auth.signOut()
                print("🚪 signOut: successfully signed out")
                clearSession()
            } catch {
                print("❌ signOut error:", error)
            }
            isLoading = false
        }
    }
    
    /// Deletes the user on the server side via the `delete_user` Postgres function, then signs out locally.
    func deleteUserAccount() async {
        Task { @MainActor in
            print("🗑 deleteUserAccount: starting deletion")
            isLoading = true
            do {
                _ = try await client.rpc("delete_user").execute()
                print("🗑 deleteUserAccount: RPC succeeded")
                print("User account deleted server-side.")
                try await client.auth.signOut()
                clearSession()
            } catch {
                print("❌ deleteUserAccount error:", error)
            }
            isLoading = false
        }
    }
}
