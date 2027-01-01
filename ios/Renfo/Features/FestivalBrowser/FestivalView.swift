// FestivalViewU.swift

import SwiftUI
import UIKit
import Combine
import CoreLocation
import SDWebImageSwiftUI

struct FestivalView: View {
    // Bindings from ContentView
    @Binding var searchText: String
    @Binding var detailFestival: Festival?
    @Binding var festivalLink: FestivalLink?
    private let isMapSheet: Bool
    private let isCompactMapSheet: Bool
    private let usesWidePhoneMapSheet: Bool
    private let mapSheetGeometry: FestivalMapSheetGeometry?
    private let onSearchActivated: () -> Void

    init(
        searchText: Binding<String>,
        detailFestival: Binding<Festival?>,
        festivalLink: Binding<FestivalLink?> = .constant(nil),
        isMapSheet: Bool = false,
        isCompactMapSheet: Bool = false,
        usesWidePhoneMapSheet: Bool = false,
        mapSheetGeometry: FestivalMapSheetGeometry? = nil,
        onSearchActivated: @escaping () -> Void = {}
    ) {
        _searchText = searchText; _detailFestival = detailFestival; _festivalLink = festivalLink
        self.isMapSheet = isMapSheet
        self.isCompactMapSheet = isCompactMapSheet
        self.usesWidePhoneMapSheet = usesWidePhoneMapSheet
        self.mapSheetGeometry = mapSheetGeometry
        self.onSearchActivated = onSearchActivated
        _catalogLocation = State(initialValue: CatalogLocationSnapshot(
            coordinate: LocationManager.shared.catalogCoordinate,
            requesting: LocationManager.shared.requestingLocation,
            authorization: LocationManager.shared.catalogAuthorization
        ))
    }

    // Environment & Managers
    @EnvironmentObject var dataManager: DataManager
    @EnvironmentObject private var sessionStore: SessionStore
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    // Observe only catalog-relevant values below, never the manager's
    // objectWillChange (which also publishes live compass/heading changes).
    private let locationManager = LocationManager.shared
    @State private var catalogLocation: CatalogLocationSnapshot
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL
    @State private var distanceAlert: DistanceAlert?
    @State private var distanceFeedbackArmed=false

    // Local UI State
    @State private var viewMode: ViewMode = ViewMode.loadFromUserDefaults()
    @AppStorage("groupOption") private var groupOptionRaw: String = GroupOption.none.rawValue
    private var groupOption: GroupOption {
        get { GroupOption(rawValue: groupOptionRaw) ?? .none }
        set { groupOptionRaw = newValue.rawValue }
    }
    @AppStorage("sortOption") private var sortOptionRaw: String = SortOption.name.rawValue
    private var sortOption: SortOption {
        get { SortOption(rawValue: sortOptionRaw) ?? .name }
        set { sortOptionRaw = newValue.rawValue }
    }
//    @State private var showActiveIndicator = UserDefaults.standard.bool(forKey: "showActiveIndicator")
    @AppStorage("showActiveIndicator") private var showActiveIndicator = false
    @AppStorage(FestivalCatalogFilter.hideDiscontinuedKey) private var hideDiscontinuedFestivals=false
    @State private var showCreateView = false
    @State private var showAccountView = false
    @State private var showSettingsView = false
    @State private var searchPresented = false
    @FocusState private var wideSearchFocused: Bool

    @Namespace var animation
    
    /// An equatable projection of the location state actually used by the
    /// browser, so repeated GPS fixes or compass changes cannot replace
    /// the toolbar's active native menu.
    private struct CatalogLocationSnapshot: Equatable {
        let latitude: CLLocationDegrees?
        let longitude: CLLocationDegrees?
        let requesting: Bool
        let authorization: CLAuthorizationStatus

        init(coordinate: CLLocationCoordinate2D?, requesting: Bool,authorization:CLAuthorizationStatus) {
            latitude = coordinate?.latitude
            longitude = coordinate?.longitude
            self.requesting = requesting
            self.authorization=authorization
        }

