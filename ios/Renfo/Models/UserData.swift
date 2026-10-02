import Foundation

// MARK: - UserData Struct
struct UserData: Decodable, Sendable {
    let id: String
    let username: String?
    let email: String?
    let firstName: String?
    let lastName: String?
    let role: String
    let avatarURL: String?

    enum CodingKeys: String, CodingKey {
        case id, username, email, firstName, lastName, role
        case avatarURL = "avatar_url"
    }

    var resolvedAvatarURL: URL? {
        guard let avatarURL,
              let url = URL(string: avatarURL, relativeTo: RenfoAPIConfig.apiBaseURL)?.absoluteURL,
              ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { return nil }
        return url
    }
}
