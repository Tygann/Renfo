// ContentView.swift

import SwiftUI

struct ContentView: View {
    @EnvironmentObject var dataManager: DataManager
    @EnvironmentObject var appColorManager: AppColorManager

    @AppStorage("defaultView") private var defaultView: Int = 0

    @State private var searchText = ""
    @State private var selectedFestival: Festival?
    @State private var isSheetPresented = true
    @State private var selectedTab = 0
    @State private var festivalLink: FestivalLink?

    // MARK: - Body
    var body: some View {
        Group {
            if defaultView == 0 {
                MapView(
                    searchText: $searchText,
                    selectedFestival: $selectedFestival
                )
                .sheet(isPresented: $isSheetPresented) {
                    FestivalView(
                        searchText: $searchText,
                        selectedFestival: $selectedFestival,
                        festivalLink: $festivalLink
                    )
                    .presentationDetents([.height(101), .height(285), .large])
                    .presentationBackgroundInteraction(.enabled)
                    .interactiveDismissDisabled(true)
                }
            } else {
                TabView(selection: $selectedTab) {
                    Tab("Festivals", systemImage: "crown.fill", value: 0){
                        FestivalView(
                            searchText: $searchText,
                            selectedFestival: $selectedFestival,
                            festivalLink: $festivalLink
                        )
                    }
                    
                    Tab("Map", systemImage: "map.fill", value: 1) {
                        MapView(
                            searchText: $searchText,
                            selectedFestival: $selectedFestival
                        )
                    }
                }
                .tabBarMinimizeBehavior(.onScrollDown)
                .tabViewStyle(.tabBarOnly)
            }
        }
        .onOpenURL { handle($0) }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            if let url = activity.webpageURL { handle(url) }
        }
        .accentColor(appColorManager.appColor.color)
    }
    private func handle(_ url: URL) {
        guard let link = FestivalLink(url: url) else { return }
        selectedTab = 0
        festivalLink = link
    }
}

// MARK: - Preview Provider
#Preview {
    ContentView()
    .environmentObject(DataManager())
    .environmentObject(SessionStore())
    .environmentObject(FestivalBadgeStore())
    .environmentObject(ThemeManager())
    .environmentObject(AppColorManager())
}