        var coordinate: CLLocationCoordinate2D? {
            guard let latitude, let longitude else { return nil }
            return CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
        }
    }

    private var catalogCoordinate: CLLocationCoordinate2D? {
        // Read the observed state even when no location is available. A
        // nonobservable manager guard first would skip this dependency while
        // showing name order, so the first recovered fix would not invalidate
        // the List after the inline status row was removed. Check current
        // permission/freshness too: the snapshot cannot expose revoked data.
        guard let coordinate = catalogLocation.coordinate,
              locationManager.catalogCoordinate != nil else { return nil }
        return coordinate
    }

    private func syncCatalogLocation() {
        guard sortOption == .distance else { return }
        let next = CatalogLocationSnapshot(coordinate: locationManager.catalogCoordinate,
                                           requesting: locationManager.requestingLocation,
                                           authorization:locationManager.catalogAuthorization)
        if catalogLocation != next { catalogLocation = next }
        finishExplicitDistanceAttempt()
    }

    // Computed Data
    private var festivals: [Festival] { dataManager.festivals }
    private var favoriteFestivalIDs: Set<Int> { favoritesManager.favorites }
    private var displayedSections: [FestivalSection] {
        let sortedFestivals = sortedFestivals(for: filteredFestivals)

        switch groupOption {
        case .none:
            return [FestivalSection(title: "", festivals: sortedFestivals)]
        case .state:
            return Dictionary(grouping: sortedFestivals, by: \.stateName)
                .map { FestivalSection(title: $0.key, festivals: $0.value) }
                .sorted { $0.title < $1.title }
        case .status:
            return Dictionary(grouping: sortedFestivals) { $0.festivalStatus.rawValue }
                .map { FestivalSection(title: $0.key, festivals: $0.value) }
                .sorted {
                    (FestivalSection.statusOrder[$0.title] ?? 99, $0.title) <
                    (FestivalSection.statusOrder[$1.title] ?? 99, $1.title)
                }
        case .favorite:
            return Dictionary(grouping: sortedFestivals) {
                favoriteFestivalIDs.contains($0.id) ? "Favorites" : "Others"
            }
            .map { FestivalSection(title: $0.key, festivals: $0.value) }
            .sorted { $0.title < $1.title }
        }
    }

    // MARK: - Body
    @ViewBuilder private var accountToolbarImage: some View {
        if let url = sessionStore.avatarURL {
            AsyncImage(url: url) { phase in
                if let image = phase.image {
                    image.resizable().scaledToFill()
                } else {
                    Image(systemName: "person.crop.circle.fill").resizable().scaledToFit()
                }
            }
            .frame(width: 44, height: 44)
            .clipShape(Circle())
        } else {
            Image(systemName: "person.crop.circle.fill")
                .symbolRenderingMode(.palette)
                .foregroundStyle(.primary, .clear)
                .font(.system(size: 26))
                .frame(width: 44, height: 44)
        }
    }

    private func accountToolbarItem(placement: ToolbarItemPlacement = .primaryAction) -> some ToolbarContent {
        ToolbarItem(placement: placement) {
            Button(action: {
                showSettingsView.toggle()
            }) {
                accountToolbarImage
            }
            .buttonStyle(.plain)
            .glassEffect(.regular.interactive(), in: .circle)
            .accessibilityIdentifier("festival-browser.account")
            .accessibilityLabel("Account")
            .accessibilityHint("Open account and settings")
        }
        .sharedBackgroundVisibility(.hidden)
    }

    private var searchPlacement: SearchFieldPlacement {
        isMapSheet ? .navigationBarDrawer(displayMode: .always) : .navigationBarDrawer
    }

