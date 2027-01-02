// ContentView.swift

import SwiftUI
import MapKit
import Observation
import UIKit

struct ContentView: View {
    var body: some View {
        if #available(iOS 27.1, *) {
            FestivalAdaptiveContentView()
        } else {
            FestivalContentView(prefersVerticalToolbar: false)
        }
    }
}

@available(iOS 27.1, *)
private struct FestivalAdaptiveContentView: View {
    @Environment(\.toolbarVerticalEdge) private var toolbarEdge
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    var body: some View {
        GeometryReader { geometry in
            let isWidePhone = UIDevice.current.userInterfaceIdiom == .phone && horizontalSizeClass == .regular
            let viewport = CGSize(
                width: geometry.size.width + geometry.safeAreaInsets.leading + geometry.safeAreaInsets.trailing,
                height: geometry.size.height + geometry.safeAreaInsets.top + geometry.safeAreaInsets.bottom
            )
            FestivalContentView(
                prefersVerticalToolbar: toolbarEdge != nil,
                wideMapLayout: isWidePhone ? WidePhoneMapLayout(viewport: viewport) : nil
            )
        }
    }
}

private struct FestivalContentView: View {
    let prefersVerticalToolbar: Bool
    var wideMapLayout: WidePhoneMapLayout? = nil

    @EnvironmentObject var dataManager: DataManager
    @EnvironmentObject var appColorManager: AppColorManager

    @AppStorage("defaultView") private var defaultView: Int = 0

    @State private var searchText = ""
    // Map selection survives popping the independent detail route.
    @State private var selectedFestival: Festival?
    @State private var detailFestival: Festival?
    @ScaledMetric(relativeTo: .body) private var regularCompactSheetHeight: CGFloat = 68
    @ScaledMetric(relativeTo: .body) private var verticalToolbarCompactSheetHeight: CGFloat = 80
    // The inner display’s compact stop fits the Search and Account row,
    // with space for the native grabber and a balanced bottom inset.
    @ScaledMetric(relativeTo: .body) private var widePhoneCompactSheetHeight: CGFloat = 85

