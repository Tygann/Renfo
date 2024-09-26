import SwiftUI

// MARK: - App Color Manager
final class AppColorManager: ObservableObject {
    @AppStorage("appColor") var appColor: AppColor = .default
    
    init() {
        applyColorScheme()
    }
    
    func applyColorScheme() {
        // TODO: Add logic to apply color scheme globally if needed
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
    
    var id: String { self.rawValue }
    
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

import SwiftUI

// MARK: - App Color Selection View
struct AppColorView: View {
    @EnvironmentObject var appColorManager: AppColorManager
    @State private var selectedColor = AppColor.default
    
    var body: some View {
        List {
//            Section(header: Text("App Color")) {
            Section {
                ForEach(AppColor.allCases) { color in
                    Button(action: {
                        selectedColor = color
                        appColorManager.updateColor(to: color) // Update the color in the AppColorManager
                    }) {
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
                        .foregroundColor(.primary)
                    }
                }
            }
        }
        .navigationBarTitle("App Color", displayMode: .inline)
        .onAppear {
            selectedColor = appColorManager.appColor // Initialize with the stored color
        }
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        AppColorView()
            .environmentObject(AppColorManager())
    }
}