    // Keep the native field and buttons together as one principal toolbar item.
    // A separate searchable item can relocate to the bottom as the sheet expands.
    private var wideSheetHeader: some View {
        HStack(spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(.secondary)
                    .accessibilityHidden(true)
                TextField("Search", text: $searchText)
                    .textFieldStyle(.plain)
                    .focused($wideSearchFocused)
                    .submitLabel(.search)
                    .accessibilityIdentifier("festival-browser.wide-search")
                if wideSearchFocused || !searchText.isEmpty {
                    Button {
                        searchText = ""
                        wideSearchFocused = false
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(.secondary)
                            .frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Clear search")
                }
            }
            .padding(.leading, 12)
            .padding(.trailing, wideSearchFocused || !searchText.isEmpty ? 0 : 12)
            .frame(minHeight: 44)
            .glassEffect(.regular, in: .capsule)
            .layoutPriority(1)

            if !isCompactMapSheet && !wideSearchFocused {
                optionsMenu
                    .frame(width: 44, height: 44)
                    .glassEffect(.regular.interactive(), in: .circle)
            }

            Button {
                wideSearchFocused = false
                showSettingsView = true
            } label: {
                accountToolbarImage
            }
            .buttonStyle(.plain)
            .glassEffect(.regular.interactive(), in: .circle)
            .accessibilityIdentifier("festival-browser.account")
            .accessibilityLabel("Account")
            .accessibilityHint("Open account and settings")
        }
    }

    private var placesCachedWarningAfterResults: Bool {
        // A refresh failure with usable cached data must not occupy the
        // entire searchable viewport (especially at accessibility sizes).
        // Keep full error/retry material reachable after the actual results.
        !festivals.isEmpty && (searchPresented || wideSearchFocused ||
            !FestivalCatalogFilter.normalizedQuery(searchText).isEmpty)
    }

