import SwiftUI
import Combine

// MARK: - Festival Data Manager
class DataManager: ObservableObject {
    @Published var festivals: [Festival] = []
    @Published var isLoading: Bool = true

    init() {
        Task {
            await loadFestivals()
        }
    }

    @MainActor
    func loadFestivals() async {
        do {
            festivals = try await fetchFestivals()
            isLoading = false
        } catch {
            print("Failed to fetch festivals: \(error)")
            isLoading = false
        }
    }
}
