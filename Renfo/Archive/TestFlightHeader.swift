//import SwiftUI
//import CoreImage
//import CoreImage.CIFilterBuiltins
//
//// Main AppHeaderView with dynamic gradient background
//struct AppHeaderView: View {
//    let festival: Festival
//    @State private var dominantColors: [Color] = [.blue, .purple] // Default colors
//    @State private var logoUIImage: UIImage? = nil // Store downloaded image
//
//    var body: some View {
//        ZStack {
//            // Gradient Background
//            LinearGradient(
//                gradient: Gradient(colors: dominantColors),
//                startPoint: .topLeading,
//                endPoint: .bottomTrailing
//            )
//            .ignoresSafeArea()
//
//            // Content
//            VStack(spacing: 10) {
//                // Logo with color extraction
////                LogoImage(festival: festival)
//                Image("RenfoLogo")
//                    .scaledToFit()
//                    .frame(width: 100, height: 100)
//                    .cornerRadius(20)
//                    .onAppear {
//                        self.logoUIImage = Image("RenfoLogo") // Store the downloaded image
//                        extractDominantColors(from: Image("RenfoLogo")) // Extract colors
//                    }
//
//                Text(festival.name)
//                    .font(.largeTitle)
//                    .fontWeight(.bold)
//                    .foregroundColor(.white)
//
//                Text("By Developer")
//                    .font(.subheadline)
//                    .foregroundColor(.white.opacity(0.8))
//
//                Text("Category")
//                    .font(.footnote)
//                    .foregroundColor(.white.opacity(0.7))
//
//                Spacer()
//
//                // Action Buttons
//                HStack {
//                    Button(action: { /* Open App */ }) {
//                        Text("Open")
//                            .fontWeight(.bold)
//                            .frame(width: 120, height: 44)
//                            .background(Color.white)
//                            .foregroundColor(.black)
//                            .cornerRadius(22)
//                    }
//
//                    Button(action: { /* Send Feedback */ }) {
//                        Text("Send Feedback")
//                            .fontWeight(.bold)
//                            .frame(width: 120, height: 44)
//                            .background(Color.white.opacity(0.3))
//                            .foregroundColor(.white)
//                            .cornerRadius(22)
//                    }
//                }
//            }
//            .padding()
//        }
//        .frame(height: 400) // Adjust height as needed
//    }
//
//    // Extract dominant colors using Core Image
//    private func extractDominantColors(from image: UIImage) {
//        guard let ciImage = CIImage(image: image) else { return }
//
//        // Set up the Core Image filter
//        let filter = CIFilter.areaAverage()
//        filter.inputImage = ciImage
////        filter.extent = CIVector(x: 0, y: 0, z: ciImage.extent.width, w: ciImage.extent.height)
//
//        // Render the output
//        let context = CIContext()
//        var bitmap = [UInt8](repeating: 0, count: 4)
//        context.render(
//            filter.outputImage!,
//            toBitmap: &bitmap,
//            rowBytes: 4,
//            bounds: CGRect(x: 0, y: 0, width: 1, height: 1),
//            format: .RGBA8,
//            colorSpace: CGColorSpaceCreateDeviceRGB()
//        )
//
//        // Extract color components
//        let red = Double(bitmap[0]) / 255.0
//        let green = Double(bitmap[1]) / 255.0
//        let blue = Double(bitmap[2]) / 255.0
//
//        // Update dominant colors
//        DispatchQueue.main.async {
//            self.dominantColors = [Color(red: red, green: green, blue: blue), .blue] // Add a fallback color
//        }
//    }
//}
//
//// MARK: - Preview Provider
//#Preview {
//    AppHeaderView(festival: .sample)
//}

import SwiftUI
import CoreImage
import CoreImage.CIFilterBuiltins

struct AppHeaderView: View {
    @State private var dominantColors: [Color] = [.blue, .purple] // Default colors

    var body: some View {
        ZStack {
            // Gradient Background
            LinearGradient(
                gradient: Gradient(colors: dominantColors),
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
//            .ignoresSafeArea()

            // Content
            VStack(spacing: 10) {
                // Local Logo Image
                Image("BeanBanditsLogo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 100, height: 100)
                    .cornerRadius(20)
                    .onAppear {
                        if let image = UIImage(named: "BeanBanditsLogo") {
                            extractDominantColors(from: image)
                        }
                    }

                Text("Sample Festival")
                    .font(.largeTitle)
                    .fontWeight(.bold)
                    .foregroundColor(.white)

                Text("By Developer")
                    .font(.subheadline)
                    .foregroundColor(.white.opacity(0.8))

                Text("Category")
                    .font(.footnote)
                    .foregroundColor(.white.opacity(0.7))

                Spacer()

                // Action Buttons
                HStack {
                    Button(action: { /* Open App */ }) {
                        Text("Open")
                            .fontWeight(.bold)
                            .frame(width: 120, height: 44)
                            .background(Color.white)
                            .foregroundColor(.black)
                            .cornerRadius(22)
                    }

                    Button(action: { /* Send Feedback */ }) {
                        Text("Send Feedback")
                            .fontWeight(.bold)
                            .frame(width: 120, height: 44)
                            .background(Color.white.opacity(0.3))
                            .foregroundColor(.white)
                            .cornerRadius(22)
                    }
                }
            }
            .padding()
        }
        .frame(height: 400) // Adjust height as needed
    }

    // Extract dominant colors using Core Image
    private func extractDominantColors(from image: UIImage) {
        guard let ciImage = CIImage(image: image) else { return }

        // Set up the Core Image filter
        let filter = CIFilter.areaAverage()
        filter.inputImage = ciImage
        filter.extent = ciImage.extent // Use CGRect instead of CIVector

        // Render the output
        let context = CIContext()
        var bitmap = [UInt8](repeating: 0, count: 4)
        context.render(
            filter.outputImage!,
            toBitmap: &bitmap,
            rowBytes: 4,
            bounds: CGRect(x: 0, y: 0, width: 1, height: 1),
            format: .RGBA8,
            colorSpace: CGColorSpaceCreateDeviceRGB()
        )

        // Extract primary color components
        let red = Double(bitmap[0]) / 255.0
        let green = Double(bitmap[1]) / 255.0
        let blue = Double(bitmap[2]) / 255.0

        // Create a secondary color by slightly modifying the primary
        let secondaryRed = max(min(red * 0.8, 1.0), 0.0)
        let secondaryGreen = max(min(green * 0.8, 1.0), 0.0)
        let secondaryBlue = max(min(blue * 0.8, 1.0), 0.0)

        // Update dominant colors
        DispatchQueue.main.async {
            self.dominantColors = [
                Color(red: red, green: green, blue: blue),
                Color(red: secondaryRed, green: secondaryGreen, blue: secondaryBlue)
            ]
        }
    }
}

// MARK: - Preview
#Preview {
    AppHeaderView()
}
