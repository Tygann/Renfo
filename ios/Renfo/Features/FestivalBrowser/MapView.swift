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
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @State private var cameraHeading: Double = 0
    @StateObject private var meetups: MeetupStore
    @StateObject private var people: PeopleStore
    private let managesSocialLifecycle: Bool
    private let showsPeopleButton: Bool
    private let tabHybridStyle:Binding<Bool>?
    private let tabShowList:(()->Void)?
    private let tabOpenAccount:(()->Void)?
    private let onCameraSettled: ((MapCamera) -> Void)?
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    
    // Local UI State
    @ObservedObject private var locationManager = LocationManager.shared
    @State private var waitingToCenter = false
    @State private var showCheckIn = false
    @State private var peoplePresentation: PeoplePresentation?
    @State private var pilotOwner: String?
    @Binding var mapPosition: MapCameraPosition
    var showsSearch = true
    var mapSheetGeometry: FestivalMapSheetGeometry?
    var wideMapLayout: WidePhoneMapLayout?
    @State private var isCenteredOnUser = false
    @State private var unifiedHybridStyle=false
    private var isHybridStyle:Bool {
        get {tabHybridStyle?.wrappedValue ?? unifiedHybridStyle}
        nonmutating set {
            if let tabHybridStyle {tabHybridStyle.wrappedValue=newValue}
            else {unifiedHybridStyle=newValue}
        }
    }
    @State private var resolvedCoordinates: [FestivalPlaceLookupKey: CLLocationCoordinate2D] = [:]

    init(searchText: Binding<String>, selectedFestival: Binding<Festival?>,
         mapPosition: Binding<MapCameraPosition>, showsSearch: Bool = true,
         mapSheetGeometry: FestivalMapSheetGeometry? = nil,
         wideMapLayout: WidePhoneMapLayout? = nil,
         meetupStore: MeetupStore? = nil, peopleStore: PeopleStore? = nil,
         managesSocialLifecycle: Bool = true, showsPeopleButton: Bool = true,
         tabHybridStyle:Binding<Bool>?=nil,tabShowList:(()->Void)?=nil,tabOpenAccount:(()->Void)?=nil,
         onCameraSettled: ((MapCamera) -> Void)? = nil) {
        _searchText = searchText
        _selectedFestival = selectedFestival
        _mapPosition = mapPosition
        self.showsSearch = showsSearch
        self.mapSheetGeometry = mapSheetGeometry
        self.wideMapLayout = wideMapLayout
        _meetups = StateObject(wrappedValue: meetupStore ?? MeetupStore())
        _people = StateObject(wrappedValue: peopleStore ?? PeopleStore())
        self.managesSocialLifecycle = managesSocialLifecycle
        self.showsPeopleButton = showsPeopleButton
        self.tabHybridStyle=tabHybridStyle;self.tabShowList=tabShowList;self.tabOpenAccount=tabOpenAccount
        self.onCameraSettled = onCameraSettled
    }

    // Computed Data
    @AppStorage(FestivalCatalogFilter.hideDiscontinuedKey) private var hideDiscontinuedFestivals=false
    private var filteredFestivals: [Festival] {
        FestivalCatalogFilter.visible(dataManager.festivals,query:searchText,hideDiscontinued:hideDiscontinuedFestivals)
    }
    
    @AppStorage("defaultView") private var defaultView: Int = 0
    
    // MARK: - Body
    var body: some View {
        GeometryReader { geometry in
            mapContent(viewportSize: geometry.size)
                .onChange(of: geometry.size) { _, _ in
                    Task { @MainActor in await Task.yield(); locationManager.updateHeadingOrientation() }
                }
        }
        .onAppear { cameraHeading = mapPosition.camera?.heading ?? 0; locationManager.setHeadingActive(scenePhase == .active); people.refresh() }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase == .background)") {
            guard managesSocialLifecycle else { return }
            pilotOwner = nil
            peoplePresentation = nil
            meetups.setOwner(nil)
            people.setOwner(nil)
            guard scenePhase != .background, let owner = sessionStore.userID else { return }
            let availability = try? await FriendsService.execute(FriendCommand(op: "availability"), owner: owner)
            guard !Task.isCancelled, sessionStore.userID == owner, scenePhase != .background else { return }
            if availability?.enabled == true {
                pilotOwner = owner; meetups.setOwner(owner)
                if availability?.peopleEnabled == true { people.setOwner(owner) }
            }
        }
        .onChange(of: scenePhase) { _, phase in
            locationManager.setHeadingActive(phase == .active)
            if phase == .background && managesSocialLifecycle { meetups.stopSharing(); people.suspend() }
        }
        .onChange(of: sessionStore.userID) { _, _ in peoplePresentation = nil }
        .onDisappear {
            locationManager.setHeadingActive(false)
            if managesSocialLifecycle { meetups.stopSharing(); people.suspend() }
        }
    }

    private var tabMapStyleLocationItems: some ToolbarContent {
        ToolbarItemGroup(placement:.primaryAction) {
            // The native accessible label reports the current map style.
            Button(isHybridStyle ? "Map style: Satellite":"Map style: Standard",
                   systemImage:isHybridStyle ? "globe.americas.fill":"map.fill") {isHybridStyle.toggle()}
                .labelStyle(.iconOnly).accessibilityIdentifier("festival-map.style")
                .accessibilityHint("Switch map style")
            Button(isCenteredOnUser ? "Show all festivals":"Center on my location",systemImage:isCenteredOnUser ? "location.fill":"location",action:toggleCenterOnUser)
                .labelStyle(.iconOnly).accessibilityIdentifier("festival-map.location")
        }
    }

    private var tabMapCheckInItem: some ToolbarContent {
        ToolbarItem(placement:.primaryAction) {
            Button("Festival check-in",systemImage:"checkmark.seal") {showCheckIn=true}
                .labelStyle(.iconOnly).accessibilityIdentifier("festival-map.check-in")
                .accessibilityHint("Check in at a festival to earn a badge")
        }
    }

    private func mapContent(viewportSize: CGSize) -> some View {
        #if DEBUG && targetEnvironment(simulator)
        MapReader { proxy in mapCanvas(viewportSize: viewportSize, fixtureProxy: proxy) }
        #else
        mapCanvas(viewportSize: viewportSize, fixtureProxy: nil)
        #endif
    }

    private func mapCanvas(viewportSize: CGSize, fixtureProxy: MapProxy?) -> some View {
        let visibleFestivals=filteredFestivals
        return Map(position: $mapPosition, selection: $selectedFestival) {
                ForEach(visibleFestivals) { fest in
                    if let coordinate = coordinate(for: fest) {
                        Marker(fest.name,
                               systemImage: favoritesManager.isFavorite(festivalID: fest.id) ? "heart.fill" : "crown.fill",
                               coordinate: coordinate
                        )
                        .tag(fest)
                        .tint(fest.festivalStatus == .active ? .green : .red)
                    }
                }
                if let location = locationManager.userLocation, let reading = locationManager.mapHeading,
                   location.horizontalAccuracy >= 0, location.horizontalAccuracy <= 100,
                   abs(location.timestamp.timeIntervalSinceNow) < 30 {
                    Annotation("", coordinate: location.coordinate, anchor: .center) {
                        LocalMapHeadingBeam(reading: reading, cameraHeading: cameraHeading)
                            .allowsHitTesting(false).accessibilityHidden(true)
                    }
                }
                ForEach(people.owner != nil && people.owner == sessionStore.userID ? people.markers : []) { marker in
                    if let coordinate = marker.coordinate {
                        Annotation(marker.member.alias, coordinate: coordinate, anchor: .center) {
                            Button { peoplePresentation = .person(marker.id) } label: {
                                MeetupPortrait(member: marker.member).frame(width: 42, height: 42)
                                    .overlay(Circle().strokeBorder(.white, lineWidth: 2))
                            }.buttonStyle(.plain).accessibilityLabel("\(marker.member.alias), approximate location")
                                .accessibilityIdentifier("people.pin.\(marker.id)")
                        }
                    }
                }
                ForEach(meetups.owner != nil && meetups.owner == sessionStore.userID ? meetups.markers : []) { marker in
                    if let coordinate = marker.coordinate {
                        Annotation(marker.member.alias, coordinate: coordinate, anchor: .center) {
                            Button { peoplePresentation = .partyPerson(marker.id) } label: {
                                MeetupPortrait(member: marker.member).frame(width: 38, height: 38)
                                    .overlay(Circle().strokeBorder(.white, lineWidth: 2))
                            }.buttonStyle(.plain).accessibilityLabel("\(marker.member.alias), approximate location")
                        }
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
        .onMapCameraChange(frequency: .continuous) { context in
            if abs(context.camera.heading - cameraHeading) > 0.5 { cameraHeading = context.camera.heading }
        }
        .onMapCameraChange(frequency: .onEnd) { context in
            onCameraSettled?(context.camera)
        }
        #if DEBUG && targetEnvironment(simulator)
        .overlay(alignment: .topLeading) {
            if UITestFixtures.enabled, UITestFixtures.scenario == "people-granted-map",
               let coordinate = people.markers.first?.coordinate,
               let point = fixtureProxy?.convert(coordinate, to: .global) {
                Text("Map avatar projection").font(.caption2)
                    .accessibilityIdentifier("ui.people-pin-projection")
                    .accessibilityValue("\(people.markers.count),\(point.x),\(point.y)")
                    .padding(2).background(.regularMaterial)
                    .allowsHitTesting(false)
            }
            if UITestFixtures.enabled,UITestFixtures.scenario == "festival-filter-map" {
                // Inspect the same visible, coordinate-bearing collection that
                // drives the actual MapKit Marker ForEach, not a stubbed map.
                Text("Visible map festivals").font(.caption2)
                    .accessibilityIdentifier("ui.map.catalog-members")
                    .accessibilityValue(fixtureCatalogMarkerIDs(visibleFestivals))
                    .padding(2).background(.regularMaterial).allowsHitTesting(false)
            }
        }
        #endif
        .task(id: filteredFestivals.map { FestivalPlaceResolver.shared.lookupKey(for: $0) }) {
            await resolveMissingCoordinates()
        }
        .onChange(of: locationManager.userLocation) { _, location in
            if waitingToCenter, location != nil {
                waitingToCenter = false
                centerOnUser()
            }
        }
        .onChange(of: locationManager.requestingLocation) { _, requesting in
            if !requesting && locationManager.catalogCoordinate == nil { waitingToCenter = false }
        }
        .onAppear { locationManager.refreshLocation() }
        .onDisappear { waitingToCenter = false }
        .if(showsSearch) { view in
            view.searchable(text: $searchText)
                .searchToolbarBehavior(.minimize)
        }
          
            .mapStyle(isHybridStyle ? .hybrid(elevation: .realistic) : .standard)
            .mapControls {
                MapCompass()
                MapPitchToggle()
            }
            .toolbar {
                if let tabShowList,let tabOpenAccount {
                    // The system adapts this single native toolbar to the
                    // ordinary top bar or Duo side rail. Unified uses overlays.
                    RenfoTabAccountToolbarItem(action:tabOpenAccount)
                    ToolbarItem(placement:.primaryAction) {
                        Button("Show Festival List",systemImage:"list.bullet",action:tabShowList)
                            .labelStyle(.iconOnly).accessibilityIdentifier("tabs.festival.list")
                    }
                    // Fixed gaps look correct horizontally but consume scarce
                    // vertical rail space. Keep the system's own rail spacing.
                    if #available(iOS 27.1, *) {
                        ToolbarSpacer(.fixed,placement:.primaryAction)
                            .axisBehavior(.horizontalOnly)
                        tabMapStyleLocationItems
                            .visibilityPriority(.high)
                        ToolbarSpacer(.fixed,placement:.primaryAction)
                            .axisBehavior(.horizontalOnly)
                        tabMapCheckInItem
                            .visibilityPriority(.high)
                    } else {
                        ToolbarSpacer(.fixed,placement:.primaryAction)
                        tabMapStyleLocationItems
                        ToolbarSpacer(.fixed,placement:.primaryAction)
                        tabMapCheckInItem
                    }
                }
            }
            .overlay(alignment: .topTrailing) {
                if tabShowList != nil {
                    EmptyView()
                } else if #available(iOS 27.1, *), let mapSheetGeometry {
                    MapSheetControlPlacement(
                        sheetGeometry: mapSheetGeometry,
                        wideMapLayout: wideMapLayout,
                        mapButtons: mapButtons,
                        checkInButton: checkInButton,
                        friendsButton: friendsButton
                    )
                } else {
                    VStack(alignment: .trailing, spacing: 12) {
                        mapButtons
                        HStack(spacing: 12) { friendsButton; checkInButton }
                    }
                    .padding(.top, 15)
                    .padding(.trailing, 10)
                }
            }
            .overlay(alignment: .top) {
                if (meetups.owner != nil && meetups.owner == sessionStore.userID && meetups.hasActiveOrPendingSharing) ||
                   (people.owner != nil && people.owner == sessionStore.userID && people.hasActiveOrPendingSharing) {
                    Button("Stop Sharing", systemImage: "location.slash") {
                        if meetups.owner == sessionStore.userID && meetups.hasActiveOrPendingSharing { meetups.stopSharing() }
                        if people.owner == sessionStore.userID && people.hasActiveOrPendingSharing { people.stop() }
                    }
                        .buttonStyle(.glass).accessibilityIdentifier("festival-map.stop-sharing").padding(8)
                }
            }
            .sheet(isPresented: $showCheckIn) {
                FestivalCheckInView(festivals: dataManager.festivals, discoverNearby: true,
                                    catalogLoading: dataManager.isLoading, catalogError: dataManager.loadErrorMessage,
                                    retryCatalog: { await dataManager.fullRefresh() })
            }
            .sheet(item: $peoplePresentation) { presentation in
                MeetupHomeView(store: meetups, people: people, presentation: presentation,
                               managesOwner: managesSocialLifecycle)
                    .presentationDetents([.medium, .large])
                    .presentationDragIndicator(.visible)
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
                    waitingToCenter = false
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

            Button(action:toggleCenterOnUser) {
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

    @ViewBuilder private var friendsButton: some View {
        if showsPeopleButton && pilotOwner != nil && pilotOwner == sessionStore.userID {
            Button { peoplePresentation = .home } label: {
                Image(systemName: "person.2").font(.system(size: 20, weight: .medium)).frame(width: 48, height: 48)
            }
            .glassEffect()
            .accessibilityIdentifier("festival-map.friends")
            .accessibilityLabel("People")
        }
    }

    // MARK: - Map Position Functions
    private func toggleCenterOnUser() {
        withAnimation {
            if isCenteredOnUser {
                mapPosition = .automatic
            } else {
                if locationManager.catalogCoordinate != nil {
                    centerOnUser()
                } else {
                    locationManager.refreshLocation(allowPrompt: true)
                    waitingToCenter = locationManager.requestingLocation
                    if locationManager.catalogCoordinate != nil { centerOnUser() }
                }
            }
            selectedFestival=nil
        }
    }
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

    #if DEBUG && targetEnvironment(simulator)
    private func fixtureCatalogMarkerIDs(_ visible:[Festival])->String {
        visible.filter{coordinate(for:$0) != nil}.map(\.id).sorted().map{String($0)}.joined(separator:",")
    }
    #endif

    private func coordinate(for festival: Festival) -> CLLocationCoordinate2D? {
        if let published = festival.coordinate, CLLocationCoordinate2DIsValid(published) { return published }
        return resolvedCoordinates[FestivalPlaceResolver.shared.lookupKey(for: festival)]
    }

    @MainActor private func resolveMissingCoordinates() async {
        let validKeys = Set(dataManager.festivals.map { FestivalPlaceResolver.shared.lookupKey(for: $0) })
        resolvedCoordinates = resolvedCoordinates.filter { validKeys.contains($0.key) }
        for festival in filteredFestivals where coordinate(for: festival) == nil {
            guard !Task.isCancelled else { return }
            let key = FestivalPlaceResolver.shared.lookupKey(for: festival)
            guard let coordinate = await FestivalPlaceResolver.shared.resolveCoordinate(for: festival) else { continue }
            guard !Task.isCancelled else { return }
            resolvedCoordinates[key] = coordinate
        }
    }
}

/// Anchor controls to the native sheet's rendered top in the same window.
@available(iOS 27.1, *)
private struct MapSheetControlPlacement<MapButtons: View, CheckInButton: View, FriendsButton: View>: View {
    @Environment(\.toolbarVerticalEdge) private var presentingToolbarEdge
    @Environment(\.layoutDirection) private var layoutDirection

    let sheetGeometry: FestivalMapSheetGeometry
    let wideMapLayout: WidePhoneMapLayout?
    let mapButtons: MapButtons
    let checkInButton: CheckInButton
    let friendsButton: FriendsButton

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
                            friendsButton.position(x: viewport.size.width - rail.centerX + (onLeft ? -60 : 60), y: bottom - 22)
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
                VStack(alignment: .trailing, spacing: 12) {
                    mapButtons
                    HStack(spacing: 12) { friendsButton; checkInButton }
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
                    if sheet.maxY - 100 >= 24 { friendsButton.position(x: checkInX, y: sheet.maxY - 100) }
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
                    friendsButton.position(x: layoutDirection == .leftToRight ? left + 60 : right - 60, y: bottom - 22)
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

/// Decorative local compass fan; the native UserAnnotation remains the dot.
private struct LocalMapHeadingBeam: View {
    let reading: MapHeadingReading
    let cameraHeading: Double
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            if let angle = reading.relativeAngle(cameraHeading: cameraHeading, now: context.date) {
                BeamShape()
                    .fill(RadialGradient(colors: [.blue.opacity(0.28), .blue.opacity(0.04), .clear], center: .center, startRadius: 7, endRadius: 35))
                    .frame(width: 70, height: 70)
                    .rotationEffect(.degrees(angle))
            } else { Color.clear.frame(width: 70, height: 70) }
        }
    }
    private struct BeamShape: Shape {
        func path(in rect: CGRect) -> Path {
            let center = CGPoint(x: rect.midX, y: rect.midY)
            let radius = min(rect.width, rect.height) / 2
            var path = Path()
            path.move(to: CGPoint(x: center.x - 4, y: center.y - 7))
            path.addArc(center: center, radius: radius, startAngle: .degrees(-120), endAngle: .degrees(-60), clockwise: false)
            path.addLine(to: CGPoint(x: center.x + 4, y: center.y - 7))
            path.closeSubpath()
            return path
        }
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
