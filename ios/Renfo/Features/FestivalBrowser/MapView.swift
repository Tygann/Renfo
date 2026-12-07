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
            .accessibilityLabel("Map style")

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

/// The map stays edge to edge. Only place buttons in the side strip when the
/// system exposes an occlusion there and the collapsed sheet leaves enough room.
@available(iOS 27.1, *)
private struct MapSheetControlPlacement<MapButtons: View, CheckInButton: View>: View {
    @Environment(\.toolbarVerticalEdge) private var edge
    @Environment(\.layoutDirection) private var layoutDirection

    @State private var placement: Placement?

    let sheetHeight: CGFloat
    let mapButtons: MapButtons
    let checkInButton: CheckInButton

    private struct Placement: Equatable, Sendable {
        let map: CGPoint
        let checkIn: CGPoint
    }

    var body: some View {
        let edge = edge
        let layoutDirection = layoutDirection
        let sheetHeight = sheetHeight
        return ZStack(alignment: .topTrailing) {
            Color.clear
                .onGeometryChange(for: Placement?.self) { proxy in
                    Self.measuredPlacement(
                        in: proxy, edge: edge, layoutDirection: layoutDirection, sheetHeight: sheetHeight
                    )
                } action: { placement in
                    self.placement = placement
                }
                .ignoresSafeArea(.container, edges: fullWidthEdges)
                .allowsHitTesting(false)
                .accessibilityHidden(true)

            if edge != nil, let placement {
                GeometryReader { _ in
                    mapButtons.position(placement.map)
                    checkInButton.position(placement.checkIn)
                }
                .ignoresSafeArea(.container, edges: fullWidthEdges)
            } else {
                standardControls
            }
        }
    }

    private var fullWidthEdges: Edge.Set {
        guard let edge else { return [] }
        return edge == .leading ? .leading : .trailing
    }

    private nonisolated static func measuredPlacement(
        in proxy: GeometryProxy,
        edge: HorizontalEdge?,
        layoutDirection: LayoutDirection,
        sheetHeight: CGFloat
    ) -> Placement? {
        guard let edge, proxy.size.width >= 160 else { return nil }

        let onLeft = (edge == .leading) == (layoutDirection == .leftToRight)
        let width = proxy.size.width
        let edgeProbe: CGFloat = onLeft ? 32 : width - 32
        // Align to the bottommost obstruction in the top rail (the status
        // pill), rather than to the physical edge of the display.
        let railRegions = proxy.reservedRegions(kind: .occlusion)
            .map(\.frame)
            .filter { $0.maxX > edgeProbe - 30 && $0.minX < edgeProbe + 30 && $0.minY < proxy.size.height / 2 }
        guard let statusRegion = railRegions.max(by: { $0.maxY < $1.maxY }) else { return nil }
        let regionInset = onLeft ? statusRegion.midX : width - statusRegion.midX
        let railInset = (34...66).contains(regionInset) ? regionInset : 46
        let mapX = onLeft ? railInset : width - railInset
        let checkInX = onLeft ? width - railInset : railInset

        // The 96-point stack and 44-point check-in share a bottom edge.
        // In the compact and browsing detents that edge follows the sheet.
        let controlsBottom = proxy.size.height - sheetHeight - 16
        guard controlsBottom - 96 >= statusRegion.maxY + 12 else { return nil }
        return Placement(
            map: CGPoint(x: mapX, y: controlsBottom - 48),
            checkIn: CGPoint(x: checkInX, y: controlsBottom - 22)
        )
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
