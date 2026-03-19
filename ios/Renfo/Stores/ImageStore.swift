import Foundation
import SDWebImage

enum ImageType {
    case logo
    case banner
    case map
    case camp
}

private actor ImageAvailabilityProbe {
    static let shared = ImageAvailabilityProbe()

    private var cache: [String: Bool] = [:]

    func isAvailable(url: URL) async -> Bool {
        let key = url.absoluteString
        if let cached = cache[key] {
            return cached
        }

        var request = URLRequest(url: url)
        request.httpMethod = "HEAD"

        do {
            let (_, response) = try await URLSession.shared.data(for: request)
            let available = (response as? HTTPURLResponse)?.statusCode == 200
            cache[key] = available
            return available
        } catch {
            cache[key] = false
            return false
        }
    }
}

enum ImageStore {
    static func prefetchAll(for festivals: [Festival]) async {
        let urls = festivals.flatMap { festival in
            [ImageType.logo, .banner, .map, .camp].compactMap {
                FestivalAssetService.shared.url(for: festival, type: $0)
            }
        }

        guard urls.isEmpty == false else { return }

        await withCheckedContinuation { continuation in
            SDWebImagePrefetcher.shared.prefetchURLs(urls) { _, _ in
                continuation.resume()
            }
        }
    }

    static func remoteImageURL(for festival: Festival, type: ImageType) -> URL? {
        FestivalAssetService.shared.url(for: festival, type: type)
    }

    static func imageURL(for festival: Festival, type: ImageType) -> URL? {
        remoteImageURL(for: festival, type: type)
    }

    static func mapAvailability(for festival: Festival, ensureIfMissing: Bool = false) async -> (map: Bool, camp: Bool) {
        let mapURL = remoteImageURL(for: festival, type: .map)
        let campURL = remoteImageURL(for: festival, type: .camp)

        if ensureIfMissing == false {
            return (mapURL != nil, campURL != nil)
        }

        let mapAvailable: Bool
        if let mapURL {
            mapAvailable = await ImageAvailabilityProbe.shared.isAvailable(url: mapURL)
        } else {
            mapAvailable = false
        }

        let campAvailable: Bool
        if let campURL {
            campAvailable = await ImageAvailabilityProbe.shared.isAvailable(url: campURL)
        } else {
            campAvailable = false
        }

        return (mapAvailable, campAvailable)
    }
}

func remoteImageURL(for festival: Festival, type: ImageType) -> URL? {
    ImageStore.remoteImageURL(for: festival, type: type)
}

func imageURL(for festival: Festival, type: ImageType) -> URL? {
    ImageStore.imageURL(for: festival, type: type)
}

func imageExists(at url: URL, completion: @escaping (Bool) -> Void) {
    Task {
        let available = await ImageAvailabilityProbe.shared.isAvailable(url: url)
        completion(available)
    }
}

func clearImageCache() {
    SDImageCache.shared.clear(with: .all) {
        print("Memory and disk cache cleared successfully.")
    }
}
