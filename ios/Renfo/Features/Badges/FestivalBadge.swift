import SwiftUI

// MARK: - Festival Badge
struct FestivalBadge: View {
  let festival: Festival

  var body: some View {
    GeometryReader { proxy in
      let side = min(proxy.size.width, proxy.size.height)
      let logoSide = side * 0.62
      
      Image(systemName: "hexagon.fill")
        .resizable()
        .scaledToFit()
        .foregroundStyle(.primary.opacity(0.12))
        .overlay {
          LogoImage(festival: festival)
            .frame(width: logoSide, height: logoSide)
        }
        .overlay {
          Image(systemName: "hexagon")
            .resizable()
            .scaledToFit()
            .foregroundStyle(.primary.opacity(0.18))
        }
        .shadow(color: .black.opacity(0.2), radius: 8, y: 4)
        .frame(width: side, height: side)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .aspectRatio(1, contentMode: .fit)
  }
}

// MARK: - Preview
#Preview {
    FestivalBadge(festival: Festival.sample)
        .frame(width: 250, height: 250)
}


// 1. Define the Hexagon as an InsettableShape
struct Hexagon: InsettableShape {
    var insetAmount: CGFloat = 0

    func path(in rect: CGRect) -> Path {
        var path = Path()
        
        // Calculate points based on rect, inset by insetAmount
        let width = rect.width - insetAmount * 2
        let height = rect.height - insetAmount * 2
        let center = CGPoint(x: rect.midX, y: rect.midY)
        let radius = min(width, height) / 2
        
        for i in 0..<6 {
            let angle = CGFloat.pi / 3 * CGFloat(i)
            let x = center.x + radius * cos(angle)
            let y = center.y + radius * sin(angle)
            
            if i == 0 {
                path.move(to: CGPoint(x: x, y: y))
            } else {
                path.addLine(to: CGPoint(x: x, y: y))
            }
        }
        path.closeSubpath()
        return path
    }

    // Required for InsettableShape
    func inset(by amount: CGFloat) -> some InsettableShape {
        var hexagon = self
        hexagon.insetAmount += amount
        return hexagon
    }
}

//// MARK: - Festival Badge
//struct FestivalBadge: View {
//  let festival: Festival
//  
//  var body: some View {
//    badgePlate
//      .overlay(
//        LogoImage(festival: festival)
//          .padding()
//      )
//      .shadow(color: .black.opacity(0.2), radius: 8, y: 4)
//      .frame(maxWidth: .infinity, maxHeight: .infinity)
//  }
//  
//  private var badgePlate: some View {
//    Image(systemName: "hexagon.fill")
//      .resizable()
//      .scaledToFit()
//      .foregroundStyle(
//        LinearGradient(
//          colors: [
//            Color(red: 0.72, green: 0.70, blue: 0.64),
//            Color(red: 0.34, green: 0.34, blue: 0.32),
//            Color(red: 0.82, green: 0.80, blue: 0.72),
//            Color(red: 0.24, green: 0.24, blue: 0.23)
//          ],
//          startPoint: .topLeading,
//          endPoint: .bottomTrailing
//        )
//      )
//      .overlay {
//        brushedMetalLines
//          .opacity(0.32)
//          .blendMode(.softLight)
//          .mask(hexagonMask)
//      }
//      .overlay {
//        LinearGradient(
//          colors: [
//            .white.opacity(0.42),
//            .white.opacity(0.08),
//            .clear
//          ],
//          startPoint: .topLeading,
//          endPoint: .center
//        )
//        .mask(hexagonMask)
//      }
//      .overlay {
//        Image(systemName: "hexagon")
//          .resizable()
//          .scaledToFit()
//          .foregroundStyle(.white.opacity(0.34))
//      }
//      .overlay {
//        Image(systemName: "hexagon")
//          .resizable()
//          .scaledToFit()
//          .foregroundStyle(.black.opacity(0.28))
//          .blur(radius: 1)
//          .offset(y: 1)
//      }
//  }
//  
//  private var hexagonMask: some View {
//    Image(systemName: "hexagon.fill")
//      .resizable()
//      .scaledToFit()
//  }
//  
//  private var brushedMetalLines: some View {
//    Canvas { context, size in
//      for index in stride(from: 0, through: size.height, by: 3) {
//        var path = Path()
//        path.move(to: CGPoint(x: 0, y: index))
//        path.addLine(to: CGPoint(x: size.width, y: index + 0.8))
//        
//        let opacity = Int(index) % 2 == 0 ? 0.55 : 0.22
//        context.stroke(
//          path,
//          with: .color(.white.opacity(opacity)),
//          lineWidth: 0.7
//        )
//      }
//    }
//  }
//}






