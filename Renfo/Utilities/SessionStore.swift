import SwiftUI
import Combine

// MARK: - Session Management
class SessionStore: ObservableObject {
    @Published var isUserSignedIn: Bool = false
    @Published var userName: String?
    // @Published var userEmail: String?
}
