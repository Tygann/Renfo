import SwiftUI
import SDWebImageSwiftUI

// MARK: - Festival Detail View
struct FestivalDetailView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    @StateObject private var weatherManager = WeatherManager()
    
    @State private var scrollOffset: CGFloat = 0
//    @State private var headerHeight: CGFloat = 0
    @State private var selectedTab: Int = 0 // Added for segmented control
    @State private var alertMessage: String? = nil
    @State private var showAlert = false
    @State private var isEditing = false
    @State private var showMailView = false
    @State private var showCardView = false
    @State private var cardOffset = CGSize.zero  // For swipe-to-dismiss
    @State private var hasMapImage: Bool = false
    @State private var hasCampImage: Bool = false
    @State private var animateGradient: Bool = false
    @State private var isAnimating = false
    @State private var dynamicColor: Color = .gray // Default color
    @State private var cardSnapshot: UIImage? = nil // Trading card snapshot
    @State private var logoLoaded: Bool = false
    
    @Namespace var animation
    
    let festival: Festival
    
    var body: some View {
        List {
            // Header Spacer
            Spacer()
//                .frame(height: headerHeight + 145)
//                .frame(height: headerHeight * 3.5)
//                .frame(height: headerHeight * 2.2)
                .frame(height: 220)
                .listRowBackground(Color.clear)
            
//            // Segmented Picker
//            Picker("Select Tab", selection: $selectedTab) {
//                Text("Information").tag(0)
//                Text("Announcements").tag(1)
//            }
//            .pickerStyle(SegmentedPickerStyle())
//            .listRowInsets(EdgeInsets())
//            .listRowBackground(Color.clear)
//            .listRowSeparator(.hidden)
            
            if selectedTab == 0 {
                // Information Tab
                detailsSection
                weatherSection
                addressSection
                resourcesSection
                socialSection
                establishedBanner
                lastUpdated
            } else {
                // Announcements Tab
                announcementsSection
            }
        }
        .navigationBarItems(trailing: HStack {
            cardButton
            favoriteButton
        })
        .toolbarBackground(.hidden, for: .navigationBar)
        .scrollIndicators(.hidden)
        .listSectionSpacing(.compact)
        .scrollContentBackground(.hidden)

        .overlay(alignment: .top) {
            headerSection
        }
//        .background(
//            RadialGradient(
//                colors: [dynamicColor, dynamicColor.opacity(0.5)],
//                center: .center,
//                startRadius: 0,
//                endRadius: max(UIScreen.main.bounds.width, UIScreen.main.bounds.height) / 2
//            )
//            .overlay(.ultraThinMaterial)
//        )
        .background(
            dynamicColor
                .overlay(.ultraThinMaterial)
                .blur(radius: 100)
        )
        .overlay {
            if showAlert {
                AlertOverlay(message: "Copied to Clipboard")
            }
        }
        .fullScreenCover(isPresented: $showCardView) {
            cardView
//                .presentationBackground(.clear)
//                .navigationTransition(.zoom(sourceID: festival.id, in: animation))
               
//                .matchedTransitionSource(id: festival.id, in: animation)
        }
//        .overlay {
//            if showCardView {
//                cardView
//            }
//        }
        .fullScreenCover(isPresented: $isEditing) {
            FestivalEditView(festival: festival)
        }
        .sheet(isPresented: $showMailView) {
            mailMessage
        }
        .onAppear {
            checkImageAvailability()
        }
        .onScrollGeometryChange(for: CGFloat.self) { geometry in
            return geometry.contentOffset.y + geometry.contentInsets.top
        } action: { oldValue, newValue in
            scrollOffset = newValue
//            print("Scroll Offset: \(scrollOffset)") // Debugging print statement
        }
    }
    
    // MARK: - Header Section
    private var headerSection: some View {
        VStack {
            LogoImage(festival: festival)
//                .frame(height: 200)
//                .frame(height: max(200 - max(scrollOffset - 40, 0), 40))
                .frame(
                    width: max(200 - scrollOffset, 40),
                    height: max(200 - scrollOffset, 40)
                )
                .clipShape(Circle())
                .shadow(radius: 4)
            
            Text(festival.name)
                .foregroundColor(.white)
                .fontDesign(.rounded)
                .fontWeight(.bold)
//                .font(.system(size: 15 + (5 * (1 - min(max(scrollOffset / 200, 0), 1)))))
                .minimumScaleFactor(0.5) // Allows text to scale down
                .lineLimit(1) // Ensures text stays on one line
            
            headerButtons
//                .blendMode(.destinationOut)
        }
        .padding(.top, -40)
        .padding(.horizontal)
        .padding(.bottom)
        .background(
            RadialGradient(
                colors: [dynamicColor, .primary.opacity(0.2)],
                center: .center,
                startRadius: 0,
                endRadius: max(UIScreen.main.bounds.width, UIScreen.main.bounds.height) / 2
            )
            .edgesIgnoringSafeArea(.top)
            .background(.ultraThinMaterial)
        )
//        .compositingGroup()
//        .background(.ultraThinMaterial)
        .overlay(Divider(), alignment: .bottom)
//        .onAppear {
        .onChange(of: festival) { _, newFestival in
            // Fetch the average color of the festival logo
            if let url = imageURL(for: festival, type: .logo) {
                averageColorFromURL(url) { color in
                    if let color = color {
                        dynamicColor = Color(uiColor: color) // Update the dynamic color
//                        print("Fetching color for URL: \(url)")
//                        print("Computed color: \(color)")
                    }
                }
            }
        }
//        .onGeometryChange(for: CGFloat.self) { geometry in
////            print("Header Height: \(geometry.safeAreaInsets.top)")
////            return geometry.safeAreaInsets.top
//            return geometry.size.height
//
////            print("Header Height: \(geometry.size.height)")
////            return geometry.size.height
//        } action: { oldValue, newValue in
//            headerHeight = newValue
//            print("Header Height: \(headerHeight)")
//        }
    }
    
    // MARK: - Header Buttons
    private var headerButtons: some View {
        HStack {
            // Call Button
            HeaderButton(systemImage: "phone.fill", name: "Call", padding: 2) {
                // Action for the button
                if let phoneNumber = festival.phone {
                    let telScheme = "tel://"
                    let formattedNumber = phoneNumber.replacingOccurrences(of: "-", with: "")
                    if let url = URL(string: "\(telScheme)\(formattedNumber)") {
                        UIApplication.shared.open(url)
                    }
                }
            }
            .disabled(festival.phone?.isEmpty ?? true)
            
            // Mail Button
            HeaderButton(systemImage: "envelope.fill", name: "Mail", padding: 3) {
                // Action for the button
                let email = festival.email
                let mailto = "mailto:\(String(describing: email))"
                if let url = URL(string: mailto) {
                    UIApplication.shared.open(url)
                }
            }
            .disabled(festival.email?.isEmpty ?? true)
            
            // Directions Button
            HeaderButton(systemImage: "arrow.triangle.turn.up.right.circle.fill", name: "Directions", padding: 1) {
                // Action for the button
                if let latitude = festival.latitude, let longitude = festival.longitude {
                    let url = URL(string: "http://maps.apple.com/?q=\(latitude),\(longitude)")!
                    if UIApplication.shared.canOpenURL(url) {
                        UIApplication.shared.open(url)
                    } else {
                        print("Can't open Apple Maps.")
                    }
                } else {
                    print("Coordinates not found.")
                }
            }
            
            // Website Button
            HeaderButton(systemImage: "safari.fill", name: "Website", padding: 1) {
                // Action for the button
                let website = festival.website
                if let url = URL(string: website!) {
                    UIApplication.shared.open(url)
                }
            }
            .disabled(festival.website?.isEmpty ?? true)
        }
    }

    // MARK: - Announcements Section
    private var announcementsSection: some View {
//        Section(header: Text("Latest Announcements")) {
            Section {
                Text("No announcements available at this time.")
            }
        }
    
    // MARK: - Details Section
    private var detailsSection: some View {
//        Section(header: Text("Details")) {
        Section {
            if festival.discontinued == false {
                // Active Dates
                if let startDate = festival.dateBeginDate?.formatted(date: .abbreviated, time: .omitted),
                   let endDate = festival.dateEndDate?.formatted(date: .abbreviated, time: .omitted) {
                    Label {
                        HStack {
                            Text("\(startDate) - \(endDate)")
                                .font(.body)
                                .foregroundColor(.primary)
                            Spacer()
                            ActiveIndicator(festival: festival)
                        }
                    } icon: {
                        Image(systemName: "calendar")
                            .foregroundColor(nil)
                    }
//                    .badge(5)
                }
                
                // Active Times
                if let startTime = festival.timeBeginDate?.formatted(date: .omitted, time: .shortened),
                   let endTime = festival.timeEndDate?.formatted(date: .omitted, time: .shortened) {
                    Label {
                        Text("\(startTime) - \(endTime)")
                            .font(.body)
                            .foregroundColor(.primary)
                    } icon: {
                        Image(systemName: "clock")
                            .foregroundColor(nil)
                    }
                }
                
                // Attendance
                if let attendance = festival.attendance {
                    Label {
                        // SwiftUI example
                        Text("Attendance: \(attendance)+")
                            .font(.body)
                            .foregroundColor(.primary)
                    } icon: {
                        //                        Image(systemName: "person.2")
                        Image(systemName: "person.badge.shield.checkmark")
                            .foregroundColor(nil)
                    }
                }
                
                // Weather
//                weatherSection
                
            } else {
                // Discontinued Indicator
                Label {
                    Text("Discontinued")
                } icon: {
                    Image(systemName: "circle.slash")
                }
                .foregroundColor(.red)
                .fontWeight(.semibold)
            }
        }
//        .listRowBackground(
//            Color.clear
//                .background(.thinMaterial)
//        )
        .listRowBackground(Color.white.opacity(0.15))
        .listRowSeparatorTint(Color.white.opacity(0.2))
    }
    
    //  MARK: - Weather Section
    private var weatherSection: some View {
//        VStack(alignment: .leading) {
        Group {
            // Check if latitude and longitude exist
            if festival.latitude != nil && festival.longitude != nil {
                DisclosureGroup(
                    isExpanded: $weatherManager.isFutureForecastVisible,
                    content: {
                        // Future forecast days, shown only when isFutureForecastVisible is true
                        ForEach(weatherManager.availableForecastDates.dropFirst(), id: \.self) { date in
                             if let dayForecast = weatherManager.forecast(for: date) {
//                                Divider()
                                // Day of the week with icon
                                Label {
                                    HStack {
                                        Text(weatherManager.formattedDayLabel(for: date))
                                            .frame(width: 60, alignment: .leading)

                                        // Display the formatted date next to the day of the week
                                        Text("\(date.formatted(.dateTime.month(.twoDigits).day(.twoDigits)))")
                                            .foregroundColor(.gray)

                                        Spacer()

                                        // High and low temperatures for the forecast day
                                        Text("H:\(dayForecast.highTemp)")
                                        Text("L:\(dayForecast.lowTemp)")
//                                            .foregroundColor(Color.gray)
                                            .foregroundStyle(.thinMaterial)

                                    }
                                } icon: {
                                    Image(systemName: dayForecast.symbol)
                                        .symbolRenderingMode(.multicolor) // Multicolor for forecast icons
                                }
                            }
                        }
                        .padding(.leading, -20)
                        .padding(.trailing, 18)
                    },
                    label: {
                        // Display current day's weather as the label
                        HStack {
                            // Current temperature with icon on the left
                            Label {
                                Text(weatherManager.temp)
                            } icon: {
                                Image(systemName: weatherManager.symbol)
                                    .symbolRenderingMode(.multicolor) // Enable multicolor rendering
                            }

                            Spacer()

                            // High and low temperatures for today
                            Text("H:\(weatherManager.highTemp)")
                            Text("L:\(weatherManager.lowTemp)")
                                .foregroundColor(Color.gray)
                        }
                    }
                )
            }
        }
        .monospacedDigit()
        .task {
            // Fetch the weather when the view appears
            if let latitude = festival.latitude, let longitude = festival.longitude {
                await weatherManager.getWeather(latitude: latitude, longitude: longitude)
            }
        }
//        .listRowBackground(
//            Color.clear
//                .background(.thinMaterial)
//        )
        .listRowBackground(Color.white.opacity(0.15))
        .listRowSeparatorTint(Color.white.opacity(0.2))
    }
    