    private var compactSheetHeight: CGFloat {
        if wideMapLayout != nil {
            // A scaled compact stop must stay below the fixed browsing stop.
            return min(widePhoneCompactSheetHeight, Self.browsingSheetHeight - 1)
        }
        return prefersVerticalToolbar ? verticalToolbarCompactSheetHeight : regularCompactSheetHeight
    }
    private var compactSheetDetent: PresentationDetent { .height(compactSheetHeight) }
    private static let browsingSheetHeight: CGFloat = 285
    @State private var selectedSheetDetent: PresentationDetent?
    private var browsingSheetDetent: PresentationDetent {
        if wideMapLayout?.isLandscape == false { return .medium }
        return .height(Self.browsingSheetHeight)
    }
    // Start compact on either Duo display; preserve explicit detent selection.
    private var sheetDetent: PresentationDetent {
        selectedSheetDetent ?? ((prefersVerticalToolbar || wideMapLayout != nil)
            ? compactSheetDetent : browsingSheetDetent)
    }
    @State private var mapSheetGeometry = FestivalMapSheetGeometry()
    @State private var mapPosition: MapCameraPosition = {
        #if DEBUG && targetEnvironment(simulator)
        // Camera-only fixture: ensure the synthetic granted avatar is in view
        // without asking for a real location or modifying MapKit hit testing.
        if UITestFixtures.tabsFriendFocus {
            return .region(MKCoordinateRegion(center:CLLocationCoordinate2D(latitude:30.2,longitude:-97.2),span:MKCoordinateSpan(latitudeDelta:0.05,longitudeDelta:0.05)))
        }
        if UITestFixtures.tabsMapMarker {
            return .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude:30.001,longitude:-97.001),
                                             span:MKCoordinateSpan(latitudeDelta:0.05,longitudeDelta:0.05)))
        }
        if UITestFixtures.enabled, UITestFixtures.scenario == "people-granted-map" {
            return .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: 30.001, longitude: -97.001),
                                           span: MKCoordinateSpan(latitudeDelta: 0.05, longitudeDelta: 0.05)))
        }
        #endif
        return .automatic
    }()
    @State private var selectedTab = 0
    @State private var festivalLink: FestivalLink?

    // MARK: - Body
    var body: some View {
        Group {
            if defaultView == 0 {
                map
                    .sheet(isPresented: .constant(true)) {
                        festivalSheet
                            .background {
                                if #available(iOS 27.1, *) {
                                    FestivalSheetFrameObserver(geometry: mapSheetGeometry)
                                        .allowsHitTesting(false)
                                        .accessibilityHidden(true)
                                }
                            }
                            .presentationDetents([compactSheetDetent, browsingSheetDetent, .large], selection: Binding(get: { sheetDetent }, set: { selectedSheetDetent = $0 }))
                            .presentationDragIndicator(.visible)
                            .presentationBackgroundInteraction(
                                wideMapLayout?.isLandscape == true ? .enabled : .enabled(upThrough: browsingSheetDetent)
                            )
                            .presentationCompactAdaptation(.none)
                            .interactiveDismissDisabled(true)
                    }
            } else {
                RenfoTabsView(
                    selection: $selectedTab,
                    searchText: $searchText,
                    selectedFestival: $selectedFestival,
                    detailFestival: $detailFestival,
                    festivalLink: $festivalLink,
                    mapPosition: $mapPosition
                )
            }
        }
        .onChange(of: compactSheetHeight) { previous, _ in
            if selectedSheetDetent == .height(previous) { selectedSheetDetent = compactSheetDetent }
        }
        .onChange(of: browsingSheetDetent) { previous, _ in
            if selectedSheetDetent == previous { selectedSheetDetent = browsingSheetDetent }
        }
        .onChange(of: selectedFestival) { _, festival in
            // A marker opens details; clearing the marker does not pop navigation.
            if let festival { detailFestival = festival }
        }
        .onChange(of: detailFestival) { _, festival in
            guard let festival else { return }
            selectedFestival = festival
            if defaultView == 0 { selectedSheetDetent = .large }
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
            isCompactMapSheet: sheetDetent == compactSheetDetent,
            usesWidePhoneMapSheet: wideMapLayout != nil,
            mapSheetGeometry: mapSheetGeometry,
            onSearchActivated: {
                if sheetDetent == compactSheetDetent {
                    selectedSheetDetent = .large
                }
            }
        )
    }

    @ViewBuilder private var festivalSheet: some View {
#if compiler(>=6.4)
        if #available(iOS 27.0, *) {
            festivalBrowser
                .presentationPlacement(wideMapLayout?.isLandscape == false ? .automatic : .leading)
                .presentationSizing(FestivalSheetSizing(width: wideMapLayout?.sheetWidth ?? 360))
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
            mapSheetGeometry: mapSheetGeometry,
            wideMapLayout: wideMapLayout
        )
    }

    private func handle(_ url: URL) {
        guard let link = FestivalLink(url: url) else { return }
        selectedTab = 0
        festivalLink = link
    }
}

/**
 The existing Tabs preference selects this native shell; Unified remains
 available unchanged. All three destinations have independent navigation
 stacks and the same authenticated services as the existing screens.
 */
private struct RenfoTabsView: View {
    @Binding var selection: Int
    @Binding var searchText: String
    @Binding var selectedFestival: Festival?
    @Binding var detailFestival: Festival?
    @Binding var festivalLink: FestivalLink?
    @Binding var mapPosition: MapCameraPosition
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var dataManager:DataManager
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var meetups = MeetupStore()
    @StateObject private var people = PeopleStore()
    @StateObject private var friends = FriendsScreenStore()
    @AppStorage("tabsShowMap") private var showMap = true
    @AppStorage("tabsMapHybridStyle") private var tabsMapHybridStyle=false
    @State private var mapSearchPresented=false
    @State private var pendingMapSearchFestival: Festival?
    @State private var lastMapCamera: MapCamera?
    // Friend-derived coordinates never enter ordinary browsing state or defaults.
    @State private var temporaryFriendID:String?
    @State private var temporaryFriendCamera:MapCameraPosition = .automatic
    private var displaysMap:Bool {showMap || temporaryFriendID != nil}
    @State private var profile: ProfileDestination?
    @State private var socialState: SocialState = .loading
    @State private var socialRetry = UUID()

