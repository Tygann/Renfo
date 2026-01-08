// ContentView.swift

import SwiftUI
import MapKit

struct ContentView: View {
    @EnvironmentObject var dataManager: DataManager
    @EnvironmentObject var appColorManager: AppColorManager
//    @Environment(\.horizontalSizeClass) var horizontalSizeClass

    @AppStorage("defaultView") private var defaultView: Int = 0

    @State private var searchText = ""
    @State private var selectedFestival: Festival?
    @State private var isSheetPresented = true
//    @State private var detent: PresentationDetent = .height(130)
    @State private var selectedTab = 0

    // MARK: - Body
    var body: some View {
        Group {
            if defaultView == 0 {
                // Unified view
                MapView(
                    searchText: $searchText,
                    selectedFestival: $selectedFestival
                )
                .sheet(isPresented: $isSheetPresented) {
//                    NavigationStack {
                        FestivalView(
                            searchText: $searchText,
                            selectedFestival: $selectedFestival
                        )
//                        .navigationDestination(item: $selectedFestival) { festival in
//                            FestivalDetailView(festival: festival)
//                        }
//                    }
//                    .presentationDetents(
//                        selectedFestival == nil
//                        ? [.height(130), .height(285), .large]
//                        : [.height(285), .large]
//                    )
//                    .onChange(of: selectedFestival) { _, newValue in
//                        if newValue != nil && detent == .height(130) {
//                            detent = .height(285)
//                        }
//                    }
//                    .presentationBackgroundInteraction(.enabled)
//                    .interactiveDismissDisabled(true)
//                    .onChange(of: selectedFestival) { _, newValue in
//                        if newValue != nil {
//                            detent = .large
//                        }
//                    }
                    .presentationDetents([.height(101), .height(285), .large])
//                    .presentationDetents([.height(130), .height(285), .large], selection: $detent)
                    .presentationBackgroundInteraction(.enabled)
                    .interactiveDismissDisabled(true)
                }
            } else {
                // Tabs view
                TabView(selection: $selectedTab) {
                    Tab("Festivals", systemImage: "crown.fill", value: 0){
                        FestivalView(
                            searchText: $searchText,
                            selectedFestival: $selectedFestival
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
        .accentColor(appColorManager.appColor.color)
    }
    
    // MARK: - Festival Preview Sheet
    private func festivalPreview(festival: Festival) -> some View {
        VStack {
            LogoImage(festival: festival)
                .frame(width: 75, height: 75)
//                .frame(maxWidth: 200, maxHeight: 200)
                .clipShape(Circle())
            
            Text(festival.name)
                .fontDesign(.rounded)
                .fontWeight(.bold)
                .minimumScaleFactor(0.5)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .frame(maxHeight: .infinity)
//        .padding()
        .ignoresSafeArea(edges: .all)
    }
}

// MARK: - Preview Provider
#Preview {
    ContentView()
    .environmentObject(DataManager())
    .environmentObject(SessionStore())
    .environmentObject(ThemeManager())
    .environmentObject(AppColorManager())
}

