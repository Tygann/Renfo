import SwiftUI

struct ActiveIndicator: View {
    @State private var isAnimating = false
    
    let startDate: Date
    let endDate: Date
    let currentDate = Date()

    var body: some View {
        HStack {
            if currentDate >= startDate && currentDate <= endDate {
                // Festival is active
                Circle()
                    .foregroundColor(.green)
                    .frame(width: 10, height: 10)
                    .scaleEffect(isAnimating ? 1.3 : 1.0)
                    .opacity(isAnimating ? 0.5 : 1.0)
                    .onAppear {
                        withAnimation(
                            Animation.easeInOut(duration: 1.0)
                                .repeatForever(autoreverses: true)
                        ) {
                            isAnimating = true
                        }
                    }
            } else if currentDate < startDate {
                // Festival is upcoming
                let daysUntilStart = Calendar.current.dateComponents([.day], from: currentDate, to: startDate).day ?? 0
                
                ZStack {
                    Circle()
                        .fill(Color.red)
                        .frame(width: 20, height: 20)
                    Text("\(daysUntilStart)")
                        .font(.system(size: 9))
                        .fontWeight(.bold)
                        .foregroundColor(.white)
                }
            } else {
                // Festival is inactive
                ZStack {
                    Circle()
                        .fill(Color.red)
                        .frame(width: 20, height: 20)
                    Text("TBA")
                        .font(.system(size: 9))
                        .fontWeight(.bold)
                        .foregroundColor(.white)
                }
            }
        }
    }
}

//struct ActiveIndicatorOld: View {
//    let isActive: Bool
//    let daysUntilStart: Int?
//
//    var body: some View {
//        HStack {
//            if isActive {
//                PulsingView()
//                    .foregroundColor(.green)
//                    .frame(width: 10, height: 10)
//            } else {
//                ZStack {
//                    Circle()
//                        .fill(Color.red)
//                        .frame(width: 20, height: 20)
//                    Text(daysUntilStart ?? 0 >= 0 ? "\(daysUntilStart!)" : "TBA")
//                        .font(.system(size: 9))
//                        .fontWeight(.bold)
//                        .foregroundColor(.white)
//                }
//            }
//        }
//    }
//}
