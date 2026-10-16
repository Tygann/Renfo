import SwiftUI
import SDWebImageSwiftUI

// MARK: - Trading Card View
struct TradingCardView: View {
    // MARK: Stored Properties - Constants (Card Dimensions)
    private let cardSize = CGSize(width: 750, height: 1050)
    let cardWidth: CGFloat = 750
    let cardHeight: CGFloat = 1050
    let borderWidth: CGFloat = 30
    let cornerRadius: CGFloat = 20
    let middleSectionHeight: CGFloat = 80

    // MARK: Stored Properties - Festival Data
    let festival: Festival
    
    // MARK: State Properties
    @State private var valueTranslation: CGSize = .zero
    @State private var isDragging = false
    
    // MARK: Computed Layout Properties
    private var contentWidth: CGFloat {
        cardWidth - 2 * borderWidth
    }
    
    private var contentHeight: CGFloat {
        cardHeight - 2 * borderWidth
    }
    
    private var topSectionHeight: CGFloat {
        (contentHeight - middleSectionHeight) / 2
    }
    
    private var bottomSectionHeight: CGFloat {
        topSectionHeight
    }
    
    // MARK: - View Body
    var body: some View {
        GeometryReader { geometry in
            // Determine the maximum scale that fits both width and height
            let scale = min(geometry.size.width / cardSize.width,
                            geometry.size.height / cardSize.height)
            ZStack {
                // Outer Card Border
                RoundedRectangle(cornerRadius: cornerRadius)
                    .strokeBorder(Color.black, lineWidth: borderWidth)
                    .frame(width: cardWidth, height: cardHeight)
                
                // Inner Card Content
                VStack(spacing: 0) {
                    topSection
                    middleSection
                    bottomSection
                }
                .fontDesign(.rounded)
                .frame(width: contentWidth, height: contentHeight)
                .background(Color.black)
            }
            .frame(width: cardSize.width, height: cardSize.height)
            .scaleEffect(scale)
            .position(x: geometry.size.width / 2,
                      y: geometry.size.height / 2)

            // 3D Effect and Drag Gesture
            .rotation3DEffect(
                .degrees(isDragging ? 10 : 0),
                axis: (x: -valueTranslation.height, y: valueTranslation.width, z: 0.0)
            )
            .gesture(
                DragGesture()
                    .onChanged { value in
                        withAnimation {
                            valueTranslation = value.translation
                            isDragging = true
                        }
                    }
                    .onEnded { _ in
                        withAnimation {
                            valueTranslation = .zero
                            isDragging = false
                        }
                    }
            )
        }
    }
    
    // MARK: - Top Section Subview
    private var topSection: some View {
        ZStack {
            // Festival banner (background image)
//            ImageLoader(festival: festival, type: .banner)
            let url = imageURL(for: festival, type: .banner)
            
            WebImage(url: url) { image in
                image.resizable()
            } placeholder: {
                Image("trfbg")
                    .resizable()
                    .blur(radius: 3)
            }
            .scaledToFill()
            
            // Blurred logo image for a shadow effect
            LogoImage(festival: festival)
                .frame(height: topSectionHeight * 0.75)
                .blur(radius: 5)
                .opacity(0.7)
                .offset(x: valueTranslation.width / 30, y: valueTranslation.height / 30)
            
//                Circle()
//                    .fill(.ultraThinMaterial)
//                    .frame(height: topSectionHeight * 0.75)
//                    .mask(LogoImage(festival: festival))
//                    .blur(radius: 5)
//                    .offset(x: valueTranslation.width / 30, y: valueTranslation.height / 30)
            
            // Festival logo (main logo image on top)
            LogoImage(festival: festival)
                .frame(height: topSectionHeight * 0.7)
//                .shadow(color: .white, radius: 5)
                .shadow(radius: 20)
                .offset(x: valueTranslation.width / 30, y: valueTranslation.height / 30)
                
        }
        .frame(height: topSectionHeight)
        .clipped()
        .overlay(
            Rectangle()
                .stroke(Color.black, lineWidth: 5)
                .blur(radius: 4)
                .mask(Rectangle())
        )
        // Festival level badge
        .overlay(alignment: .topLeading) {
            ZStack {
                Circle()
                    .fill(
                        RadialGradient(
                            colors: [.brown, .black],
                            center: .center,
                            startRadius: 0,
                            endRadius: 200
                        )
                    )
                    .frame(width: 80, height: 80)
                    // White circle behind gradient
                    .background(
                        Circle().fill(Color.white)
                    )
                    // Outer stroke for the badge
                    .overlay(
                        Circle()
                            .strokeBorder(Color.black.opacity(0.8), lineWidth: 10)
                    )
                    .shadow(radius: 3)
                
                // Festival level (age)
                Group {
                    if festival.established != nil && festival.dateBegin != nil {
                        let age = calculateAge()
                        Text("\(age)")
                    } else {
                        Text("?")
                    }
                }
                .font(.largeTitle)
                .bold()
                .foregroundColor(.black.opacity(0.8))
                .shadow(radius: 5)
            }
            .padding([.top, .leading], 5)
        }
//        .overlay(alignment: .topLeading) {
//            ZStack {
//                // Crown filled with ultraThinMaterial
//                Rectangle()
//                    .fill(.ultraThinMaterial)
//                    .frame(width: 90, height: 90)
//                    .mask(
//                        Image(systemName: "crown.fill")
//                            .resizable()
//                            .scaledToFit()
//                    )
//                // Festival age text inside the crown
//                Group {
//                    if festival.established != nil && festival.dateBegin != nil {
//                        let age = calculateAge()
//                        Text("\(age)")
//                    } else {
//                        Text("?")
//                    }
//                }
//                .font(.largeTitle)
//                .bold()
//                .foregroundColor(.black.opacity(0.8))
//                .shadow(radius: 5)
//                .offset(y: 17) // Shift downward in the crown
//
//            }
////                    .padding([.top, .leading], 5)
//        }
    }
    
