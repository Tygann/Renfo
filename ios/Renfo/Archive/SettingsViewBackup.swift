//import SwiftUI
//import AuthenticationServices
//import StoreKit
//
//// MARK: - Settings View
//struct SettingsView: View {
//    // EnvironmentObject for session management
//    @EnvironmentObject var sessionStore: SessionStore
//    @EnvironmentObject var appColorManager: AppColorManager
//    @Environment(\.colorScheme) private var scheme
//    @Environment(\.requestReview) private var requestReview
//    
//    @State private var alertMessage: String = ""
//    @State private var showAlert = false
//
//    // MARK: - View Body
//    var body: some View {
//        List {
//            Group {
////                profileHeaderSection
//                appearanceSection
//                otherSettingsSection
//            }
////            .listRowBackground(Color.gray.opacity(0.2))
//        }
//        .navigationTitle("Settings")
//        .toolbarTitleDisplayMode(.inline)
//        .accentColor(appColorManager.appColor.color)
////        .scrollContentBackground(.hidden)
////        .listStyle(PlainListStyle())
//        .overlay {
//            if showAlert {
//                AlertOverlay(message: alertMessage)
//            }
//        }
//    }
//    
//    // MARK: - Profile Header Section
//    private var profileHeaderSection: some View {
//        Section {
//            NavigationLink(destination: AccountView()
//                            .environmentObject(sessionStore)) {
//                userProfileView(userName: sessionStore.isSignedIn ? sessionStore.userUsername ?? "User" : "Guest")
//            }
//        }
//    }
//
//    // MARK: - User Profile View
//    private func userProfileView(userName: String) -> some View {
//        HStack(spacing: 15) {
//            Image(systemName: "person.crop.circle.fill")
//                .resizable()
//                .frame(width: 60, height: 60)
//                .clipShape(Circle())
//                .foregroundColor(.gray)
//            VStack(alignment: .leading) {
//                Text(userName)
//                    .font(.headline)
//                    .fontDesign(.rounded)
//                if !sessionStore.isSignedIn {
//                    Text("Sign in")
//                        .foregroundColor(.blue)
//                }
//            }
//        }
//    }
//    
//    // MARK: - Appearance Settings Section
//    private var appearanceSection: some View {
//        Section(header: Text("Appearance")) {
//            
//            NavigationLink(destination: ThemeChangeView()) {
//                Label("App Theme", systemImage: "paintbrush.pointed")
//            }
//
//            NavigationLink(destination: AppColorView()) {
//                Label("App Color", systemImage: "paintpalette")
//            }
//            
//            NavigationLink(destination: AppIconView()) {
//                Label("App Icon", systemImage: "app")
//            }
//        }
//    }
//        
//    // MARK: - Other Settings Section
//    private var otherSettingsSection: some View {
//        Section(header: Text("Other")) {
//            NavigationLink(destination: AboutView()) {
//                Label("About", systemImage: "info.circle")
//            }
//            
//            NavigationLink(destination: WishKitView()) {
//                Label("Feature Requests", systemImage: "lightbulb.max")
//            }
//            
//            // Rate App Button
//            Button(action: {
//                // In-app review prompt, allowing only a star rating
//                requestReview()
//                
//                // Opens App Store review page, allowing for a written review and a star rating
////                if let url = URL(string: "itms-apps://itunes.apple.com/app/id6502414968?action=write-review") {
////                    UIApplication.shared.open(url, options: [:], completionHandler: nil)
////                }
//            }) {
//                Label {
//                    Text("Rate App")
//                        .foregroundColor(.primary)
//                } icon: {
//                    Image(systemName: "star")
//                }
//            }
//            
//            // Share App Button
//            Button(action: {
//                let url = URL(string: "https://apps.apple.com/us/app/renfo/id6502414968")
//                let activityVC = UIActivityViewController(activityItems: [url!], applicationActivities: nil)
//                
//                if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
//                    windowScene.windows.first?.rootViewController?.present(activityVC, animated: true, completion: nil)
//                }
//            }) {
//                Label {
//                    Text("Share App")
//                        .foregroundColor(.primary)
//                } icon: {
//                    Image(systemName: "square.and.arrow.up")
//                }
//            }
//            
//            // Clear Image Cache Button
//            Button(action: {
//                clearImageCache()
//                
//                if showAlert == false {
//                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
//                    
//                    withAnimation(.snappy) {
//                        alertMessage = "Image cache cleared successfully."
//                        showAlert = true
//                    }
//                    
//                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
//                        withAnimation(.snappy) {
//                            showAlert = false
//                        }
//                    }
//                }
//            }) {
//                Label {
//                    Text("Clear Image Cache")
//                        .foregroundColor(.primary)
//                } icon: {
//                    Image(systemName: "exclamationmark.arrow.trianglehead.2.clockwise.rotate.90")
//                }
//            }
//        }
//    }
//}
//
//// MARK: - Preview Provider
//#Preview {
//    NavigationStack {
//        SettingsView()
//            .environmentObject(SessionStore())
//            .environmentObject(ThemeManager())
//            .environmentObject(AppColorManager())
//    }
//}
//
