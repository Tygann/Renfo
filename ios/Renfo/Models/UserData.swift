import Foundation

// MARK: - UserData Struct
struct UserData: Decodable {
    let id: String
    let username: String?
    let email: String?
    let firstName: String?
    let lastName: String?
    let role: String
}
