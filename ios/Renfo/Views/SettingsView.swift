import SwiftUI
import AuthenticationServices
import StoreKit

// MARK: - Settings View
struct SettingsView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @EnvironmentObject var appColorManager: AppColorManager
    @ObservedObject private var pendingCount = PendingReviewCountStore.shared
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) private var scheme
    @Environment(\.requestReview) private var requestReview
    
    @AppStorage("defaultView") private var defaultView: Int = 0 // 0=Unified, 1=Tabs
    
    @State private var alertMessage: String = ""
    @State private var showAlert = false
    @State private var hideDiscontinuedFestivals: Bool = false

    // MARK: - View Body
    var body: some View {
        List {
            profileHeaderSection
            Section {
                NavigationLink("My Submissions") {
                    MySubmissionsView().id(sessionStore.userID ?? "guest")
                }.accessibilityIdentifier("settings.my-submissions")
                if ["editor", "admin"].contains(sessionStore.userRole ?? "") {
                    NavigationLink {
                        MySubmissionsView(reviewer: true).id("\(sessionStore.userID ?? "guest"):\(sessionStore.userRole ?? "")")
                    } label: {
                        HStack {
                            Text("Review Submissions")
                            Spacer()
                            if let count = pendingCount.count {
                                Text(count, format: .number).foregroundStyle(.secondary)
                                    .accessibilityLabel("\(count) pending submissions")
                            }
                        }
                    }.accessibilityIdentifier("settings.review-submissions")
                }
            }
            appearanceSection
//            discontinuedSection
            otherSettingsSection
            if sessionStore.isSignedIn, sessionStore.userRole == "admin" {
                Section("Development") {
                    NavigationLink("Badge Gallery") { FestivalArtworkGalleryView() }
                        .accessibilityIdentifier("settings.badge-gallery")
                }
            }
            aboutSection
        }
        .task(id: "\(sessionStore.userID ?? "guest"):\(sessionStore.userRole ?? "")") {
            pendingCount.setAccount(sessionStore.userID, reviewer: ["editor", "admin"].contains(sessionStore.userRole ?? ""))
            await pendingCount.refresh()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await pendingCount.refresh() } }
        }
        .navigationTitle("Settings")
        .toolbarTitleDisplayMode(.inline)
        .accentColor(appColorManager.appColor.color)
        .overlay {
            if showAlert {
                AlertOverlay(message: alertMessage)
            }
        }
    }
    
    // MARK: - Profile Header Section
    private var profileHeaderSection: some View {
        Section {
            NavigationLink(destination: AccountView()
                            .environmentObject(sessionStore)) {
                userProfileView(userName: sessionStore.isSignedIn ? sessionStore.userName ?? "User" : "Guest")
            }.accessibilityIdentifier("settings.account")
        }
    }

    // MARK: - User Profile View
    private func userProfileView(userName: String) -> some View {
        HStack(spacing: 15) {
            Group {
                if let url = sessionStore.avatarURL {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() }
                        else { profilePlaceholder }
                    }
                } else { profilePlaceholder }
            }
            .frame(width: 60, height: 60)
            .clipShape(Circle())
            VStack(alignment: .leading) {
                HStack {
                    Text(userName).font(.headline).fontDesign(.rounded)
                    if let role = sessionStore.userRole, ["editor", "admin"].contains(role) {
                        Text(role.capitalized).font(.caption.bold())
                            .padding(.horizontal, 8).padding(.vertical, 4)
                            .background(.quaternary, in: Capsule())
                    }
                }
                if sessionStore.isSignedIn, let email = sessionStore.userEmail {
                    Text(email).font(.subheadline).foregroundStyle(.secondary)
                }
                if !sessionStore.isSignedIn {
                    Text("Sign in")
                        .foregroundColor(.blue)
                }
            }
        }
    }
    
    private var profilePlaceholder: some View {
        Image(systemName: "person.crop.circle.fill")
            .resizable().scaledToFit().foregroundStyle(.gray)
    }

    // MARK: - Appearance Settings Section
    private var appearanceSection: some View {
        Section(header: Text("Appearance")) {
            NavigationLink(destination: ThemeChangeView()) {
                Label("App Theme", systemImage: "paintbrush")
            }

            NavigationLink(destination: AppColorView()) {
                Label("App Color", systemImage: "paintpalette")
            }
            
//            NavigationLink(destination: AppIconView()) {
//                Label("App Icon", systemImage: "app")
//            }
            
            // Default Tab Selection
            Label {
                Picker("Default View", selection: $defaultView) {
                    Text("Unified").tag(0)
                    Text("Tabs").tag(1)
                }
            } icon: {
                Image(systemName: "platter.2.filled.iphone.landscape")
            }
        }
    }
    
    // MARK: - Discontinued Section
    private var discontinuedSection: some View {
        Section(
//            header: Text("Discontinued Festivals"),
            footer: Text("Hide discontinued festivals from the map.")
        ) {
            Label {
                Toggle("Hide Discontinued Festivals", isOn: $hideDiscontinuedFestivals)
            } icon: {
                Image(systemName: "eye.slash")
            }
        }
    }
    
    // MARK: - Other Settings Section
    private var otherSettingsSection: some View {
//        Section(header: Text("Other")) {
        Section {
            NavigationLink(destination: WishKitView()) {
                Label("Feature Requests", systemImage: "lightbulb.max")
            }
            
            // Clear Image Cache Button
            Button(action: {
                clearImageCache()
                
                if showAlert == false {
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    
                    withAnimation(.snappy) {
                        alertMessage = "Image cache cleared successfully."
                        showAlert = true
                    }
                    
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                        withAnimation(.snappy) {
                            showAlert = false
                        }
                    }
                }
            }) {
                Label {
                    Text("Clear Image Cache")
                        .foregroundColor(.primary)
                } icon: {
                    Image(systemName: "exclamationmark.arrow.trianglehead.2.clockwise.rotate.90")
                }
            }
        }
    }
    
    // MARK: - About Section
    private var aboutSection: some View {
        Section {
            NavigationLink(destination: AboutView()) {
                Label("About", systemImage: "info.circle")
            }
            
            // Rate App Button
            Button(action: {
                // In-app review prompt, allowing only a star rating
                requestReview()
                
                // Opens App Store review page, allowing for a written review and a star rating
//                if let url = URL(string: "itms-apps://itunes.apple.com/app/id6502414968?action=write-review") {
//                    UIApplication.shared.open(url, options: [:], completionHandler: nil)
//                }
            }) {
                Label {
                    Text("Rate App")
                        .foregroundColor(.primary)
                } icon: {
                    Image(systemName: "star")
                }
            }
            
            // Share App Button
            Button(action: {
                let url = URL(string: "https://apps.apple.com/us/app/renfo/id6502414968")
                let activityVC = UIActivityViewController(activityItems: [url!], applicationActivities: nil)
                
                if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
                    windowScene.windows.first?.rootViewController?.present(activityVC, animated: true, completion: nil)
                }
            }) {
                Label {
                    Text("Share App")
                        .foregroundColor(.primary)
                } icon: {
                    Image(systemName: "square.and.arrow.up")
                }
            }
        }
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        SettingsView()
            .environmentObject(SessionStore())
            .environmentObject(DataManager())
            .environmentObject(FestivalBadgeStore())
            .environmentObject(ThemeManager())
            .environmentObject(AppColorManager())
    }
}

