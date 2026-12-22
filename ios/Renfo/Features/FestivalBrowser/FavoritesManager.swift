import Foundation

final class FavoritesManager: ObservableObject {
    // Singleton instance
    static let shared = FavoritesManager()

    // Use @Published to allow SwiftUI to observe changes
    @Published private(set) var favorites: Set<Int> = []
    private let defaultsKey = "favoriteFestivals"
    
    // Private initializer to ensure no other instances are created
    private init() {
        #if DEBUG && targetEnvironment(simulator)
        if MarketingFestivalFixture.enabled {
            favorites = MarketingFestivalFixture.favorites
            return
        }
        #endif
        loadFavorites()
    }
    
    // Toggle favorite status for a given festival ID
    func toggleFavorite(for festivalID: Int) {
        if favorites.contains(festivalID) {
            favorites.remove(festivalID)
        } else {
            favorites.insert(festivalID)
        }
        saveFavorites()
    }
    
    // Check if a festival is marked as a favorite
    func isFavorite(festivalID: Int) -> Bool {
        return favorites.contains(festivalID)
    }
    
    // Load favorites from UserDefaults
    private func loadFavorites() {
        let defaults = UserDefaults.standard
        if let savedFavorites = defaults.array(forKey: defaultsKey) as? [Int] {
            favorites = Set(savedFavorites)
        }
    }
    
    // Save favorites to UserDefaults
    private func saveFavorites() {
        let defaults = UserDefaults.standard
        defaults.set(Array(favorites), forKey: defaultsKey)
    }
}
