import SwiftUI

// MARK: - Settings View
struct SettingsView: View {
    // AppStorage properties to store user preferences
    @AppStorage("appTheme") var appTheme: AppTheme = .system
    @AppStorage("selectedIcon") var selectedIcon: AppIcon = .default
    @AppStorage("appColor") var appColor: AppColor = .default
    
    // EnvironmentObject for session management
    @EnvironmentObject var sessionStore: SessionStore
    
    // State variables for managing UI state
    @State private var isShowingLogin = false
    @State private var isShowingProfile = false
    @State private var showAlert = false
    
    // MARK: - View Body
    var body: some View {
        Form {
//            profileHeaderSection
            appearanceSection
            otherSettingsSection
        }
        .navigationTitle("Settings")
        .overlay(alertOverlay)
    }
    
//    // MARK: - Profile Header Section
//    private var profileHeaderSection: some View {
//        Section {
//            if sessionStore.isUserSignedIn {
//                NavigationLink(destination: AccountView()) {
//                    userProfileView(userName: sessionStore.userName, isGuest: false)
//                }
//            } else {
//                NavigationLink(destination: AuthenticationView()) {
//                    userProfileView(userName: "Guest", isGuest: true)
//                }
//            }
//        }
//    }
//
//    // MARK: - User Profile View
//    @ViewBuilder
//    private func userProfileView(userName: String?, isGuest: Bool) -> some View {
//        HStack(spacing: 15) {
//            Image(systemName: "person.crop.circle.fill")
//                .resizable()
//                .frame(width: 60, height: 60)
//                .clipShape(Circle())
//                .foregroundColor(.gray)
//            VStack(alignment: .leading) {
//                Text(userName ?? "Guest")
//                    .font(.headline)
//                if isGuest {
//                    Text("Sign in")
//                        .foregroundColor(.blue)
//                }
//            }
//        }
//    }
    
    // MARK: - Appearance Settings Section
    private var appearanceSection: some View {
        Section(header: Text("Appearance")) {
            NavigationLink(destination: AppThemeSelectionView(selectedTheme: $appTheme)) {
                Label("App Theme", systemImage: "paintbrush.pointed")
            }

            NavigationLink(destination: AppColorSelectionView(selectedColor: $appColor)) {
                Label("App Color", systemImage: "paintpalette")
            }

            NavigationLink(destination: AppIconSelectionView(selectedIcon: $selectedIcon)) {
                Label("App Icon", systemImage: "app")
            }
        }
    }
        
    // MARK: - Other Settings Section
    private var otherSettingsSection: some View {
        Section(header: Text("Other")) {
            NavigationLink(destination: AboutView()) {
                Label("About", systemImage: "info.circle")
            }
            
            NavigationLink(destination: WishKitView()) {
                Label("Feature Requests", systemImage: "lightbulb.max")
            }
            
            // Rate App Button
            Button(action: {
                withAnimation(.snappy) {
                    showAlert = true
                }
                
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                    withAnimation(.snappy) {
                        showAlert = false
                    }
                }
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
                let url = URL(string: "https://testflight.apple.com/join/WnvOF5Jg")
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
    
    // MARK: - Alert Overlay
    private var alertOverlay: some View {
        Group {
            if showAlert {
                Text("Coming Soon")
                    .font(.system(.body, design: .rounded, weight: .semibold))
                    .padding()
                    .background(.ultraThinMaterial)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .padding(.bottom)
                    .shadow(radius: 5)
                    .transition(.move(edge: .bottom))
                    .frame(maxHeight: .infinity, alignment: .bottom)
            }
        }
    }
}

// MARK: - App Theme Selection View
struct AppThemeSelectionView: View {
    @Binding var selectedTheme: AppTheme // This binds to the appTheme in SettingsView
    
    var body: some View {
        List {
            Section(header: Text("App Theme")) {
                ForEach(AppTheme.allCases) { theme in
                    HStack {
                        Label(theme.rawValue, systemImage: iconForTheme(theme))
                        Spacer()
                        if theme == selectedTheme {
                            Image(systemName: "checkmark")
                        }
                    }
                    .contentShape(Rectangle())
                    .onTapGesture {
                        selectedTheme = theme
                    }
                }
            }
        }
        .navigationBarTitle("App Theme", displayMode: .inline)
    }
    
    // Function to return the corresponding system image name for each theme
    private func iconForTheme(_ theme: AppTheme) -> String {
        switch theme {
        case .system: return "gear"
        case .light: return "sun.max"
        case .dark: return "moon"
        }
    }
}

// MARK: - App Color Selection View
struct AppColorSelectionView: View, Hashable, Equatable {
    @Binding var selectedColor: AppColor // This binds to the appColor in SettingsView
    
    var body: some View {
        List {
            Section(header: Text("App Color")) {
                ForEach(AppColor.allCases) { color in
                    HStack {
                        Circle()
                            .fill(color.color)
                            .frame(width: 24, height: 24)
                        Text(color.rawValue.capitalized)
                        Spacer()
                        if color == selectedColor {
                            Image(systemName: "checkmark")
                        }
                    }
                    .contentShape(Rectangle())
                    .onTapGesture {
                        selectedColor = color
                    }
                }
            }
        }
        .navigationBarTitle("App Color", displayMode: .inline)
    }
    
    // Implement the hash function
    func hash(into hasher: inout Hasher) {
        hasher.combine(selectedColor)
    }
    
    // Equatable conformance
    static func == (lhs: AppColorSelectionView, rhs: AppColorSelectionView) -> Bool {
        lhs.selectedColor == rhs.selectedColor
    }
}

// MARK: - App Icon Selection View
struct AppIconSelectionView: View, Hashable {
    @Binding var selectedIcon: AppIcon
    
    var body: some View {
        List {
            Section(header: Text("App Icon")) {
                ForEach(AppIcon.allCases, id: \.self) { icon in
                    HStack {
//                        Image(icon.rawValue)
                        Image(icon.settingsImageName)
                            .resizable()
                            .scaledToFit()
                            .frame(width: 60, height: 60)
                            .clipShape(RoundedRectangle(cornerRadius: 15))
                            .onAppear {
//                                print("Attempting to load image: \(icon.rawValue)")
                                print("Attempting to load image: \(icon.settingsImageName)")
                            }
                        Text(icon.displayName)
                        Spacer()
                        if icon == selectedIcon {
                            Image(systemName: "checkmark")
                        }
                    }
                    .onTapGesture {
                        selectedIcon = icon
                        changeAppIcon(to: icon.iconName)
                    }
                }
            }
        }
        .navigationBarTitle("App Icons", displayMode: .inline)
    }
    
    private func changeAppIcon(to iconName: String?) {
        guard UIApplication.shared.supportsAlternateIcons else { return }
        
        UIApplication.shared.setAlternateIconName(iconName) { error in
            if let error = error {
                print(error.localizedDescription)
            } else {
                print("App icon changed successfully!")
            }
        }
    }
    
    // Implement the hash function for Hashable conformance
    func hash(into hasher: inout Hasher) {
        hasher.combine(selectedIcon)
    }
    
    // Implement the equality function for Hashable conformance
    static func == (lhs: AppIconSelectionView, rhs: AppIconSelectionView) -> Bool {
        lhs.selectedIcon == rhs.selectedIcon
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        SettingsView()
            .environmentObject(SessionStore())
    }
}

