import SwiftUI
import AuthenticationServices

// MARK: - Account View
struct AccountView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @Environment(\.colorScheme) var currentScheme
    @Environment(\.dismiss) var dismiss
    
    @State private var showDeleteAlert = false

    var body: some View {
        List {
            headerSection
            signInButton
            deleteAccountButton
        }
        .navigationTitle("Account")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: sessionStore.isSignedIn) { oldValue, newValue in
            if newValue {
                Task {
                    await sessionStore.checkIfSignedIn()
                }
            }
        }
        .actionSheet(isPresented: $showDeleteAlert) {
            ActionSheet(
                title: Text("Delete Account"),
                message: Text("Deleting this account will remove its data from Renfo."),
//                message: Text("Are you sure you want to delete your account? This action cannot be undone."),
                buttons: [
                    .destructive(Text("Delete Account")) {
                        Task {
                            await sessionStore.deleteUserAccount()
                        }
                    },
                    .cancel()
                ]
            )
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
                
                Text(sessionStore.isSignedIn ? sessionStore.userName ?? "User" : "Guest")
                    .font(.title)
                    .fontWeight(.bold)
                    .frame(maxWidth: .infinity, alignment: .center)

                Text(sessionStore.isSignedIn ? sessionStore.userEmail ?? "Not Provided" : "")
                    .foregroundColor(.gray)
                    .frame(maxWidth: .infinity, alignment: .center)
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
                .foregroundColor(.blue)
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
    
    // MARK: - Delete Account Button
    private var deleteAccountButton: some View {
        Section {
            if sessionStore.isSignedIn {
                // Show delete account button if the user is signed in
                Button("Delete Account") {
                    showDeleteAlert = true
                }
                .foregroundColor(.red)
                .frame(maxWidth: .infinity)
            }
        }
    }
}

// MARK: - Preview
#Preview {
    let mockSessionStore = SessionStore()
    mockSessionStore.isSignedIn = true // Simulate logged-in state
    mockSessionStore.userID = "6694D0D2-C101-4ADC-99A6-C69C8D3A95AE"
    mockSessionStore.userEmail = "tyler@keegan.pro"
    
    return NavigationStack {
        AccountView()
            .environmentObject(mockSessionStore) // Provide the mock session store for previews
    }
}
