import Foundation
import CryptoKit
import ImageIO
import UniformTypeIdentifiers

actor WidgetLogoStore {
    static let shared = WidgetLogoStore()
    private let session: URLSession
    private let directory: URL

    init(session: URLSession = .shared, directory: URL = URL.cachesDirectory.appending(path: "WidgetLogos")) {
        self.session = session
        self.directory = directory
    }

    func image(for festival: WidgetFestival, allowNetwork: Bool = true) async -> Data? {
        guard let url = festival.logoURL else { return nil }
        let key = SHA256.hash(data: Data(url.absoluteString.utf8)).map { String(format: "%02x", $0) }.joined()
        let file = directory.appending(path: key + ".png")
        let cached = try? Data(contentsOf: file)
        let modified = (try? file.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
        let age = Date().timeIntervalSince(modified)
        if cached != nil && age < 7 * 86400 { return cached }
        guard allowNetwork, !Task.isCancelled else { return age < 30 * 86400 ? cached : nil }
        do {
            let request = URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 2)
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200,
                  let thumbnail = Self.thumbnail(data) else { return age < 30 * 86400 ? cached : nil }
            try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try? thumbnail.write(to: file, options: .atomic)
            trimCache()
            return thumbnail
        } catch { return age < 30 * 86400 ? cached : nil }
    }

    // Background prefetch uses four downloads with a short best-effort budget.
    // Picker queries pass allowNetwork: false and only read existing thumbnails.
    func images(for festivals: [WidgetFestival], allowNetwork: Bool = true) async -> [Int: Data] {
        let deadline = Date().addingTimeInterval(3)
        return await withTaskGroup(of: [Int: Data].self) { group in
            for worker in 0..<min(4, festivals.count) {
                group.addTask {
                    var images: [Int: Data] = [:]
                    for index in stride(from: worker, to: festivals.count, by: 4) {
                        let festival = festivals[index]
                        if let data = await self.image(for: festival, allowNetwork: allowNetwork && Date() < deadline) { images[festival.id] = data }
                    }
                    return images
                }
            }
            var images: [Int: Data] = [:]
            for await batch in group { images.merge(batch, uniquingKeysWith: { first, _ in first }) }
            return images
        }
    }

    private func trimCache() {
        let files = (try? FileManager.default.contentsOfDirectory(at: directory,
            includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        let dated = files.map { ($0, (try? $0.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast) }
            .sorted { $0.1 > $1.1 }
        for (index, item) in dated.enumerated() where index >= 256 || Date().timeIntervalSince(item.1) > 30 * 86400 {
            try? FileManager.default.removeItem(at: item.0)
        }
    }

    static func thumbnail(_ data: Data) -> Data? {
        guard data.count <= 4 * 1024 * 1024,
              let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: 128,
                kCGImageSourceShouldCacheImmediately: true
              ] as CFDictionary) else { return nil }
        let result = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(result, UTType.png.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(destination, image, nil)
        guard CGImageDestinationFinalize(destination) else { return nil }
        return result as Data
    }
}
