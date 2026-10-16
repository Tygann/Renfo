import Foundation

// Shared by the app and widget so explicit and legacy artwork resolve identically.
enum FestivalLogoSource {
    static func url(key: String?, state: String?, abbreviation: String?) -> URL? {
        let key = (key ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !key.isEmpty {
            if let url = URL(string: key), ["https", "http"].contains(url.scheme?.lowercased() ?? "") { return url }
            return RenfoAPIConfig.assetsBaseURL.appending(path: key.trimmingCharacters(in: CharacterSet(charactersIn: "/")))
        }
        func part(_ value: String?) -> String {
            (value ?? "").lowercased().replacingOccurrences(of: "[^a-z0-9]", with: "", options: .regularExpression)
        }
        let state = part(state), abbreviation = part(abbreviation)
        guard !state.isEmpty, !abbreviation.isEmpty else { return nil }
        return RenfoAPIConfig.assetsBaseURL.appending(path: "\(state)-\(abbreviation)-logo.png")
    }
}
