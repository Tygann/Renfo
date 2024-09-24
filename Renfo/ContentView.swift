import SwiftUI

// MARK: - Content View
struct ContentView: View {
    @AppStorage("appColor") var appColor: AppColor = .default

    // MARK: - View Body
    var body: some View {
        TabView {
            // Festivals Tab
            Tab("Festivals", systemImage: "crown") {
                NavigationStack {
                    FestivalView()
                }
            }
            
            // Map Tab
            Tab("Map", systemImage: "map") {
                MapView()
            }
            
            // Settings Tab
            Tab("Settings", systemImage: "gearshape.fill") {
                NavigationStack {
                    SettingsView()
                }
            }
        }
        .accentColor(appColor.color)
    }
}

// MARK: - Preview Provider
#Preview {
    ContentView()
        .environmentObject(SessionStore())
        .environmentObject(DataManager())
        .environmentObject(ThemeManager())
}
