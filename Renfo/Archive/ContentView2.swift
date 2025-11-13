import SwiftUI

// MARK: - Content View
struct ContentView2: View {
    @EnvironmentObject var appColorManager: AppColorManager
    @Environment(\.horizontalSizeClass) var horizontalSizeClass
    
//    @EnvironmentObject var dataManager: DataManager
//    private var festivals: [Festival] { dataManager.festivals }
    @State private var searchText = ""
    @State private var isSheetPresented = true
    
    // MARK: - View Body
    var body: some View {
        Group {
            MapViewTabs()
                .sheet(isPresented: $isSheetPresented) {
                    FestivalView2()
//                        .presentationDetents([.height(75), .medium, .large])
                        .presentationDetents([.height(130), .height(285), .large])
                        .presentationBackgroundInteraction(.enabled)
                        .interactiveDismissDisabled(true)
//                        .searchable(text: $searchText)
//                        .searchable(text: $searchText, placement: .toolbarPrincipal)
                }
        }
        .accentColor(appColorManager.appColor.color)
//        .searchable(text: $searchText)∫
//        .tabViewStyle(.sidebarAdaptable)
//        .ignoresSafeArea(.keyboard)
//        .tabViewBottomAccessory {
//            searchBar
//        }
    }
}

// MARK: - Preview Provider
#Preview {
    ContentView2()
        .environmentObject(SessionStore())
        .environmentObject(DataManager())
        .environmentObject(ThemeManager())
        .environmentObject(AppColorManager())
}
