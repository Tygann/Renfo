import Foundation
import CoreLocation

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
        let origin = CLLocationCoordinate2D(latitude: 0, longitude: 0)
        var nearby = Festival.sample
        nearby.id = 2; nearby.name = "Same"; nearby.latitude = 0; nearby.longitude = 0
        var tied = nearby; tied.id = 1
        var far = nearby; far.id = 3; far.name = "Far"; far.latitude = 1
        var missing = nearby; missing.id = 4; missing.name = "A Missing"; missing.latitude = nil
        var invalid = nearby; invalid.id = 5; invalid.name = "Invalid"; invalid.latitude = 91
        let festivals = [missing, nearby, far, invalid, tied]
        try expect(FestivalDistance.sorted(festivals, from: origin).map(\.id) == [1, 2, 3, 4, 5], "Distance order, ties or unknown-last failed")
        try expect(FestivalDistance.sorted(festivals, from: nil).map(\.id) == [4, 3, 5, 1, 2], "Unknown location must use deterministic name order")
        try expect(abs((FestivalDistance.miles(from: origin, to: far.coordinate) ?? 0) - 69.0934) < 0.001, "Straight-line distance mismatch")
        try expect(FestivalDistance.miles(from: origin, to: invalid.coordinate) == nil, "Invalid latitude accepted")
        try expect(FestivalDistance.label(miles: 0, locale: Locale(identifier: "en_US")) == "<0.1 mi", "Zero distance lost")
        try expect(FestivalDistance.label(miles: 1, locale: Locale(identifier: "fr_FR")) == "1,6 km", "Metric locale ignored")
        try expect(FestivalDistance.label(miles: nil) == nil, "Unknown distance fabricated")
        print("PASS: catalog straight-line distance and stable ordering")
        print("PASS: initial failure, live catalog, cached offline fallback, recovery and malformed feed")
    }
}
