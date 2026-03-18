// MapView.swift

import SwiftUI
import MapKit

// MARK: - Map View
struct MapView: View {
    // Bindings from ContentView
    @Binding var searchText: String
    @Binding var selectedFestival: Festival?

    // Environment & Managers
    @EnvironmentObject var dataManager: DataManager
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    
    // Local UI State
    @StateObject private var locationManager = LocationManager()
    @State private var mapPosition = MapCameraPosition.automatic
    @State private var isCenteredOnUser = false
    @State private var isHybridStyle = false

    // Computed Data
    private var filteredFestivals: [Festival] {
        if searchText.isEmpty { return dataManager.festivals }
        return dataManager.festivals.filter {
            $0.name.localizedCaseInsensitiveContains(searchText)
        }
    }
    
    @AppStorage("defaultView") private var defaultView: Int = 0
    
    // MARK: - Body
    var body: some View {
//        NavigationStack {
            Map(position: $mapPosition, selection: $selectedFestival) {
                ForEach(filteredFestivals) { fest in
                    if let lat = fest.latitude, let lon = fest.longitude {
                        Marker(fest.name,
                               //                           systemImage: "crown.fill",
                               systemImage: favoritesManager.isFavorite(festivalID: fest.id) ? "heart.fill" : "crown.fill",
                               coordinate: .init(latitude: lat, longitude: lon)
                        )
                        .tag(fest)
                        .tint(fest.festivalStatus == .active ? .green : .red)
                    }
                }
                UserAnnotation()
                    .mapItemDetailSelectionAccessory(.callout)
            }
            
//            .if(defaultView == 1) { view in
//                view.toolbar {
//                    ToolbarSpacer(.flexible, placement: .bottomBar)
//                    // Search Button
//                    DefaultToolbarItem(kind: .search, placement: .automatic)
//                }
//             
//            }
            
            //        // Unified View
            //        .toolbar {
            //            // Search Bar
            //            DefaultToolbarItem(kind: .search, placement: .bottomBar)
            //
            //            ToolbarSpacer(.flexible, placement: .bottomBar)
            //
            //            // Options Button
            //            ToolbarItem(placement: .bottomBar) {
            ////                optionsMenu
            //            }
            //
            //            ToolbarSpacer(.fixed, placement: .bottomBar)
            //
            //            // Settings Button
            //            ToolbarItem(placement: .bottomBar) {
            //                Button(action: {
            ////                    showSettingsView.toggle()
            //                }) {
            //                    Image(systemName: "person.crop.circle.fill")
            //                        .symbolRenderingMode(.palette)
            //                        .foregroundStyle(.primary, .clear)
            //                        .scaleEffect(1.5)
            //                }
            //            }
            //        }
            
            .searchable(text: $searchText)
//            .searchPresentationToolbarBehavior(.avoidHidingContent)
            .searchToolbarBehavior(.minimize)
          
            .mapStyle(isHybridStyle ? .hybrid(elevation: .realistic) : .standard)
            .mapControls {
                MapCompass()
                MapPitchToggle()
            }
            .overlay(alignment: .topTrailing) {
                VStack(spacing: 8) {
                    Button {
                        isHybridStyle.toggle()
                    } label: {
                        Image(systemName: isHybridStyle ? "globe.americas.fill" : "square.2.layers.3d.fill")
                            .frame(width: 44, height: 44)
                    }
                    
                    Button {
                        withAnimation {
                            if isCenteredOnUser {
                                mapPosition = .automatic
                            } else {
                                centerOnUser()
                            }
                            selectedFestival = nil
                        }
                    } label: {
                        Image(systemName: isCenteredOnUser ? "location.fill" : "location")
                            .frame(width: 44, height: 44)
                    }
                }
                .glassEffect()
                .padding(.top, 15)
                .padding(.trailing, 10)
            }
            .onChange(of: mapPosition) { _, newMapPosition in
                //            withAnimation {
                updateCenteredOnUser()
                //            }
            }
            //        .onChange(of: selectedFestival) { _, newFestival in
            //            if newFestival != nil {
            //                withAnimation(.smooth(duration: 0.1)) {
            //                  centerOnFestival(newFestival)
            //                }
            //            }
            //        }
            .onChange(of: selectedFestival) { oldFestival, newFestival in
                if let festival = newFestival {
                    centerOnFestival(festival) // Only call when a festival is selected
                }
            }
//        }
    }

    // MARK: - Map Position Functions
    private func centerOnUser() {
        guard let loc = locationManager.userLocation else { return }
        withAnimation {
            mapPosition = .region(.init(center: loc.coordinate, span: .init(latitudeDelta: 5, longitudeDelta: 5)))
            isCenteredOnUser = true
        }
    }

    private func updateCenteredOnUser() {
        guard let loc = locationManager.userLocation else { return }
        let region = MKCoordinateRegion(center: loc.coordinate, span: .init(latitudeDelta: 5, longitudeDelta: 5))
        withAnimation {
            isCenteredOnUser = (mapPosition == .region(region))
        }
    }
    
    private func centerOnFestival(_ festival: Festival) {
//        selectedFestival = festival
        if let latitude = festival.latitude, let longitude = festival.longitude {
            withAnimation {
                mapPosition = .region(MKCoordinateRegion(
                    center: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
                    span: MKCoordinateSpan(latitudeDelta: 0.05, longitudeDelta: 0.05)
                ))
            }
        }
    }
}

// MARK: - Preview Provider
#Preview {
    @Previewable @State var searchText = ""
    @Previewable @State var selectedFestival: Festival? = nil

    MapView(
        searchText: $searchText,
        selectedFestival: $selectedFestival
    )
    .environmentObject(DataManager())
    .environmentObject(SessionStore())
    .environmentObject(ThemeManager())
    .environmentObject(AppColorManager())
}
