import UIKit
import SDWebImage

// MARK: - Image Color Utilities (NEW)
// Helpers to compute colors from images at a URL. Uses SDWebImage to load images when remote.

func primaryColorFromURL(_ url: URL, completion: @escaping (UIColor?) -> Void) {
    SDWebImageManager.shared.loadImage(
        with: url,
        options: .highPriority,
        progress: nil
    ) { (image, _, _, _, _, _) in
        if let image = image {
            completion(primaryColor(from: image))
        } else {
            print("Error loading image for primary color")
            completion(nil)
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
            completion(averageColor(from: image))
        } else {
            completion(nil)
        }
    }
}

func computeColorFromURL(_ url: URL, colorCalculation: @escaping (UIImage) -> UIColor?, completion: @escaping (UIColor?) -> Void) {
    SDWebImageManager.shared.loadImage(
        with: url,
        options: .highPriority,
        progress: nil
    ) { (image, _, _, _, _, _) in
        if let image = image {
            completion(colorCalculation(image))
        } else {
            completion(nil)
        }
    }
}
