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
            display: .init(headline: "Next opening", dateLabel: FestivalSchedulePresentation.rangeLabel(day, day), detail: "1001 Dreams · 9:00 AM – 8:00 PM", days: 1))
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
        ViewThatFits(in: .vertical) {
            smallLayout(condensed: false)
            smallLayout(condensed: true)
        }
    }

    private func smallLayout(condensed: Bool) -> some View {
        VStack(alignment: .leading, spacing: condensed ? 3 : 5) {
            HStack(alignment: .top) {
                FestivalWidgetLogo(data: entry.logoData, size: condensed ? 30 : 38)
                Spacer(minLength: 6)
                if let days = entry.display.days, days > 0 { countdown(days, compact: true, condensed: condensed) }
                else { statusSymbol }
            }
            Spacer(minLength: 0)
            Text(entry.festival?.name ?? "")
                .font(.system(size: condensed ? 14 : 15, weight: .semibold)).lineLimit(3)
                .minimumScaleFactor(0.9).fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 2) {
                Text(entry.display.headline).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                if let date = entry.display.dateLabel {
                    Text(date).font(.caption.weight(.medium)).lineLimit(1).minimumScaleFactor(0.85)
                }
            }
            if entry.isStale { savedSchedule }
        }
    }

    private var medium: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 10) {
                FestivalWidgetLogo(data: entry.logoData, size: 42)
                VStack(alignment: .leading, spacing: 3) {
                    Text(entry.festival?.name ?? "").font(.subheadline.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.85)
                    Text(entry.festival?.location ?? "").font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
            }
            Spacer(minLength: 0)
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(entry.display.headline).font(.caption.weight(.medium)).foregroundStyle(.secondary)
                    if let date = entry.display.dateLabel { Text(date).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.85) }
                    Text(entry.display.detail).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                    if entry.isStale { savedSchedule }
                }
                Spacer(minLength: 0)
                if let days = entry.display.days, days > 0 { countdown(days, compact: false).frame(width: 64) }
            }
        }
    }

    private func countdown(_ days: Int, compact: Bool, condensed: Bool = false) -> some View {
        VStack(alignment: compact ? .trailing : .center, spacing: 0) {
            Text("\(days)").font(.system(size: compact ? (condensed ? 26 : 32) : 44, weight: .bold, design: .rounded))
                .monospacedDigit().lineLimit(1).minimumScaleFactor(0.65).widgetAccentable()
            Text(days == 1 ? "day to go" : "days to go").font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(days) \(days == 1 ? "day" : "days") until the next published opening")
    }

    private var statusSymbol: some View {
        Image(systemName: entry.display.days == 0 ? "calendar.badge.clock" : "calendar")
            .font(.title3).foregroundStyle(.secondary).accessibilityHidden(true)
    }

    private var savedSchedule: some View {
        Label("Saved schedule", systemImage: "wifi.slash").font(.caption2).foregroundStyle(.secondary)
            .accessibilityLabel("Saved schedule; dates and hours may have changed")
    }
}

struct FestivalWidgetLogo: View {
    @Environment(\.widgetRenderingMode) private var renderingMode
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
        .padding(3)
        .frame(width: size, height: size)
        .background {
            if data != nil && renderingMode == .fullColor {
                RoundedRectangle(cornerRadius: 8).fill(.white.opacity(0.94))
            }
        }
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
