import SwiftUI
import AuthenticationServices
import Supabase

class SessionStore: ObservableObject {
    @Published var isSignedIn = false
    @Published var userID: String?
    @Published var userEmail: String?
    @Published var userName: String?
    
    // Use the existing Supabase client
    let client = supabase
    
    init() {
        Task {
            await checkIfSignedIn()
        }
    }
    
    // MARK: - Apple Sign In Method
    func signInWithApple(result: Result<ASAuthorization, Error>) {
        switch result {
        case .success(let authorization):
            if let appleIDCredential = authorization.credential as? ASAuthorizationAppleIDCredential {
                guard let identityToken = appleIDCredential.identityToken,
                      let idTokenString = String(data: identityToken, encoding: .utf8) else {
                    print("Unable to retrieve identity token")
                    return
                }

                // Extract the full name and email if they are available (only available on first login)
                let email = appleIDCredential.email
                let fullName = appleIDCredential.fullName
                
                // Prepare full name as a string (if available)
                let username: String? = {
                    if let givenName = fullName?.givenName, let familyName = fullName?.familyName {
                        return "\(givenName) \(familyName)"
                    }
                    return nil
                }()
                
                Task {
                    do {
                        // Use Supabase to sign in with the Apple ID token
                        try await client.auth.signInWithIdToken(credentials: .init(
                            provider: .apple,
                            idToken: idTokenString
                        ))
                        
                        // Retrieve the current Supabase session to get the user UUID
                        let session = try await client.auth.session
                        
                        // Use the Supabase user ID (UUID)
                        let userID = session.user.id.uuidString
                        
                        // If first login (only happens when email is available), update user metadata
                        if let email = email {
                            // Store the email in the user metadata if available
                            let updates = UserAttributes(email: email)
                            
                            // Update the user's metadata in Supabase
                            try await client.auth.update(user: updates)
                        }
                        
                        // Save the user's name and email in the profiles table
                        if let email = email {
                            try await updateUserProfile(userID: userID, field: "email", value: email)
                        }
                        if let username = username {
                            try await updateUserProfile(userID: userID, field: "username", value: username)
                        }
                        
                        // Retrieve updated user profile from Supabase
                        await self.retrieveUserProfile(userID: userID)
                        
                        // Update session state on the main thread
                        DispatchQueue.main.async {
                            self.userID = userID
                            self.isSignedIn = true
                        }
                    } catch {
                        print("Error signing in with Apple: \(error)")
                    }
                }
            }
        case .failure(let error):
            print("Sign in failed: \(error.localizedDescription)")
        }
    }

    // MARK: - Update User Profile in Supabase
    func updateUserProfile(userID: String, field: String, value: String) async throws {
        do {
            try await client
                .from("profiles")
                .update([field: value])
                .eq("id", value: userID)
                .execute()
        } catch {
            print("Error updating \(field) in profiles table: \(error)")
        }
    }

    // MARK: - Retrieve User Profile
    func retrieveUserProfile(userID: String) async {
        do {
            let userData = try await fetchUserProfile(userID: userID)
            
            DispatchQueue.main.async {
                // Update the local user data using decoded profile
                self.userName = userData.username ?? "User"
                self.userEmail = userData.email ?? "Not Provided"
            }
            
        } catch {
            print("Error retrieving user profile: \(error)")
        }
    }

    // MARK: - Sign Out Method
    func signOut() {
        Task {
            do {
                try await client.auth.signOut()
                DispatchQueue.main.async {
                    self.isSignedIn = false
                    self.userID = nil
                    self.userEmail = nil
                    self.userName = nil
                }
            } catch {
                print("Error signing out: \(error)")
            }
        }
    }

    // MARK: - Delete User Account
    func deleteUserAccount() async {
        guard userID != nil else {
            print("User ID is nil, cannot delete account.")
            return
        }

        do {
            // Delete the user from the auth.users table
            try await client
              .rpc("delete_user") // This is a function I defined in the SQL editor
              .execute()
            
            print("User account deleted from auth.users table.")
            
            // Sign out locally
            signOut()
        } catch {
            print("Error deleting user account: \(error)")
        }
    }

    // MARK: - Check if Signed In
    func checkIfSignedIn() async {
        do {
            // Attempt to retrieve the current session from Supabase
            let session = try await client.auth.session
            
            // Ensure session is valid and user ID exists
            guard let userID = session.user.id.uuidString as String? else {
                print("Session exists but user ID is nil, cannot retrieve profile.")
                DispatchQueue.main.async {
                    self.isSignedIn = false
                }
                return
            }
            
            // Update the userID and isSignedIn on the main thread
            DispatchQueue.main.async {
                self.userID = userID
                self.isSignedIn = true
            }
            
            // Retrieve the user profile only after setting the userID
            await retrieveUserProfile(userID: userID)
            
        } catch {
            // Handle errors
            print("Error checking session: \(error)")
            DispatchQueue.main.async {
                self.isSignedIn = false
            }
        }
    }
}