    var body: some View {
        NavigationStack {
            List {
                if !isCompactMapSheet || searchPresented || wideSearchFocused || !searchText.isEmpty {
                    if let error = dataManager.loadErrorMessage, !placesCachedWarningAfterResults {
                        festivalLoadError(error)
                    }
                    if festivals.isEmpty && dataManager.isLoading {
                        ProgressView("Loading festivals…")
                            .frame(maxWidth: .infinity)
                            .listRowBackground(Color.clear)
                    } else if !festivals.isEmpty || dataManager.loadErrorMessage == nil {
                        if filteredFestivals.isEmpty {
                            catalogEmptyState.listRowBackground(Color.clear)
                        } else {
                            if viewMode == .list { festivalList } else { festivalGrid }
                        }
                        if let error = dataManager.loadErrorMessage,placesCachedWarningAfterResults {
                            festivalLoadError(error)
                        }
                        footer
                    }
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle(isMapSheet ? "" : "Festivals")
            .toolbarTitleDisplayMode(isMapSheet ? .inline : .inlineLarge)
            .if(usesWidePhoneMapSheet) { browser in
                browser.toolbar {
                    ToolbarItem(placement: .principal) {
                        wideSheetHeader
                    }
                    .sharedBackgroundVisibility(.hidden)
                }
            }
            .if(!usesWidePhoneMapSheet) { browser in
                browser
                    .toolbar {
                        if #available(iOS 27.1, *), isMapSheet {
                            ToolbarItem(placement: .topBarPinnedTrailing) {
                                Button {
                                    showSettingsView = true
                                } label: {
                                    accountToolbarImage
                                }
                                .accessibilityIdentifier("festival-browser.account")
                                .accessibilityLabel("Account")
                                .accessibilityHint("Open account and settings")
                            }
                            .axisBehavior(.verticalPreferred)
                            .visibilityPriority(.high)
                            if !isCompactMapSheet {
                                ToolbarItem(placement: .primaryAction) {
                                    optionsMenu
                                }
                                .axisBehavior(.verticalPreferred)
                            }
                        } else {
                            ToolbarItem(placement: .primaryAction) {
                                optionsMenu
                            }
                            ToolbarSpacer(.fixed, placement: .primaryAction)
                            if #available(iOS 27.1, *) {
                                accountToolbarItem().axisBehavior(.verticalPreferred)
                            } else {
                                accountToolbarItem()
                            }
                        }
                    }
                    .searchable(
                        text: $searchText,
                        isPresented: $searchPresented,
                        placement: searchPlacement
                    )
            }
            .onChange(of: wideSearchFocused) { _, focused in
                if focused && usesWidePhoneMapSheet { onSearchActivated() }
            }
            .onChange(of: detailFestival) { _, festival in
                if festival != nil { wideSearchFocused = false }
            }
            .onChange(of: searchPresented) { _, isPresented in
                if isPresented { onSearchActivated() }
            }
            .onReceive(locationManager.$userLocation
                .combineLatest(locationManager.$requestingLocation,locationManager.$catalogAuthorization)
                .receive(on: RunLoop.main)) { _ in
                    // @Published emits before assignment; receive on the
                    // main run loop to read the completed permission/fix state.
                    syncCatalogLocation()
                }
            .onChange(of: sortOptionRaw) { _, _ in
                if sortOption != .distance {distanceFeedbackArmed=false;distanceAlert=nil}
                syncCatalogLocation()
            }
            .task {
                if sortOption == .distance {
                    locationManager.refreshLocation()
                    syncCatalogLocation()
                }
            }
            .onChange(of: scenePhase) { _, phase in
                // Never carry a delayed explicit failure alert into an
                // unrelated foreground/background transition.
                if phase != .active {distanceFeedbackArmed=false}
                if phase == .active && sortOption == .distance {
                    locationManager.refreshLocation()
                    syncCatalogLocation()
                }
            }
            .onDisappear {distanceFeedbackArmed=false}
            .alert(item:$distanceAlert) { issue in
                switch issue {
                case .denied:
                    Alert(title:Text("Location Access Denied"),
                          message:Text("Allow Renfo to access your location in Settings to sort by distance. Festivals are shown by name until location is available."),
                          primaryButton:.default(Text("Open Settings")) {
                              if let url=URL(string:UIApplication.openSettingsURLString) {openURL(url)}
                          },secondaryButton:.cancel(Text("OK")))
                case .restricted:
                    Alert(title:Text("Location Restricted"),
                          message:Text("Device restrictions prevent location access. Festivals are shown by name."),
                          dismissButton:.default(Text("OK")))
                case .unavailable:
                    Alert(title:Text("Location Unavailable"),
                          message:Text("Renfo couldn’t get a current location. Festivals are shown by name until location is available."),
                          primaryButton:.default(Text("Retry")) {beginExplicitDistanceAttempt(allowPrompt:false)},
                          secondaryButton:.cancel(Text("OK")))
                }
            }
            .refreshable {
                if sortOption == .distance {
                    locationManager.refreshLocation()
                    syncCatalogLocation()
                }
                await dataManager.fullRefresh()
            }
            .navigationDestination(item: $detailFestival) { festival in
                FestivalDetailView(festival: festival)
            }
            .scrollContentBackground(.hidden)
            .background {
                if #available(iOS 27.1, *), let mapSheetGeometry {
                    FestivalSheetToolbarEdgeReader(geometry: mapSheetGeometry)
                }
            }
        }

        .fullScreenCover(item: $festivalLink) { link in FestivalLinkView(link: link) }

