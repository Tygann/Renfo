// ContentView.swift

import SwiftUI
import MapKit

struct ContentView: View {
    @EnvironmentObject var dataManager: DataManager
    @EnvironmentObject var appColorManager: AppColorManager
//    @Environment(\.horizontalSizeClass) var horizontalSizeClass

    // Shared state:
    @State private var searchText = ""
    @State private var selectedFestival: Festival?
    @State private var isSheetPresented = true
    @State private var detent: PresentationDetent = .height(130)

    var body: some View {
        MapViewU(
            searchText: $searchText,
            selectedFestival: $selectedFestival
        )
        .sheet(isPresented: $isSheetPresented) {
            NavigationStack {
                if selectedFestival == nil {
                    FestivalViewU(
                        searchText: $searchText,
                        selectedFestival: $selectedFestival
                    )
                } else {
                    if let festival = selectedFestival {
                        Group {
                            if detent != .height(130) {
                                FestivalDetailView(festival: festival)
                            } else {
                                festivalPreview(festival: festival)
//                                    .toolbar {
//                                        ToolbarItem(placement: .title) {
//                                            Text(festival.name)
//                                                .fontDesign(.rounded)
//                                                .fontWeight(.bold)
//                                                .padding(.horizontal)
//                                        }
//                                    }
                            }
                        }
                        .toolbar {
                            ToolbarItem(placement: .topBarTrailing) {
                                // Close Button
                                Button(role: .close) {
                                    selectedFestival = nil
//                                    detent = .height(130)
                                }
                            }
                        }
                    }
                }
            }
            .presentationDetents([.height(130), .height(285), .large], selection: $detent)
            .presentationBackgroundInteraction(.enabled)
            .interactiveDismissDisabled(true)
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

struct ContentView_Previews: PreviewProvider {
    static var previews: some View {
        ContentView()
            .environmentObject(DataManager())
            .environmentObject(SessionStore())
            .environmentObject(ThemeManager())
            .environmentObject(AppColorManager())
    }
}
