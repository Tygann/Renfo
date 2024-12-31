import SwiftUI

// MARK: - Primary Color Calculation
func primaryColor(from image: UIImage) -> UIColor? {
    guard let cgImage = image.cgImage else { return nil }
    
    let width = cgImage.width
    let height = cgImage.height
    
    guard let data = CFDataCreateMutable(nil, width * height * 4),
          let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
          let context = CGContext(data: CFDataGetMutableBytePtr(data),
                                  width: width,
                                  height: height,
                                  bitsPerComponent: 8,
                                  bytesPerRow: width * 4,
                                  space: colorSpace,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
        return nil
    }
    
    context.draw(cgImage, in: CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height)))

    // Analyze pixel colors
    let pixelBuffer = CFDataGetBytePtr(data)
    var colorFrequency: [UIColor: Int] = [:]

    for y in 0..<height {
        for x in 0..<width {
            let pixelIndex = (y * width + x) * 4
            let red = CGFloat(pixelBuffer?[pixelIndex] ?? 0) / 255.0
            let green = CGFloat(pixelBuffer?[pixelIndex + 1] ?? 0) / 255.0
            let blue = CGFloat(pixelBuffer?[pixelIndex + 2] ?? 0) / 255.0
            let alpha = CGFloat(pixelBuffer?[pixelIndex + 3] ?? 0) / 255.0

            // Ignore fully transparent or near-black pixels
            guard alpha > 0.1 else { continue }
            guard !(red < 0.05 && green < 0.05 && blue < 0.05) else { continue }

            // Construct the color and count its frequency
            let color = UIColor(red: red, green: green, blue: blue, alpha: 1.0)
            colorFrequency[color, default: 0] += 1
        }
    }

    // Find the most frequent non-black color
    let dominantColor = colorFrequency.max(by: { $0.value < $1.value })?.key
    return dominantColor
}

// MARK: - Average Color Calculation
func averageColor(from image: UIImage) -> UIColor? {
    guard let cgImage = image.cgImage else { return nil }
    
    let width = cgImage.width
    let height = cgImage.height
    
    guard let data = CFDataCreateMutable(nil, width * height * 4),
          let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
          let context = CGContext(data: CFDataGetMutableBytePtr(data),
                                  width: width,
                                  height: height,
                                  bitsPerComponent: 8,
                                  bytesPerRow: width * 4,
                                  space: colorSpace,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
        return nil
    }
    
    context.draw(cgImage, in: CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height)))

    // Variables to track the sum of RGB values
    var totalRed: CGFloat = 0
    var totalGreen: CGFloat = 0
    var totalBlue: CGFloat = 0
    var count: Int = 0

    // Analyze pixel colors
    let pixelBuffer = CFDataGetBytePtr(data)
    for y in 0..<height {
        for x in 0..<width {
            let pixelIndex = (y * width + x) * 4
            let red = CGFloat(pixelBuffer?[pixelIndex] ?? 0) / 255.0
            let green = CGFloat(pixelBuffer?[pixelIndex + 1] ?? 0) / 255.0
            let blue = CGFloat(pixelBuffer?[pixelIndex + 2] ?? 0) / 255.0
            let alpha = CGFloat(pixelBuffer?[pixelIndex + 3] ?? 0) / 255.0

            // Ignore fully transparent or near-black pixels
            guard alpha > 0.1 else { continue }
            guard !(red < 0.05 && green < 0.05 && blue < 0.05) else { continue }

            // Accumulate RGB values
            totalRed += red
            totalGreen += green
            totalBlue += blue
            count += 1
        }
    }

    // Avoid division by zero
    guard count > 0 else { return nil }

    // Calculate the average RGB values
    let avgRed = totalRed / CGFloat(count)
    let avgGreen = totalGreen / CGFloat(count)
    let avgBlue = totalBlue / CGFloat(count)

    return UIColor(red: avgRed, green: avgGreen, blue: avgBlue, alpha: 1.0)
}