    private enum SocialState: Equatable {
        case loading, available(String), unavailable(String), failed(String)
    }

    private enum ProfileDestination: String, Identifiable {
        case settings, account
        var id: String { rawValue }
    }

    var body: some View {
        TabView(selection: $selection) {
            Tab("Festivals", systemImage: "crown.fill", value: 0) {
                festivals
            }
            Tab("People", systemImage: "person.2.fill", value: 1) {
                peopleDestination
            }
            Tab("Guilds", systemImage: "shield.lefthalf.filled", value: 2) {
                guildDestination
            }
        }
        .tabViewStyle(.tabBarOnly)
        .safeAreaInset(edge: .top, spacing: 0) {
            // A location share is still explicit, foreground-only, and
            // immediately stoppable when navigating to another tab.
            if selection != 0 || !displaysMap {
                RenfoTabSharingControl(people: people, meetups: meetups)
            }
        }
        .sheet(item: $profile) { destination in
            AccountNavigationStack {
                Group {
                    switch destination {
                    case .settings: SettingsView()
                    case .account: AccountView()
                    }
                }
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(role: .close) { profile = nil }
                            .accessibilityIdentifier("tabs.account.close")
                    }
                }
            }
        }
        .task(id: "\(session.userID ?? "guest"):\(scenePhase == .background):\(socialRetry)") {
            await syncSocialOwner()
        }
        .onChange(of: session.userID) { _, _ in
            // Remove previous-owner data synchronously before any new task.
            clearTemporaryFriendFocus()
            socialState = .loading
            meetups.setOwner(nil)
            people.setOwner(nil)
            friends.reset()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                clearTemporaryFriendFocus()
                socialState = .loading
                friends.suspend()
                meetups.setOwner(nil)
                people.setOwner(nil)
            }
        }
        .onChange(of:selection) {_,tab in if tab != 0 {pendingMapSearchFestival=nil;mapSearchPresented=false;clearTemporaryFriendFocus()}}
        .onChange(of:people.markers.map(\.id)) {_,_ in
            if let id=temporaryFriendID,people.marker(id)==nil {clearTemporaryFriendFocus()}
        }
        .onChange(of:people.owner) {_,owner in
            if owner==nil || owner != session.userID {clearTemporaryFriendFocus()}
        }
        .onDisappear {
            clearTemporaryFriendFocus()
            friends.reset()
            meetups.setOwner(nil)
            people.setOwner(nil)
        }
    }

    @ViewBuilder private var festivals: some View {
        if displaysMap {
            let temporary=temporaryFriendID != nil
            NavigationStack {
                MapView(searchText:$searchText,selectedFestival:$selectedFestival,
                        mapPosition:temporary ? $temporaryFriendCamera : $mapPosition,showsSearch:false,
                        meetupStore:meetups,peopleStore:people,managesSocialLifecycle:false,showsPeopleButton:false,
                        tabHybridStyle:$tabsMapHybridStyle,
                        tabShowList:{
                            mapSearchPresented=false
                            clearTemporaryFriendFocus()
                            detailFestival=nil;selectedFestival=nil;showMap=false
                        },
                        tabOpenAccount:{profile = .settings},
                        onCameraSettled: { camera in
                            if !temporary && temporaryFriendID==nil {lastMapCamera=camera}
                        })
                    .id(temporary)
                    .navigationTitle("")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbarBackground(.hidden,for:.navigationBar)
                    // This real horizontal control is not a ToolbarItem: the
                    // system cannot migrate it into the Duo vertical rail or More.
                    .safeAreaInset(edge: .top, spacing: 0) {
                        HStack {
                            Button("Search Festivals", systemImage: "magnifyingglass") {
                                pendingMapSearchFestival = nil
                                mapSearchPresented = true
                            }
                            .labelStyle(.iconOnly)
                            .buttonStyle(.glass)
                            .accessibilityIdentifier("tabs.map.search.open")
                            Spacer()
                        }
                        .padding(.horizontal)
                    }
            }
            .sheet(isPresented: $mapSearchPresented, onDismiss: {
                guard selection == 0, let festival = pendingMapSearchFestival else {
                    pendingMapSearchFestival = nil
                    return
                }
                pendingMapSearchFestival = nil
                if temporaryFriendID != nil { clearTemporaryFriendFocus(); showMap = true }
                searchText = ""
                selectedFestival = festival
                detailFestival = festival
            }) {
                MapFestivalSearchSheet(initialQuery: searchText) { query in
                    if temporaryFriendID != nil { clearTemporaryFriendFocus(); showMap = true }
                    searchText = query
                    mapSearchPresented = false
                } select: { festival in
                    pendingMapSearchFestival = festival
                    mapSearchPresented = false
                } cancel: {
                    mapSearchPresented = false
                }
                .presentationDetents([.large])
                .presentationCompactAdaptation(.none)
            }
            .sheet(item: $detailFestival, onDismiss: {
                // Clearing native map selection allows reopening the same marker.
                if detailFestival == nil { selectedFestival = nil }
            }) { festival in
                NavigationStack {
                    FestivalDetailView(festival: festival)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button(role: .close) { detailFestival = nil }
                                    .accessibilityIdentifier("tabs.festival.detail.close")
                            }
                        }
                }
                .safeAreaInset(edge: .top, spacing: 0) {
                    RenfoTabSharingControl(people: people, meetups: meetups)
                }
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationCompactAdaptation(.none)
            }
            .fullScreenCover(item: $festivalLink) { link in FestivalLinkView(link: link) }
        } else {
            FestivalView(searchText: $searchText, detailFestival: $detailFestival,
                         festivalLink: $festivalLink, onShowMap: {
                detailFestival = nil
                selectedFestival = nil
                if let lastMapCamera { mapPosition = .camera(lastMapCamera) }
                showMap = true
            })
        }
    }

    @ViewBuilder private var peopleDestination: some View {
        if let owner = session.userID, case .available(let confirmedOwner) = socialState,
           confirmedOwner == owner, meetups.owner == owner {
            MeetupHomeView(store: meetups, people: people, presentation: .home,
                           embedded: true, managesOwner: false, friendsStore:friends,
                           openAccount: { profile = .settings },
                           locateOnMap: locateFriend)
                // The neutral tab accent is for navigation chrome, not action
                // faces. Match the existing native Friends and party sheets.
                .tint(.blue)
                .id(owner)
        } else {
            NavigationStack {
                Group {
                    if let owner = session.userID {
                        switch socialState {
                        case .failed(let failedOwner) where failedOwner == owner:
                            ContentUnavailableView {
                                Label("Unable to Load People", systemImage: "person.2")
                            } description: { Text("Check your connection and try again.") }
                            actions: { Button("Retry") { socialRetry = UUID() } }
                        case .unavailable(let unavailableOwner) where unavailableOwner == owner:
                            ContentUnavailableView {
                                Label("People Unavailable", systemImage: "person.2")
                            } description: { Text("People isn’t available for this account.") }
                            actions: { Button("Retry") { socialRetry = UUID() } }
                        default:
                            ProgressView("Loading People…")
                        }
                    } else {
                        ContentUnavailableView {
                            Label("Sign in to use People", systemImage: "person.2")
                        } description: { Text("Adding friends never shares your location.") }
                        actions: { Button("Sign In") { profile = .account } }
                    }
                }
                .navigationTitle("People")
                .toolbar {
                    RenfoTabAccountToolbarItem { profile = .settings }
                }
            }
        }
    }

    private var guildDestination: some View {
        AccountNavigationStack {
            Group {
                if let owner = session.userID {
                    GuildsView(entry: AccountGuildListRoute(owner: owner, depth: 0))
                        // Match the existing Account sheet's native action tint.
                        // The tab shell inherits a neutral accent for its chrome;
                        // a white prominent face with a white label is unreadable.
                        .tint(.blue)
                        .id(owner)
                } else {
                    ContentUnavailableView {
                        Label("Sign in to use Guilds", systemImage: "shield")
                    } description: { Text("Join a guild and connect with your faire community.") }
                    actions: { Button("Sign In") { profile = .account } }
                    .navigationTitle("Guilds")
                }
            }
            .toolbar {
                RenfoTabAccountToolbarItem(placement: .topBarLeading, pinsTrailing: false) { profile = .settings }
            }
        }
        .id(session.userID ?? "guest")
    }

    private func syncSocialOwner() async {
        guard scenePhase != .background, let owner = session.userID else {
            socialState = .loading
            meetups.setOwner(nil); people.setOwner(nil)
            if session.userID == nil {friends.reset()}
            return
        }
        // Retain already established same-owner foreground state while a
        // passive read is in progress; never grant or start sharing here.
        if meetups.owner != owner { socialState = .loading }
        do {
            let availability = try await FriendsService.execute(FriendCommand(op: "availability"), owner: owner)
            guard !Task.isCancelled, session.userID == owner, scenePhase != .background else { return }
            guard availability.enabled == true else {
                friends.confirmAvailability(owner,enabled:false)
                meetups.setOwner(nil); people.setOwner(nil)
                socialState = .unavailable(owner)
                return
            }
            friends.confirmAvailability(owner,enabled:true)
            meetups.setOwner(owner)
            people.setOwner(availability.peopleEnabled == true ? owner : nil)
            socialState = .available(owner)
            if meetups.groups == nil && meetups.meetup == nil && !meetups.busy { meetups.load() }
        } catch {
            guard !Task.isCancelled, session.userID == owner, scenePhase != .background else { return }
            friends.suspend()
            meetups.setOwner(nil); people.setOwner(nil)
            socialState = .failed(owner)
        }
    }

    private func locateFriend(_ id: String) {
        guard scenePhase == .active, let owner = session.userID,
              people.owner == owner, let coordinate = people.marker(id)?.coordinate else { return }
        selectedFestival = nil
        detailFestival = nil
        temporaryFriendCamera = .region(MKCoordinateRegion(center:coordinate,
            span:MKCoordinateSpan(latitudeDelta:0.025,longitudeDelta:0.025)))
        temporaryFriendID=id
        selection=0
    }

    private func clearTemporaryFriendFocus() {
        guard temporaryFriendID != nil else{return}
        temporaryFriendID=nil
        temporaryFriendCamera = .automatic
        selectedFestival=nil
        detailFestival=nil
    }
}

