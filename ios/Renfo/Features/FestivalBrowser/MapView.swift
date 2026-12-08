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
    @State private var showCheckIn = false
    @Binding var mapPosition: MapCameraPosition
    var showsSearch = true
    var mapSheetHeight: CGFloat?
    var isMapSheetExpanded = false
    @State private var isCenteredOnUser = false
    @State private var isHybridStyle = false
    @State private var resolvedCoordinates: [Int: CLLocationCoordinate2D] = [:]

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
        GeometryReader { geometry in
            mapContent(viewportSize: geometry.size)
        }
    }

    private func mapContent(viewportSize: CGSize) -> some View {
        Map(position: $mapPosition, selection: $selectedFestival) {
                ForEach(filteredFestivals) { fest in
                    if let coordinate = coordinate(for: fest) {
                        Marker(fest.name,
                               systemImage: favoritesManager.isFavorite(festivalID: fest.id) ? "heart.fill" : "crown.fill",
                               coordinate: coordinate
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
            
        // Recreate MapKit's canvas when its viewport changes. The camera lives
        // in ContentView, so rotation preserves the user's map position.
        .id(viewportSize)
        .task(id: filteredFestivals.map(\.id)) {
            await resolveMissingCoordinates()
        }
        .if(showsSearch) { view in
            view.searchable(text: $searchText)
                .searchToolbarBehavior(.minimize)
        }
          
            .mapStyle(isHybridStyle ? .hybrid(elevation: .realistic) : .standard)
            .mapControls {
                MapCompass()
                MapPitchToggle()
            }
            .overlay(alignment: .topTrailing) {
                if #available(iOS 27.1, *), let mapSheetHeight {
                    MapSheetControlPlacement(
                        sheetHeight: mapSheetHeight,
                        isSheetExpanded: isMapSheetExpanded,
                        mapButtons: mapButtons,
                        checkInButton: checkInButton
                    )
                } else {
                    VStack(spacing: 12) {
                        mapButtons
                        checkInButton
                    }
                    .padding(.top, 15)
                    .padding(.trailing, 10)
                }
            }
            .sheet(isPresented: $showCheckIn) {
                FestivalCheckInView(festivals: dataManager.festivals, selectedFestivalID: selectedFestival?.id)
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
    }

    private var mapButtons: some View {
        VStack(spacing: 8) {
            Button {
                isHybridStyle.toggle()
            } label: {
                Image(systemName: isHybridStyle ? "globe.americas.fill" : "square.2.layers.3d.fill")
                    .frame(width: 44, height: 44)
            }
            .accessibilityIdentifier("festival-map.style")
            .accessibilityLabel("Map style")
            .accessibilityValue(isHybridStyle ? "Satellite" : "Standard")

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
            .accessibilityIdentifier("festival-map.location")
            .accessibilityLabel(isCenteredOnUser ? "Show all festivals" : "Center on my location")
        }
        .glassEffect()
    }

    private var checkInButton: some View {
        Button { showCheckIn = true } label: {
            Image(systemName: "checkmark.seal")
                .frame(width: 44, height: 44)
        }
        .glassEffect()
        .accessibilityIdentifier("festival-map.check-in")
        .accessibilityLabel("Festival check-in")
        .accessibilityHint("Check in at a festival to earn a badge")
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
        if let coordinate = coordinate(for: festival) {
            withAnimation {
                mapPosition = .region(MKCoordinateRegion(
                    center: coordinate,
                    span: MKCoordinateSpan(latitudeDelta: 0.05, longitudeDelta: 0.05)
                ))
            }
        }
    }

    private func coordinate(for festival: Festival) -> CLLocationCoordinate2D? {
        festival.coordinate ?? resolvedCoordinates[festival.id]
    }

    private func resolveMissingCoordinates() async {
        for festival in filteredFestivals where coordinate(for: festival) == nil {
            guard let coordinate = await FestivalPlaceResolver.shared.resolveCoordinate(for: festival) else {
                continue
            }
            await MainActor.run {
                resolvedCoordinates[festival.id] = coordinate
            }
        }
    }
}

/// Keep one placement while the native sheet resizes. Only the Duo side
/// layout follows the sheet; regular phones keep their existing map controls.
@available(iOS 27.1, *)
private struct MapSheetControlPlacement<MapButtons: View, CheckInButton: View>: View {
    @Environment(\.toolbarVerticalEdge) private var edge
    @Environment(\.layoutDirection) private var layoutDirection

    let sheetHeight: CGFloat
    let isSheetExpanded: Bool
    let mapButtons: MapButtons
    let checkInButton: CheckInButton

    var body: some View {
        GeometryReader { proxy in
            if let edge, let rail = statusRail(in: proxy, edge: edge) {
                let topClearance = rail.minYForControls + 96
                let available = max(0, proxy.size.height - topClearance)
                let clearance = min(max(0, sheetHeight) + 12, available)
                ZStack {
                    mapButtons
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: edge == .leading ? .bottomLeading : .bottomTrailing)
                        .padding(edge == .leading ? .leading : .trailing, rail.inset - 22)
                    checkInButton
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: edge == .leading ? .bottomTrailing : .bottomLeading)
                        .padding(edge == .leading ? .trailing : .leading, rail.inset - 22)
                }
                .padding(.bottom, clearance)
                .opacity(isSheetExpanded ? 0 : 1)
                .allowsHitTesting(!isSheetExpanded)
                .accessibilityHidden(isSheetExpanded)
            } else {
                standardControls
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
            }
        }
        .ignoresSafeArea(.container, edges: mapLayoutEdges)
    }

    private var mapLayoutEdges: Edge.Set {
        guard let edge else { return [] }
        return edge == .leading ? [.leading, .bottom] : [.trailing, .bottom]
    }

    private func statusRail(in proxy: GeometryProxy, edge: HorizontalEdge) -> (inset: CGFloat, minYForControls: CGFloat)? {
        let onLeft = (edge == .leading) == (layoutDirection == .leftToRight)
        let width = proxy.size.width
        guard width >= 160 else { return nil }
        let edgeProbe: CGFloat = onLeft ? 32 : width - 32
        let regions = proxy.reservedRegions(kind: .occlusion)
            .map(\.frame)
            .filter { $0.maxX > edgeProbe - 30 && $0.minX < edgeProbe + 30 && $0.minY < proxy.size.height / 2 }
        guard let statusRegion = regions.max(by: { $0.maxY < $1.maxY }) else { return nil }
        let inset = onLeft ? statusRegion.midX : width - statusRegion.midX
        return ((34...66).contains(inset) ? inset : 46, statusRegion.maxY + 12)
    }

    private var standardControls: some View {
        VStack(spacing: 12) {
            mapButtons
            checkInButton
        }
        .padding(.top, 15)
        .padding(.horizontal, 10)
    }
}

// MARK: - Preview Provider
#Preview {
    @Previewable @State var searchText = ""
    @Previewable @State var selectedFestival: Festival? = nil

    @Previewable @State var mapPosition = MapCameraPosition.automatic

    MapView(
        searchText: $searchText,
        selectedFestival: $selectedFestival,
        mapPosition: $mapPosition
    )
    .environmentObject(DataManager())
    .environmentObject(SessionStore())
    .environmentObject(FestivalBadgeStore())
    .environmentObject(ThemeManager())
    .environmentObject(AppColorManager())
}