//    // MARK: - Weather Section
//    private var weatherSection: some View {
////        VStack(alignment: .leading) {
//        Group {
//            // Check if latitude and longitude exist
//            if festival.latitude != nil && festival.longitude != nil {
//                DisclosureGroup(
//                    isExpanded: $weatherManager.isFutureForecastVisible,
//                    content: {
//                        // Future forecast days, shown only when isFutureForecastVisible is true
//                        ForEach(weatherManager.availableForecastDates.dropFirst(), id: \.self) { date in
//                            if let dayForecast = weatherManager.forecast(for: date) {
////                                Divider()
//                                // Day of the week with icon
//                                Label {
//                                    HStack {
//                                        Text(weatherManager.formattedDayLabel(for: date))
//                                            .frame(width: 60, alignment: .leading)
//                                        
//                                        // Display the formatted date next to the day of the week
//                                        Text("\(date.formatted(.dateTime.month(.twoDigits).day(.twoDigits)))")
//                                            .foregroundColor(.gray)
//                                        
//                                        Spacer()
//                                        
//                                        // High and low temperatures for the forecast day
//                                        Text("H:\(dayForecast.highTemp)")
//                                        Text("L:\(dayForecast.lowTemp)")
//                                            .foregroundColor(Color.gray)
//                                    }
//                                } icon: {
//                                    Image(systemName: dayForecast.symbol)
//                                        .symbolRenderingMode(.multicolor) // Multicolor for forecast icons
//                                }
//                            }
//                        }
//                        .padding(.leading, -20)
//                        .padding(.trailing, 18)
//                    },
//                    label: {
//                        // Display current day's weather as the label
//                        HStack {
//                            // Current temperature with icon on the left
//                            Label {
//                                Text(weatherManager.temp)
//                            } icon: {
//                                Image(systemName: weatherManager.symbol)
//                                    .symbolRenderingMode(.multicolor) // Enable multicolor rendering
//                            }
//
//                            Spacer()
//
//                            // High and low temperatures for today
//                            Text("H:\(weatherManager.highTemp)")
//                            Text("L:\(weatherManager.lowTemp)")
//                                .foregroundColor(Color.gray)
//                        }
//                    }
//                )
//            }
//        }
//        .monospacedDigit()
//        .task {
//            // Fetch the weather when the view appears
//            if let latitude = festival.latitude, let longitude = festival.longitude {
//                await weatherManager.getWeather(latitude: latitude, longitude: longitude)
//            }
//        }
//    }
    
    // MARK: - Address Section
    private var addressSection: some View {
        Section {
            Button(action: {
                // Construct the full address
                let fullAddress = """
                 \(festival.address!)
                 \(festival.city!), \(festival.state) \(festival.zip!)
                 United States
                 """
//                print(fullAddress)
                
                UIPasteboard.general.string = fullAddress
                
                if showAlert == false {
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    
                    withAnimation(.snappy) {
                        showAlert = true
                    }
                    
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                        withAnimation(.snappy) {
                            showAlert = false
                        }
                    }
                }
            }) {
                HStack {
                    // Festival Address
                    VStack(alignment: .leading) {
                        // Address
                        Text(festival.address!)
                        Divider()
                            .overlay(Color.white.opacity(0.2))
                        // City, State, ZIP
                        Text("\(festival.city!), \(festival.state) \(String(festival.zip!))")
                        Divider()
                            .overlay(Color.white.opacity(0.2))
                        // Country
                        Text("United States")
                    }
                    .foregroundColor(.primary)

                    // Map Preview
                    if let latitude = festival.latitude, let longitude = festival.longitude {
                        MapSnapshot(latitude: latitude, longitude: longitude)
                            .frame(width: 115)
                            .padding(.vertical, -5)
                            .padding(.trailing, -20)
                    }
                    
//                    if let latitude = festival.latitude, let longitude = festival.longitude {
//                        MapSnapshot(latitude: latitude, longitude: longitude)
//                            .frame(height: 100)
//                            .frame(width: 100)
//                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
//                            .overlay(
//                                RoundedRectangle(cornerRadius: 10, style: .continuous)
//                                    .stroke(.ultraThinMaterial, lineWidth: 1)
//                            )
//                            .padding(.trailing, -8)
//                    }
                }
            }
        }