// Keep the native toolbar responsible for the avatar's placement on Duo.
struct RenfoTabAccountToolbarItem: ToolbarContent {
    var placement: ToolbarItemPlacement = .primaryAction
    var pinsTrailing = true
    let action: () -> Void

    @ToolbarContentBuilder var body: some ToolbarContent {
        if #available(iOS 27.1, *) {
            // The same native pin used by Unified keeps Account above ordinary
            // actions in Duo's rail. Guilds already leads with Account.
            accountItem(placement: pinsTrailing ? .topBarPinnedTrailing : placement)
                .axisBehavior(.verticalPreferred)
                .visibilityPriority(.high)
        } else {
            accountItem(placement: placement)
        }
    }

    private func accountItem(placement: ToolbarItemPlacement) -> some ToolbarContent {
        ToolbarItem(placement: placement) {
            RenfoTabAccountButton(action: action)
        }
        .sharedBackgroundVisibility(.hidden)
    }
}

struct RenfoTabAccountButton: View {
    @EnvironmentObject private var session: SessionStore
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            if let url = session.avatarURL {
                AsyncImage(url: url) { phase in
                    if let image = phase.image {
                        image.resizable().scaledToFill()
                    } else {
                        Image(systemName: "person.crop.circle.fill").resizable().scaledToFit()
                    }
                }
                .frame(width: 44, height: 44).clipShape(Circle())
            } else {
                Image(systemName: "person.crop.circle.fill")
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(.primary, .clear)
                    .font(.system(size: 26))
                    .frame(width: 44, height: 44)
            }
        }
        .buttonStyle(.plain)
        .glassEffect(.regular.interactive(), in: .circle)
        .accessibilityLabel("Account")
        .accessibilityIdentifier("tabs.account")
    }
}

