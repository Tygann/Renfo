import WidgetKit
import AppIntents

struct FestivalEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Festival"
    static var defaultQuery = FestivalQuery()
    let id: Int
    let name: String
    let location: String

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)", subtitle: "\(location)")
    }
}

struct FestivalQuery: EntityStringQuery {
    func entities(for identifiers: [Int]) async throws -> [FestivalEntity] {
        try await suggestedEntities().filter { identifiers.contains($0.id) }
    }
    func entities(matching string: String) async throws -> [FestivalEntity] {
        try await suggestedEntities().filter { $0.name.localizedStandardContains(string) || $0.location.localizedStandardContains(string) }
    }
    func suggestedEntities() async throws -> [FestivalEntity] {
        try await NextFestivalRepository.shared.festivals().map {
            FestivalEntity(id: $0.id, name: $0.name, location: $0.location)
        }
    }
}

struct ConfigurationAppIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Next Festival"
    static var description: IntentDescription = "Choose a festival to see its next opening day and countdown."

    @Parameter(title: "Festival")
    var festival: FestivalEntity?
}
