import SwiftUI

struct FestivalBadgeView: View {
    @EnvironmentObject private var dataManager: DataManager
    @State private var selectedFestival: Festival?

    private let festivalsOverride: [Festival]?
    private let columns = [
        GridItem(.adaptive(minimum: 92, maximum: 120), spacing: 16)
    ]

    init(festivals: [Festival]? = nil) {
        festivalsOverride = festivals
    }

    private var festivals: [Festival] {
        let source = festivalsOverride ?? dataManager.festivals
        return source.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }

    var body: some View {
        ZStack {
            ScrollView {
                LazyVGrid(columns: columns, spacing: 20) {
                    ForEach(festivals.indices, id: \.self) { index in
                        let festival = festivals[index]

                        Button {
                            selectedFestival = festival
                        } label: {
                            FestivalBadge(festival: festival)
                                .frame(width: 84, height: 84)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(festival.name)
                    }
                }
                .padding(.horizontal)
                .padding(.vertical, 12)
            }

            if dataManager.isLoading && festivals.isEmpty {
                ProgressView()
            } else if festivals.isEmpty {
                ContentUnavailableView(
                    "No Festivals",
                    systemImage: "crown",
                    description: Text("Festival badges will appear here once festivals load.")
                )
            }

        }
        .navigationTitle("Festival Badges")
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(item: $selectedFestival) { festival in
            FestivalBadgeDetailView(festival: festival)
        }
    }
}

#Preview {
    NavigationStack {
        FestivalBadgeView()
    }
    .environmentObject(DataManager())
}

