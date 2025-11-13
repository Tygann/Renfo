import Foundation

// MARK: - FestivalStore (NEW)
// Encapsulates JSON load/save for festivals.
struct FestivalStore {
    private let fileURL: URL = {
        let folder = (try? FileStore.appSupportSubfolder("data")) ?? URL(fileURLWithPath: NSTemporaryDirectory())
        return folder.appendingPathComponent("festivals.json")
    }()

    func load() -> [Festival] {
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return [] }
        do {
            let data = try Data(contentsOf: fileURL)
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .iso8601
            return try decoder.decode([Festival].self, from: data)
        } catch {
            print("FestivalStore.load error: \(error)")
            return []
        }
    }

    func save(_ festivals: [Festival]) {
        do {
            let encoder = JSONEncoder()
            encoder.dateEncodingStrategy = .iso8601
            let data = try encoder.encode(festivals)
            try data.write(to: fileURL, options: [.atomic])
        } catch {
            print("FestivalStore.save error: \(error)")
        }
    }
}