        // Settings & Mail sheets
        .sheet(isPresented: $showSettingsView) {
            AccountNavigationStack {
                SettingsView()
                    .presentationBackground(.ultraThinMaterial)
                    .toolbar {
                        ToolbarItem(placement: .automatic) {
                            // Close Button
//                            Button("Done") { showSettingsView = false }
                            Button(role: .close) {
                                showSettingsView = false
                            }
                        }
                    }
            }
        }
        .sheet(isPresented: $showCreateView) {
            FestivalCreateView().id(sessionStore.userID ?? "guest")
        }
        .sheet(isPresented: $showAccountView) { AccountNavigationStack { AccountView() } }
    }

    // MARK: – List Mode
    private var festivalList: some View {
        let sections = displayedSections
        return ForEach(sections) { section in
            Section(header: Text(section.title)) {
                ForEach(section.festivals) { festival in
                    Button {
                        detailFestival = festival
                    } label: {
                        listItem(for: festival)
                    }
                    .buttonStyle(.plain)
                    .navigationLinkIndicatorVisibility(showActiveIndicator ? .hidden : .visible)

                    .swipeActions(edge: .trailing) {
                        Button {
                            favoritesManager.toggleFavorite(for: festival.id)
                        } label: {
                            Label(
                                favoritesManager.isFavorite(festivalID: festival.id) ? "Unfavorite" : "Favorite",
                                systemImage: favoritesManager.isFavorite(festivalID: festival.id) ? "star.slash" : "star"
                            )
                        }
                        .tint(.yellow)
                    }
                }
            }
        }
    }
    
    // Festival List Item
    private func listItem(for festival: Festival) -> some View {
        HStack {
            LogoImage(festival: festival)
                .frame(width: 40, height: 40)
//                .clipShape(Circle())
                .shadow(radius: 3)
            
            Text(festival.name)
                .fontDesign(.rounded)
                .padding(.trailing, showActiveIndicator ? 0.4 : 0)
            
            Spacer()
            
            if showActiveIndicator {
//                ActiveIndicator(festival: festival)
                FestivalStatusCountdown(festival: festival)
            }
        }
        .contentShape(Rectangle()) // Make the whole row tappable

    }

    // MARK: - Grid Mode
    private var festivalGrid: some View {
        let sections = displayedSections
        return ForEach(sections) { section in
            Section(header: Text(section.title)) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(section.festivals) { fest in
                            Button {
                                detailFestival = fest
                            } label: {
                                VStack(spacing: 4) {
                                    WebImage(url: imageURL(for: fest, type: .banner))
                                        .resizable()
                                        .scaledToFill()
                                        .frame(width: 120, height: 80)
                                        .clipped()
                                        .cornerRadius(8)

                                    Text(fest.name)
                                        .font(.caption)
                                        .lineLimit(1)
                                }
                                .frame(width: 120)
                            }
                        }
                    }
                    .padding(.vertical, 4)
                }
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
        }
    }

    private func festivalLoadError(_ error: String) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 8) {
                Label(festivals.isEmpty ? "Unable to Load Festivals" : "Unable to Refresh Festivals", systemImage: "exclamationmark.triangle")
                    .font(.headline)
                Text(error).font(.footnote).foregroundStyle(.secondary)
                if !festivals.isEmpty {
                    Text("Showing previously loaded festivals.").font(.footnote).foregroundStyle(.secondary)
                }
                Button("Retry") { Task { await dataManager.fullRefresh() } }
                    .disabled(dataManager.isLoading)
            }
        }
    }

    // MARK: - Footer
    private var footer: some View {
        HStack {
            Text("Don't see a festival?")
            Button("Let's add it!") { if sessionStore.isSignedIn { showCreateView = true } else { showAccountView = true } }
                .foregroundColor(.blue)
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
    }

    // MARK: - Options Menu
    private enum DistanceAlert:String,Identifiable {
        case denied,restricted,unavailable
        var id:String{rawValue}
    }

    private var groupOptionsPicker: some View {
        Picker("Group By", selection: $groupOptionRaw) {
            ForEach(GroupOption.allCases) { option in
                Text(option.displayName).tag(option.rawValue)
            }
        }
        .pickerStyle(.inline)
    }

    private func selectSortOption(_ value: String) {
        sortOptionRaw=value
        if value == SortOption.distance.rawValue {beginExplicitDistanceAttempt(allowPrompt:true)}
    }

    private func beginExplicitDistanceAttempt(allowPrompt:Bool) {
        distanceFeedbackArmed=false
        distanceAlert=nil
        let authorization=locationManager.catalogAuthorization
        switch authorization {
        case .denied:
            distanceAlert = .denied
        case .restricted:
            distanceAlert = .restricted
        case .authorizedAlways,.authorizedWhenInUse:
            // Only this explicit selection/Retry may report an eventual
            // unavailable fix. Silent entry, foreground and pull-to-refresh
            // retain automatic name fallback with no status row or prompt.
            distanceFeedbackArmed=locationManager.catalogCoordinate == nil
        case .notDetermined:
            // Choosing Distance triggers the normal OS request exactly
            // once; do not immediately show our own alert after a denial.
            break
        @unknown default:
            distanceAlert = .unavailable
        }
        locationManager.refreshLocation(allowPrompt:allowPrompt)
        syncCatalogLocation()
    }

    private func finishExplicitDistanceAttempt() {
        guard distanceFeedbackArmed else{return}
        guard scenePhase == .active,sortOption == .distance,
              [.authorizedWhenInUse,.authorizedAlways].contains(catalogLocation.authorization) else {
            distanceFeedbackArmed=false
            return
        }
        if catalogCoordinate != nil {distanceFeedbackArmed=false;return}
        if !catalogLocation.requesting {
            distanceFeedbackArmed=false
            distanceAlert = .unavailable
        }
    }

    private var sortOptionsPicker: some View {
        Picker("Sort By",selection:Binding(get:{sortOptionRaw},set:selectSortOption)) {
            ForEach(SortOption.allCases) { option in
                Text(option.displayName).tag(option.rawValue)
            }
        }
        .pickerStyle(.inline)
    }

    @ViewBuilder private var optionsMenu: some View {
        if isMapSheet {
            // Keep UIKit's actual submenu presenter and its identity alive.
            // Updating the map/compass must not replace the menu being tracked.
            FestivalMapOptionsButton(
                state:.init(group:groupOption,sort:sortOption,showStatus:showActiveIndicator,hideDiscontinued:hideDiscontinuedFestivals),
                selectGroup:{groupOptionRaw=$0.rawValue},
                selectSort:{selectSortOption($0.rawValue)},
                toggleStatus:{showActiveIndicator.toggle()},
                toggleDiscontinued:{hideDiscontinuedFestivals.toggle()}
            )
            .frame(width:44,height:44)
        } else {
            Menu {
                Section {
                    Menu {
                        groupOptionsPicker
                    } label: {
                        Label("Group By",systemImage:"rectangle.grid.1x2")
                    }
                    .accessibilityValue(groupOption.displayName)
                    Menu {
                        sortOptionsPicker
                    } label: {
                        Label("Sort By",systemImage:"arrow.up.arrow.down")
                    }
                    .accessibilityValue(sortOption.displayName)
                }
                Section {
                    Button {showActiveIndicator.toggle()} label: {
                        Label(showActiveIndicator ? "Hide Status Badges" : "Show Status Badges",
                              systemImage:showActiveIndicator ? "eye.slash" : "eye")
                    }
                    Button {hideDiscontinuedFestivals.toggle()} label: {
                        Label(hideDiscontinuedFestivals ? "Show Discontinued" : "Hide Discontinued",
                              systemImage:hideDiscontinuedFestivals ? "eye" : "eye.slash")
                    }
                    .accessibilityIdentifier("festival-browser.discontinued")
                }
            } label: {
                Image(systemName:"ellipsis").bold()
            }
            .accessibilityLabel("Festival options")
            .accessibilityIdentifier("festival-browser.options")
        }
    }

    // MARK: – ViewMode / Group / Sort enums
    enum ViewMode: String {
        case list, grid
        
        // Save the current view mode to UserDefaults
        func saveToUserDefaults() {
            UserDefaults.standard.set(self.rawValue, forKey: "viewMode")
        }
        
        // Load the view mode from UserDefaults, or return a default value
        static func loadFromUserDefaults() -> ViewMode {
            if let rawValue = UserDefaults.standard.string(forKey: "viewMode"),
               let mode = ViewMode(rawValue: rawValue) {
                return mode
            }
            return .list  // Default to list view if not found
        }
    }

    // Search and the discontinued preference apply before grouping/sorting.
    private var filteredFestivals: [Festival] {
        FestivalCatalogFilter.visible(festivals,query:searchText,hideDiscontinued:hideDiscontinuedFestivals)
    }

    @ViewBuilder private var catalogEmptyState:some View {
        if festivals.isEmpty {
            ContentUnavailableView("No Festivals Yet",systemImage:"calendar",description:Text("Published festivals will appear here."))
        } else if FestivalCatalogFilter.normalizedQuery(searchText).isEmpty && hideDiscontinuedFestivals {
            ContentUnavailableView {
                Label("No Visible Festivals",systemImage:"eye.slash")
            } description: {
                Text("Discontinued festivals are hidden.")
            } actions: {
                Button("Show Discontinued") {hideDiscontinuedFestivals=false}
                    .accessibilityIdentifier("festival-browser.show-discontinued")
            }
        } else {
            ContentUnavailableView("No Matching Festivals",systemImage:"magnifyingglass",description:Text(hideDiscontinuedFestivals ? "Try another name, city, state, or status, or show discontinued festivals." : "Try another name, city, state, or status."))
        }
    }
    
    // Festival Group Options
    enum GroupOption: String, CaseIterable, Identifiable {
        case none, state, status, favorite
        
        var id: Self { self }
        
        var displayName: String {
            switch self {
            case .none: return "None"
            case .state: return "State"
            case .status: return "Status"
            case .favorite: return "Favorite"
            }
        }
    }

    // Festival Sort Options
    enum SortOption: String, CaseIterable, Identifiable {
        case name, startDate, distance
        
        var id: Self { self }
        
        var displayName: String {
            switch self {
            case .name: return "Name"
            case .startDate: return "Start Date"
            case .distance: return "Distance"
            }
        }
    }

    private func sortedFestivals(for festivals: [Festival]) -> [Festival] {
        switch sortOption {
        case .name:
            return festivals.sorted { $0.name < $1.name }
        case .distance:
            return FestivalDistance.sorted(festivals, from: catalogCoordinate)
        case .startDate:
            return festivals.sorted {
                let lhsStatus = $0.festivalStatus
                let rhsStatus = $1.festivalStatus
                let lhsDate = $0.dateBeginDate ?? Date.distantFuture
                let rhsDate = $1.dateBeginDate ?? Date.distantFuture
                let lhsKey = FestivalSection.statusOrder[lhsStatus.rawValue] ?? 99
                let rhsKey = FestivalSection.statusOrder[rhsStatus.rawValue] ?? 99
                if lhsKey == 2 && rhsKey == 2 {
                    return lhsDate > rhsDate
                } else {
                    return (lhsKey, lhsDate) < (rhsKey, rhsDate)
                }
            }
        }
    }
}

