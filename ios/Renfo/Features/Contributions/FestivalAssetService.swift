import Foundation

final class FestivalAssetService {
    static let shared = FestivalAssetService()

    private init() {}

    func url(for festival: Festival, type: ImageType) -> URL? {
        #if DEBUG && targetEnvironment(simulator)
        if MarketingFestivalFixture.enabled { return MarketingFestivalFixture.asset(for: festival.id, type: type) }
        #endif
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
