import SwiftUI

// MARK: - Festival Active Indicator
struct ActiveIndicator: View {
    @State private var isAnimating = false
    @Environment(\.colorScheme) var colorScheme
    
    let festival: Festival

    var body: some View {
        Image(systemName: iconName(for: festival.festivalStatus))
            .resizable()
            .scaledToFit()
            .frame(width: 20)
            .foregroundColor(festival.festivalStatus == .active ? .green : .red)
            .scaleEffect(festival.festivalStatus == .active ? (isAnimating ? 1.0 : 0.9) : 1.0)
            .overlay(
                festival.festivalStatus == .upcoming ? Text("\(String(describing: festival.daysUntilStart))")
                    .font(.system(size: 9))
                    .fontWeight(.heavy)
                    .fontDesign(.rounded)
                    .foregroundColor(colorScheme == .dark ? Color(UIColor.secondarySystemBackground) : .white)
                : nil
            )
            .onAppear {
                if festival.festivalStatus == .active {
                    withAnimation(
                        Animation.easeInOut(duration: 1.0)
                            .repeatForever(autoreverses: true)
                    ) {
                        isAnimating = true
                    }
                }
            }
    }
    
    // Helper method to determine the icon name based on festival status
    private func iconName(for status: FestivalStatus) -> String {
        switch status {
        case .active:
            return "checkmark.shield.fill"
        case .upcoming:
            return "shield.fill"
        case .inactive:
            return "xmark.shield.fill"
        case .discontinued:
            return "xmark.shield.fill" // or "nosign" or "slash.circle" if you prefer
        }
    }
}

// MARK: - Festival Status Countdown
struct FestivalStatusCountdown: View {
    let festival: Festival
    @Environment(\.colorScheme) var colorScheme

    var body: some View {
        let status = festival.festivalStatus
        let daysUntilStart = festival.daysUntilStart

        Group {
            switch status {
            case .active:
                Image(systemName: "checkmark.circle.fill")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 24, height: 24)
                    .fontWeight(.semibold)
                    .foregroundStyle(.green)
                    .symbolRenderingMode(.hierarchical)
                    .symbolColorRenderingMode(.gradient)
//                    .glassEffect(.regular, in: .circle)
                
            case .upcoming:
                VStack {
                    Text("\(daysUntilStart)")
                        .font(.headline.weight(.semibold))
                        .foregroundStyle(.primary.opacity(0.9))
                    Text(daysUntilStart == 1 ? "day" : "days")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                
            case .inactive:
                Image(systemName: "questionmark.circle.fill")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 24, height: 24)
                    .fontWeight(.semibold)
                    .foregroundStyle(.secondary)
//                    .foregroundStyle(.orange)
                    .symbolRenderingMode(.hierarchical)
                    .symbolColorRenderingMode(.gradient)
//                    .glassEffect(.regular, in: .circle)
                
            case .discontinued:
                Image(systemName: "xmark.circle.fill")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 24, height: 24)
                    .fontWeight(.semibold)
                    .foregroundStyle(.red)
                    .symbolRenderingMode(.hierarchical)
                    .symbolColorRenderingMode(.gradient)
            }
        }
        .frame(minWidth: 34)
        .fontDesign(.rounded)
    }
}

#Preview {
    FestivalStatusCountdown(festival: Festival.sample)
}

// MARK: - Festival Status Label
struct FestivalStatusLabel: View {
    let festival: Festival
    @Environment(\.colorScheme) var colorScheme

    var body: some View {
        Text(statusText)
//            .font(.caption)
//            .fontWeight(.semibold)
//            .foregroundColor(statusColor)
//            .padding(.horizontal, 6)
//            .padding(.vertical, 4)
//            .background(
//                Capsule()
//                    .fill(statusColor.opacity(0.15))
//            )
    }

    private var statusText: String {
        switch festival.festivalStatus {
        case .active:
//            return "✓"
          return "Active"
        case .upcoming:
          return "\(festival.daysUntilStart) \(festival.daysUntilStart == 1 ? "day" : "days")"
        case .inactive:
//            return "TBA"
          return "Inactive"
        case .discontinued:
//            return "✕"
          return "Discontinued"
        }
    }

    private var statusColor: Color {
        switch festival.festivalStatus {
        case .active:
            return .green
        case .upcoming:
            return .blue
        case .inactive:
            return .gray
        case .discontinued:
            return .red
        }
    }
}

//import SwiftUI
//
//struct ActiveIndicator: View {
//    @State private var isAnimating = false
//    
//    let festival: Festival
//
//    var body: some View {
//        HStack {
//            if festival.festivalStatus == " Active" {
//                // Active festival circle with animation
//                Circle()
//                    .foregroundColor(.green)
//                    .frame(width: 20, height: 20)
//                    .scaleEffect(isAnimating ? 1.0 : 0.9)
////                    .opacity(isAnimating ? 0.5 : 1.0)
//                    .onAppear {
//                        withAnimation(
//                            Animation.easeInOut(duration: 1.0)
//                                .repeatForever(autoreverses: true)
//                        ) {
//                            isAnimating = true
//                        }
//                    }
//            } else {
//                // Shared circle for both "Upcoming" and "Inactive"
//                ZStack {
//                    Circle()
//                        .fill(Color.red)
//                        .frame(width: 20, height: 20)
//                    Text(festival.festivalStatus == " Upcoming" ? festival.daysUntilStart : "TBA")
//                        .font(.system(size: 9))
//                        .fontWeight(.bold)
//                        .foregroundColor(.white)
//                }
//            }
//        }
//    }
//}

//import SwiftUI
//
//struct ActiveIndicator: View {
//    @State private var isAnimating = false
//    
//    let startDate: Date
//    let endDate: Date
//    let currentDate = Date()
//
//    var body: some View {
//        HStack {
//            if currentDate >= startDate && currentDate <= endDate {
//                // Festival is active
//                Circle()
//                    .foregroundColor(.green)
//                    .frame(width: 10, height: 10)
//                    .scaleEffect(isAnimating ? 1.3 : 1.0)
//                    .opacity(isAnimating ? 0.5 : 1.0)
//                    .onAppear {
//                        withAnimation(
//                            Animation.easeInOut(duration: 1.0)
//                                .repeatForever(autoreverses: true)
//                        ) {
//                            isAnimating = true
//                        }
//                    }
//            } else if currentDate < startDate {
//                // Festival is upcoming
//                let daysUntilStart = Calendar.current.dateComponents([.day], from: currentDate, to: startDate).day ?? 0
//                
//                ZStack {
//                    Circle()
//                        .fill(Color.red)
//                        .frame(width: 20, height: 20)
//                    Text("\(daysUntilStart)")
//                        .font(.system(size: 9))
//                        .fontWeight(.bold)
//                        .foregroundColor(.white)
//                }
//            } else {
//                // Festival is inactive
//                ZStack {
//                    Circle()
//                        .fill(Color.red)
//                        .frame(width: 20, height: 20)
//                    Text("TBA")
//                        .font(.system(size: 9))
//                        .fontWeight(.bold)
//                        .foregroundColor(.white)
//                }
//            }
//        }
//    }
//}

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