private struct RenfoTabSharingControl: View {
    @EnvironmentObject private var session: SessionStore
    @ObservedObject var people: PeopleStore
    @ObservedObject var meetups: MeetupStore
    private var active: Bool {
        guard let owner = session.userID else { return false }
        return (people.owner == owner && people.hasActiveOrPendingSharing) ||
               (meetups.owner == owner && meetups.hasActiveOrPendingSharing)
    }
    var body: some View {
        if active {
            Button("Stop Sharing", systemImage: "location.slash") {
                if people.owner == session.userID && people.hasActiveOrPendingSharing { people.stop() }
                if meetups.owner == session.userID && meetups.hasActiveOrPendingSharing { meetups.stopSharing() }
            }
            .buttonStyle(.glass)
            .accessibilityIdentifier("tabs.stop-sharing")
        }
    }
}

@Observable
final class FestivalMapSheetGeometry {
    var frame: CGRect?
    var toolbarEdge: HorizontalEdge?
}

// Keep the native sheet and its gestures. Observe its rendered frame because
// SwiftUI's detent selection describes resting positions, not the live drag.
private struct FestivalSheetFrameObserver: UIViewRepresentable {
    let geometry: FestivalMapSheetGeometry

    func makeUIView(context: Context) -> Probe {
        let probe = Probe()
        probe.geometry = geometry
        probe.isUserInteractionEnabled = false
        return probe
    }

