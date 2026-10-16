import Foundation

struct FestivalLink: Identifiable, Equatable {
    let value: String
    var id: String { value }
    static func normalized(_ value: String?) -> String? {
        guard let value else { return nil }
        let text = value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return text.isEmpty ? nil : text
    }
    init?(url: URL) {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              ((parts.scheme == "https" && ["renfo.app", "www.renfo.app"].contains(parts.host?.lowercased() ?? "")) || (parts.scheme == "renfo" && parts.host == "f")),
              parts.user == nil, parts.password == nil, parts.port == nil else { return nil }
        let path = parts.scheme == "renfo" ? "/f" + parts.path : parts.path
        let raw: String?
        if path.hasPrefix("/f/") {
            raw = String(path.dropFirst(3)).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        } else if path == "/" || path.isEmpty {
            raw = parts.queryItems?.first(where: { $0.name == "festival" })?.value
        } else { return nil }
        guard let value = Self.normalized(raw), !value.contains("/"), !value.contains("\\"), value != ".", value != ".." else { return nil }
        self.value = value
    }
    func matches(id: Int, slug: String?) -> Bool { value == String(id) || value == Self.normalized(slug) }
    static func shareURL(id: Int, slug: String?) -> URL {
        let value = normalized(slug) ?? String(id)
        var parts = URLComponents()
        parts.scheme = "https"; parts.host = "www.renfo.app"; parts.path = "/f/" + value
        return parts.url!
    }
}