/// A UIKit-backed native menu only for the adaptive map-sheet host. SwiftUI's
/// nested Menu presenter could flash or fail to expand there, even when the
/// standalone Menu was stable. Keep UIKit in charge of its real submenu tracking
/// and replace the menu object only when a represented preference changes.
private struct FestivalMapOptionsButton: UIViewRepresentable {
    struct MenuState: Equatable {
        let group: FestivalView.GroupOption
        let sort: FestivalView.SortOption
        let showStatus: Bool
        let hideDiscontinued: Bool
    }

    let state: MenuState
    let selectGroup: (FestivalView.GroupOption) -> Void
    let selectSort: (FestivalView.SortOption) -> Void
    let toggleStatus: () -> Void
    let toggleDiscontinued: () -> Void

    @MainActor final class Coordinator {
        var presentedState: MenuState?
        var selectGroup: ((FestivalView.GroupOption) -> Void)?
        var selectSort: ((FestivalView.SortOption) -> Void)?
        var toggleStatus: (() -> Void)?
        var toggleDiscontinued: (() -> Void)?

        func menu(for state:MenuState)->UIMenu {
            let groups=FestivalView.GroupOption.allCases.map { option in
                UIAction(title:option.displayName,state:option == state.group ? .on : .off) { [weak self] _ in
                    self?.selectGroup?(option)
                }
            }
            let sorts=FestivalView.SortOption.allCases.map { option in
                UIAction(title:option.displayName,state:option == state.sort ? .on : .off) { [weak self] _ in
                    self?.selectSort?(option)
                }
            }
            let group=UIMenu(title:"Group By",image:UIImage(systemName:"rectangle.grid.1x2"),
                             options:.singleSelection,children:groups)
            let sort=UIMenu(title:"Sort By",image:UIImage(systemName:"arrow.up.arrow.down"),
                            options:.singleSelection,children:sorts)
            let status=UIAction(title:state.showStatus ? "Hide Status Badges" : "Show Status Badges",
                                image:UIImage(systemName:state.showStatus ? "eye.slash" : "eye")) { [weak self] _ in
                self?.toggleStatus?()
            }
            let discontinued=UIAction(title:state.hideDiscontinued ? "Show Discontinued" : "Hide Discontinued",
                                      image:UIImage(systemName:state.hideDiscontinued ? "eye" : "eye.slash"),
                                      identifier:UIAction.Identifier("festival-browser.discontinued")) { [weak self] _ in
                self?.toggleDiscontinued?()
            }
            return UIMenu(children:[
                UIMenu(options:.displayInline,children:[group,sort]),
                UIMenu(options:.displayInline,children:[status,discontinued])
            ])
        }
    }