    func updateUIView(_ probe: Probe, context: Context) {
        probe.geometry = geometry
    }

    static func dismantleUIView(_ probe: Probe, coordinator: ()) {
        probe.stop()
    }

    final class Probe: UIView {
        weak var geometry: FestivalMapSheetGeometry?
        private weak var sheetController: UISheetPresentationController?
        private var displayLink: CADisplayLink?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            stop()
            guard let window else { return }
            let link = CADisplayLink(target: self, selector: #selector(sample))
            let fps = Float(window.windowScene?.screen.maximumFramesPerSecond ?? 60)
            link.preferredFrameRateRange = CAFrameRateRange(minimum: min(30, fps), maximum: fps, preferred: fps)
            link.add(to: .main, forMode: .common)
            displayLink = link
        }

        func stop() {
            displayLink?.invalidate()
            displayLink = nil
            sheetController = nil
        }

        @objc private func sample() {
            guard let window, let geometry, window.windowScene?.activationState == .foregroundActive else { return }
            if sheetController == nil {
                var item: UIResponder? = self
                while let candidate = item {
                    if let controller = candidate as? UIViewController {
                        var host: UIViewController? = controller
                        while let viewController = host {
                            if let sheet = viewController.sheetPresentationController,
                               let presented = sheet.presentedView, isDescendant(of: presented) {
                                sheetController = sheet
                                break
                            }
                            host = viewController.parent
                        }
                        if sheetController != nil { break }
                    }
                    item = candidate.next
                }
            }
            guard let sheet = sheetController,
                  let presented = sheet.presentedView,
                  presented.window === window else { return }
            let visibleFrame: CGRect
            if let layer = presented.layer.presentation(),
               let windowLayer = window.layer.presentation() {
                visibleFrame = layer.convert(layer.bounds, to: windowLayer)
            } else {
                visibleFrame = presented.convert(presented.bounds, to: window)
            }
            let frame = visibleFrame
            guard !frame.isEmpty, !frame.isInfinite, !frame.isNull else { return }
            if geometry.frame != frame { geometry.frame = frame }
        }
    }
}