//import SwiftUI
//import AuthenticationServices
//import Supabase
//
//class SessionStore: ObservableObject {
//    @Published var isSignedIn = false
//    @Published var userID: String?
//    @Published var userEmail: String?
//    @Published var userName: String?
//    
//    // Use the existing Supabase client
//    let client = supabase
//    
//    // MARK: - Apple Sign In Method
//    func signInWithApple(result: Result<ASAuthorization, Error>) {
//        switch result {
//        case .success(let authorization):
//            if let appleIDCredential = authorization.credential as? ASAuthorizationAppleIDCredential {
//                // Apple's unique user ID (not a UUID)
//                let appleUserID = appleIDCredential.user
//                guard let identityToken = appleIDCredential.identityToken,
//                      let idTokenString = String(data: identityToken, encoding: .utf8) else {
//                    print("Unable to retrieve identity token")
//                    return
//                }
//                
//                print("appleUserID: \(appleUserID)")
//                
//                // Extract the full name and email if they are available (only available on first login)
//                let fullName = appleIDCredential.fullName
//                let email = appleIDCredential.email
//                
//                // Prepare full name as a string (if available)
//                let username: String? = {
//                    if let givenName = fullName?.givenName, let familyName = fullName?.familyName {
//                        print("Full Name: \(givenName) \(familyName)")
//                        return "\(givenName) \(familyName)"
//                    }
//                    return nil
//                }()
//                
//                Task {
//                    do {
//                        // Use Supabase to sign in with the Apple ID token
//                        try await client.auth.signInWithIdToken(credentials: .init(
//                            provider: .apple,
//                            idToken: idTokenString
//                        ))
//                        
//                        // Retrieve the current Supabase session to get the user UUID
//                        let session = try await client.auth.session
//                        
//                        // Use the Supabase user ID (UUID) for profile updates
//                        let userID = session.user.id.uuidString
//                        print("userID: \(userID)")
//                        
//                        // If first login (only happens when email is available), update user metadata
//                        if let email = email {
//                            // Store the email in the user metadata if available
//                            let updates = UserAttributes(email: email)
//                            
//                            // Update the user's metadata in Supabase
//                            try await client.auth.update(user: updates)
//                        }
//                        
//                        // Update user profile fields one at a time in Supabase
//                         if let email = email {
//                             print("Email: \(email)")
//                             try await updateUserProfile(userID: userID, field: "email", value: email)
//                         }
//                         if let username = username {
//                             try await updateUserProfile(userID: userID, field: "username", value: username)
//                         }
//                        
//                        // Retrieve updated user profile from Supabase
//                        await self.retrieveUserProfile()
//                        
//                        // Update session state on the main thread
//                        DispatchQueue.main.async {
//                            self.userID = userID
//                            self.userEmail = email ?? ""
//                            self.userName = username ?? ""
//                            self.isSignedIn = true
//                        }
//                    } catch {
//                        print("Error signing in with Apple: \(error)")
//                    }
//                }
//                
//            }
//        case .failure(let error):
//            print("Sign in failed: \(error.localizedDescription)")
//        }
//    }
//    
//    // MARK: - Sign Out Method
//    func signOut() {
//        Task {
//            do {
//                try await client.auth.signOut()
//                DispatchQueue.main.async {
//                    self.isSignedIn = false
//                    self.userID = nil
//                    self.userEmail = nil
//                }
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
//
//        do {
//            // Delete the user from the auth.users table
//            try await client
//              .rpc("delete_user") // this is a function i defined in the SQL editor
//              .execute()
//            
//            print("User account deleted from auth.users table.")
//            
//            // Sign out locally
//            signOut()
//        } catch {
//            print("Error deleting user account: \(error)")
//        }
//    }
//    
//    // MARK: - Check if Signed In
//    func checkIfSignedIn() async {
//        do {
//            let session = try await client.auth.session
//            DispatchQueue.main.async {
//                self.userID = session.user.id.uuidString
//                self.isSignedIn = true
//            }
//            
//            // Retrieve user profile (email)
//            await retrieveUserProfile()
//            
//        } catch {
//            print("Error checking session: \(error)")
//            DispatchQueue.main.async {
//                self.isSignedIn = false
//            }
//        }
//    }
//    
//    // MARK: - Retrieve User Profile (fetch email)
//    private func retrieveUserProfile() async {
//        do {
//            let session = try await client.auth.session
//            
//            // Access the email from the session's user object
//            DispatchQueue.main.async {
//                self.userEmail = session.user.email
//            }
//        } catch {
//            print("Error retrieving user profile: \(error)")
//        }
//    }
//}

