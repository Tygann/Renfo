import SwiftUI

// Represents different app icons available in the app.
enum AppIcon: String, CaseIterable {
    case `default` = "AppIcon"
    case chalice = "AppIcon-Chalice"
    
    // Display name for each case
    var displayName: String {
        switch self {
        case .default:
            return "Default"
        case .chalice:
            return "Chalice"
        }
    }

    // The name of the app icon used for setting alternate icons.
    var iconName: String? {
        self == .default ? nil : rawValue
    }

    // The image associated with the app icon.
    var iconImage: Image {
        Image(rawValue.replacingOccurrences(of: "App", with: ""))
    }

    // Initialize AppIcon from a given string name (used for retrieving the current icon).
    init(from name: String) {
        self = AppIcon(rawValue: name) ?? .default
    }
}

struct AppIconView: View {
    @State private var selectedIcon: AppIcon = .default
    
    var body: some View {
        List {
//            Section(header: Text("App Icon")) {
            Section {
                ForEach(AppIcon.allCases, id: \.self) { icon in
                    Button(action: {
                        selectIcon(icon)
                    }) {
                        HStack {
                            icon.iconImage
                                .resizable()
                                .scaledToFit()
                                .frame(width: 60, height: 60)
                                .clipShape(RoundedRectangle(cornerRadius: 15))
                            Text(icon.displayName)
                            Spacer()
                            if icon == selectedIcon {
                                Image(systemName: "checkmark")
                            }
                        }
                        .foregroundColor(.primary)
                    }
                }
            }
        }
        .onAppear {
            loadCurrentIcon()
        }
        .navigationBarTitle("App Icon", displayMode: .inline)
    }
    
    // MARK: - Helper Methods
    
    // Load the current app icon when the view appears.
    private func loadCurrentIcon() {
        if let iconName = UIApplication.shared.alternateIconName {
            selectedIcon = AppIcon(from: iconName)
        } else {
            selectedIcon = .default
        }
    }
    
    // Updates the selected app icon.
    private func selectIcon(_ icon: AppIcon) {
        selectedIcon = icon
        Task {
            await updateAppIcon()
        }
    }

    // Updates the app's alternate icon.
    private func updateAppIcon() async {
        do {
            guard UIApplication.shared.alternateIconName != selectedIcon.iconName else { return }
            try await UIApplication.shared.setAlternateIconName(selectedIcon.iconName)
        } catch {
            print("Could not update icon \(error.localizedDescription)")
        }
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        AppIconView()
    }
}


//enum AppIcon: String, CaseIterable {
//    case `default` = "AppIcon"
//    case chalice = "AppIcon-Chalice"
//
//    var displayName: String {
//        switch self {
//        case .default:
//            return "Default"
//        case .chalice:
//            return "Chalice"
//        }
//    }
//
//    var iconName: String? {
//        self == .default ? nil : self.rawValue
//    }
//
//    var settingsImageName: String {
//        return rawValue.replacingOccurrences(of: "App", with: "")
//    }
//}
//// MARK: - App Icon Selection View
//struct AppIconSelectionView: View, Hashable {
//    @Binding var selectedIcon: AppIcon
//
//    var body: some View {
//        List {
//            Section(header: Text("App Icon")) {
//                ForEach(AppIcon.allCases, id: \.self) { icon in
//                    HStack {
////                        Image(icon.rawValue)
//                        Image(icon.settingsImageName)
//                            .resizable()
//                            .scaledToFit()
//                            .frame(width: 60, height: 60)
//                            .clipShape(RoundedRectangle(cornerRadius: 15))
//                            .onAppear {
////                                print("Attempting to load image: \(icon.rawValue)")
//                                print("Attempting to load image: \(icon.settingsImageName)")
//                            }
//                        Text(icon.displayName)
//                        Spacer()
//                        if icon == selectedIcon {
//                            Image(systemName: "checkmark")
//                        }
//                    }
//                    .onTapGesture {
//                        selectedIcon = icon
//                        changeAppIcon(to: icon.iconName)
//                    }
//                }
//            }
//        }
//        .navigationBarTitle("App Icons", displayMode: .inline)
//    }
//
//    private func changeAppIcon(to iconName: String?) {
//        guard UIApplication.shared.supportsAlternateIcons else { return }
//
//        UIApplication.shared.setAlternateIconName(iconName) { error in
//            if let error = error {
//                print(error.localizedDescription)
//            } else {
//                print("App icon changed successfully!")
//            }
//        }
//    }
//
//    // Implement the hash function for Hashable conformance
//    func hash(into hasher: inout Hasher) {
//        hasher.combine(selectedIcon)
//    }
//
//    // Implement the equality function for Hashable conformance
//    static func == (lhs: AppIconSelectionView, rhs: AppIconSelectionView) -> Bool {
//        lhs.selectedIcon == rhs.selectedIcon
//    }
//}