    // MARK: - Middle Section Subview
    private var middleSection: some View {
        // Festival name
        Text(festival.name)
            .font(.system(size: 100))
            .bold()
            .scaledToFit()
            .minimumScaleFactor(0.1)
            .lineLimit(1)
            .foregroundColor(.brown)
            .shadow(radius: 5)
            .padding()
            .frame(height: middleSectionHeight)
            .frame(maxWidth: .infinity)
//            .background(Color.black.opacity(0.9))
            .background(Color.gray.opacity(0.1))
            .clipped()
            .overlay(
                ZStack {
                    // Inset shadow behind thick border
                    Rectangle()
                        .inset(by: 5)
                        .stroke(Color.black, lineWidth: 3)
                        .blur(radius: 4)
                        .mask(Rectangle().inset(by: 5))
                    // Thick border on top
                    Rectangle()
                        .strokeBorder(Color.brown.opacity(0.3), lineWidth: 10)
                }
            )
        
    }
    
    // MARK: - Bottom Section Subview
    private var bottomSection: some View {
        VStack {
            Spacer()
            
            // Festival features
            if !festival.tags.isEmpty {
                HStack {
                    ForEach(festival.tags, id: \.id) { tag in
//                        featureText(tag.name)
                        Text(tag.name)
                            .font(.system(size: 30))
                            .bold()
                            .scaledToFit()
                            .minimumScaleFactor(0.1)
                            .lineLimit(1)
                            .padding(.horizontal)
                            .frame(height: middleSectionHeight * 0.7)
                            .frame(maxWidth: .infinity)
                            .overlay(
                                Rectangle()
                                    .inset(by: 5)
                                    .stroke(Color.black, lineWidth: 3)
                                    .blur(radius: 4)
                                    .mask(Rectangle().inset(by: 5))
                            )
                    }
                }
                Spacer()
            }
            
            // Divider between features and description
//            Divider()
//                .frame(height: 3)
//                .overlay(Color.black.opacity(0.4))
//            Spacer()
            
            // Festival description
            if let description = festival.description {
                Text(description)
                    .font(.system(size: 30))
                Spacer()
            }
            
            // Footer with additional details
            HStack {
                if let establishedYear = festival.established {
                    Text("\(festival.state)-\(String(establishedYear))")
                } else {
                    Text("\(festival.state)")
                }
                Spacer()
                Text("© 2025 Renfo")
            }
            .font(.system(size: 20))
        }
        .foregroundColor(.black.opacity(0.8))
        .padding()
        .frame(height: bottomSectionHeight)
        .frame(maxWidth: .infinity)
        .background(Color.brown)
//        // Logo Stamp
//        .background(
//            Color.brown
//                .overlay(
//                    LogoImage(festival: festival)
//                        .frame(height: bottomSectionHeight * 0.6)
//                        .shadow(radius: 20)
//                        .blendMode(.darken)
//                        .opacity(0.3)
//                )
//        )
        .clipped()
        .overlay(
            Rectangle()
                .stroke(Color.black, lineWidth: 3)
                .blur(radius: 4)
                .mask(Rectangle())
        )
    }
    
    // MARK: - Feature Text Helper
//    private func featureText(_ text: String) -> some View {
//        Text(text)
//            .font(.system(size: 30))
//            .bold()
//            .scaledToFit()
//            .minimumScaleFactor(0.1)
//            .lineLimit(1)
//            .padding(.horizontal)
//            .frame(height: middleSectionHeight * 0.7)
//            .frame(maxWidth: .infinity)
//            .overlay(
//                Rectangle()
//                    .inset(by: 5)
//                    .stroke(Color.black, lineWidth: 3)
//                    .blur(radius: 4)
//                    .mask(Rectangle().inset(by: 5))
//            )
//    }
    
    // MARK: - Compute the "festival level" (or age)
    func calculateAge() -> Int {
        let calendar = Calendar.current
        let currentDate = Date() // Gets the current date and time
        let establishedYear = festival.established
        
        // Extract the anniversary month and day from dateBeginDate
        let anniversaryMonth = calendar.component(.month, from: festival.dateBeginDate!)
        let anniversaryDay = calendar.component(.day, from: festival.dateBeginDate!)
        let currentYear = calendar.component(.year, from: currentDate)
        
        // Create the anniversary date for the current year
        let anniversaryDateThisYear = calendar.date(from: DateComponents(year: currentYear, month: anniversaryMonth, day: anniversaryDay))!
        
        // Calculate age based on whether the anniversary has occurred this year
        if currentDate >= anniversaryDateThisYear {
            return currentYear - establishedYear!
        } else {
            return currentYear - establishedYear! - 1
        }
    }
}

// MARK: - Preview
#Preview {
    TradingCardView(festival: .sample)
}
