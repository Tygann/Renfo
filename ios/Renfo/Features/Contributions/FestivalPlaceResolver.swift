import Foundation
import MapKit

struct FestivalPlaceLookupKey: Hashable, Sendable {
    let festivalID: Int
    let query: String?
    let placeID: String?
    let latitude: Double?
    let longitude: Double?
}

actor FestivalPlaceResolver {
    static let shared = FestivalPlaceResolver()

    typealias Lookup = @Sendable (String) async -> CLLocationCoordinate2D?
    private struct Cached { let coordinate: CLLocationCoordinate2D; let expires: Date }
    private var coordinateCache: [FestivalPlaceLookupKey: Cached] = [:]
    private var inFlight: [FestivalPlaceLookupKey: Task<CLLocationCoordinate2D?, Never>] = [:]
    private let lookup: Lookup

    init(lookup: @escaping Lookup = { query in
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = query
        request.resultTypes = .pointOfInterest
        do {
            let response = try await MKLocalSearch(request: request).start()
            return response.mapItems.first?.location.coordinate
        }
        catch { return nil }
    }) { self.lookup = lookup }

    nonisolated func lookupKey(for festival: Festival) -> FestivalPlaceLookupKey {
        FestivalPlaceLookupKey(festivalID: festival.id, query: searchQuery(for: festival),
            placeID: normalizedPlaceId(from: festival.placeId), latitude: festival.latitude, longitude: festival.longitude)
    }

    func resolveCoordinate(for festival: Festival) async -> CLLocationCoordinate2D? {
        guard !Task.isCancelled else { return nil }
        if let coordinate = festival.coordinate, CLLocationCoordinate2DIsValid(coordinate) {
            return coordinate
        }
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { return nil }
        #endif
        let key = lookupKey(for: festival)
        let now = Date()
        if let cached = coordinateCache[key], cached.expires > now { return cached.coordinate }
        if let existing = inFlight[key] {
            let result = await existing.value
            return Task.isCancelled ? nil : result
        }
        guard let query = key.query, !query.isEmpty else { return nil }
        coordinateCache = coordinateCache.filter { $0.value.expires > now }
        let work = lookup
        let task = Task<CLLocationCoordinate2D?, Never> {
            guard let result = await work(query), CLLocationCoordinate2DIsValid(result) else { return nil }
            return result
        }
        inFlight[key] = task
        let result = await task.value
        inFlight[key] = nil
        if let result {
            if coordinateCache.count >= 256, let oldest = coordinateCache.min(by: { $0.value.expires < $1.value.expires })?.key {
                coordinateCache.removeValue(forKey: oldest)
            }
            coordinateCache[key] = Cached(coordinate: result, expires: Date().addingTimeInterval(86400))
        }
        return Task.isCancelled ? nil : result
    }

    nonisolated func appleMapsURL(for festival: Festival, coordinate: CLLocationCoordinate2D? = nil) -> URL? {
        if let placeId = normalizedPlaceId(from: festival.placeId) {
            return URL(string: "https://maps.apple.com/place?place-id=\(placeId)")
        }

        if let coordinate, CLLocationCoordinate2DIsValid(coordinate) {
            return URL(string: "http://maps.apple.com/?q=\(coordinate.latitude),\(coordinate.longitude)")
        }

        if let existing = festival.coordinate, CLLocationCoordinate2DIsValid(existing) {
            return URL(string: "http://maps.apple.com/?q=\(existing.latitude),\(existing.longitude)")
        }

        guard let query = searchQuery(for: festival), query.isEmpty == false else {
            return nil
        }
        let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? query
        return URL(string: "https://maps.apple.com/?q=\(encoded)")
    }

    nonisolated func searchQuery(for festival: Festival) -> String? {
        let parts = [
            festival.name,
            festival.address,
            festival.city,
            festival.state,
            festival.zip,
        ]
        let query = parts
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { $0.isEmpty == false }
            .joined(separator: ", ")
        return query.isEmpty ? nil : query
    }

    private nonisolated func normalizedPlaceId(from value: String?) -> String? {
        let normalized = String(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return normalized.isEmpty ? nil : normalized
    }
}
