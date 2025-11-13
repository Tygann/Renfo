import Foundation

// MARK: - FileStore Utility (NEW)
// Centralized helper for Application Support subfolders and backup exclusion.
enum FileStore {
    static func appSupportSubfolder(_ name: String, excludeFromBackup: Bool = true) throws -> URL {
        let base = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        var folder = base.appendingPathComponent(name, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        if excludeFromBackup {
            var rv = URLResourceValues()
            rv.isExcludedFromBackup = true
            try? folder.setResourceValues(rv)
        }
        return folder
    }
}