// MARK: - PreviewPrevious FestivalBadge.swift reference
/*
 import SwiftUI
 //import Sticker

 // MARK: - Festival Badge
 struct FestivalBadge: View {
   let festival: Festival


   var body: some View {
     Image(systemName: "hexagon.fill")
       .resizable()
       .scaledToFit()
 //      .symbolRenderingMode(.hierarchical)
       .foregroundStyle(.regularMaterial)
 //      .foregroundStyle(
 //        LinearGradient(
 //          colors: [
 //            .white.opacity(0.24),
 //            .white.opacity(0.14)
 //          ],
 //          startPoint: .topLeading,
 //          endPoint: .bottomTrailing
 //        )
 //      )
       .overlay {
         Image(systemName: "hexagon.fill")
           .resizable()
           .scaledToFit()
           .foregroundStyle(
             LinearGradient(
               colors: [
                 .white.opacity(0.24),
                 .white.opacity(0.04)
               ],
               startPoint: .topLeading,
               endPoint: .bottomTrailing
             )
           )
       }
       .overlay {
         Image(systemName: "hexagon")
           .resizable()
           .scaledToFit()
           .foregroundStyle(.white.opacity(0.35))
       }
       .overlay {
         LogoImage(festival: festival)
           .padding()
       }
       .shadow(color: .black.opacity(0.22), radius: 8, y: 4)
       .frame(maxWidth: .infinity, maxHeight: .infinity)
   }
 }

 // MARK: - Preview
 #Preview {
   FestivalBadge(festival: Festival.sample)
     .frame(width: 250, height: 250)
 }



 //struct FestivalBadge: View {
 //  let festival: Festival
 //  var isInteractive = false
 //
 //  var body: some View {
 //    GeometryReader { proxy in
 //      let side = min(proxy.size.width, proxy.size.height)
 //      let logoSide = side * 0.62
 //
 //      ZStack {
 //        badgePlate
 //          .stickerEffect()
 //          .stickerColorIntensity(0.5)
 //          .stickerNoiseScale(200)
 //          .stickerLightIntensity(0.5)
 //          .if(isInteractive) { view in
 //            view
 //              .stickerMotionEffect(.dragGesture)
 //          }
 //
 //        LogoImage(festival: festival)
 //          .frame(width: logoSide, height: logoSide)
 //      }
 //      .frame(width: side, height: side)
 //      .frame(maxWidth: .infinity, maxHeight: .infinity)
 //    }
 //    .aspectRatio(1, contentMode: .fit)
 //  }
 //
 //  private var badgePlate: some View {
 //    Image(systemName: "hexagon.fill")
 //      .resizable()
 //      .scaledToFit()
 //      .symbolRenderingMode(.hierarchical)
 //      .foregroundStyle(.regularMaterial)
 //      .overlay {
 //        Image(systemName: "hexagon.fill")
 //          .resizable()
 //          .scaledToFit()
 //          .foregroundStyle(
 //            LinearGradient(
 //              colors: [
 //                .white.opacity(0.24),
 //                .white.opacity(0.04)
 //              ],
 //              startPoint: .topLeading,
 //              endPoint: .bottomTrailing
 //            )
 //          )
 //      }
 //      .overlay {
 //        Image(systemName: "hexagon")
 //          .resizable()
 //          .scaledToFit()
 //          .foregroundStyle(.white.opacity(0.35))
 //      }
 //      .shadow(color: .black.opacity(0.22), radius: 8, y: 4)
 //  }
 //}
 //
 //// MARK: - Festival Badge
 //struct FestivalBadgeTest: View {
 //  let festival: Festival
 //
 //  var body: some View {
 //    Image(FestivalAssetService.shared.fallbackLogoAssetName())
 //      .resizable()
 //      .scaledToFit()
 //      .stickerEffect()
 ////      .stickerMotionEffect(.pointerHover)
 //      .stickerMotionEffect(.dragGesture)
 //      .stickerMotionEffect(.accelerometer)
 //      .stickerColorIntensity(0.5)
 //      .stickerNoiseScale(200)
 //      .stickerLightIntensity(0.5)
 //  }
 //}
 */
