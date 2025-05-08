//import SwiftUI
//import AuthenticationServices
//import Supabase
//
//class SessionStore: ObservableObject {
//    @Published var isSignedIn = false
//    @Published var userID: String?
//    @Published var userEmail: String?
//    @Published var userUsername: String?
//    @Published var userRole: String?
//    
//    // Use the existing Supabase client
//    let client = supabase
//    
//    init() {
//        // Check if we're in the SwiftUI preview environment
//        #if DEBUG
//        if ProcessInfo.processInfo.environment["XCODE_RUNNING_FOR_PREVIEWS"] == "1" {
//            // Bypass session check in preview
//            self.isSignedIn = true
//            self.userRole = "Admin"
//            return
//        }
//        #endif
//
//        // Regular initialization for the app
//        Task {
//            await checkIfSignedIn()
//        }
//    }
//    
//    // MARK: - Apple Sign-In Method
//    func signInWithApple(result: Result<ASAuthorization, Error>) {
//        guard case .success(let authorization) = result,
//              let appleIDCredential = authorization.credential as? ASAuthorizationAppleIDCredential,
//              let identityToken = appleIDCredential.identityToken,
//              let idTokenString = String(data: identityToken, encoding: .utf8) else {
//            print("Failed to retrieve Apple identity token.")
//            return
//        }
//
//        Task {
//            do {
//                // 1. Sign in with the Apple ID token.
//                try await client.auth.signInWithIdToken(credentials: .init(provider: .apple, idToken: idTokenString))
//
//                // 2. Check if the user is signed in successfully and retrieve the session.
//                await checkIfSignedIn()
//
//                // 3. If it's the first login, handle the sign-up process.
//                if let email = appleIDCredential.email {
//                    print("First time logging in, handling sign-up logic.")
//                    guard let userID = self.userID else {
//                        print("Error: userID is nil after signInWithIdToken")
//                        return
//                    }
//                    await userSignUp(userID: userID, email: email, fullName: appleIDCredential.fullName)
//                }
//
//            } catch {
//                print("Error signing in with Apple: \(error)")
//            }
//        }
//    }
//    
//    private func userSignUp(userID: String, email: String, fullName: PersonNameComponents?) async {
//      let firstName = fullName?.givenName ?? ""
//      let lastName  = fullName?.familyName ?? ""
//      let username  = "\(firstName) \(lastName)".trimmingCharacters(in: .whitespaces)
//
//      do {
//        let profile = [
//          "id": userID,
//          "email": email,
//          "firstName": firstName,
//          "lastName": lastName,
//          "username": username
//        ]
//        let response = try await client
//          .from("profiles")
//          .upsert(profile, onConflict: "id")
//          .execute()
//        print("Upserted profile:", response)
//      } catch {
//        print("Error upserting profile:", error)
//      }
//    }
//    
//    // MARK: - Check if Signed In
//    func checkIfSignedIn() async {
//        do {
//            // Attempt to retrieve the current session from Supabase
//            let session = try await client.auth.session
//            
//            // Ensure session is valid and user ID exists
//            guard let userID = session.user.id.uuidString as String? else {
//                print("Session exists but user ID is nil, cannot retrieve profile.")
////                DispatchQueue.main.async {
////                    self.isSignedIn = false
////                }
//                await resetSession()
//                return
//            }
//            
//            // Update the userID and isSignedIn on the main thread
////            DispatchQueue.main.async {
//            await MainActor.run {
//                self.userID = userID
//                self.isSignedIn = true
//            }
//            
//            // Retrieve the user profile only after setting the userID
//            await retrieveUserProfile(userID: userID)
//            
//        } catch {
//            // Handle errors
//            print("Error checking session: \(error)")
////            DispatchQueue.main.async {
//            await MainActor.run {
//                self.isSignedIn = false
//            }
//        }
//    }
//    
//    // MARK: - Retrieve User Profile
//    func retrieveUserProfile(userID: String) async {
//        do {
//            let userData = try await fetchUserProfile(userID: userID)
//            
////            DispatchQueue.main.async {
//            await MainActor.run {
//                // Update the local user data using decoded profile
//                self.userUsername = userData.username ?? "User"
//                self.userEmail = userData.email ?? "Not Provided"
//                self.userRole = userData.role
//            }
//            
//        } catch {
//            print("Error retrieving user profile: \(error)")
//        }
//    }
//
//    // MARK: - Sign Out Method
//    func signOut() {
//        Task {
//            do {
//                try await client.auth.signOut()
//                await resetSession()
//            } catch {
//                print("Error signing out: \(error)")
//            }
//        }
//    }
//
//    // MARK: - Delete User Account
//    func deleteUserAccount() async {
//        guard userID != nil else {
//            print("User ID is nil, cannot delete account.")
//            return
//        }
//        do {
//            try await client
//              .rpc("delete_user") // Custom Supabase function to delete the user from the auth.users table
//              .execute()
//            print("User account deleted.")
//            await resetSession()
//        } catch {
//            print("Error deleting user account: \(error)")
//        }
//    }
//
////    // MARK: - Reset Session Variables
////    func resetSession() {
////        DispatchQueue.main.async {
//    func resetSession() async {
//        await MainActor.run {
//            self.isSignedIn = false
//            self.userID = nil
//            self.userEmail = nil
//            self.userUsername = nil
//            self.userRole = nil
//        }
//    }
//    
//    static let previewInstance: SessionStore = {
//        let store = SessionStore()
//        store.userRole = "Admin" // Ensure the userRole is set to Admin
//        store.isSignedIn = true // Indicate that the user is signed in
//        return store
//    }()
//}
