import SwiftUI
import AuthenticationServices
import StoreKit
import UIKit

// MARK: - Settings View
struct SettingsView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @EnvironmentObject var appColorManager: AppColorManager
    @EnvironmentObject private var themeManager: ThemeManager
    @ObservedObject private var pendingCount = PendingReviewCountStore.shared
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accountNavigationPath) private var accountNavigationPath
    @Environment(\.colorScheme) private var scheme
    @Environment(\.requestReview) private var requestReview
    
    @AppStorage("defaultView") private var defaultView: Int = 0 // 0=Unified, 1=Tabs
    
    @State private var alertMessage: String = ""
    @State private var showAlert = false
    @AppStorage(FestivalCatalogFilter.hideDiscontinuedKey) private var hideDiscontinuedFestivals=false

    // MARK: - View Body
    var body: some View {
        List {
            profileHeaderSection
            Section {
                NavigationLink {
                    MySubmissionsView().id(sessionStore.userID ?? "guest")
                } label: {
                    settingsLabel("My Submissions", systemImage: "tray.and.arrow.up", tint: .blue)
                }.accessibilityIdentifier("settings.my-submissions")
                if ["editor", "admin"].contains(sessionStore.userRole ?? "") {
                    NavigationLink {
                        MySubmissionsView(reviewer: true).id("\(sessionStore.userID ?? "guest"):\(sessionStore.userRole ?? "")")
                    } label: {
                        Label {
                            HStack {
                                Text("Review Submissions")
                                Spacer()
                                if let count = pendingCount.count {
                                    Text(count, format: .number).foregroundStyle(.secondary)
                                        .accessibilityLabel("\(count) pending submissions")
                                }
                            }
                        } icon: {
                            SettingsRowIcon(systemImage: "checkmark.circle", tint: .green)
                        }
                    }.accessibilityIdentifier("settings.review-submissions")
                }
            }
            appearanceSection
            discontinuedSection
            otherSettingsSection
            if sessionStore.isSignedIn, sessionStore.userRole == "admin" {
                Section("Development") {
                    NavigationLink {
                        FestivalArtworkGalleryView()
                    } label: {
                        settingsLabel("Badge Gallery", systemImage: "rosette", tint: .gray)
                    }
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
        .navigationDestination(for:SettingsAccountRoute.self) { _ in
            AccountView().environmentObject(sessionStore)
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
            if accountNavigationPath != nil {
                NavigationLink(value:SettingsAccountRoute.account) {
                    userProfileView(userName:sessionStore.isSignedIn ? sessionStore.userName ?? "User":"Guest")
                }.accessibilityIdentifier("settings.account")
            } else {
                NavigationLink(destination:AccountView().environmentObject(sessionStore)) {
                    userProfileView(userName:sessionStore.isSignedIn ? sessionStore.userName ?? "User":"Guest")
                }.accessibilityIdentifier("settings.account")
            }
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
        Section(header: Text("Customize")) {
            NavigationLink(destination: ThemeChangeView()) {
                HStack {
                    settingsLabel("Appearance", systemImage: "circle.righthalf.filled", tint: .black)
                    Spacer()
                    Text(themeManager.appTheme.title)
                        .foregroundStyle(.secondary)
                }
            }

            NavigationLink(destination: AppColorView()) {
                settingsLabel("App Color", systemImage: "paintpalette", tint: .pink)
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
                .accessibilityIdentifier("settings.default-view")
            } icon: {
                SettingsRowIcon(systemImage: "platter.2.filled.iphone.landscape", tint: .blue)
            }
        }
    }
    
    // MARK: - Discontinued Section
    private var discontinuedSection: some View {
        Section(
//            header: Text("Discontinued Festivals"),
            footer: Text("Hide discontinued festivals from the map and festival list.")
        ) {
            Label {
                Toggle("Hide Discontinued Festivals", isOn: $hideDiscontinuedFestivals)
                    .accessibilityIdentifier("settings.hide-discontinued")
            } icon: {
                SettingsRowIcon(systemImage: "eye.slash", tint: .gray)
            }
        }
    }
    
    // MARK: - Other Settings Section
    private var otherSettingsSection: some View {
//        Section(header: Text("Other")) {
        Section {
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
                    SettingsRowIcon(systemImage: "trash", tint: .orange)
                }
            }
        }
    }
    
    // MARK: - About Section
    private var aboutSection: some View {
        Section {
            // Share App Button
            Button(action: {
                let url = URL(string: "https://apps.apple.com/us/app/renfo/id6502414968")
                let activityVC = UIActivityViewController(activityItems: [url!], applicationActivities: nil)

                if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
                    windowScene.windows.first?.rootViewController?.present(activityVC, animated: true, completion: nil)
                }
            }) {
                Label {
                    Text("Share Renfo")
                        .foregroundColor(.primary)
                } icon: {
                    SettingsRowIcon(systemImage: "square.and.arrow.up", tint: .blue)
                }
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
                    Text("Rate Renfo")
                        .foregroundColor(.primary)
                } icon: {
                    SettingsRowIcon(systemImage: "star", tint: .purple)
                }
            }

            NavigationLink(destination: AboutView()) {
                settingsLabel("About", systemImage: "info.circle", tint: .gray)
            }
        }
    }

    private func settingsLabel(_ title: LocalizedStringKey, systemImage: String, tint: Color) -> some View {
        Label {
            Text(title)
        } icon: {
            SettingsRowIcon(systemImage: systemImage, tint: tint)
        }
    }
}

struct SettingsRowIcon: View {
    let systemImage: String
    let tint: Color

    var body: some View {
        Image(systemName: filledSystemImage)
            .resizable()
            .symbolRenderingMode(.monochrome)
            .scaledToFit()
            .foregroundStyle(.white)
            .frame(width: 20, height: 18)
            .frame(width: 28, height: 28)
            .background(tint.gradient, in: RoundedRectangle(cornerRadius: 8))
            .accessibilityHidden(true)
    }

    private var filledSystemImage: String {
        let filledName = "\(systemImage).fill"
        return UIImage(systemName: filledName) == nil ? systemImage : filledName
    }
}

// MARK: - Preview Provider
#Preview {
    AccountNavigationStack { SettingsView() }
        .environmentObject(SessionStore())
        .environmentObject(DataManager())
        .environmentObject(FestivalBadgeStore())
        .environmentObject(ThemeManager())
        .environmentObject(AppColorManager())
}

