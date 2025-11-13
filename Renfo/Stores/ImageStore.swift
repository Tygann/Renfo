import Foundation
import SDWebImage

// MARK: - ImageStore (NEW)
// Manages local asset files and remote URL building.
// If you want concurrency safety later, convert to an actor and expose a shared instance.

enum ImageType {
    case logo
    case banner
    case map
    case camp
    
    var suffix: String {
        switch self {
        case .logo:   return "-logo"
        case .banner: return "-banner"
        case .map:    return "-map"
        case .camp:   return "-camp"
        }
    }
}

enum ImageStore {
    // Application Support/assets
    static var assetsFolder: URL = {
        let folder = (try? FileStore.appSupportSubfolder("assets")) ?? URL(fileURLWithPath: NSTemporaryDirectory())
        return folder
    }()

    static func fileName(for festival: Festival, type: ImageType) -> String {
        "\(festival.state.lowercased())-\(festival.abbreviation.lowercased())\(type.suffix).png"
    }

    static func localImageURL(for festival: Festival, type: ImageType) -> URL {
        assetsFolder.appendingPathComponent(fileName(for: festival, type: type))
    }

    static func ensureDownloaded(for festival: Festival, type: ImageType) async {
        let localURL = localImageURL(for: festival, type: type)
        if FileManager.default.fileExists(atPath: localURL.path) { return }
        guard let remoteURL = remoteImageURL(for: festival, type: type) else { return }
        do {
            let (data, response) = try await URLSession.shared.data(from: remoteURL)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { return }
            try data.write(to: localURL, options: [.atomic])
        } catch {
            print("ImageStore.ensureDownloaded error: \(error)")
        }
    }

    static func prefetchAll(for festivals: [Festival]) async {
        await withTaskGroup(of: Void.self) { group in
            for festival in festivals {
                for type in [ImageType.logo, .banner, .map, .camp] {
                    group.addTask { await ensureDownloaded(for: festival, type: type) }
                }
            }
        }
    }

    static func isLocallyAvailable(for festival: Festival, type: ImageType) -> Bool {
        let local = localImageURL(for: festival, type: type)
        return FileManager.default.fileExists(atPath: local.path)
    }

    static func mapAvailability(for festival: Festival, ensureIfMissing: Bool = false) async -> (map: Bool, camp: Bool) {
        var mapAvailable = isLocallyAvailable(for: festival, type: .map)
        var campAvailable = isLocallyAvailable(for: festival, type: .camp)

        if ensureIfMissing && !mapAvailable {
            await ensureDownloaded(for: festival, type: .map)
            mapAvailable = isLocallyAvailable(for: festival, type: .map)
        }
        if ensureIfMissing && !campAvailable {
            await ensureDownloaded(for: festival, type: .camp)
            campAvailable = isLocallyAvailable(for: festival, type: .camp)
        }
        return (mapAvailable, campAvailable)
    }

    static func remoteImageURL(for festival: Festival, type: ImageType) -> URL? {
        let imagePath = "\(festival.state.lowercased())-\(festival.abbreviation.lowercased())\(type.suffix).png"
        let publicURLString = "https://wtfywbnkrfqnktljvfcj.supabase.co/storage/v1/object/public/assets/\(imagePath)"
        return URL(string: publicURLString)
    }

    static func imageURL(for festival: Festival, type: ImageType) -> URL? {
        let local = localImageURL(for: festival, type: type)
        if FileManager.default.fileExists(atPath: local.path) {
            return local
        }
        return remoteImageURL(for: festival, type: type)
    }
}

// MARK: - Global Forwarders for Compatibility (moved from ImageManager)
func remoteImageURL(for festival: Festival, type: ImageType) -> URL? {
   ImageStore.remoteImageURL(for: festival, type: type)
}

func imageURL(for festival: Festival, type: ImageType) -> URL? {
   ImageStore.imageURL(for: festival, type: type)
}

// DEPRECATED: Prefer local availability checks via ImageStore. Keep for debugging/network checks only.
func imageExists(at url: URL, completion: @escaping (Bool) -> Void) {
   var request = URLRequest(url: url)
   request.httpMethod = "HEAD"
   URLSession.shared.dataTask(with: request) { (_, response, _) in
       if let httpResponse = response as? HTTPURLResponse, httpResponse.statusCode == 200 {
           completion(true)
       } else {
           completion(false)
       }
   }.resume()
}

// MARK: - Cache Utilities (moved from ImageManager)
func clearImageCache() {
   SDImageCache.shared.clear(with: .all, completion: {
       print("Memory and disk cache cleared successfully.")
       SDImageCache.shared.removeImageFromDisk(forKey: nil)
   })
}
