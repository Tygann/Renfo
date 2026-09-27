import Foundation

enum RenfoAPIConfig {
    private static func stringValue(for key: String) -> String {
        String(Bundle.main.object(forInfoDictionaryKey: key) as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func urlValue(for key: String) -> URL? {
        let raw = stringValue(for: key)
        guard raw.isEmpty == false else { return nil }
        return URL(string: raw)
    }

    static var apiBaseURL: URL {
        urlValue(for: "APIBaseURL") ?? URL(string: "https://www.renfo.app")!
    }

    static var festivalsURL: URL {
        apiBaseURL.appending(path: "api/festivals")
    }

    static var weatherURL: URL {
        apiBaseURL.appending(path: "api/weather")
    }

    static var assetsBaseURL: URL {
        urlValue(for: "AssetBaseURL") ?? URL(string: "https://assets.renfo.app")!
    }

    static var supabaseURL: URL {
        urlValue(for: "SupabaseURL") ?? URL(string: "https://wtfywbnkrfqnktljvfcj.supabase.co")!
    }

    static var supabasePublishableKey: String {
        let configured = stringValue(for: "SupabasePublishableKey")
        if configured.isEmpty == false {
            return configured
        }
        return "sb_publishable_coQVz8AvMw3K9JYc8TvytQ_AUMCmOcl"
    }
}
