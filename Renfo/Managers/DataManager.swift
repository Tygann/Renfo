import SwiftUI
import Combine

// MARK: - Festival Data Manager
class DataManager: ObservableObject {
    @Published var festivals: [Festival] = []
    @Published var isLoading: Bool = true
    
    private let festivalCacheKey = "cachedFestivals"

    init() {
        // Try loading cached festivals first
        loadCachedFestivals()
        
        // Then try loading from Supabase
        Task {
            await loadFestivals()
        }
    }
    
    // MARK: - Load Cached Festivals from UserDefaults
    private func loadCachedFestivals() {
        if let cachedData = UserDefaults.standard.data(forKey: festivalCacheKey) {
            do {
                let cachedFestivals = try JSONDecoder().decode([Festival].self, from: cachedData)
                self.festivals = cachedFestivals
            } catch {
                print("Failed to load cached festivals: \(error)")
            }
        }
    }
    
    // MARK: - Cache Festivals to UserDefaults
    private func cacheFestivals(_ festivals: [Festival]) {
        do {
            let encodedData = try JSONEncoder().encode(festivals)
            UserDefaults.standard.set(encodedData, forKey: festivalCacheKey)
        } catch {
            print("Failed to cache festivals: \(error)")
        }
    }

    // MARK: - Load Festivals from Supabase
    @MainActor
    func loadFestivals() async {
        isLoading = true
        do {
            let fetchedFestivals = try await fetchFestivals()
            self.festivals = fetchedFestivals
            cacheFestivals(fetchedFestivals)  // Cache the fetched festivals
            isLoading = false
        } catch {
            print("Failed to fetch festivals: \(error)")
            isLoading = false
        }
    }
}


//import SwiftUI
//import Combine
//
//// MARK: - Festival Data Manager
//class DataManager: ObservableObject {
//    @Published var festivals: [Festival] = []
//    @Published var isLoading: Bool = true
//
//    init() {
//        Task {
//            await loadFestivals()
//        }
//    }
//
//    @MainActor
//    func loadFestivals() async {
//        do {
//            festivals = try await fetchFestivals()
//            isLoading = false
//        } catch {
//            print("Failed to fetch festivals: \(error)")
//            isLoading = false
//        }
//    }
//}
