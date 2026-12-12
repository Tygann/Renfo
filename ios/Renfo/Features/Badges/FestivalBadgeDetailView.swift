import SwiftUI

struct FestivalBadgeDetailView: View {
    let festival: Festival
    let badge: EarnedFestivalBadge
    @State private var selectedYear: Int?
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .body) private var yearColumnWidth: CGFloat = 92

    private var columns: [GridItem] {
        if typeSize.isAccessibilitySize {
            return [GridItem(.flexible())]
        }
        return [GridItem(.adaptive(minimum: max(92, yearColumnWidth)), spacing: 12)]
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                EarnedFestivalBadgeImage(festival: festival, badgeKey: badge.festival.badgeKey)
                    .frame(maxWidth: 280).tilt3D().accessibilityHidden(true)
                Text(festival.name).font(.title3.weight(.semibold)).fontDesign(.rounded).multilineTextAlignment(.center)
                Text("\(badge.years.count) \(badge.years.count == 1 ? "year" : "years") attended")
                    .foregroundStyle(.secondary)
                LazyVGrid(columns: columns, spacing: 12) {
                    ForEach(badge.years, id: \.self) { year in
                        Button { selectedYear = year } label: {
                            LaurelChip(label: String(year), isSelected: (selectedYear ?? badge.years.first) == year)
                                .padding(.vertical, 4).frame(minHeight: 44)
                        }
                            .buttonStyle(.plain)
                            .accessibilityLabel("View \(String(year)) check-in date")
                            .accessibilityAddTraits((selectedYear ?? badge.years.first) == year ? .isSelected : [])
                    }
                }
                if let year = selectedYear ?? badge.years.first {
                    Text(checkInDate(year: year)).font(.subheadline).foregroundStyle(.secondary)
                }
            }.padding()
        }
        .navigationTitle("Festival Badge").navigationBarTitleDisplayMode(.inline)
    }

    private func checkInDate(year: Int) -> String {
        guard let record = badge.checkIns.first(where: { $0.attendanceYear == year }) else { return "\(year): Check-in date unavailable." }
        if let local = record.checkedInLocalDate {
            return "Checked in \(FestivalSchedulePresentation.rangeLabel(local, local))"
        }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let date = formatter.date(from: record.checkedInAt) ?? ISO8601DateFormatter().date(from: record.checkedInAt)
        guard let date else { return "\(year): Check-in date unavailable." }
        let dateFormatter = FestivalSchedulePresentation.dateFormatter("yyyy-MM-dd")
        let day = dateFormatter.string(from: date)
        return "Checked in \(FestivalSchedulePresentation.rangeLabel(day, day)) (UTC)"
    }
}
