import SwiftUI
import AuthenticationServices

// MARK: - Account View
struct AccountView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @Environment(\.colorScheme) var currentScheme
    @Environment(\.dismiss) var dismiss

    var body: some View {
        List {
            headerSection
            signInButton
        }
        .navigationTitle("Account")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            Task {
                await sessionStore.checkIfSignedIn()
            }
        }
        .onChange(of: sessionStore.isSignedIn) { oldValue, newValue in
            if newValue {
                Task {
                    await sessionStore.checkIfSignedIn()
                }
            }
        }
    }
    
    // MARK: - Header Section
    private var headerSection: some View {
        Section {
            VStack(alignment: .center, spacing: 10) {
                Image(systemName: "person.crop.circle.fill")
                    .resizable()
                    .frame(width: 100, height: 100)
                    .clipShape(Circle())
                    .foregroundColor(.gray)
                
                Text(sessionStore.isSignedIn ? sessionStore.userEmail ?? "User" : "Guest")
                    .font(.title)
                    .fontWeight(.bold)
                    .frame(maxWidth: .infinity, alignment: .center)
                
                //                    Text(sessionStore.isSignedIn ? sessionStore.userFullName ?? "User" : "Guest")
                //                        .font(.title)
                //                        .frame(maxWidth: .infinity, alignment: .center)
                //
                //                    Text(sessionStore.isSignedIn ? sessionStore.userEmail ?? "Not Provided" : "")
                //                        .foregroundColor(.gray)
                //                        .frame(maxWidth: .infinity, alignment: .center)
            }
        }
        .listRowBackground(Color.clear)
        .padding(.bottom, 150)
    }
    
    // MARK: - Sign In/Out Button
    private var signInButton: some View {
        Section {
            if sessionStore.isSignedIn {
                // Show sign-out button if the user is signed in
                Button("Sign Out") {
                    sessionStore.signOut()
                }
                .foregroundColor(.red)
                .frame(maxWidth: .infinity)
            } else {
                // Apple Sign In Button
                SignInWithAppleButton { request in
                    request.requestedScopes = [.fullName, .email]
                } onCompletion: { result in
                    sessionStore.signInWithApple(result: result)
                }
                .frame(height: 45)
                .signInWithAppleButtonStyle(currentScheme == .dark ? .white : .black)
                .listRowBackground(Color.clear)
            }
        }
    }
}

// MARK: - Preview
#Preview {
    NavigationStack {
        AccountView()
            .environmentObject(SessionStore()) // Provide a mock session store for previews
    }
}
