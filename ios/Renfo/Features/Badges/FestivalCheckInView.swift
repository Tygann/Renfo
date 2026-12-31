import SwiftUI

struct FestivalCheckInView: View {
    let festivals: [Festival]
    let discoverNearby: Bool
    let catalogLoading: Bool
    let catalogError: String?
    let retryCatalog: (() async -> Void)?
    @EnvironmentObject private var sessionStore: SessionStore
    @EnvironmentObject private var badgeStore: FestivalBadgeStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @State private var selectedID: Int?
    @State private var busy = false
    @State private var message: String?
    @State private var result: FestivalCheckInResult?
    @State private var requestTask: Task<Void, Never>?
    @State private var locationProvider = CheckInLocationProvider()
    @State private var showAccount = false
    @State private var nearbyLocationProvider = CheckInLocationProvider()
    @State private var nearbyTask: Task<Void, Never>?
    @State private var nearbyGeneration = UUID()
    @State private var nearbyOwner: String?
    @State private var nearbyCandidates: [FestivalNearbyCheckIn]?
    @State private var nearbyLoading = false
    @State private var nearbyError: String?

    private struct DiscoveryKey: Equatable {
        let owner: String?
        let active: Bool
        let accountPresented: Bool
        let catalogLoading: Bool
        let catalogError: String?
        let festivalIDs: [Int]
    }

    init(festivals: [Festival], selectedFestivalID: Int? = nil,
         discoverNearby: Bool = false, catalogLoading: Bool = false,
         catalogError: String? = nil, retryCatalog: (() async -> Void)? = nil) {
        self.festivals = festivals
        self.discoverNearby = discoverNearby
        self.catalogLoading = catalogLoading
        self.catalogError = catalogError
        self.retryCatalog = retryCatalog
        _selectedID = State(initialValue: selectedFestivalID)
    }

