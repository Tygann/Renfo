import Foundation
import MapKit

actor FestivalPlaceResolver {
    static let shared = FestivalPlaceResolver()

    private var coordinateCache: [String: CLLocationCoordinate2D] = [:]

    func resolveCoordinate(for festival: Festival) async -> CLLocationCoordinate2D? {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { return nil }
        #endif
        if let coordinate = festival.coordinate {
            return coordinate
        }

        let cacheKey = key(for: festival)
        if let cached = coordinateCache[cacheKey] {
            return cached
        }

        guard let query = searchQuery(for: festival), query.isEmpty == false else {
            return nil
        }

        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = query
        request.resultTypes = .pointOfInterest

        do {
            let response = try await MKLocalSearch(request: request).start()
            guard let coordinate = response.mapItems.first?.location.coordinate else {
                return nil
            }
            coordinateCache[cacheKey] = coordinate
            return coordinate
        } catch {
            return nil
        }
    }

    nonisolated func appleMapsURL(for festival: Festival, coordinate: CLLocationCoordinate2D? = nil) -> URL? {
        if let placeId = normalizedPlaceId(from: festival.placeId) {
            return URL(string: "https://maps.apple.com/place?place-id=\(placeId)")
        }

        if let coordinate {
            return URL(string: "http://maps.apple.com/?q=\(coordinate.latitude),\(coordinate.longitude)")
        }

        if let existing = festival.coordinate {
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

    private func key(for festival: Festival) -> String {
        if let placeId = normalizedPlaceId(from: festival.placeId) {
            return "place:\(placeId)"
        }
        return "festival:\(festival.id)"
    }

    private nonisolated func normalizedPlaceId(from value: String?) -> String? {
        let normalized = String(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return normalized.isEmpty ? nil : normalized
    }
}
