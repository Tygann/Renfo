import SwiftUI

// MARK: - Content View
struct ContentViewTabs: View {
    @EnvironmentObject var appColorManager: AppColorManager
    @Environment(\.horizontalSizeClass) var horizontalSizeClass
    
//    @EnvironmentObject var dataManager: DataManager
//    private var festivals: [Festival] { dataManager.festivals }
//    @State private var searchText = ""
    @State private var selectedTab = 0

    // MARK: - View Body
    var body: some View {
        TabView(selection: $selectedTab) {
            Tab("Festivals", systemImage: "crown.fill", value: 0){
                FestivalViewTabs()
//                FestivalViewSplitViewOnly()
//                FestivalView(searchText: $searchText)
            }

            Tab("Map", systemImage: "map.fill", value: 1) {
                MapViewTabs()
//                MapView(searchText: $searchText)
            }

//            Tab("Calendar", systemImage: "calendar") {
//                CalendarEventsView()
//            }

//            Tab(value: 2, role: .search) { }
            
//            Tab(value: selectedTab, role: .search) {
//                switch selectedTab {
//                case 0:
//                    FestivalView()
//                case 1:
//                    MapView()
//                default:
//                    FestivalView()
//                }
//            }
        }
        .accentColor(appColorManager.appColor.color)
        .tabBarMinimizeBehavior(.onScrollDown)
        .tabViewStyle(.tabBarOnly)
//        .tabViewStyle(.sidebarAdaptable)
//        .searchable(text: $searchText)
//        .ignoresSafeArea(.keyboard)
//        .tabViewBottomAccessory {
//            searchBar
//        }
//        .onChange(of: selectedTab) { oldValue, newValue in
//            print("Selected Tab: \(selectedTab)")
//        }
    }
}

// MARK: - Preview Provider
#Preview {
//    @Previewable @State var SelectedTab = 0
    ContentViewTabs()
        .environmentObject(SessionStore())
        .environmentObject(DataManager())
        .environmentObject(ThemeManager())
        .environmentObject(AppColorManager())
}
