import SwiftUI

// MARK: - App Color Manager
final class AppColorManager: ObservableObject {
    @AppStorage("appColor") var appColor: AppColor = .default

    init() {
        applyColorScheme()
    }

    func applyColorScheme() {
        // Reserved for future global color configuration.
    }

    func updateColor(to color: AppColor) {
        appColor = color
        applyColorScheme()
    }
}

// MARK: - App Color Enumeration
enum AppColor: String, CaseIterable, Identifiable, Hashable {
    case `default` = "Default"
    case royalOrange = "Royal Orange"
    case red = "Red"
    case orange = "Orange"
    case yellow = "Yellow"
    case green = "Green"
    case blue = "Blue"
    case purple = "Purple"

    var id: String { rawValue }

    var color: Color {
        switch self {
        case .default:
            return Color.primary
        case .royalOrange:
            return Color("AccentColor-RoyalOrange")
        case .red:
            return .red
        case .orange:
            return .orange
        case .yellow:
            return .yellow
        case .green:
            return .green
        case .blue:
            return .blue
        case .purple:
            return .purple
        }
    }
}
