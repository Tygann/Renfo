import SwiftUI
import SDWebImageSwiftUI
import SDWebImage

// MARK: - Festival Detail View
struct FestivalDetailView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @Environment(\.horizontalSizeClass) var horizontalSizeClass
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
    @State private var showPopover = false
    @State private var showSignInAlert = false
    
    @Namespace var animation
    
    let festival: Festival

    private var addressLines: [String] {
        var lines: [String] = []
        if let address = festival.address, !address.isEmpty {
            lines.append(address)
        }
        let locality = [festival.city, festival.state, festival.zip.map(String.init)]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: ", ")
            .replacingOccurrences(of: ", \(festival.state)", with: festival.city.map { _ in ", \(festival.state)" } ?? festival.state)
        if !locality.isEmpty {
            lines.append(locality)
        }
        lines.append("United States")
        return lines
    }

    private var fullAddress: String {
        addressLines.joined(separator: "\n")
    }

    var body: some View {
        List {
            // Header Spacer
            Spacer()
//                .frame(height: headerHeight + 145)
//                .frame(height: headerHeight * 3.5)
//                .frame(height: headerHeight * 2.2)
                .frame(height: 195)
                .listRowBackground(Color.clear)
            
//            // Segmented Picker
//            Picker("Select Tab", selection: $selectedTab) {
//                Text("Information").tag(0)
//                Text("Announcements").tag(1)
//            }
//            .pickerStyle(.segmented)
////            .controlSize(.large)
////            .glassEffect()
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
        
//        .navigationBarItems(trailing: HStack {
        .toolbar {
//            ToolbarItem { cardButton }
//            ToolbarSpacer(.fixed)
//            ToolbarItem { favoriteButton }
            ToolbarItem(placement: .topBarTrailing) { favoriteButton }
        }
//        })
        .toolbarBackground(.hidden, for: .navigationBar)
        .scrollIndicators(.hidden)
        .listSectionSpacing(.compact)
        .scrollContentBackground(.hidden)
        .background(
            dynamicColor
//                .glassEffect(in: .rect)
                .overlay(.ultraThinMaterial)
                .blur(radius: 100)
                .background(Color(UIColor.systemBackground))
        )
        .overlay(alignment: .top) {
            headerSection
        }
        .overlay {
            if showAlert {
                AlertOverlay(message: "Copied to Clipboard")
            }
        }
        .alert("Please sign in to edit festival information.", isPresented: $showSignInAlert) {
            Button("OK", role: .cancel) { }
        }
//        .sheet(isPresented: $showCardView) {
//            cardView
//        }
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
//                .navigationTransition(.zoom(sourceID: festival.id, in: navigation))
                .frame(
                    width: max(200 - scrollOffset, 40),
                    height: max(200 - scrollOffset, 40)
                )
//                .clipShape(Circle())
//                .clipShape(.rect(corners: .concentric, isUniform: true))
                .shadow(radius: 4)
            
            Text(festival.name)
                .foregroundColor(.white)
                .fontDesign(.rounded)
                .fontWeight(.bold)
//                .font(.system(size: 15 + (5 * (1 - min(max(scrollOffset / 200, 0), 1)))))
//                .minimumScaleFactor(0.5) // Allows text to scale down
                .lineLimit(1) // Ensures text stays on one line
                .textSelection(.enabled)
            
            headerButtons
//                .blendMode(.destinationOut)
        }
        .padding(.top, -50)
        .padding(.horizontal)
        .padding(.bottom)
        .frame(maxWidth: .infinity)
        .background(
            GeometryReader { geometry in
                RadialGradient(
                    colors: [dynamicColor, .primary.opacity(0.2)],
                    center: .center,
                    startRadius: 1,
                    endRadius: max(geometry.size.width, geometry.size.height)
                )
            }
//            .clipShape(.containerRelative)
//            .glassEffect(in: .containerRelative)
            
//            .clipShape(.rect(corners: .concentric, isUniform: true))
//            .glassEffect(in: .rect(corners: .concentric, isUniform: true))
            
//            .clipShape(RoundedRectangle(cornerRadius: 26))
//            .glassEffect(.regular, in: .rect(cornerRadius: 26))
            
            .glassEffect(.regular, in: .rect(cornerRadius: 1))
            
//            .glassEffect(in: .rect)
//            .clipShape(
//                UnevenRoundedRectangle(
//                    topLeadingRadius: 0,
//                    bottomLeadingRadius: 65,
//                    bottomTrailingRadius: 65,
//                    topTrailingRadius: 0,
//                    style: .continuous
//                )
//            )

            .ignoresSafeArea(edges: .top)
            )
        
//        .background(
//            RadialGradient(
//                colors: [dynamicColor, .primary.opacity(0.2)],
//                center: .center,
//                startRadius: 0,
//                endRadius: max(UIScreen.main.bounds.width, UIScreen.main.bounds.height) / 2
//            )
//            .glassEffect(in: .containerRelative)
//            .edgesIgnoringSafeArea(.top)
//        )
        
        
//        .compositingGroup()
//        .background(.ultraThinMaterial)
        .onAppear {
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
        .onChange(of: festival) { _, newFestival in
            // Fetch the average color of the festival logo
            if let url = imageURL(for: festival, type: .logo) {
                averageColorFromURL(url) { color in
                    if let color = color {
                        dynamicColor = Color(uiColor: color)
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
            headerActionButton("Call", systemImage: "phone.fill", isDisabled: festival.phone?.isEmpty ?? true) {
                guard let phoneNumber = festival.phone else { return }
                let formattedNumber = phoneNumber.replacingOccurrences(of: "-", with: "")
                openExternalURL("tel://\(formattedNumber)")
            }

            headerActionButton("Mail", systemImage: "envelope.fill", isDisabled: festival.email?.isEmpty ?? true) {
                guard let email = festival.email else { return }
                openExternalURL("mailto:\(email)")
            }

            headerActionButton("Directions", systemImage: "arrow.triangle.turn.up.right.circle.fill") {
                guard let latitude = festival.latitude, let longitude = festival.longitude else { return }
                openExternalURL("http://maps.apple.com/?q=\(latitude),\(longitude)")
            }

            headerActionButton("Website", systemImage: "safari.fill", isDisabled: festival.website?.isEmpty ?? true) {
                guard let website = festival.website else { return }
                openExternalURL(website)
            }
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
                                .onTapGesture {
                                    showPopover = true
                                }
                                .popover(isPresented: $showPopover, arrowEdge: .bottom) {
                                    Text("Days until Huzzah!")
                                        .presentationCompactAdaptation(.popover)
//                                        .presentationBackground(.ultraThinMaterial)
                                        .padding(.horizontal)
                                }
                        }
                    } icon: {
                        Image(systemName: "calendar")
                            .foregroundColor(nil)
                    }
//                    .badge(
//                        Text(festival.daysUntilStart)
//                            .font(.footnote)
//                            .fontWeight(.heavy)
//                            .fontDesign(.rounded)
//                    )
//                    .badge(
//                        Text("\(Image(systemName: "hand.thumbsup.fill"))")
//                            .foregroundColor(.green)
////                            .font(.title)
//                    )
                }
                
                // New Dates Thingy
                if let runs = festival.festival_dates {
                  ForEach(runs) { run in
                    HStack {
                      Text(run.startDate, style: .date)
                      Text("–")
                      Text(run.endDate,   style: .date)
                    }
                  }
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
        .festivalSectionCardStyle()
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
//                                            .foregroundColor(.gray)
                                            .foregroundColor(Color.secondary)

                                        Spacer()

                                        // High and low temperatures for the forecast day
                                        Text("H:\(dayForecast.highTemp)")
                                        Text("L:\(dayForecast.lowTemp)")
//                                            .foregroundColor(Color.gray)
                                            .foregroundColor(Color.secondary)
//                                            .foregroundStyle(.thinMaterial)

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
//                                .foregroundColor(Color.gray)
                                .foregroundColor(Color.secondary)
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
        .festivalSectionCardStyle()
    }
    
    // MARK: - Address Section
    private var addressSection: some View {
        Section {
            Button(action: {
                UIPasteboard.general.string = fullAddress
                showCopyConfirmation()
            }) {
                HStack {
                    VStack(alignment: .leading) {
                        ForEach(Array(addressLines.enumerated()), id: \.offset) { index, line in
                            Text(line)
                            if index < addressLines.count - 1 {
                                Divider()
                                    .overlay(Color.white.opacity(0.2))
                            }
                        }
                    }
                    .foregroundColor(.primary)

                    if let latitude = festival.latitude, let longitude = festival.longitude {
                        MapSnapshot(latitude: latitude, longitude: longitude)
                            .frame(width: 118)
                            .padding(.vertical, -15)
                            .padding(.trailing, -16)
                    }
                }
            }
        }
        .festivalSectionCardStyle()
    }
    
    // MARK: - Resources Section
    private var resourcesSection: some View {
        Section(header: Text("Resources")) {
            // Merchants
//            NavigationLink(destination: MerchantView(festivalID: String(festival.id))) {
//                Label("Merchants", systemImage: "cart")
//            }
            
            // Merchants - Coming Soon
            NavigationStack {
                NavigationLink(destination: ComingSoonView()) {
                    Label("Merchants", systemImage: "cart")
//                        .badge(Text(festival.daysUntilStart))
                }
            }
            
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
        .festivalSectionCardStyle()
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
        .festivalSectionCardStyle()
    }
    
    // MARK: - Established Banner
    private var establishedBanner: some View {
        HStack {
            Image(systemName:"text.rectangle.page.fill")
                .foregroundStyle(.primary)
                .scaleEffect(y: -1)
                .padding()
                .glassEffect(in: .circle)
                .matchedTransitionSource(id: "card", in: animation)
                .onTapGesture {
                    showCardView.toggle()
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                }
            
            Spacer()
            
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
            }
            
            Spacer()
            
            Image(systemName:"pencil")
                .foregroundStyle(.primary)
                .padding()
                .glassEffect(in: .circle)
                .onTapGesture {
                    // Allow admins to edit, others to send an email
                    if sessionStore.isSignedIn == true {
                        isEditing.toggle()
                    } else {
                        showSignInAlert = true
                    }
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                }
        }
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }
    
    // MARK: - Last Updated
    private var lastUpdated: some View {
        HStack {
            let dateModified = festival.modified.formatted(date: .abbreviated, time: .shortened)
            
            Spacer()
            
//            Image(systemName: "pencil")
//                .fontWeight(.bold)
////                .opacity(0)
//                .hidden()
            
            Text("Last Updated: \(dateModified)")
                .font(.footnote)
                .foregroundStyle(.secondary)
            
//            Button(action: {
//                // Debug: log the current role
//                print("User Role: \(sessionStore.userRole ?? "Guest")")
//                
//                // Allow admins to edit, others to send an email
//                if sessionStore.userRole == "Admin" {
//                    isEditing.toggle()
//                } else {
//                    showMailView.toggle()
//                }
//            }) {
//                Image(systemName: "pencil")
//                    .fontWeight(.bold)
//                    .foregroundStyle(.primary)
//            }
            
            Spacer()
        }
        .listRowBackground(Color.clear)
    }
    
    // MARK: - Favorite Button
    private var favoriteButton: some View {
        Button(action: {
            favoritesManager.toggleFavorite(for: festival.id)
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }) {
            if favoritesManager.isFavorite(festivalID: festival.id) {
                Image(systemName:"heart.fill")
                    .symbolRenderingMode(.multicolor)
                    .symbolColorRenderingMode(.gradient)
            } else {
                Image(systemName:"heart")
            }
        }
    }
    
    // MARK: - Card Button
    private var cardButton: some View {
        Button(action: {
//            withAnimation(.snappy) {
            showCardView.toggle()
//            }
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }) {
            Image(systemName: "text.rectangle.page.fill")
                .scaleEffect(y: -1)
        }
        .matchedTransitionSource(id: "card", in: animation)
        
//        Button("Card", systemImage: "text.rectangle.page.fill") {
//            showCardView.toggle()
//            UIImpactFeedbackGenerator(style: .light).impactOccurred()
//        }
//        .labelStyle(.iconOnly)
//        .scaleEffect(y: -1)
//        .matchedTransitionSource(id: "card", in: animation)
    }

    private func headerActionButton(
        _ title: String,
        systemImage: String,
        isDisabled: Bool = false,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .fontWeight(.semibold)
                .labelStyle(.iconOnly)
                .foregroundColor(.primary)
                .imageScale(.large)
                .frame(width: 40, height: 40)
        }
        .buttonStyle(.bordered)
        .glassEffect(.regular, in: .circle)
        .clipShape(.circle)
        .tint(.secondary.opacity(0.8))
        .disabled(isDisabled)
    }

    private func openExternalURL(_ string: String) {
        guard let url = URL(string: string),
              UIApplication.shared.canOpenURL(url) else {
            return
        }
        UIApplication.shared.open(url)
    }

    private func showCopyConfirmation() {
        guard showAlert == false else { return }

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
    
    // MARK: - Card View
    private var cardView: some View {
        NavigationStack {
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
                .frame(maxHeight: 800)
                .padding()
                .shadow(radius: 10)
                .toolbar {
                    // Close Button
                    ToolbarItem(placement: .topBarTrailing) {
                        Button(role: .close) {
                            showCardView = false
                        }
                    }
                    
                    // Save Button
                    ToolbarItem(placement: .bottomBar) {
                        Button(role: .confirm, action: {
                            UIImpactFeedbackGenerator(style: .light).impactOccurred()
                            
                            // Use the stored snapshot instead of re-generating TradingCardView
                            if let snapshot = cardSnapshot {
                                UIImageWriteToSavedPhotosAlbum(snapshot, nil, nil, nil)
                            }
                        }) {
                            Image(systemName: "square.and.arrow.down")
                        }
                    }
                }
//                .padding()
//                .glassEffect(in: .rect)
                .presentationBackground(.ultraThinMaterial)
//                .presentationBackground(.clear)
//                .background(Color(UIColor.systemBackground))
        }
        .navigationTransition(.zoom(sourceID: "card", in: animation))
    }

    // MARK: - Function to check image availability (OLD - remote HEAD only)
    // private func checkImageAvailability() {
    //     // Check if the map image exists
    //     if let mapURL = imageURL(for: festival, type: .map) {
    //         imageExists(at: mapURL) { exists in
    //             DispatchQueue.main.async {
    //                 self.hasMapImage = exists
    //             }
    //         }
    //     }
    //
    //     // Check if the camp image exists
    //     if let campURL = imageURL(for: festival, type: .camp) {
    //         imageExists(at: campURL) { exists in
    //             DispatchQueue.main.async {
    //                 self.hasCampImage = exists
    //             }
    //         }
    //     }
    // }

    // MARK: - Function to check image availability (NEW v3 - delegate to ImageManager; local truth, optional ensure)
    private func checkImageAvailability() {
        Task {
            // If you want to avoid any fetching here, set ensureIfMissing: false
            let availability = await ImageStore.mapAvailability(for: festival, ensureIfMissing: true)
            await MainActor.run {
                self.hasMapImage = availability.map
                self.hasCampImage = availability.camp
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

private extension View {
    func festivalSectionCardStyle() -> some View {
        listRowBackground(Color.white.opacity(0.15))
            .listRowSeparatorTint(Color.white.opacity(0.2))
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        FestivalDetailView(festival: .sample)
            .environmentObject(SessionStore())
    }
    
}