// The system still controls compact-width presentation and detent heights.
private struct FestivalSheetSizing: PresentationSizing {
    let width: CGFloat

    func proposedSize(for root: PresentationSizingRoot, context: PresentationSizingContext) -> ProposedViewSize {
        ProposedViewSize(width: width, height: nil)
    }
}

// The inner display uses a map-side column in landscape and a bottom
// panel in portrait. Size from the actual viewport, not a device model.
struct WidePhoneMapLayout {
    let viewport: CGSize

    var isLandscape: Bool { viewport.width > viewport.height }

    func mapControlsCenterX(in width: CGFloat, onLeft: Bool) -> CGFloat {
        // Inner-display map chrome uses one rail inset in either pose.
        // Keep it independent of the sheet’s changing width and safe area.
        let centerInset = min(width / 2, 48)
        return onLeft ? centerInset : width - centerInset
    }

    var sheetWidth: CGFloat {
        guard viewport.width > 0 else { return 360 }
        return isLandscape ? viewport.width * 0.43 : max(1, viewport.width - 20)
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


/// A native sheet owns its visible horizontal text field and results. Its draft
/// does not mutate the map until a user explicitly submits or picks a festival.
private struct MapFestivalSearchSheet: View {
    @EnvironmentObject private var dataManager: DataManager
    @AppStorage(FestivalCatalogFilter.hideDiscontinuedKey) private var hideDiscontinued = false
    @State private var query: String
    @FocusState private var focused: Bool
    let submit: (String) -> Void
    let select: (Festival) -> Void
    let cancel: () -> Void

    init(initialQuery: String, submit: @escaping (String) -> Void,
         select: @escaping (Festival) -> Void, cancel: @escaping () -> Void) {
        _query = State(initialValue: initialQuery)
        self.submit = submit
        self.select = select
        self.cancel = cancel
    }

    private var trimmed: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var matches: [Festival] {
        FestivalCatalogFilter.visible(dataManager.festivals, query: trimmed, hideDiscontinued: hideDiscontinued)
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    TextField("Search Festivals", text: $query)
                        .textFieldStyle(.roundedBorder)
                        .focused($focused)
                        .submitLabel(.search)
                        .onSubmit { submit(trimmed) }
                        .accessibilityIdentifier("tabs.map.search.query")
                }
                if dataManager.festivals.isEmpty && dataManager.isLoading {
                    ProgressView("Loading festivals…")
                } else if dataManager.festivals.isEmpty, let error = dataManager.loadErrorMessage {
                    ContentUnavailableView {
                        Label("Couldn't Load Festivals", systemImage: "exclamationmark.triangle")
                    } description: {
                        Text(error)
                    } actions: {
                        Button("Retry") { Task { await dataManager.fullRefresh() } }
                    }
                } else if !trimmed.isEmpty {
                    if matches.isEmpty {
                        ContentUnavailableView.search(text: trimmed)
                    } else {
                        ForEach(matches) { festival in
                            Button { select(festival) } label: {
                                Label(festival.name, systemImage: "crown")
                            }
                            .accessibilityIdentifier("tabs.map.search.result.\(festival.id)")
                        }
                    }
                }
            }
            .navigationTitle("Search Festivals")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", action: cancel)
                        .accessibilityIdentifier("tabs.map.search.cancel")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Search") { submit(trimmed) }
                        .accessibilityIdentifier("tabs.map.search.submit")
                }
            }
            .task { focused = true }
        }
    }
}
