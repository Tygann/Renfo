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
    var mapSheetGeometry: FestivalMapSheetGeometry?
    var wideMapLayout: WidePhoneMapLayout?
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
                if #available(iOS 27.1, *), let mapSheetGeometry {
                    MapSheetControlPlacement(
                        sheetGeometry: mapSheetGeometry,
                        wideMapLayout: wideMapLayout,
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
        VStack(spacing: 0) {
            Button {
                isHybridStyle.toggle()
            } label: {
                Image(systemName: isHybridStyle ? "globe.americas.fill" : "map.fill")
                    .font(.system(size: 19, weight: .medium))
                    .frame(width: 48, height: 48)
                    .contentShape(Rectangle())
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
                    .font(.system(size: 19, weight: .medium))
                    .frame(width: 48, height: 48)
                    .contentShape(Rectangle())
            }
            .accessibilityIdentifier("festival-map.location")
            .accessibilityLabel(isCenteredOnUser ? "Show all festivals" : "Center on my location")
        }
        .glassEffect(.regular, in: .capsule)
    }

    private var checkInButton: some View {
        Button { showCheckIn = true } label: {
            Image(systemName: "checkmark.seal")
                .font(.system(size: 20, weight: .medium))
                .frame(width: 48, height: 48)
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

/// Anchor controls to the native sheet's rendered top in the same window.
@available(iOS 27.1, *)
private struct MapSheetControlPlacement<MapButtons: View, CheckInButton: View>: View {
    @Environment(\.toolbarVerticalEdge) private var presentingToolbarEdge
    @Environment(\.layoutDirection) private var layoutDirection

    let sheetGeometry: FestivalMapSheetGeometry
    let wideMapLayout: WidePhoneMapLayout?
    let mapButtons: MapButtons
    let checkInButton: CheckInButton

    var body: some View {
        GeometryReader { proxy in
            if let wideMapLayout {
                GeometryReader { viewport in
                    wideControls(in: viewport, layout: wideMapLayout)
                }
                .ignoresSafeArea(.container, edges: .horizontal)
                .transaction { $0.animation = nil }
            } else if let onLeft = railSide(in: proxy) {
                GeometryReader { viewport in
                    if let sheetFrame = sheetGeometry.frame {
                        let rail = rail(in: viewport, onLeft: onLeft)
                        let frame = viewport.frame(in: .global)
                        let bottom = min(viewport.size.height, sheetFrame.minY - frame.minY) - 12
                        let clearance = bottom - rail.top - 96
                        if clearance > 0 {
                            let visibility = min(1, clearance / 20)
                            mapButtons.position(x: rail.centerX, y: bottom - 48)
                                .opacity(visibility)
                                .allowsHitTesting(visibility > 0.5)
                                .accessibilityHidden(visibility <= 0.5)
                            checkInButton.position(x: viewport.size.width - rail.centerX, y: bottom - 22)
                                .opacity(visibility)
                                .allowsHitTesting(visibility > 0.5)
                                .accessibilityHidden(visibility <= 0.5)
                        }
                    }
                }
                // Align to the physical island rather than inset the controls
                // a second time from the map's already inset layout.
                .ignoresSafeArea(.container, edges: .horizontal)
                .transaction { $0.animation = nil }
            } else {
                VStack(spacing: 12) {
                    mapButtons
                    checkInButton
                }
                .padding(.top, 15)
                .padding(.trailing, 10)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
            }
        }
    }

    @ViewBuilder
    private func wideControls(in viewport: GeometryProxy, layout: WidePhoneMapLayout) -> some View {
        if let sheetFrame = sheetGeometry.frame {
            let bounds = viewport.frame(in: .global)
            let width = viewport.size.width
            let height = viewport.size.height
            let sheet = sheetFrame.offsetBy(dx: -bounds.minX, dy: -bounds.minY)
            if layout.isLandscape {
                // The side column leaves the status rail and bottom of the map
                // available throughout the drag. Neither control needs to ride it.
                let panelOnLeft = sheet.midX < width / 2
                let sideRail = rail(in: viewport, onLeft: !panelOnLeft)
                let gap: CGFloat = 12
                let checkInX = panelOnLeft ? sheet.maxX + gap + 22 : sheet.minX - gap - 22
                if checkInX >= 22 && checkInX <= width - 22 {
                    // The sheet bottom stays fixed as its top moves. Use the
                    // compact toolbar’s centerline, not the live Account row.
                    checkInButton.position(x: checkInX, y: sheet.maxY - 40)
                }
                mapButtons.position(
                    x: layout.mapControlsCenterX(in: width, onLeft: !panelOnLeft),
                    y: max(100, sideRail.top + 12) + 48
                )
            } else {
                // The bottom panel spans the map. Both controls travel with
                // its rendered top, then fade out as the panel reaches them.
                let bottom = min(height, sheet.minY) - 12
                let clearance = bottom - 96
                if clearance > 0 {
                    let visibility = min(1, clearance / 20)
                    let left = max(34, sheet.minX + 34)
                    let right = min(width - 34, sheet.maxX - 34)
                    mapButtons.position(
                        x: layout.mapControlsCenterX(in: width, onLeft: layoutDirection == .rightToLeft),
                        y: bottom - 48
                    )
                        .opacity(visibility)
                        .allowsHitTesting(visibility > 0.5)
                        .accessibilityHidden(visibility <= 0.5)
                    checkInButton.position(x: layoutDirection == .leftToRight ? left : right, y: bottom - 22)
                        .opacity(visibility)
                        .allowsHitTesting(visibility > 0.5)
                        .accessibilityHidden(visibility <= 0.5)
                }
            }
        }
    }

    private func sideRegions(in proxy: GeometryProxy) -> [CGRect] {
        let width = proxy.size.width
        return proxy.reservedRegions(kind: .occlusion, layoutDirectionBehavior: .fixed)
            .map(\.frame)
            .filter { frame in
                frame.midY < proxy.size.height / 2
                    && min(abs(frame.midX), abs(width - frame.midX)) <= 110
            }
    }

    private func railSide(in proxy: GeometryProxy) -> Bool? {
        let edge = sheetGeometry.toolbarEdge ?? presentingToolbarEdge
        return edge.map { ($0 == .leading) == (layoutDirection == .leftToRight) }
            ?? sideRegions(in: proxy).max { $0.width < $1.width }.map { $0.midX < proxy.size.width / 2 }
    }

    private func rail(in proxy: GeometryProxy, onLeft: Bool) -> (centerX: CGFloat, top: CGFloat) {
        let width = proxy.size.width
        let regions = sideRegions(in: proxy)
            .filter { ($0.midX < width / 2) == onLeft }
        // Follow the upper hardware island for X. Lower occlusions can
        // reserve extra width, but still determine the vertical clearance.
        let island = regions.min { $0.midY < $1.midY }
        let fallbackX: CGFloat = onLeft ? 52 : width - 52
        let centerX = min(max(island?.midX ?? fallbackX, 22), max(22, width - 22))
        let clearanceTop = regions.map(\.maxY).max() ?? 0
        return (centerX, clearanceTop + 8)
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