//    // MARK: - Delete User Account
//    func deleteUserAccount() async {
//        guard let userID = userID else {
//            print("User ID is nil, cannot delete account.")
//            return
//        }
//
//        do {
//            // Delete the user from the profiles table
//            try await client
//                .from("profiles")
//                .delete()
//                .eq("id", value: userID)
//                .execute()
//
//            print("User account deleted from profiles table.")
//
//            // Sign out locally
//            signOut()
//        } catch {
//            print("Error deleting user account: \(error)")
//        }
//    }

//import SwiftUI
//import AuthenticationServices
//import Supabase
//
//class SessionStore: ObservableObject {
//    @Published var isSignedIn = false
//    @Published var userID: String?
//    @Published var userEmail: String?
//    
//    // Use the existing Supabase client
//    let client = supabase
//    
//    // MARK: - Apple Sign In Method
//    func signInWithApple(result: Result<ASAuthorization, Error>) {
//        switch result {
//        case .success(let authorization):
//            if let appleIDCredential = authorization.credential as? ASAuthorizationAppleIDCredential {
//                let userID = appleIDCredential.user
//                guard let identityToken = appleIDCredential.identityToken,
//                      let idTokenString = String(data: identityToken, encoding: .utf8) else {
//                    print("Unable to retrieve identity token")
//                    return
//                }
//                
//                // Fetch email (if available on first login)
//                let email = appleIDCredential.email
//                
//                Task {
//                    do {
//                        // Use Supabase to sign in with the Apple ID token
//                        try await client.auth.signInWithIdToken(credentials: .init(
//                            provider: .apple,
//                            idToken: idTokenString
//                        ))
//                        
//                        // If email is available (first login), just update state
//                        if let email = email {
//                            DispatchQueue.main.async {
//                                self.userEmail = email
//                            }
//                        }
//                        
//                        // Retrieve updated user profile from Supabase
//                        await self.retrieveUserProfile()
//                        
//                        // Update session state on the main thread
//                        DispatchQueue.main.async {
//                            self.userID = userID
//                            self.isSignedIn = true
//                        }
//                    } catch {
//                        print("Error signing in with Apple: \(error)")
//                    }
//                }
//            }
//        case .failure(let error):
//            print("Sign in failed: \(error.localizedDescription)")
//        }
//    }
//    
//    // MARK: - Sign Out Method
//    func signOut() {
//        Task {
//            do {
//                try await client.auth.signOut()
//                DispatchQueue.main.async {
//                    self.isSignedIn = false
//                    self.userID = nil
//                    self.userEmail = nil
//                }
//            } catch {
//                print("Error signing out: \(error)")
//            }
//        }
//    }
//    
//    // MARK: - Check if Signed In
//    func checkIfSignedIn() async {
//        do {
//            let session = try await client.auth.session
//            DispatchQueue.main.async {
//                self.userID = session.user.id.uuidString
//                self.isSignedIn = true
//            }
//            
//            // Retrieve user profile (email)
//            await retrieveUserProfile()
//        } catch {
//            print("Error checking session: \(error)")
//            DispatchQueue.main.async {
//                self.isSignedIn = false
//            }
//        }
//    }
//    
//    // MARK: - Retrieve User Profile (fetch email)
//    private func retrieveUserProfile() async {
//        do {
//            let session = try await client.auth.session
//            
//            // Access the email from the session's user object
//            DispatchQueue.main.async {
//                self.userEmail = session.user.email
//            }
//        } catch {
//            print("Error retrieving user profile: \(error)")
//        }
//    }
//}

//
//  AuthManager.swift
//  SupabaseAuth
//
//  Created by Rangga Biner on 16/06/24.
//

//import Foundation
//import Supabase
//
//struct AppUser {
//    let uid: String
//    let email: String?
//}
//
//class SessionStore: ObservableObject {
//    static let shared = SessionStore()
//    
//    // Use the existing Supabase client
//    let client = supabase
//    
//    private init() {}
//    
//    //MARK: - REGISTER
//    func registerNewUserWithEmail(email: String, password: String) async throws -> AppUser {
//        let registrationAuthResponse = try await client.auth.signUp(email: email, password: password)
//        guard let session = registrationAuthResponse.session else {
//            print("registration error")
//            throw NSError()
//        }
//        return AppUser(uid: session.user.id.uuidString, email: session.user.email)
//    }
//    //MARK: - Sign In
//    func signInWithEmail(email: String, password: String) async throws -> AppUser {
//        let session = try await client.auth.signIn(email: email, password: password)
//        return AppUser(uid: session.user.id.uuidString, email: session.user.email)
//    }
//    
//    //MARK: - Get current session
//    func getCurrentSession() async throws -> AppUser {
//        let session = try await client.auth.session
//        return AppUser(uid: session.user.id.uuidString, email: session.user.email)
//    }
//    
//    //MARK: - Sign In With Apple
//    func signInWithApple(idToken: String, nonce: String) async throws {
//        
//    }
//    
//    //MARK: - Sign out
//    func signOut() async throws {
//        try await client.auth.signOut()
//    }
//}
