import SwiftUI

// MARK: - Theme Manager
final class ThemeManager: ObservableObject {
    @AppStorage("appTheme") var appTheme: AppTheme = .system

    init() {
        applyTheme()
    }

    func applyTheme() {
        if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
           let window = windowScene.windows.first {
            window.overrideUserInterfaceStyle = UIUserInterfaceStyle(rawValue: appTheme.rawValue) ?? .unspecified
        }
    }

    func updateTheme(to theme: AppTheme) {
        appTheme = theme
        applyTheme()
    }
}

// MARK: - App Theme Enumeration
enum AppTheme: Int, CaseIterable, Identifiable {
    case system = 0, light, dark
    
    var id: Self { self }
    
    var title: String {
        switch self {
        case .system: return "System"
        case .light: return "Light"
        case .dark: return "Dark"
        }
    }
}
