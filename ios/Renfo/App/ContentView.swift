// ContentView.swift

import SwiftUI
import MapKit

struct ContentView: View {
    @EnvironmentObject var dataManager: DataManager
    @EnvironmentObject var appColorManager: AppColorManager

    @AppStorage("defaultView") private var defaultView: Int = 0

    @State private var searchText = ""
    // Map selection survives popping the independent detail route.
    @State private var selectedFestival: Festival?
    @State private var detailFestival: Festival?
    @State private var sheetDetent = PresentationDetent.height(285)
    @State private var mapPosition = MapCameraPosition.automatic
    @State private var selectedTab = 0
    @State private var festivalLink: FestivalLink?

    // MARK: - Body
    var body: some View {
        Group {
            if defaultView == 0 {
                map
                    .sheet(isPresented: .constant(true)) {
                        festivalSheet
                            .presentationDetents([.height(101), .height(285), .large], selection: $sheetDetent)
                            .presentationDragIndicator(.visible)
                            .presentationBackgroundInteraction(.enabled(upThrough: .height(285)))
                            .presentationCompactAdaptation(.none)
                            .interactiveDismissDisabled(true)
                    }
            } else {
                TabView(selection: $selectedTab) {
                    Tab("Festivals", systemImage: "crown.fill", value: 0){
                        FestivalView(
                            searchText: $searchText,
                            detailFestival: $detailFestival,
                            festivalLink: $festivalLink
                        )
                    }
                    
                    Tab("Map", systemImage: "map.fill", value: 1) {
                        MapView(
                            searchText: $searchText,
                            selectedFestival: $selectedFestival,
                            mapPosition: $mapPosition
                        )
                    }
                }
                .tabBarMinimizeBehavior(.onScrollDown)
                .tabViewStyle(.tabBarOnly)
            }
        }
        .onChange(of: selectedFestival) { _, festival in
            // A marker opens details; clearing the marker does not pop navigation.
            if let festival { detailFestival = festival }
        }
        .onChange(of: detailFestival) { _, festival in
            guard let festival else { return }
            selectedFestival = festival
            if defaultView == 0 { sheetDetent = .large }
        }
        .onOpenURL { handle($0) }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            if let url = activity.webpageURL { handle(url) }
        }
        .accentColor(appColorManager.appColor.color)
    }
    private var festivalBrowser: some View {
        FestivalView(
            searchText: $searchText,
            detailFestival: $detailFestival,
            festivalLink: $festivalLink,
            isMapSheet: true,
            isCollapsedMapSheet: sheetDetent == .height(101)
        )
    }

    @ViewBuilder private var festivalSheet: some View {
#if compiler(>=6.4)
        if #available(iOS 27.0, *) {
            festivalBrowser
                .presentationPlacement(.leading)
                // Keep the proposed width: fitting a NavigationStack/List can
                // collapse the sheet to its minimum content width.
                .presentationSizing(FestivalSheetSizing())
        } else {
            festivalBrowser
        }
#else
        festivalBrowser
#endif
    }

    private var map: some View {
        MapView(
            searchText: $searchText,
            selectedFestival: $selectedFestival,
            mapPosition: $mapPosition,
            showsSearch: false,
            mapSheetHeight: sheetDetent == .height(101) ? 101 : (sheetDetent == .height(285) ? 285 : nil)
        )
    }

    private func handle(_ url: URL) {
        guard let link = FestivalLink(url: url) else { return }
        selectedTab = 0
        festivalLink = link
    }
}

// The system still controls compact-width presentation and detent heights.
private struct FestivalSheetSizing: PresentationSizing {
    func proposedSize(for root: PresentationSizingRoot, context: PresentationSizingContext) -> ProposedViewSize {
        ProposedViewSize(width: 360, height: nil)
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
