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
//    // MARK: - User Sign-Up Method
////    private func userSignUp(userID: String?, email: String, fullName: PersonNameComponents?) async {
////        guard let userID = userID else { return }
////
////        // Extract first name and last name from fullName.
////        let firstName = fullName?.givenName ?? ""
////        let lastName = fullName?.familyName ?? ""
////        let username = "\(firstName) \(lastName)"
////
////        do {
////            // Update metadata in the `auth.users` table.
////            let updates = UserAttributes(email: email)
////            try await client.auth.update(user: updates)
////
////            // Save fields to profiles table.
////            try await updateUserProfile(userID: userID, field: "email", value: email)
////            if !firstName.isEmpty {
////                try await updateUserProfile(userID: userID, field: "firstName", value: firstName)
////            }
////            if !lastName.isEmpty {
////                try await updateUserProfile(userID: userID, field: "lastName", value: lastName)
////            }
////            if !username.isEmpty {
////                try await updateUserProfile(userID: userID, field: "username", value: username)
////            }
////
////        } catch {
////            print("Error handling first-time sign-up: \(error)")
////        }
////    }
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
//
////import SwiftUI
////import AuthenticationServices
////import Supabase
////
////class SessionStore: ObservableObject {
////    @Published var isSignedIn = false
////    @Published var userID: String?
////    @Published var userEmail: String?
////    @Published var userName: String?
////    
////    // Use the existing Supabase client
////    let client = supabase
////    
////    // MARK: - Apple Sign In Method
////    func signInWithApple(result: Result<ASAuthorization, Error>) {
////        switch result {
////        case .success(let authorization):
////            if let appleIDCredential = authorization.credential as? ASAuthorizationAppleIDCredential {
////                // Apple's unique user ID (not a UUID)
////                let appleUserID = appleIDCredential.user
////                guard let identityToken = appleIDCredential.identityToken,
////                      let idTokenString = String(data: identityToken, encoding: .utf8) else {
////                    print("Unable to retrieve identity token")
////                    return
////                }
////                
////                print("appleUserID: \(appleUserID)")
////                
////                // Extract the full name and email if they are available (only available on first login)
////                let fullName = appleIDCredential.fullName
////                let email = appleIDCredential.email
////                
////                // Prepare full name as a string (if available)
////                let username: String? = {
////                    if let givenName = fullName?.givenName, let familyName = fullName?.familyName {
////                        print("Full Name: \(givenName) \(familyName)")
////                        return "\(givenName) \(familyName)"
////                    }
////                    return nil
////                }()
////                
////                Task {
////                    do {
////                        // Use Supabase to sign in with the Apple ID token
////                        try await client.auth.signInWithIdToken(credentials: .init(
////                            provider: .apple,
////                            idToken: idTokenString
////                        ))
////                        
////                        // Retrieve the current Supabase session to get the user UUID
////                        let session = try await client.auth.session
////                        
////                        // Use the Supabase user ID (UUID) for profile updates
////                        let userID = session.user.id.uuidString
////                        print("userID: \(userID)")
////                        
////                        // If first login (only happens when email is available), update user metadata
////                        if let email = email {
////                            // Store the email in the user metadata if available
////                            let updates = UserAttributes(email: email)
////                            
////                            // Update the user's metadata in Supabase
////                            try await client.auth.update(user: updates)
////                        }
////                        
////                        // Update user profile fields one at a time in Supabase
////                         if let email = email {
////                             print("Email: \(email)")
////                             try await updateUserProfile(userID: userID, field: "email", value: email)
////                         }
////                         if let username = username {
////                             try await updateUserProfile(userID: userID, field: "username", value: username)
////                         }
////                        
////                        // Retrieve updated user profile from Supabase
////                        await self.retrieveUserProfile()
////                        
////                        // Update session state on the main thread
////                        DispatchQueue.main.async {
////                            self.userID = userID
////                            self.userEmail = email ?? ""
////                            self.userName = username ?? ""
////                            self.isSignedIn = true
////                        }
////                    } catch {
////                        print("Error signing in with Apple: \(error)")
////                    }
////                }
////                
////            }
////        case .failure(let error):
////            print("Sign in failed: \(error.localizedDescription)")
////        }
////    }
////    
////    // MARK: - Sign Out Method
////    func signOut() {
////        Task {
////            do {
////                try await client.auth.signOut()
////                DispatchQueue.main.async {
////                    self.isSignedIn = false
////                    self.userID = nil
////                    self.userEmail = nil
////                }
////            } catch {
////                print("Error signing out: \(error)")
////            }
////        }
////    }
////    
////    // MARK: - Delete User Account
////    func deleteUserAccount() async {
////        guard userID != nil else {
////            print("User ID is nil, cannot delete account.")
////            return
////        }
////
////        do {
////            // Delete the user from the auth.users table
////            try await client
////              .rpc("delete_user") // this is a function i defined in the SQL editor
////              .execute()
////            
////            print("User account deleted from auth.users table.")
////            
////            // Sign out locally
////            signOut()
////        } catch {
////            print("Error deleting user account: \(error)")
////        }
////    }
////    
////    // MARK: - Check if Signed In
////    func checkIfSignedIn() async {
////        do {
////            let session = try await client.auth.session
////            DispatchQueue.main.async {
////                self.userID = session.user.id.uuidString
////                self.isSignedIn = true
////            }
////            
////            // Retrieve user profile (email)
////            await retrieveUserProfile()
////            
////        } catch {
////            print("Error checking session: \(error)")
////            DispatchQueue.main.async {
////                self.isSignedIn = false
////            }
////        }
////    }
////    
////    // MARK: - Retrieve User Profile (fetch email)
////    private func retrieveUserProfile() async {
////        do {
////            let session = try await client.auth.session
////            
////            // Access the email from the session's user object
////            DispatchQueue.main.async {
////                self.userEmail = session.user.email
////            }
////        } catch {
////            print("Error retrieving user profile: \(error)")
////        }
////    }
////}
//
////    // MARK: - Delete User Account
////    func deleteUserAccount() async {
////        guard let userID = userID else {
////            print("User ID is nil, cannot delete account.")
////            return
////        }
////
////        do {
////            // Delete the user from the profiles table
////            try await client
////                .from("profiles")
////                .delete()
////                .eq("id", value: userID)
////                .execute()
////
////            print("User account deleted from profiles table.")
////
////            // Sign out locally
////            signOut()
////        } catch {
////            print("Error deleting user account: \(error)")
////        }
////    }
//
////import SwiftUI
////import AuthenticationServices
////import Supabase
////
////class SessionStore: ObservableObject {
////    @Published var isSignedIn = false
////    @Published var userID: String?
////    @Published var userEmail: String?
////    
////    // Use the existing Supabase client
////    let client = supabase
////    
////    // MARK: - Apple Sign In Method
////    func signInWithApple(result: Result<ASAuthorization, Error>) {
////        switch result {
////        case .success(let authorization):
////            if let appleIDCredential = authorization.credential as? ASAuthorizationAppleIDCredential {
////                let userID = appleIDCredential.user
////                guard let identityToken = appleIDCredential.identityToken,
////                      let idTokenString = String(data: identityToken, encoding: .utf8) else {
////                    print("Unable to retrieve identity token")
////                    return
////                }
////                
////                // Fetch email (if available on first login)
////                let email = appleIDCredential.email
////                
////                Task {
////                    do {
////                        // Use Supabase to sign in with the Apple ID token
////                        try await client.auth.signInWithIdToken(credentials: .init(
////                            provider: .apple,
////                            idToken: idTokenString
////                        ))
////                        
////                        // If email is available (first login), just update state
////                        if let email = email {
////                            DispatchQueue.main.async {
////                                self.userEmail = email
////                            }
////                        }
////                        
////                        // Retrieve updated user profile from Supabase
////                        await self.retrieveUserProfile()
////                        
////                        // Update session state on the main thread
////                        DispatchQueue.main.async {
////                            self.userID = userID
////                            self.isSignedIn = true
////                        }
////                    } catch {
////                        print("Error signing in with Apple: \(error)")
////                    }
////                }
////            }
////        case .failure(let error):
////            print("Sign in failed: \(error.localizedDescription)")
////        }
////    }
////    
////    // MARK: - Sign Out Method
////    func signOut() {
////        Task {
////            do {
////                try await client.auth.signOut()
////                DispatchQueue.main.async {
////                    self.isSignedIn = false
////                    self.userID = nil
////                    self.userEmail = nil
////                }
////            } catch {
////                print("Error signing out: \(error)")
////            }
////        }
////    }
////    
////    // MARK: - Check if Signed In
////    func checkIfSignedIn() async {
////        do {
////            let session = try await client.auth.session
////            DispatchQueue.main.async {
////                self.userID = session.user.id.uuidString
////                self.isSignedIn = true
////            }
////            
////            // Retrieve user profile (email)
////            await retrieveUserProfile()
////        } catch {
////            print("Error checking session: \(error)")
////            DispatchQueue.main.async {
////                self.isSignedIn = false
////            }
////        }
////    }
////    
////    // MARK: - Retrieve User Profile (fetch email)
////    private func retrieveUserProfile() async {
////        do {
////            let session = try await client.auth.session
////            
////            // Access the email from the session's user object
////            DispatchQueue.main.async {
////                self.userEmail = session.user.email
////            }
////        } catch {
////            print("Error retrieving user profile: \(error)")
////        }
////    }
////}
//
////
////  AuthManager.swift
////  SupabaseAuth
////
////  Created by Rangga Biner on 16/06/24.
////
//
////import Foundation
////import Supabase
////
////struct AppUser {
////    let uid: String
////    let email: String?
////}
////
////class SessionStore: ObservableObject {
////    static let shared = SessionStore()
////    
////    // Use the existing Supabase client
////    let client = supabase
////    
////    private init() {}
////    
////    //MARK: - REGISTER
////    func registerNewUserWithEmail(email: String, password: String) async throws -> AppUser {
////        let registrationAuthResponse = try await client.auth.signUp(email: email, password: password)
////        guard let session = registrationAuthResponse.session else {
////            print("registration error")
////            throw NSError()
////        }
////        return AppUser(uid: session.user.id.uuidString, email: session.user.email)
////    }
////    //MARK: - Sign In
////    func signInWithEmail(email: String, password: String) async throws -> AppUser {
////        let session = try await client.auth.signIn(email: email, password: password)
////        return AppUser(uid: session.user.id.uuidString, email: session.user.email)
////    }
////    
////    //MARK: - Get current session
////    func getCurrentSession() async throws -> AppUser {
////        let session = try await client.auth.session
////        return AppUser(uid: session.user.id.uuidString, email: session.user.email)
////    }
////    
////    //MARK: - Sign In With Apple
////    func signInWithApple(idToken: String, nonce: String) async throws {
////        
////    }
////    
////    //MARK: - Sign out
////    func signOut() async throws {
////        try await client.auth.signOut()
////    }
////}
