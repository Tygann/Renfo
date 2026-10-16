import WidgetKit
import AppIntents

struct FestivalEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Festival"
    static var defaultQuery = FestivalQuery()
    let id: Int
    let name: String
    let location: String
    var logoData: Data? = nil

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)", subtitle: "\(location)",
            image: logoData.map { .init(data: $0, isTemplate: false) } ?? .init(systemName: "crown.fill"))
    }
}

struct FestivalQuery: EntityStringQuery {
    func entities(for identifiers: [Int]) async throws -> [FestivalEntity] {
        let festivals = try await NextFestivalRepository.shared.festivals(preferCache: true).filter { identifiers.contains($0.id) }
        return await entities(festivals)
    }
    func entities(matching string: String) async throws -> [FestivalEntity] {
        let festivals = try await NextFestivalRepository.shared.festivals(preferCache: true).filter {
            $0.name.localizedStandardContains(string) || $0.location.localizedStandardContains(string)
        }
        return await entities(festivals)
    }
    func suggestedEntities() async throws -> [FestivalEntity] {
        let festivals = try await NextFestivalRepository.shared.festivals(preferCache: true)
        return await entities(festivals)
    }
    private func entities(_ festivals: [WidgetFestival]) async -> [FestivalEntity] {
        let images = await WidgetLogoStore.shared.images(for: festivals, allowNetwork: false)
        return festivals.map { FestivalEntity(id: $0.id, name: $0.name, location: $0.location, logoData: images[$0.id]) }
    }
}

struct ConfigurationAppIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Next Festival"
    static var description: IntentDescription = "Choose a festival to see its next opening day and countdown."

    @Parameter(title: "Festival")
    var festival: FestivalEntity?
}