    private var selectedFestival: Festival? {
        guard let festival=festivals.first(where:{ $0.id == selectedID }),
              !discoverNearby || FestivalNearbyCheckIn.hasCheckInLocation(festival) else { return nil }
        return festival
    }
    private var manualFestivals: [Festival] {
        // The direct, preselected flow continues to rely on authoritative
        // server validation. Nearby discovery doesn't suggest impossible
        // locations or discontinued catalog records.
        let choices = discoverNearby ? festivals.filter(FestivalNearbyCheckIn.hasCheckInLocation) : festivals
        return choices.sorted {
            let comparison = $0.name.localizedCaseInsensitiveCompare($1.name)
            return comparison == .orderedSame ? $0.id < $1.id : comparison == .orderedAscending
        }
    }
    private var discoveryKey: DiscoveryKey {
        DiscoveryKey(owner: sessionStore.userID, active: scenePhase == .active,
                     accountPresented: showAccount, catalogLoading: catalogLoading,
                     catalogError: catalogError, festivalIDs: festivals.map(\.id))
    }
    var body: some View {
        NavigationStack {
            Form {
                if discoverNearby && sessionStore.isSignedIn && result == nil {
                    nearbySection
                }
                Section {
                    Picker("Festival", selection: $selectedID) {
                        Text("Choose a festival").tag(nil as Int?)
                        ForEach(manualFestivals) { festival in
                            Text(festival.name).tag(Optional(festival.id))
                        }
                    }.pickerStyle(.navigationLink).disabled(busy || manualFestivals.isEmpty)
                    .accessibilityIdentifier("checkin.festival.picker")
                } footer: {
                    Text("Check in while visiting the festival to earn its badge. Renfo verifies your current location and the festival's opening dates.")
                }
                if !sessionStore.isSignedIn {
                    Section {
                        Button("Sign In") { showAccount = true }
                        Text("Sign in to save check-ins to your account.").foregroundStyle(.secondary)
                    }
                } else if let festival = selectedFestival {
                    Section {
                        if busy { ProgressView("Checking in…") }
                        else {
                            Button("Check In", systemImage: "checkmark.seal") { checkIn(festival) }
                                .disabled(result != nil || nearbyLoading)
                                .accessibilityIdentifier("checkin.submit")
                        }
                        if let message { Text(message).foregroundStyle(.secondary) }
                    }
                }
                if let result, let festival = selectedFestival {
                    Section(result.created ? "Badge Earned" : "Already Checked In") {
                        NavigationLink {
                            FestivalBadgeDetailView(festival: festival, badge: badgeStore.badges.first { $0.id == result.badge.id } ?? result.badge)
                        } label: {
                            HStack {
                                EarnedFestivalBadgeImage(festival: festival, badgeKey: result.badge.festival.badgeKey)
                                    .frame(width: 84, height: 84)
                                VStack(alignment: .leading) {
                                    Text(festival.name)
                                    Text("\(String(result.checkIn.attendanceYear)) attendance saved").font(.subheadline).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Festival Check-In").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { requestTask?.cancel(); cancelNearby(clear: true); dismiss() } } }
            .sheet(isPresented: $showAccount) {
                AccountNavigationStack {
                    AccountView().toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { showAccount = false } } }
                }
            }
            .onChange(of: selectedID) { _, _ in result = nil; message = nil }
            .onChange(of: sessionStore.userID) { _, _ in
                requestTask?.cancel(); result = nil; message = nil; busy = false
                cancelNearby(clear:true)
                startNearbyIfNeeded()
            }
            .onChange(of: scenePhase) { _, phase in
                if phase == .background { cancelNearby(clear:true) }
            }
            .onChange(of: festivals) { _, current in
                guard discoverNearby else { return }
                cancelNearby(clear:true)
                if let selectedID, !current.contains(where:{ $0.id == selectedID && FestivalNearbyCheckIn.hasCheckInLocation($0) }) { self.selectedID=nil }
                startNearbyIfNeeded()
            }
            .task(id:discoveryKey) { startNearbyIfNeeded() }
            .onDisappear { requestTask?.cancel(); cancelNearby(clear:false) }
            .interactiveDismissDisabled(busy)
        }
    }

    private var nearbySection: some View {
        Section {
            if festivals.isEmpty && catalogLoading {
                ProgressView("Loading festivals…").accessibilityIdentifier("checkin.nearby.catalog-loading")
            } else if festivals.isEmpty, let catalogError {
                Text("Unable to Load Festivals").font(.headline)
                Text(catalogError).foregroundStyle(.secondary)
                if let retryCatalog {
                    Button("Retry Festival List") { Task { await retryCatalog() } }
                }
            } else if nearbyOwner != sessionStore.userID {
                ProgressView("Finding nearby festivals…").accessibilityIdentifier("checkin.nearby.loading")
            } else {
                if let candidates = nearbyCandidates, !candidates.isEmpty {
                    ForEach(candidates) { candidate in
                        Button {
                            selectedID = candidate.id
                        } label: {
                            HStack(spacing:12) {
                                VStack(alignment:.leading,spacing:4) {
                                    Text(candidate.festival.name).foregroundStyle(.primary)
                                    Text(FestivalDistance.label(miles:candidate.distanceMiles).map { "\($0) away" } ?? "Nearby")
                                        .font(.subheadline).foregroundStyle(.secondary)
                                }
                                Spacer(minLength:8)
                                if selectedID == candidate.id {
                                    Image(systemName:"checkmark").foregroundStyle(Color.accentColor)
                                        .accessibilityHidden(true)
                                }
                            }
                            .contentShape(Rectangle())
                        }
                        .accessibilityIdentifier("checkin.nearby.\(candidate.id)")
                        .accessibilityAddTraits(selectedID == candidate.id ? .isSelected : [])
                        .disabled(busy || nearbyLoading)
                    }
                    if nearbyLoading { ProgressView("Refreshing nearby festivals…") }
                } else if nearbyLoading || (nearbyCandidates == nil && nearbyError == nil) {
                    ProgressView("Finding nearby festivals…").accessibilityIdentifier("checkin.nearby.loading")
                } else if let nearbyError {
                    Text(nearbyError).foregroundStyle(.secondary).accessibilityIdentifier("checkin.nearby.error")
                } else {
                    ContentUnavailableView("No Active Festivals Nearby",systemImage:"location.slash",
                                           description:Text("Choose a festival below or refresh your location."))
                        .accessibilityIdentifier("checkin.nearby.empty")
                }
                if !nearbyLoading && (nearbyCandidates != nil || nearbyError != nil) {
                    Button("Refresh Nearby",systemImage:"location"){startNearbyDiscovery()}
                        .accessibilityIdentifier("checkin.nearby.refresh")
                        .disabled(busy)
                }
                if catalogError != nil && !festivals.isEmpty {
                    Text("Showing previously loaded festivals.").font(.footnote).foregroundStyle(.secondary)
                }
            }
        } header: { Text("Nearby Festivals") }
          footer: { Text("Nearby festivals are suggested using your current location. Check-in still requires confirmation of your visit.") }
    }

    private func startNearbyIfNeeded() {
        guard discoverNearby else { return }
        if nearbyOwner != nil, nearbyOwner != sessionStore.userID { cancelNearby(clear:true) }
        guard nearbyCandidates == nil, nearbyError == nil else { return }
        startNearbyDiscovery()
    }

    private func startNearbyDiscovery() {
        guard discoverNearby, !showAccount, scenePhase == .active,
              let owner = sessionStore.userID, !busy, !nearbyLoading, result == nil,
              !(festivals.isEmpty && (catalogLoading || catalogError != nil)) else { return }
        if nearbyOwner != owner { cancelNearby(clear:true); nearbyOwner=owner }
        guard !festivals.isEmpty else { nearbyCandidates=[]; nearbyError=nil; return }
        let generation = UUID(); nearbyGeneration=generation
        nearbyLoading=true; nearbyError=nil
        let provider=nearbyLocationProvider
        nearbyTask=Task { @MainActor in
            defer {
                if nearbyGeneration == generation { nearbyLoading=false; nearbyTask=nil }
            }
            do {
                let location = try await provider.currentLocation()
                try Task.checkCancellation()
                guard nearbyGeneration == generation, sessionStore.userID == owner, scenePhase != .background else { return }
                let candidates = FestivalNearbyCheckIn.candidates(festivals, from:location.coordinate)
                nearbyCandidates=candidates
                // For one unambiguous nearby festival, make confirmation
                // convenient without ever initiating the check-in itself.
                if selectedID == nil, candidates.count == 1 { selectedID=candidates.first?.id }
            } catch {
                guard !Task.isCancelled, nearbyGeneration == generation, sessionStore.userID == owner else { return }
                nearbyCandidates=nil; nearbyError=error.localizedDescription
            }
        }
    }

    private func cancelNearby(clear:Bool) {
        nearbyGeneration=UUID()
        if nearbyTask != nil {
            nearbyTask?.cancel()
            // An old cancelled CLLocationManager must not own the next
            // owner's or next presentation's continuation.
            nearbyLocationProvider=CheckInLocationProvider()
        }
        nearbyTask=nil; nearbyLoading=false
        if clear { nearbyCandidates=nil; nearbyError=nil; nearbyOwner=nil }
    }

    private func checkIn(_ festival: Festival) {
        guard !busy, !nearbyLoading, result == nil, let userID = sessionStore.userID else { return }
        busy = true; message = nil
        requestTask = Task { @MainActor in
            do {
                let location = try await locationProvider.currentLocation()
                try Task.checkCancellation()
                guard sessionStore.userID == userID else { throw APIError.missingAuthToken }
                let payload = FestivalCheckInPayload(festivalID: festival.id,
                    latitude: location.coordinate.latitude, longitude: location.coordinate.longitude,
                    accuracy: location.horizontalAccuracy)
                let response = try await badgeStore.checkIn(payload, expectedUserID: userID)
                guard !Task.isCancelled, sessionStore.userID == userID else { return }
                result = response
                message = response.created ? "Your festival visit was saved." : "You have already earned this festival's badge for this year."
                busy = false
                await badgeStore.load()
            } catch {
                guard !Task.isCancelled, sessionStore.userID == userID else { return }
                message = error.localizedDescription; busy = false
            }
        }
    }
}
