import SwiftUI
import AuthenticationServices
import Supabase

class SessionStore: ObservableObject {
    @Published var isSignedIn = false
    @Published var userID: String?
    @Published var userEmail: String?
    
    // Use the existing Supabase client
    let client = supabase
    
    // MARK: - Apple Sign In Method
    func signInWithApple(result: Result<ASAuthorization, Error>) {
        switch result {
        case .success(let authorization):
            if let appleIDCredential = authorization.credential as? ASAuthorizationAppleIDCredential {
                let userID = appleIDCredential.user
                guard let identityToken = appleIDCredential.identityToken,
                      let idTokenString = String(data: identityToken, encoding: .utf8) else {
                    print("Unable to retrieve identity token")
                    return
                }
                
                // Fetch email (if available on first login)
                let email = appleIDCredential.email
                
                Task {
                    do {
                        // Use Supabase to sign in with the Apple ID token
                        try await client.auth.signInWithIdToken(credentials: .init(
                            provider: .apple,
                            idToken: idTokenString
                        ))
                        
                        // If first login (only happens when email is available), update user metadata
                        if let email = email {
                            // Store the email in the user metadata if available
                            let updates = UserAttributes(email: email)
                            
                            // Update the user's metadata in Supabase
                            try await client.auth.update(user: updates)
                        }
                        
                        // Retrieve updated user profile from Supabase
                        await self.retrieveUserProfile()
                        
                        // Update session state on the main thread
                        DispatchQueue.main.async {
                            self.userID = userID
                            self.userEmail = email ?? "N/A"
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
    
    // MARK: - Sign Out Method
    func signOut() {
        Task {
            do {
                try await client.auth.signOut()
                DispatchQueue.main.async {
                    self.isSignedIn = false
                    self.userID = nil
                    self.userEmail = nil
                }
            } catch {
                print("Error signing out: \(error)")
            }
        }
    }
    
    // MARK: - Check if Signed In
    func checkIfSignedIn() async {
        do {
            let session = try await client.auth.session
            DispatchQueue.main.async {
                self.userID = session.user.id.uuidString
                self.isSignedIn = true
            }
            
            // Retrieve user profile (email)
            await retrieveUserProfile()
            
        } catch {
            print("Error checking session: \(error)")
            DispatchQueue.main.async {
                self.isSignedIn = false
            }
        }
    }
    
    // MARK: - Retrieve User Profile (fetch email)
    private func retrieveUserProfile() async {
        do {
            let session = try await client.auth.session
            
            // Access the email from the session's user object
            DispatchQueue.main.async {
                self.userEmail = session.user.email
            }
        } catch {
            print("Error retrieving user profile: \(error)")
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
