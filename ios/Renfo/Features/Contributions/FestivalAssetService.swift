import Foundation

enum ImageType {case logo,banner,map,camp}

enum ImageAvailability: Equatable, Sendable {case available,missing,unknown}

// Cache only authoritative HEAD results within a bounded public-asset lifetime.
// An offline/5xx result is not proof that an image does not exist.
actor ImageAvailabilityProbe {
    static let shared=ImageAvailabilityProbe()
    private struct Entry {let result:ImageAvailability;let expires:Date}
    private let session:URLSession
    private let now:()->Date
    private var cache:[String:Entry]=[:]
    private var inFlight:[String:Task<ImageAvailability,Never>]=[:]
    init(session:URLSession = .shared,now:@escaping ()->Date = Date.init) {self.session=session;self.now=now}
    func status(url:URL) async -> ImageAvailability {
        guard !Task.isCancelled else{return .unknown}
        let key=url.absoluteString,date=now()
        cache=cache.filter{$0.value.expires>date}
        if let existing=cache[key] {return existing.result}
        if let pending=inFlight[key] {let result=await pending.value;return Task.isCancelled ? .unknown:result}
        let task=Task<ImageAvailability,Never> { [self] in
            defer {inFlight[key]=nil}
            var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData);request.httpMethod="HEAD"
            do {
                let (_,response)=try await session.data(for:request)
                let code=(response as? HTTPURLResponse)?.statusCode ?? 0
                switch code {
                case 200..<300:
                    cache[key]=Entry(result:.available,expires:now().addingTimeInterval(600));return .available
                case 404,410:
                    cache[key]=Entry(result:.missing,expires:now().addingTimeInterval(60));return .missing
                default:return .unknown
                }
            } catch {return .unknown}
        }
        inFlight[key]=task
        let result=await task.value
        return Task.isCancelled ? .unknown:result
    }
    func isAvailable(url:URL) async -> Bool {await status(url:url) == .available}
}

final class FestivalAssetService {
    static let shared = FestivalAssetService()

    private init() {}

    func url(for festival: Festival, type: ImageType) -> URL? {
        if type == .logo {
            return FestivalLogoSource.url(key: festival.logoKey, state: festival.state, abbreviation: festival.abbreviation)
        }
        if let explicit = normalizeAssetKey(assetKey(for: festival, type: type)) {
            return buildAssetURL(for: explicit)
        }

        guard let legacyKey = legacyAssetKey(for: festival, type: type) else {
            return nil
        }
        return buildAssetURL(for: legacyKey)
    }

    func fallbackLogoAssetName() -> String {
        "RenfoLogo"
    }

    private func assetKey(for festival: Festival, type: ImageType) -> String? {
        switch type {
        case .logo:
            return festival.logoKey
        case .banner:
            return nil
        case .map:
            return festival.mapKey
        case .camp:
            return festival.campKey
        }
    }

    private func normalizeAssetKey(_ value: String?) -> String? {
        let trimmed = String(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.isEmpty == false else { return nil }
        if trimmed.lowercased().hasPrefix("http://") || trimmed.lowercased().hasPrefix("https://") {
            return trimmed
        }
        return trimmed.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }

    private func buildAssetURL(for key: String) -> URL? {
        if key.lowercased().hasPrefix("http://") || key.lowercased().hasPrefix("https://") {
            return URL(string: key)
        }
        return RenfoAPIConfig.assetsBaseURL.appending(path: key)
    }

    private func legacyAssetKey(for festival: Festival, type: ImageType) -> String? {
        let state = sanitizeLegacyPart(festival.state)
        let abbreviation = sanitizeLegacyPart(festival.abbreviation)
        guard state.isEmpty == false, abbreviation.isEmpty == false else { return nil }

        let suffix: String
        switch type {
        case .logo:
            suffix = "logo"
        case .banner:
            suffix = "banner"
        case .map:
            suffix = "map"
        case .camp:
            suffix = "camp"
        }

        return "\(state)-\(abbreviation)-\(suffix).png"
    }

    private func sanitizeLegacyPart(_ value: String?) -> String {
        String(value ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
            .replacingOccurrences(of: "[^a-z0-9]", with: "", options: .regularExpression)
    }
}
