import SwiftUI

struct FestivalBadgeView: View {
    @EnvironmentObject private var dataManager: DataManager
    @EnvironmentObject private var sessionStore: SessionStore
    @EnvironmentObject private var badgeStore: FestivalBadgeStore
    @State private var selectedBadge: EarnedFestivalBadge?
    var body: some View {
        Group {
            if badgeStore.userID == sessionStore.userID && !badgeStore.badges.isEmpty {
                ScrollView { EarnedFestivalBadgeGallery { selectedBadge = $0 }.padding() }
            } else {
                CenteredAccountPlaceholder(identifier: "account.badges.viewport") {
                    EarnedFestivalBadgeGallery { selectedBadge = $0 }.padding()
                }
            }
        }
            .navigationTitle("Badges").navigationBarTitleDisplayMode(.large)
            .refreshable { await badgeStore.load() }
            .onChange(of: sessionStore.userID) { _, _ in selectedBadge = nil }
            .navigationDestination(item: $selectedBadge) { badge in
                FestivalBadgeDetailView(festival: EarnedFestivalBadgeGallery.festival(badge, festivals: dataManager.festivals), badge: badge)
            }
    }
}

// The earned gallery keeps its owner-scoped data and attendance details.
struct EarnedFestivalBadgeGallery: View {
    @EnvironmentObject private var dataManager: DataManager
    @EnvironmentObject private var sessionStore: SessionStore
    @EnvironmentObject private var badgeStore: FestivalBadgeStore
    @Environment(\.scenePhase) private var scenePhase
    let onSelect: (EarnedFestivalBadge) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    private var columns: [GridItem] {
        typeSize.isAccessibilitySize ? [GridItem(.flexible())] : [GridItem(.adaptive(minimum: 92, maximum: 120), spacing: 16)]
    }
    var body: some View {
        VStack(spacing: 16) {
            if !sessionStore.isSignedIn {
                ContentUnavailableView("Sign In to View Badges", systemImage: "person.crop.circle",
                    description: Text("Festival check-ins and earned badges are saved to your account."))
            } else if badgeStore.userID != sessionStore.userID {
                ProgressView("Loading badges…").padding()
            } else {
                if let error = badgeStore.error {
                    VStack {
                        Text(error).foregroundStyle(.secondary)
                        Button("Retry") { Task { await badgeStore.load() } }
                            .disabled(badgeStore.isLoading).accessibilityIdentifier("account.badges.retry")
                    }.padding()
                }
                if !badgeStore.hasLoaded && badgeStore.error == nil { ProgressView("Loading badges…").padding() }
                else if badgeStore.hasLoaded && badgeStore.badges.isEmpty {
                    ContentUnavailableView("No Earned Badges Yet", systemImage: "checkmark.seal",
                        description: Text("Check in at a festival using the map's check-in button to earn your first badge."))
                }
                LazyVGrid(columns: columns, spacing: 20) {
                    ForEach(badgeStore.badges.sorted { $0.lastEarnedAt > $1.lastEarnedAt }) { badge in
                        let festival = Self.festival(badge, festivals: dataManager.festivals)
                        Button { onSelect(badge) } label: {
                            VStack(spacing: 8) {
                                EarnedFestivalBadgeImage(festival: festival, badgeKey: badge.festival.badgeKey, width: 276)
                                    .frame(width: 84, height: 84).accessibilityHidden(true)
                                Text(festival.name).font(.caption).lineLimit(typeSize.isAccessibilitySize ? nil : 2)
                                    .fixedSize(horizontal: false, vertical: true)
                                Text("\(badge.years.count) \(badge.years.count == 1 ? "year" : "years")")
                                    .font(.caption2).foregroundStyle(.secondary)
                            }.frame(maxWidth: .infinity).multilineTextAlignment(.center)
                        }.buttonStyle(.plain).accessibilityLabel("\(festival.name), attended \(badge.years.map(String.init).joined(separator: ", "))")
                    }
                }
            }
        }
        .task(id: sessionStore.userID) { await badgeStore.loadIfNeeded() }
        .onChange(of: scenePhase) { _, phase in if phase == .active { Task { await badgeStore.load() } } }
    }

    static func festival(_ badge: EarnedFestivalBadge, festivals: [Festival]) -> Festival {
        festivals.first { $0.id == badge.festivalId } ?? Festival(
            id: badge.festivalId, slug: badge.festival.slug, name: badge.festival.name,
            abbreviation: badge.festival.abbreviation, city: badge.festival.city,
            state: badge.festival.state, stateName: badge.festival.state,
            modified: Date(timeIntervalSince1970: 0), logoKey: badge.festival.logoKey)
    }
}

// Keep the original FestivalBadge entirely intact as the loading/failure/missing
// artwork fallback. Artwork assignments come from the API, never a client map.
struct EarnedFestivalBadgeImage: View {
    let festival: Festival
    let badgeKey: String?
    var width = 780
    var body: some View {
        if let url = FestivalBadgeService.artworkURL(key: badgeKey, width: width) {
            AsyncImage(url: url) { phase in
                if let image = phase.image { image.resizable().scaledToFit() }
                else { FestivalBadge(festival: festival) }
            }
            .aspectRatio(1, contentMode: .fit)
        } else { FestivalBadge(festival: festival) }
    }
}

#Preview {
    NavigationStack { FestivalBadgeView() }
        .environmentObject(DataManager()).environmentObject(SessionStore()).environmentObject(FestivalBadgeStore())
}

// Administrative artwork previews use the published festival catalog, not attendance.
struct FestivalArtworkGalleryView: View {
    @EnvironmentObject private var dataManager: DataManager
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.dismiss) private var dismiss
    private var festivals: [Festival] {
        dataManager.festivals.filter { FestivalBadgeService.artworkURL(key: $0.badgeKey) != nil }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }
    var body: some View {
        ScrollView {
            if dataManager.isLoading && festivals.isEmpty {
                ProgressView("Loading festival artwork…").padding()
            } else if festivals.isEmpty {
                ContentUnavailableView("No Badge Artwork", systemImage: "seal",
                    description: Text("No custom badge artwork is available yet."))
            } else {
                LazyVGrid(columns: typeSize.isAccessibilitySize ? [GridItem(.flexible())] : [GridItem(.adaptive(minimum: 110), spacing: 16)], spacing: 24) {
                    ForEach(festivals) { festival in
                        NavigationLink {
                            VStack(spacing: 24) {
                                EarnedFestivalBadgeImage(festival: festival, badgeKey: festival.badgeKey)
                                    .frame(maxWidth: 280).tilt3D().accessibilityHidden(true)
                                Text(festival.name).font(.title3.weight(.semibold)).multilineTextAlignment(.center)
                            }.padding().frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                                .navigationTitle("Festival Badge").navigationBarTitleDisplayMode(.inline)
                        } label: {
                            VStack(spacing: 8) {
                                EarnedFestivalBadgeImage(festival: festival, badgeKey: festival.badgeKey, width: 276)
                                    .frame(width: 84, height: 84).accessibilityHidden(true)
                                Text(festival.name).font(.caption).multilineTextAlignment(.center)
                            }.frame(maxWidth: .infinity)
                        }.buttonStyle(.plain).accessibilityLabel("Preview \(festival.name) badge")
                    }
                }.padding()
            }
        }
        .navigationTitle("Badge Gallery").navigationBarTitleDisplayMode(.inline)
        .onChange(of: sessionStore.userRole) { _, role in if role != "admin" { dismiss() } }
        .onChange(of: sessionStore.userID) { _, _ in dismiss() }
    }
}
