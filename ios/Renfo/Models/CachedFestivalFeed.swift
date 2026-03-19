import Foundation

struct CachedFestivalFeed: Codable {
    var festivals: [Festival]
    var etag: String?
    var lastModified: String?
    var dataState: String?
    var dataSource: String?
    var staleAsOf: String?
    var cachedAt: Date
}
