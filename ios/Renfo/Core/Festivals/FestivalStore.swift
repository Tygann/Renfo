import Foundation

struct FestivalStore {
    private let fileURL: URL

    init(fileURL: URL? = nil) {
        if let fileURL {
            self.fileURL = fileURL
            return
        }
        let folder = (try? FileStore.appSupportSubfolder("data")) ?? URL(fileURLWithPath: NSTemporaryDirectory())
        self.fileURL = folder.appendingPathComponent("festival-feed.json")
    }

    func loadFeed() -> CachedFestivalFeed? {
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return nil }

        do {
            let data = try Data(contentsOf: fileURL)
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .iso8601
            return try decoder.decode(CachedFestivalFeed.self, from: data)
        } catch {
            print("FestivalStore.loadFeed error: \(error)")
            return nil
        }
    }

    func load() -> [Festival] {
        loadFeed()?.festivals ?? []
    }

    func saveFeed(_ feed: CachedFestivalFeed) {
        do {
            let encoder = JSONEncoder()
            encoder.dateEncodingStrategy = .iso8601
            let data = try encoder.encode(feed)
            try data.write(to: fileURL, options: [.atomic])
        } catch {
            print("FestivalStore.saveFeed error: \(error)")
        }
    }

    func save(_ festivals: [Festival]) {
        saveFeed(
            CachedFestivalFeed(
                festivals: festivals,
                etag: nil,
                lastModified: nil,
                dataState: nil,
                dataSource: "local",
                staleAsOf: nil,
                cachedAt: Date()
            )
        )
    }
}
