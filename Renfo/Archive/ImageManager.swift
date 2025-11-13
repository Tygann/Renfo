import Foundation
import SwiftUI
import SDWebImageSwiftUI

// NOTE: ImageType moved to ImageStore.swift

// MARK: - Image URL Builder (OLD - remote only)
// func imageURL(for festival: Festival, type: ImageType) -> URL? {
//     let imagePath = "\(festival.state.lowercased())-\(festival.abbreviation.lowercased())\(type.suffix).png"
//     let publicURLString = "https://wtfywbnkrfqnktljvfcj.supabase.co/storage/v1/object/public/assets/\(imagePath)"
//     return URL(string: publicURLString)
// }

// MARK: - Offline Image Store (NEW)
//enum LocalImageStore {
//    static var assetsFolder: URL = {
//        let appSupport = try! FileManager.default.url(for: .applicationSupportDirectory,
//                                                      in: .userDomainMask,
//                                                      appropriateFor: nil,
//                                                      create: true)
//        var folder = appSupport.appendingPathComponent("assets", isDirectory: true)
//        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
//        var rv = URLResourceValues()
//        rv.isExcludedFromBackup = true
//        try? folder.setResourceValues(rv)
//        return folder
//    }()
//
//    static func fileName(for festival: Festival, type: ImageType) -> String {
//        "\(festival.state.lowercased())-\(festival.abbreviation.lowercased())\(type.suffix).png"
//    }
//
//    static func localImageURL(for festival: Festival, type: ImageType) -> URL {
//        assetsFolder.appendingPathComponent(fileName(for: festival, type: type))
//    }
//
//    static func ensureDownloaded(for festival: Festival, type: ImageType) async {
//        let localURL = localImageURL(for: festival, type: type)
//        if FileManager.default.fileExists(atPath: localURL.path) { return }
//        guard let remoteURL = remoteImageURL(for: festival, type: type) else { return }
//        do {
//            let (data, response) = try await URLSession.shared.data(from: remoteURL)
//            guard (response as? HTTPURLResponse)?.statusCode == 200 else { return }
//            try data.write(to: localURL, options: [.atomic])
//        } catch {
//            print("Failed to download image \(remoteURL): \(error)")
//        }
//    }
//
//    static func prefetchAll(for festivals: [Festival]) async {
//        await withTaskGroup(of: Void.self) { group in
//            for festival in festivals {
//                for type in [ImageType.logo, .banner, .map, .camp] {
//                    group.addTask { await ensureDownloaded(for: festival, type: type) }
//                }
//            }
//        }
//    }
//}

// MARK: - LocalImageStore Availability Helpers (NEW)
//extension LocalImageStore {
//    static func isLocallyAvailable(for festival: Festival, type: ImageType) -> Bool {
//        let local = localImageURL(for: festival, type: type)
//        return FileManager.default.fileExists(atPath: local.path)
//    }
//
//    // Returns local availability for map and camp. If ensureIfMissing is true, attempts to download missing ones.
//    static func mapAvailability(for festival: Festival, ensureIfMissing: Bool = false) async -> (map: Bool, camp: Bool) {
//        var mapAvailable = isLocallyAvailable(for: festival, type: .map)
//        var campAvailable = isLocallyAvailable(for: festival, type: .camp)
//
//        if ensureIfMissing && !mapAvailable {
//            await ensureDownloaded(for: festival, type: .map)
//            mapAvailable = isLocallyAvailable(for: festival, type: .map)
//        }
//        if ensureIfMissing && !campAvailable {
//            await ensureDownloaded(for: festival, type: .camp)
//            campAvailable = isLocallyAvailable(for: festival, type: .camp)
//        }
//
//        return (mapAvailable, campAvailable)
//    }
//}

//// Forwarders to ImageStore (NEW)
//func remoteImageURL(for festival: Festival, type: ImageType) -> URL? {
//    ImageStore.remoteImageURL(for: festival, type: type)
//}
//
//func imageURL(for festival: Festival, type: ImageType) -> URL? {
//    ImageStore.imageURL(for: festival, type: type)
//}
//
//// DEPRECATED: Prefer local availability checks via ImageStore. Keep for debugging/network checks only.
//func imageExists(at url: URL, completion: @escaping (Bool) -> Void) {
//    var request = URLRequest(url: url)
//    request.httpMethod = "HEAD" // Use HEAD to check headers only, not to download the image
//
//    URLSession.shared.dataTask(with: request) { (_, response, error) in
//        if let httpResponse = response as? HTTPURLResponse, httpResponse.statusCode == 200 {
//            completion(true) // Image exists
//        } else {
//            completion(false) // Image does not exist
//        }
//    }.resume()
//}

//// MARK: - Clear Image Cache Function
//func clearImageCache() {
//    SDImageCache.shared.clear(with: .all, completion: {
//        print("Memory and disk cache cleared successfully.")
//
//        // Additional manual removal from disk cache
//        SDImageCache.shared.removeImageFromDisk(forKey: nil)
//    })
//}

