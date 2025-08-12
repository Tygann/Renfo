import Foundation
import SwiftUI
import SDWebImageSwiftUI

// Define the different image types
enum ImageType {
    case logo
    case banner
    case map
    case camp
    
    var suffix: String {
        switch self {
        case .logo:
            return "-logo"
        case .banner:
            return "-banner"
        case .map:
            return "-map"
        case .camp:
            return "-camp"
        }
    }
}

// Function to generate the URL based on the festival and image type
func imageURL(for festival: Festival, type: ImageType) -> URL? {
    let imagePath = "\(festival.state.lowercased())-\(festival.abbreviation.lowercased())\(type.suffix).png"
    let publicURLString = "https://wtfywbnkrfqnktljvfcj.supabase.co/storage/v1/object/public/assets/\(imagePath)"
//    print(publicURLString)
    return URL(string: publicURLString)
}

// Helper function to check image existence
func imageExists(at url: URL, completion: @escaping (Bool) -> Void) {
    var request = URLRequest(url: url)
    request.httpMethod = "HEAD" // Use HEAD to check headers only, not to download the image

    URLSession.shared.dataTask(with: request) { (_, response, error) in
        if let httpResponse = response as? HTTPURLResponse, httpResponse.statusCode == 200 {
            completion(true) // Image exists
        } else {
            completion(false) // Image does not exist
        }
    }.resume()
}

// MARK: - Clear Image Cache Function
func clearImageCache() {
    SDImageCache.shared.clear(with: .all, completion: {
        print("Memory and disk cache cleared successfully.")

        // Additional manual removal from disk cache
        SDImageCache.shared.removeImageFromDisk(forKey: nil)
    })
}

// Retrieve the image using SDWebImageSwiftUI
struct ImageLoader: View {
    let festival: Festival
    let type: ImageType

    var body: some View {
        let url = imageURL(for: festival, type: type)
        
        WebImage(url: url)
            .resizable()
            .indicator(.activity)
//            .indicator(Indicator.progress)
            .scaledToFit()
    }
}

// Retrieve the logo image using SDWebImageSwiftUI
struct LogoImage: View {
    let festival: Festival
//    // Optional callback that's triggered when the image loads successfully.
//    var onLoad: (() -> Void)? = nil
    
    var body: some View {
        let url = imageURL(for: festival, type: .logo)
        
        WebImage(url: url) { image in
            image.resizable()
                .scaledToFit()
        } placeholder: {
            Image(systemName: "crown.fill")
                .resizable()
                .scaledToFit()
                .padding(4)
                .opacity(0.1)
        }
//        .onSuccess { image, cacheType, url in
//            // Call the callback if one was provided.
//            onLoad?()
//        }
    }
}

// Full screen image viewer button
struct ImageButton: View {
    let festival: Festival
    let type: ImageType
    let label: String
    let systemImage: String

    @State private var showImageViewer = false
    @Namespace var animation

    var body: some View {
        Button(action: {
            self.showImageViewer = true
        }) {
            Label {
                Text(label)
                    .foregroundColor(.primary)
            } icon: {
                Image(systemName: systemImage)
            }
        }
        .matchedTransitionSource(id: "map", in: animation)
        .fullScreenCover(isPresented: $showImageViewer) {
            NavigationStack {
                SwiftUIImageViewer(imageView: ImageLoader(festival: festival, type: type))
                    .toolbar {
                        // Close Button
                        ToolbarItem(placement: .navigationBarLeading) {
                            Button(role: .close) {
                                showImageViewer = false
                            }
                        }
                    }
                    .background(Color(UIColor.systemBackground))
//                    .presentationBackground(.clear)
//                    .glassEffect(in: .rect)
            }
            .navigationTransition(.zoom(sourceID: "map", in: animation))
        }
    }
}

func primaryColorFromURL(_ url: URL, completion: @escaping (UIColor?) -> Void) {
    SDWebImageManager.shared.loadImage(
        with: url,
        options: .highPriority,
        progress: nil
    ) { (image, _, _, _, _, _) in
        if let image = image {
            completion(primaryColor(from: image)) // Use the primary color function
        } else {
            print("Error loading image")
            completion(nil) // Handle failure
        }
    }
}

func averageColorFromURL(_ url: URL, completion: @escaping (UIColor?) -> Void) {
    SDWebImageManager.shared.loadImage(
        with: url,
        options: .highPriority,
        progress: nil
    ) { (image, _, _, _, _, _) in
        if let image = image {
            completion(averageColor(from: image)) // Use the average color function
        } else {
            completion(nil) // Handle failure
        }
    }
}

//func averageColorFromURL(_ url: URL, completion: @escaping (UIColor?) -> Void) {
//    SDWebImageManager.shared.loadImage(
//        with: url,
//        options: .highPriority,
//        progress: nil
//    ) { (image, data, error, cacheType, _, _) in
//        guard let image = image else {
//            print("Error loading image: \(error?.localizedDescription ?? "Unknown error")")
//            completion(nil)
//            return
//        }
//        
//        // Log for debugging
//        if cacheType == .disk {
//            print("Image loaded from disk cache.")
//        } else if cacheType == .memory {
//            print("Image loaded from memory cache.")
//        } else {
//            print("Image loaded from network.")
//        }
//        
//        // Compute the color only after ensuring the image is valid
//        completion(averageColor(from: image))
//    }
//}

func computeColorFromURL(_ url: URL, colorCalculation: @escaping (UIImage) -> UIColor?, completion: @escaping (UIColor?) -> Void) {
    SDWebImageManager.shared.loadImage(
        with: url,
        options: .highPriority,
        progress: nil
    ) { (image, _, _, _, _, _) in
        if let image = image {
            completion(colorCalculation(image)) // Use either primaryColor or averageColor
        } else {
            completion(nil) // Handle failure
        }
    }
}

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
