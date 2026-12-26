import Foundation

@main
struct FestivalFeedContractTests {
    static func main() async throws {
        let temp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: temp) }
        let store = FestivalStore(fileURL: temp.appendingPathComponent("fixture-feed.json"))
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [AccountStubProtocol.self]
        let repository = FestivalRepository(
            apiClient: APIClient(session: URLSession(configuration: configuration)),
            festivalStore: store
        )

        AccountStubProtocol.reset(status: 503, body: "{\"error\":\"fixture offline\"}")
        do {
            _ = try await repository.loadFestivalFeed(forceRefresh: true)
            throw ContractFailure(message: "A first-load failure was reported as an empty feed")
        } catch APIError.http(let status, _) {
            try expect(status == 503, "Initial request failure was lost")
        }

        AccountStubProtocol.reset(body: "[{\"id\":901,\"name\":\"Fixture Festival\"}]")
        let live = try await repository.loadFestivalFeed(forceRefresh: true)
        try expect(live.festivals.map(\.id) == [901] && live.dataState != "stale",
                   "Confirmed live catalog was not accepted")
        guard let saved = store.loadFeed() else { throw ContractFailure(message: "Successful feed not cached") }

        AccountStubProtocol.reset(status: 503, body: "{\"error\":\"fixture offline\"}")
        let stale = try await repository.loadFestivalFeed(forceRefresh: true)
        try expect(stale.festivals.map(\.id) == [901] && stale.dataState == "stale"
                    && stale.dataSource == "local-cache" && stale.staleAsOf != nil,
                   "Failed refresh was not marked as cached data")
        try expect(stale.cachedAt == saved.cachedAt && store.loadFeed()?.dataState != "stale",
                   "Failed refresh rewrote the persisted successful feed")

        AccountStubProtocol.reset(body: "[]")
        let empty = try await repository.loadFestivalFeed(forceRefresh: true)
        try expect(empty.festivals.isEmpty && empty.dataState != "stale", "A confirmed empty response was not accepted")
        AccountStubProtocol.reset(body: "{\"error\":\"not a catalog\"}")
        let malformed = try await repository.loadFestivalFeed(forceRefresh: true)
        try expect(malformed.festivals.isEmpty && malformed.dataState == "stale",
                   "Malformed successful response was confused with a confirmed empty feed")
        print("PASS: initial failure, live catalog, cached offline fallback, recovery and malformed feed")
    }
}
