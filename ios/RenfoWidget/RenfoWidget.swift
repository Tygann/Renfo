import WidgetKit
import SwiftUI

struct NextFestivalEntry: TimelineEntry {
    let date: Date
    let festival: WidgetFestival?
    let display: NextFestivalDisplay
    var isStale = false
}

struct Provider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> NextFestivalEntry { Self.preview }

    func snapshot(for configuration: ConfigurationAppIntent, in context: Context) async -> NextFestivalEntry {
        if context.isPreview { return Self.preview }
        return await entries(for: configuration, now: .now).first!
    }

    func timeline(for configuration: ConfigurationAppIntent, in context: Context) async -> Timeline<NextFestivalEntry> {
        let now = Date()
        return await Timeline(entries: entries(for: configuration, now: now), policy: .after(now.addingTimeInterval(3 * 3600)))
    }

    private func entries(for configuration: ConfigurationAppIntent, now: Date) async -> [NextFestivalEntry] {
        guard let selected = configuration.festival else {
            return [NextFestivalEntry(date: now, festival: nil, display: .init(headline: "Choose your festival", dateLabel: nil,
                detail: "Touch and hold this widget, then choose Edit Widget to select a festival.", days: nil))]
        }
        let fallback = WidgetFestival(id: selected.id, name: selected.name, city: selected.location, state: nil, discontinued: nil)
        do {
            let festivals = try await NextFestivalRepository.shared.festivals()
            guard let festival = festivals.first(where: { $0.id == selected.id }) else {
                return [NextFestivalEntry(date: now, festival: fallback, display: .init(headline: "Festival unavailable", dateLabel: nil,
                    detail: "Edit this widget to choose another festival.", days: nil))]
            }
            let schedule = try await NextFestivalRepository.shared.schedule(for: festival)
            var dates = Set((0...24).map { now.addingTimeInterval(Double($0) * 3600) })
            for season in schedule.seasons {
                guard let zone = season.timezone.flatMap(TimeZone.init(identifier:)) else { continue }
                var calendar = Calendar(identifier: .gregorian); calendar.timeZone = zone
                if let midnight = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now)) { dates.insert(midnight) }
                for row in schedule.openings[season.id] ?? [] {
                    if let start = NextFestivalDisplay.instant(day: row.startDate, time: row.openingTime ?? "00:00:00", zone: zone) { dates.insert(start) }
                    if let end = NextFestivalDisplay.instant(day: row.endDate, time: row.closingTime ?? "00:00:00", zone: zone) {
                        dates.insert(row.closingTime == nil ? calendar.date(byAdding: .day, value: 1, to: end)! : end)
                    }
                }
            }
            return dates.filter { $0 >= now && $0 <= now.addingTimeInterval(86400) }.sorted().map {
                NextFestivalEntry(date: $0, festival: festival, display: .make(schedule: schedule, now: $0), isStale: schedule.isStale)
            }
        } catch {
            return [NextFestivalEntry(date: now, festival: fallback, display: .init(headline: "Schedule unavailable", dateLabel: nil,
                detail: "Connect to the internet or tap to check Renfo.", days: nil))]
        }
    }

    static var preview: NextFestivalEntry {
        NextFestivalEntry(date: .now, festival: .init(id: 1, name: "Texas Renaissance Festival", city: "Todd Mission", state: "TX", discontinued: false),
            display: .init(headline: "Next opening", dateLabel: "Oct 17, 2026", detail: "1001 Dreams · 9:00 AM – 8:00 PM", days: 1))
    }
}

struct RenfoWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: NextFestivalEntry

    var body: some View {
        NextFestivalContent(entry: entry, family: family)
    }
}

struct NextFestivalContent: View {
    let entry: NextFestivalEntry
    let family: WidgetFamily

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Label(entry.display.days != nil ? entry.display.headline : "Next Festival", systemImage: "crown.fill")
                    .font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                Spacer(minLength: 0)
                if entry.isStale { Image(systemName: "wifi.slash").accessibilityLabel("Saved schedule; offline") }
            }
            if let festival = entry.festival {
                Text(festival.name).font(.headline).lineLimit(2).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true)
                Text(festival.location).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 0)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                if let days = entry.display.days, days > 0 {
                    Text("\(days)").font(.system(size: family == .systemSmall ? (entry.isStale ? 24 : 30) : 36, weight: .bold, design: .rounded))
                    Text(days == 1 ? "day to go" : "days to go").font(.caption)
                } else {
                    Text(entry.display.headline).font(.subheadline.weight(.semibold)).lineLimit(2)
                }
            }
            if let label = entry.display.dateLabel { Text(label).font(.caption).lineLimit(1).minimumScaleFactor(0.8) }
            if family == .systemMedium || entry.festival == nil {
                Text(entry.display.detail).font(.caption).foregroundStyle(.secondary).lineLimit(3)
            }
            if entry.isStale { Text("Saved schedule").font(.caption2).foregroundStyle(.secondary).accessibilityLabel("Saved schedule; dates and hours may have changed") }
        }
        .widgetURL(entry.festival?.url)
        .containerBackground(.fill.tertiary, for: .widget)
    }
}

struct RenfoWidget: Widget {
    let kind = "RenfoWidget"
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: ConfigurationAppIntent.self, provider: Provider()) { entry in
            RenfoWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Next Festival")
        .description("Count down to your chosen festival’s next opening day and see its schedule at a glance.")
        .supportedFamilies([.systemSmall, .systemMedium])
        .promptsForUserConfiguration()
    }
}

#Preview(as: .systemSmall) { RenfoWidget() } timeline: { Provider.preview }
#Preview(as: .systemMedium) { RenfoWidget() } timeline: { Provider.preview }
