//import SwiftUI
//import AuthenticationServices
//
//// MARK: - Account View
//struct AccountView: View {
//    @EnvironmentObject var sessionStore: SessionStore
//    @Environment(\.colorScheme) var currentScheme
//    @Environment(\.dismiss) var dismiss
//    
//    @State private var showDeleteAlert = false
//    @State private var isEditing = false
//    @State private var newUsername = ""
//    
//    // State to track which card is selected
//    @State private var selectedFestival: Festival? = nil
//    @State private var isShowingDetail = false
//
//    var body: some View {
//        Form {
//            headerSection
////            cardSection
//            
//            if isEditing {
//                editSection
//            } else {
//                signInButton
//                deleteAccountButton
//            }
//        }
//        .navigationTitle(isEditing ? "Edit Account" : "Account")
//        .navigationBarTitleDisplayMode(.inline)
//        .toolbar {
//            // Show the Edit button only if the user is signed in
//            if sessionStore.isSignedIn {
//                Button(action: {
//                    isEditing.toggle()
//                    if isEditing {
//                        newUsername = sessionStore.userUsername ?? ""
//                    }
//                }) {
//                    Text(isEditing ? "Cancel" : "Edit")
//                }
//            }
//        }
//        .onChange(of: sessionStore.isSignedIn) { oldValue, newValue in
//            if newValue {
//                Task {
//                    await sessionStore.checkIfSignedIn()
//                }
//            }
//        }
//        .actionSheet(isPresented: $showDeleteAlert) {
//            ActionSheet(
//                title: Text("Delete Account"),
//                message: Text("Deleting this account will remove its data from Renfo."),
////                message: Text("Are you sure you want to delete your account? This action cannot be undone."),
//                buttons: [
//                    .destructive(Text("Delete Account")) {
//                        Task {
//                            await sessionStore.deleteUserAccount()
//                        }
//                    },
//                    .cancel()
//                ]
//            )
//        }
//    }
//    
//    // MARK: - Header Section
//    private var headerSection: some View {
//        Section {
//            VStack(alignment: .center, spacing: 10) {
//                Image(systemName: "person.crop.circle.fill")
//                    .resizable()
//                    .frame(width: 100, height: 100)
//                    .clipShape(Circle())
//                    .foregroundColor(.gray)
//                
//                if !isEditing {
//                    Text(sessionStore.isSignedIn ? sessionStore.userUsername ?? "User" : "Guest")
//                        .font(.title)
//                        .fontWeight(.bold)
//                        .fontDesign(.rounded)
////                        .frame(maxWidth: .infinity, alignment: .center)
//                    
//                    Text(sessionStore.isSignedIn ? sessionStore.userEmail ?? "Not Provided" : "")
//                        .foregroundColor(.gray)
//                        .fontDesign(.rounded)
////                        .frame(maxWidth: .infinity, alignment: .center)
//                }
//            }
//            .frame(maxWidth: .infinity, alignment: .center)
//        }
//        .listRowBackground(Color.clear)
//    }
//    
//    // MARK: - Edit Section
//    private var editSection: some View {
//        Group {
//            // Edit Account Details
//            Section {
//                HStack {
//                    Text("Username")
//                        .foregroundColor(.gray)
//                    Spacer()
//                    TextField("enter username", text: $newUsername)
//                        .multilineTextAlignment(.trailing)
//                }
//            }
//            
//            // Update Account Button
//            Section {
//                if isEditing {
//                    Button("Save") {
//                        updateAccount()
//                    }
//                    .foregroundColor(.blue)
//                    .frame(maxWidth: .infinity)
//                }
//            }
//        }
//    }
//    
//    // MARK: - Card Section
//    private var cardSection: some View {
//        Section(header: Text("Collection")) {
//            // Create an array with 5 sample festivals for testing
//            let sampleFestivals = Array(repeating: Festival.sample, count: 5)
//            
//            // Define how many columns and spacing
//            let columns = [
//                GridItem(.flexible(), spacing: 10),
//                GridItem(.flexible(), spacing: 10),
//                GridItem(.flexible(), spacing: 10)
//            ]
//            
//            ScrollView {
//                // Use LazyVGrid to create a grid
//                LazyVGrid(columns: columns, spacing: 10) {
//                    ForEach(sampleFestivals.indices, id: \.self) { index in
//                        Button {
//                              // Set the selected festival and show the sheet
//                              selectedFestival = sampleFestivals[index]
//                              isShowingDetail = true
//                        } label: {
//                            TradingCardView(festival: sampleFestivals[index])
//    //                            .scaledToFit()
//    //                            .aspectRatio(2/3, contentMode: .fit)
//                                .aspectRatio(750 / 1050, contentMode: .fit)
//    //                            .padding()
//                        }
//                    }
//                }
//                .padding() // Outer padding around the grid
//            }
//            .listRowBackground(Color.clear)
//            .listRowInsets(EdgeInsets())
//            // Show the sheet when a card is tapped
//             .sheet(item: $selectedFestival) { festival in
//                 TradingCardView(festival: .sample)
//             }
//        }
//    }
//    
//    // MARK: - Sign In/Out Button
//    private var signInButton: some View {
//        Section {
//            if sessionStore.isSignedIn {
//                // Show sign-out button if the user is signed in
//                Button("Sign Out") {
//                    sessionStore.signOut()
//                }
//                .foregroundColor(.blue)
//                .frame(maxWidth: .infinity)
//            } else {
//                // Apple Sign In Button
//                SignInWithAppleButton { request in
//                    request.requestedScopes = [.fullName, .email]
//                } onCompletion: { result in
//                    sessionStore.signInWithApple(result: result)
//                }
//                .frame(height: 45)
//                .signInWithAppleButtonStyle(currentScheme == .dark ? .white : .black)
//                .listRowBackground(Color.clear)
//            }
//        }
//    }
//    
//    // MARK: - Delete Account Button
//    private var deleteAccountButton: some View {
//        Section {
//            if sessionStore.isSignedIn {
//                // Show delete account button if the user is signed in
//                Button("Delete Account") {
//                    showDeleteAlert = true
//                }
//                .foregroundColor(.red)
//                .frame(maxWidth: .infinity)
//            }
//        }
//    }
//    
//    // MARK: - Update Account Function
//    private func updateAccount() {
//        Task {
//            if let userID = sessionStore.userID {
//                do {
//                    try await updateUserProfile(userID: userID, field: "username", value: newUsername)
//                    await sessionStore.checkIfSignedIn()
//                    isEditing = false
//                    // Add logic to refresh SessionStore/AccountView to reflect changes
//                } catch {
//                    print("Failed to update profile: \(error.localizedDescription)")
//                }
//            }
//        }
//    }
//}
//
//// MARK: - Preview
//#Preview {
//    NavigationStack {
//        AccountView()
//            .environmentObject(SessionStore())
//    }
//}