    func makeCoordinator()->Coordinator {Coordinator()}

    func makeUIView(context:Context)->UIButton {
        let button=UIButton(type:.system)
        // The surrounding SwiftUI toolbar (or existing wide glass header)
        // supplies native material, not a second background on this control.
        button.setImage(UIImage(systemName:"line.3.horizontal.decrease"),for:.normal)
        button.setPreferredSymbolConfiguration(.init(textStyle:.body),forImageIn:.normal)
        button.tintColor = .label
        button.showsMenuAsPrimaryAction=true
        button.accessibilityLabel="Festival options"
        button.accessibilityIdentifier="festival-browser.options"
        return button
    }

    func updateUIView(_ button:UIButton,context:Context) {
        let coordinator=context.coordinator
        // Refresh handlers without discarding the controller's current menu.
        coordinator.selectGroup=selectGroup
        coordinator.selectSort=selectSort
        coordinator.toggleStatus=toggleStatus
        coordinator.toggleDiscontinued=toggleDiscontinued
        guard coordinator.presentedState != state else{return}
        coordinator.presentedState=state
        button.menu=coordinator.menu(for:state)
    }
}

private struct FestivalSection: Identifiable {
    let title: String
    let festivals: [Festival]

    var id: String { title }

    static let statusOrder: [String: Int] = [
        FestivalStatus.active.rawValue: 0,
        FestivalStatus.upcoming.rawValue: 1,
        FestivalStatus.inactive.rawValue: 2,
        FestivalStatus.discontinued.rawValue: 3
    ]
}

// MARK: – Preview
#Preview {
    @Previewable @State var searchText = ""
    @Previewable @State var detailFestival: Festival? = nil

    FestivalView(
        searchText: $searchText,
        detailFestival: $detailFestival
    )
    .environmentObject(DataManager())
    .environmentObject(SessionStore())
    .environmentObject(FestivalBadgeStore())
    .environmentObject(ThemeManager())
    .environmentObject(AppColorManager())
}


@available(iOS 27.1, *)
private struct FestivalSheetToolbarEdgeReader: View {
    @Environment(\.toolbarVerticalEdge) private var edge
    let geometry: FestivalMapSheetGeometry

    var body: some View {
        Color.clear
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .onChange(of: edge, initial: true) { _, edge in
                if geometry.toolbarEdge != edge { geometry.toolbarEdge = edge }
            }
    }
}
