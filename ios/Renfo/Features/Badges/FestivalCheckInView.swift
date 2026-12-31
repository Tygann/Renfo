import SwiftUI

struct FestivalCheckInView: View {
    let festivals: [Festival]
    @EnvironmentObject private var sessionStore: SessionStore
    @EnvironmentObject private var badgeStore: FestivalBadgeStore
    @Environment(\.dismiss) private var dismiss
    @State private var selectedID: Int?
    @State private var busy = false
    @State private var message: String?
    @State private var result: FestivalCheckInResult?
    @State private var requestTask: Task<Void, Never>?
    @State private var locationProvider = CheckInLocationProvider()
    @State private var showAccount = false

    init(festivals: [Festival], selectedFestivalID: Int? = nil) {
        self.festivals = festivals
        _selectedID = State(initialValue: selectedFestivalID)
    }

    private var selectedFestival: Festival? { festivals.first { $0.id == selectedID } }
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Festival", selection: $selectedID) {
                        Text("Choose a festival").tag(nil as Int?)
                        ForEach(festivals.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }) { festival in
                            Text(festival.name).tag(Optional(festival.id))
                        }
                    }.pickerStyle(.navigationLink).disabled(busy)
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
                                .disabled(result != nil)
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
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { requestTask?.cancel(); dismiss() } } }
            .sheet(isPresented: $showAccount) {
                AccountNavigationStack {
                    AccountView().toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { showAccount = false } } }
                }
            }
            .onChange(of: selectedID) { _, _ in result = nil; message = nil }
            .onChange(of: sessionStore.userID) { _, _ in requestTask?.cancel(); result = nil; message = nil; busy = false }
            .onDisappear { requestTask?.cancel() }
            .interactiveDismissDisabled(busy)
        }
    }

    private func checkIn(_ festival: Festival) {
        guard let userID = sessionStore.userID else { return }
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
