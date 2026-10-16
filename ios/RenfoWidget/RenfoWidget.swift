import WidgetKit
import SwiftUI
import ImageIO

struct NextFestivalEntry: TimelineEntry {
    let date: Date
    let festival: WidgetFestival?
    let display: NextFestivalDisplay
    var isStale = false
    var logoData: Data? = nil
}

struct Provider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> NextFestivalEntry { Self.preview }

    func snapshot(for configuration: ConfigurationAppIntent, in context: Context) async -> NextFestivalEntry {
        if context.isPreview {
            var entry = Self.preview
            if let festivals = try? await NextFestivalRepository.shared.festivals(),
               let festival = festivals.first(where: { $0.id == 1 }) {
                entry = NextFestivalEntry(date: entry.date, festival: festival, display: entry.display,
                    logoData: await WidgetLogoStore.shared.image(for: festival))
            }
            return entry
        }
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
        var logoData: Data?
        do {
            let festivals = try await NextFestivalRepository.shared.festivals()
            guard let festival = festivals.first(where: { $0.id == selected.id }) else {
                return [NextFestivalEntry(date: now, festival: fallback, display: .init(headline: "Festival unavailable", dateLabel: nil,
                    detail: "Edit this widget to choose another festival.", days: nil))]
            }
            logoData = await WidgetLogoStore.shared.image(for: festival)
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
                NextFestivalEntry(date: $0, festival: festival, display: .make(schedule: schedule, now: $0), isStale: schedule.isStale, logoData: logoData)
            }
        } catch {
            return [NextFestivalEntry(date: now, festival: fallback, display: .init(headline: "Schedule unavailable", dateLabel: nil,
                detail: "Connect to the internet or tap to check Renfo.", days: nil), logoData: logoData)]
        }
    }

    static var preview: NextFestivalEntry {
        let day = FestivalSchedulePresentation.today(in: "America/Chicago", now: Date().addingTimeInterval(86400))
        return NextFestivalEntry(date: .now, festival: .init(id: 1, name: "Texas Renaissance Festival", city: "Todd Mission", state: "TX", discontinued: false),
            display: .init(headline: "Next opening", dateLabel: FestivalSchedulePresentation.rangeLabel(day, day), detail: "1001 Dreams · 9:00 AM – 8:00 PM", days: 1, theme: "1001 Dreams", hours: "9:00 AM – 8:00 PM (CDT)"))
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
        Group {
            if entry.festival == nil {
                VStack(alignment: .leading, spacing: 8) {
                    Image(systemName: "crown.fill").font(.title2).foregroundStyle(.secondary)
                    Spacer(minLength: 0)
                    Text(entry.display.headline).font(.headline)
                    Text(entry.display.detail).font(.caption).foregroundStyle(.secondary)
                }
            } else if family == .systemSmall {
                small
            } else {
                medium
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(entry.festival?.url)
        .containerBackground(.fill.tertiary, for: .widget)
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                FestivalWidgetLogo(data: entry.logoData, size: 24)
                Text(entry.display.headline == "Next published opening" ? "Published opening" : "Next opening")
                    .font(.caption.weight(.medium)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.85)
                Spacer(minLength: 0)
                if entry.isStale { offlineSymbol }
            }
            Text(entry.festival?.name ?? "")
                .font(.subheadline.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.85)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 2)
            openingSummary
        }
    }

    private var medium: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .center, spacing: 8) {
                FestivalWidgetLogo(data: entry.logoData, size: 32)
                VStack(alignment: .leading, spacing: 2) {
                    Text(entry.festival?.name ?? "").font(.subheadline.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.85)
                    Text(entry.festival?.location ?? "").font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer(minLength: 0)
                if entry.isStale { offlineSymbol }
            }
            Spacer(minLength: 2)
            openingSummary
            if let theme = entry.display.theme, !theme.isEmpty {
                Text(theme).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            if let hours = entry.display.hours {
                Text(hours).font(.caption).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.85)
            } else if entry.display.days == nil {
                Text(entry.display.detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
            }
        }
    }

    private var openingSummary: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(primaryLabel)
                .font(entry.display.days == nil ? .headline : .title2.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.8)
                .widgetAccentable()
            if let date = entry.display.dateLabel {
                Text(family == .systemMedium && entry.display.headline == "Next published opening" ? "Published · " + date : date)
                    .font(.caption).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.85)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var primaryLabel: String {
        guard let days = entry.display.days, days > 0 else { return entry.display.headline }
        return days == 1 ? "Tomorrow" : "In \(days) days"
    }

    private var offlineSymbol: some View {
        Image(systemName: "wifi.slash").font(.caption2).foregroundStyle(.secondary)
            .accessibilityLabel("Saved schedule; dates and hours may have changed")
    }


}

struct FestivalWidgetLogo: View {
    let data: Data?
    let size: CGFloat

    var body: some View {
        Group {
            if let data, let source = CGImageSourceCreateWithData(data as CFData, nil),
               let image = CGImageSourceCreateImageAtIndex(source, 0, nil) {
                Image(decorative: image, scale: 1)
                    .resizable().widgetAccentedRenderingMode(.desaturated)
                    .scaledToFit()
            } else {
                Image(systemName: "crown.fill").resizable().scaledToFit()
                    .padding(size * 0.2).foregroundStyle(.secondary)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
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
