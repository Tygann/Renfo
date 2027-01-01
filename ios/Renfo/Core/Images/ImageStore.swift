import Foundation
import SDWebImage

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

        let status=await mapAvailabilityStatus(for:festival)
        return (status.map == .available,status.camp == .available)
    }

    static func mapAvailabilityStatus(for festival:Festival) async -> (map:ImageAvailability,camp:ImageAvailability) {
        // An explicit catalog asset key is the published inventory. Only
        // speculative legacy URLs need a HEAD probe before showing a row.
        func status(_ key:String?,_ type:ImageType) async -> ImageAvailability {
            guard let url=remoteImageURL(for:festival,type:type) else{return .missing}
            if let key,!key.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty {return .available}
            return await ImageAvailabilityProbe.shared.status(url:url)
        }
        async let map=status(festival.mapKey,.map)
        async let camp=status(festival.campKey,.camp)
        return await (map,camp)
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