//// Retrieve the image using SDWebImageSwiftUI
//struct ImageLoader: View {
//    let festival: Festival
//    let type: ImageType
//
//    var body: some View {
//        let url = imageURL(for: festival, type: type)
//        
//        WebImage(url: url)
//            .resizable()
//            .indicator(.activity)
////            .indicator(Indicator.progress)
//            .scaledToFit()
//    }
//}

//// Retrieve the logo image using SDWebImageSwiftUI
//struct LogoImage: View {
//    let festival: Festival
////    // Optional callback that's triggered when the image loads successfully.
////    var onLoad: (() -> Void)? = nil
//    
//    var body: some View {
//        let url = imageURL(for: festival, type: .logo)
//        
//        WebImage(url: url) { image in
//            image.resizable()
//                .scaledToFit()
//        } placeholder: {
//            Image(systemName: "crown.fill")
//                .resizable()
//                .scaledToFit()
//                .padding(4)
//                .opacity(0.1)
//        }
////        .onSuccess { image, cacheType, url in
////            // Call the callback if one was provided.
////            onLoad?()
////        }
//    }
//}

// NOTE: LogoImage moved to LogoImage.swift

//// Full screen image viewer button
//struct ImageButton: View {
//    let festival: Festival
//    let type: ImageType
//    let label: String
//    let systemImage: String
//
//    @State private var showImageViewer = false
//    @Namespace var animation
//
//    var body: some View {
//        Button(action: {
//            self.showImageViewer = true
//        }) {
//            Label {
//                Text(label)
//                    .foregroundColor(.primary)
//            } icon: {
//                Image(systemName: systemImage)
//            }
//        }
//        .matchedTransitionSource(id: "map", in: animation)
//        .fullScreenCover(isPresented: $showImageViewer) {
//            NavigationStack {
//                SwiftUIImageViewer(imageView: ImageLoader(festival: festival, type: type))
//                    .toolbar {
//                        // Close Button
//                        ToolbarItem(placement: .navigationBarLeading) {
//                            Button(role: .close) {
//                                showImageViewer = false
//                            }
//                        }
//                    }
//                    .background(Color(UIColor.systemBackground))
////                    .presentationBackground(.clear)
////                    .glassEffect(in: .rect)
//            }
//            .navigationTransition(.zoom(sourceID: "map", in: animation))
//        }
//    }
//}

// NOTE: ImageButton moved to ImageButton.swift

//// NOTE: primaryColorFromURL moved to ImageColors.swift
//func primaryColorFromURL(_ url: URL, completion: @escaping (UIColor?) -> Void) {
//    // NOTE: primaryColorFromURL moved to ImageColors.swift
//}
//
//// NOTE: averageColorFromURL moved to ImageColors.swift
//func averageColorFromURL(_ url: URL, completion: @escaping (UIColor?) -> Void) {
//    // NOTE: averageColorFromURL moved to ImageColors.swift
//}
//
//// NOTE: computeColorFromURL moved to ImageColors.swift
//func computeColorFromURL(_ url: URL, colorCalculation: @escaping (UIImage) -> UIColor?, completion: @escaping (UIColor?) -> Void) {
//    // NOTE: computeColorFromURL moved to ImageColors.swift
//}

// MARK: - Image Prefetching
// Image Prefetching class
//final class ImagePrefetcher {
//    static let instance = ImagePrefetcher()
//    private let prefetcher = SDWebImagePrefetcher.shared
//
//    private init() {}
//
//    func startPrefetching(urls: [URL]) {
//        prefetcher.prefetchURLs(urls)
//    }
//
//    func stopPrefetching() {
//        prefetcher.cancelPrefetching()
//    }
//}

// Image prefetching usage example
//.onAppear {
//    ImagePrefetcher.instance.startPrefetching(urls:[URL])
//}

// MARK: - Original SDWebImage Code
//WebImage(url: viewModel.imageURL(for: festival)) { image in
//    image.resizable()
//    
//} placeholder: {
//    Image(systemName: "photo.circle.fill")
//        .resizable()
//        .opacity(0.1)
//}
//.onSuccess { image, data, cacheType in
//}
//.indicator(.activity) // Activity Indicator
//.transition(.fade(duration: 0.5)) // Fade Transition with duration
//.scaledToFit()
//.frame(width: 40, height: 40)
//.clipShape(Circle())

// MARK: - Original Fetch Image Function
// Function to fetch image from Supabase Storage using a public URL
//func fetchImage(path: String) async throws -> UIImage? {
//    // Construct the public URL directly
//    let publicURL = "https://wtfywbnkrfqnktljvfcj.supabase.co/storage/v1/object/public/assets/\(path)"
//
//    // Use the public URL to download the image data
//    if let url = URL(string: publicURL) {
//        let (data, _) = try await URLSession.shared.data(from: url)
//        return UIImage(data: data)
//    }
//    return nil
//}