//        .listRowBackground(
//            Color.clear
//                .background(.thinMaterial)
//        )
        .listRowBackground(Color.white.opacity(0.15))
        .listRowSeparatorTint(Color.white.opacity(0.2))
    }
    
    // MARK: - Resources Section
    private var resourcesSection: some View {
        Section(header: Text("Resources")) {
            // Merchants
//            NavigationLink(destination: MerchantView(festivalID: String(festival.id))) {
//                Label("Merchants", systemImage: "cart")
//            }
            
            // Merchants - Coming Soon
            NavigationLink(destination: ComingSoonView()) {
                Label("Merchants", systemImage: "cart")
            }
//            .matchedTransitionSource(id: festival.id, in: animation)
            
            // Festival Map
            if hasMapImage {
                ImageButton(festival: festival, type: .map, label: "Festival Map", systemImage: "map")
            }
            
            // Campground Map
            if hasCampImage {
                ImageButton(festival: festival, type: .camp, label: "Campground Map", systemImage: "map.circle")
            }
            
            // Tickets
            if let ticketsURL = festival.tickets, !ticketsURL.isEmpty {
                URLButtonInApp(label: "Tickets", systemImage: "ticket", urlString: ticketsURL)
            }
            
            // Lost & Found
            if let lostAndFoundURL = festival.lostAndFound, !lostAndFoundURL.isEmpty {
                URLButtonInApp(label: "Lost & Found", systemImage: "questionmark.app", urlString: lostAndFoundURL)
            }
        }
//        .listRowBackground(
//            Color.clear
//                .background(.thinMaterial)
//        )
        .listRowBackground(Color.white.opacity(0.15))
        .listRowSeparatorTint(Color.white.opacity(0.2))
    }
    
    // MARK: - Social Section
    private var socialSection: some View {
//        Section(header: HStack {
//            Image(systemName: "person.fill")
//            Text("Social")
//        }) {
        Section(header: Text("Social")) {
            // Facebook
            if let facebookHandle = festival.facebook, !facebookHandle.isEmpty {
                SocialLabelButton(label: "Facebook", image: Image("facebook"), handle: facebookHandle, urlString: "https://www.facebook.com/\(facebookHandle)")
            }
            
            // Instagram
            if let instagramHandle = festival.instagram, !instagramHandle.isEmpty {
                SocialLabelButton(label: "Instagram", image: Image("instagram"), handle: instagramHandle, urlString: "https://www.instagram.com/\(instagramHandle)")
            }
            
            // X
            if let xHandle = festival.x, !xHandle.isEmpty {
                SocialLabelButton(label: "X", image: Image("x"), handle: xHandle, urlString: "https://www.x.com/\(xHandle)")
            }
            
            // YouTube
            if let youtubeHandle = festival.youtube, !youtubeHandle.isEmpty {
                SocialLabelButton(label: "YouTube", image: Image("youtube"), handle: youtubeHandle, urlString: "https://www.youtube.com/\(youtubeHandle)")
            }
        }
//        .listRowBackground(
//            Color.clear
//                .background(.thinMaterial)
//        )
        .listRowBackground(Color.white.opacity(0.15))
        .listRowSeparatorTint(Color.white.opacity(0.2))
    }
    
    // MARK: - Established Banner
    private var establishedBanner: some View {
        Group {
            if let establishedYear = festival.established {
                HStack {
                    Spacer()
                    Image(systemName: "laurel.leading")
                        .font(.system(size: 30))
                    Text("Est. \(String(establishedYear))")
                    Image(systemName: "laurel.trailing")
                        .font(.system(size: 30))
                    Spacer()
                }
                .foregroundStyle(.secondary)
                .fontWeight(.bold)
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
            }
        }
    }
    
    // MARK: - Last Updated
    private var lastUpdated: some View {
        HStack {
            let dateModified = festival.modified.formatted(date: .abbreviated, time: .shortened)
            
            Spacer()
            
            Image(systemName: "pencil")
                .fontWeight(.bold)
                .opacity(0)
            
            Text("Last Updated: \(dateModified)")
                .font(.footnote)
                .foregroundStyle(.secondary)
            
            Button(action: {
                print("User Role: \(sessionStore.userRole ?? "Guest")") // Debugging print statement
                if sessionStore.userRole == "Admin" {
                    isEditing.toggle()
                } else {
                    self.showMailView.toggle()
                }
            }) {
                Image(systemName: "pencil")
                    .fontWeight(.bold)
                    .foregroundStyle(.primary)
            }
            
            Spacer()
        }
        .listRowBackground(Color.clear)
    }
    
    // MARK: - Favorite Button
    private var favoriteButton: some View {
//        ColoredButton(systemImage: favoritesManager.isFavorite(festivalID: festival.id) ? "star.fill" : "star", tint: favoritesManager.isFavorite(festivalID: festival.id) ? .yellow : .secondary) {
//            favoritesManager.toggleFavorite(for: festival.id)
//            UIImpactFeedbackGenerator(style: .light).impactOccurred()
//        }
        
        Button(action: {
            favoritesManager.toggleFavorite(for: festival.id)
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }) {
            Image(systemName: favoritesManager.isFavorite(festivalID: festival.id) ? "star.circle.fill" : "star.circle.fill")
//                .symbolRenderingMode(.palette)
                .symbolRenderingMode(.hierarchical)
//                .symbolRenderingMode(.monochrome)
            
//                .foregroundStyle(.yellow, .ultraThinMaterial)
                .foregroundStyle(favoritesManager.isFavorite(festivalID: festival.id) ? .yellow : .secondary)
//                .foregroundStyle(favoritesManager.isFavorite(festivalID: festival.id) ? .yellow : .secondary, .ultraThinMaterial)
                .symbolEffect(.rotate, options: .speed(5).repeat(1), value: favoritesManager.isFavorite(festivalID: festival.id))
                .scaleEffect(1.5)
        }
    }
    
    // MARK: - Card Button
    private var cardButton: some View {
        ColoredButton(systemImage: "text.rectangle.page.fill", tint: .white) {
            withAnimation(.snappy) {
                showCardView.toggle()
            }
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
        .scaleEffect(y: -1)
        
//        Button("Close", systemImage: "ellipsis") {
//            self.showCardView.toggle()
//        }
//        .labelStyle(.iconOnly)
//        .bold()
//        .background(
//            Ellipse()
//                .foregroundStyle(.ultraThinMaterial)
//        )
    }
    
    // MARK: - Card View
    private var cardView: some View {
        // The pop-up card itself
        TradingCardView(festival: festival)
            .onAppear {
                // Wrap the card in a fixed frame so its size is known.
                let sizedCard = TradingCardView(festival: festival)
                    .frame(width: 750, height: 1050)
                
                // Create the renderer and capture the image.
                let renderer = ImageRenderer(content: sizedCard)
                cardSnapshot = renderer.uiImage
            }
            .shadow(radius: 10)
            .overlay(alignment: .topLeading) {
                // Close button
                Button(action: {
                    withAnimation { showCardView = false }
                }) {
                    Image(systemName: "xmark.circle.fill")
                        .symbolRenderingMode(.palette)
                        .foregroundStyle(.gray, .ultraThinMaterial)
                        .scaleEffect(2)
                        .padding(.horizontal)
                }
            }
            .overlay(alignment: .bottom) {
                // Save button
                Button(action: {
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    
                    // Use the stored snapshot instead of re-generating TradingCardView
                    if let snapshot = cardSnapshot {
                        UIImageWriteToSavedPhotosAlbum(snapshot, nil, nil, nil)
                    }
                }) {
                    Image(systemName: "square.and.arrow.up.circle.fill")
                        .symbolRenderingMode(.palette)
                        .foregroundStyle(.blue, .ultraThinMaterial)
                        .scaleEffect(3)
                        .scaleEffect(y: -1)
                        .padding()
                        .padding()
//                        .symbolEffect(.wiggle)
//                        .hoverEffect { effect, isActive, _ in
//                            effect.scaleEffect(isActive ? 1.05 : 1.0)
//                        }
                }
            }
            .padding()
            .presentationBackground(.ultraThinMaterial)
//            .presentationBackground(Color.white.opacity(0.15))
//            .background(.ultraThinMaterial)
//            .background(AnimatedMeshView())
            .navigationTransition(.zoom(sourceID: festival.id, in: animation))
    }
    
    // MARK: - Card View OLD
    private var cardViewOLD: some View {
        ZStack {
            // Dimmed background that also lets you tap to dismiss
            Color.black.opacity(0.1)
//            Color.clear
                .ignoresSafeArea()
                .onTapGesture {
                    withAnimation { showCardView = false }
                }
                // Save button overlay (positioned at the bottom)
                .overlay(alignment: .bottom) {
//                    AnimatedButton(title: "Download", icon: "square.and.arrow.down", color: .blue) {
//                        UIImpactFeedbackGenerator(style: .light).impactOccurred()
//                        
//                        // Use the stored snapshot instead of re-generating TradingCardView.
//                        if let snapshot = cardSnapshot {
//                            UIImageWriteToSavedPhotosAlbum(snapshot, nil, nil, nil)
//                        }
//                    }
//                    .padding()
//                    .padding(.bottom, 230)
                    
                Button(action: {
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    
                    // Use the stored snapshot instead of re-generating TradingCardView
                    if let snapshot = cardSnapshot {
                        UIImageWriteToSavedPhotosAlbum(snapshot, nil, nil, nil)
                    }
                }) {
                    Image(systemName: "square.and.arrow.up.circle")
                        .symbolRenderingMode(.palette)
                        .foregroundStyle(.blue, .ultraThinMaterial)
                }
                .scaleEffect(3)
                .scaleEffect(y: -1)
                .padding()
                .padding()
                }
                .overlay(alignment: .topLeading) {
                    Button(action: {
//                        showSettingsView.toggle()
                    }) {
                        Image(systemName: "xmark.circle.fill")
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(.gray, .ultraThinMaterial)
                            .scaleEffect(2)
                            .padding()
                            .padding(.horizontal)
                    }
                   
                }
//                .overlay(alignment: .top) {
                    .navigationBarItems(trailing: HStack {
                        cardButton
                        favoriteButton
                    })
//                }
//                .overlay(alignment: .topLeading) {
//                    ColoredButton(systemImage: "xmark", tint: .secondary) {
////                        showImageViewer = false
//                    }
//                    .padding(.horizontal)
//                }

            // The pop-up card itself
            TradingCardView(festival: festival)
//                .scaleEffect(0.45)
                .onAppear {
                    // Wrap the card in a fixed frame so its size is known.
                    let sizedCard = TradingCardView(festival: festival)
                        .frame(width: 750, height: 1050)
                    
                    // Create the renderer and capture the image.
                    let renderer = ImageRenderer(content: sizedCard)
                    cardSnapshot = renderer.uiImage
                }
            .padding()
            .shadow(radius: 10)
        }
//        .toolbar(.hidden)
        .presentationBackground(.clear)
//        .background(.ultraThinMaterial)
//        .background(Color.white.opacity(0.5))
//        .ignoresSafeArea()
        .animation(.easeInOut, value: showCardView)
    }

    // MARK: - Function to check image availability
    private func checkImageAvailability() {
        // Check if the map image exists
        if let mapURL = imageURL(for: festival, type: .map) {
            imageExists(at: mapURL) { exists in
                DispatchQueue.main.async {
                    self.hasMapImage = exists
                }
            }
        }

        // Check if the camp image exists
        if let campURL = imageURL(for: festival, type: .camp) {
            imageExists(at: campURL) { exists in
                DispatchQueue.main.async {
                    self.hasCampImage = exists
                }
            }
        }
    }
    
    // MARK: - Mail Message
    private var mailMessage: some View {
        MailView(
            recipients: ["support@renfo.app"],
            subject: "Festival Request - Edit",
            body: """
        Please fill out the details that should be updated, leave any details that don't need updating blank.
        
        Festival: \(festival.name)
        
        DETAILS
        Name: 
        Start Date: 
        End Date: 
        Start Time: 
        End Time: 
        Address: 
        Established Year: 
        
        RESOURCES
        Festival Map (URL): 
        Campground Map (URL): 
        Tickets (URL): 
        Lost & Found (URL): 
        
        SOCIAL
        Facebook: 
        Instagram: 
        X: 
        YouTube: 
        """
        )
    }
}

// MARK: - Preview Provider
#Preview {
//    TabView {
        NavigationStack {
            FestivalDetailView(festival: .sample)
                .environmentObject(SessionStore())
        }
//    }
}
