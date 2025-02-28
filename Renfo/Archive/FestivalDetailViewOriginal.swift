import SwiftUI
import SDWebImageSwiftUI

// MARK: - Festival Detail View
struct FestivalDetailViewBackup: View {
    @EnvironmentObject var sessionStore: SessionStore
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    @StateObject private var weatherManager = WeatherManager()
    
    @State private var scrollOffset: CGFloat = 0
    @State private var alertMessage: String? = nil
    @State private var showAlert = false
    @State private var isEditing = false
    @State private var showMailView = false
    @State private var hasMapImage: Bool = false
    @State private var hasCampImage: Bool = false
    @State private var animateGradient: Bool = false
    
    let festival: Festival
    
    var body: some View {
        VStack {
            List {
                detailsSection
                addressSection
                resourcesSection
                socialSection
                mapSection
                establishedBanner
                lastUpdated
            }
            .onScrollGeometryChange(for: CGFloat.self) { geometry in
                return geometry.contentOffset.y
            } action: { oldValue, newValue in
                scrollOffset = newValue
                print("Scroll Offset: \(scrollOffset)") // Debugging print statement
            }
        }
        .scrollIndicators(.hidden)
        .toolbarBackground(.hidden, for: .navigationBar)
        .navigationBarItems(trailing: HStack {
//            editButton
            favoriteButton
        })
        .safeAreaInset(edge: .top) {
            headerSection
//                .background(Color.white)
        }
        .edgesIgnoringSafeArea(.top)
        .overlay {
            if showAlert {
                AlertOverlay(message: "Copied to Clipboard")
            }
        }
        .fullScreenCover(isPresented: $isEditing) {
            FestivalEditView(festival: festival)
        }
        .sheet(isPresented: $showMailView) {
            mailMessage
        }
        .onAppear {
            checkImageAvailability()
        }
    }


    
    // MARK: - Header Section
    private var headerSection: some View {
        VStack {
            Group {
                LogoImage(festival: festival)
                .clipShape(Circle())
                .frame(
                    width: 200 + (40 - 200) * ((min(max(scrollOffset, -419), -220) + 419) / 199),
                    height: 200 + (40 - 200) * ((min(max(scrollOffset, -419), -220) + 419) / 199)
                )
            }
            .frame(height: 200, alignment: .bottom)
            
            Group {
                Text(festival.name)
                    .foregroundColor(.white)
                    .fontDesign(.rounded)
                    .fontWeight(.bold)
                    .font(.system(size: 20 + (15 - 20) * ((min(max(scrollOffset, -419), -220) + 419) / 199)))
                    .minimumScaleFactor(0.5) // Allows text to scale down
                    .lineLimit(1) // Ensures text stays on one line
            }
            .frame(height: 30)
            
            headerButtons
        }
        .padding(.horizontal)
        .padding(.bottom)
        .padding(.top, 95)
        .background(MeshgradientAnimation())

//        .background {
//            LinearGradient(colors: [.orange, .cyan], startPoint: .topLeading, endPoint: .bottomTrailing)
//                .hueRotation(.degrees(animateGradient ? 45 : 0))
//                .onAppear {
//                    withAnimation(.easeInOut(duration: 3).repeatForever(autoreverses: true)) {
//                        animateGradient.toggle()
//                    }
//                }
//        }
//        .background(mapBackground
//            .overlay(.ultraThinMaterial)
//        )
//        .background(Image(uiImage: viewModel.logoImage ?? UIImage())
//            .resizable()
//            .scaledToFit()
//            .blur(radius: 50)
//            .overlay(.ultraThinMaterial)
//        )
//        .background(RadialGradient(gradient: Gradient(colors: [.orange, .red]), center: .center, startRadius: 100, endRadius: 300)
//        )
//        .background(LinearGradient(colors: [.green.opacity(0.3), .blue.opacity(0.5)], startPoint: .top, endPoint: .bottom)
//            .overlay(.ultraThinMaterial)
//        )
//        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(
            Rectangle()
                .stroke(.ultraThinMaterial, lineWidth: 1)
        )
        .offset(y: min(0, max(-420 - scrollOffset, -200)))
    }
    
    // MARK: - Header Buttons
    private var headerButtons: some View {
        HStack {
            // Call
            Button(action: {
                if let phoneNumber = festival.phone {
                    let telScheme = "tel://"
                    let formattedNumber = phoneNumber.replacingOccurrences(of: "-", with: "")
                    if let url = URL(string: "\(telScheme)\(formattedNumber)") {
                        UIApplication.shared.open(url)
                    }
                }
            }) {
                VStack {
                    Image(systemName: "phone.fill")
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        .padding(.vertical, 2)
                    Text("Call")
                        .font(.caption2)
                        .fontWeight(.semibold)
                        .fontDesign(.rounded)
                }
                .frame(height: 40)
                .frame(maxWidth: .infinity)
                .foregroundColor(.white)
            }
            .buttonStyle(.bordered)
            .disabled(festival.phone?.isEmpty ?? true)

            // Mail
            Button(action: {
                let email = festival.email
                let mailto = "mailto:\(String(describing: email))"
                if let url = URL(string: mailto) {
                    UIApplication.shared.open(url)
                }
            }) {
                VStack {
                    Image(systemName: "envelope.fill")
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        .padding(.vertical, 3)
                    Text("Mail")
                        .font(.caption2)
                        .fontWeight(.semibold)
                        .fontDesign(.rounded)
                }
                .frame(height: 40)
                .frame(maxWidth: .infinity)
                .foregroundColor(.white)
            }
            .buttonStyle(.bordered)
            .disabled(festival.email?.isEmpty ?? true)

            // Directions
            Button(action: {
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
            }) {
                VStack {
                    Image(systemName: "arrow.triangle.turn.up.right.circle.fill")
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        .padding(.vertical, 1)
                    Text("Directions")
                        .font(.caption2)
                        .fontWeight(.semibold)
                        .fontDesign(.rounded)
                }
                .frame(height: 40)
                .frame(maxWidth: .infinity)
                .foregroundColor(.white)
            }
            .buttonStyle(.bordered)

            // Website
            Button(action: {
                let website = festival.website
                if let url = URL(string: website!) {
                    UIApplication.shared.open(url)
                }
            }) {
                VStack {
                    Image(systemName: "safari.fill")
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        .padding(.vertical, 1)
                    Text("Website")
                        .font(.caption2)
                        .fontWeight(.semibold)
                        .fontDesign(.rounded)
                }
                .frame(height: 40)
                .frame(maxWidth: .infinity)
                .foregroundColor(.white)
            }
            .buttonStyle(.bordered)
            .disabled(festival.website?.isEmpty ?? true)
        }
    }
    
    // MARK: - Details Section
    private var detailsSection: some View {
        Section(header: Text("Details")) {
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
                weatherSectionNew
                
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
    }
    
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
                Label {
                    VStack(alignment: .leading) {
                        // Address
                        Text(festival.address!)
                        Divider()
                        // City, State, ZIP
                        Text("\(festival.city!), \(festival.state) \(String(festival.zip!))")
                        Divider()
                        // Country
                        Text("United States")
                    }
                    .foregroundColor(.primary)
                } icon: {
                    Image(systemName: "location")
                        .foregroundColor(nil)
                }
            }
            .listRowInsets(EdgeInsets(top: 13, leading: 20, bottom: 13, trailing: 0))
        }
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
    }
    
    // MARK: - Weather Section
    private var weatherSection: some View {
        VStack(alignment: .leading) {
            // Check if latitude and longitude exist
            if festival.latitude != nil && festival.longitude != nil {
                // Display current day's weather
                HStack {
                    // Current temperature with icon on the left
                    Label {
//                        HStack {
//                            Text("Now: ") // Prefix text
                            Text(weatherManager.temp)
//                        }
                    } icon: {
                        Image(systemName: weatherManager.symbol)
                            .symbolRenderingMode(.multicolor) // Enable multicolor rendering
                    }
                    
                    Spacer()
                    
                    // High and low temperatures for today
                    Text("H:\(weatherManager.highTemp)")
                    Text("L:\(weatherManager.lowTemp)")
                        .foregroundColor(Color.gray)
                    
                    // Button to expand or collapse the future forecast
                    Button(action: {
                        weatherManager.isFutureForecastVisible.toggle()
                    }) {
                        Image(systemName: weatherManager.isFutureForecastVisible ? "chevron.up" : "chevron.down")
                            .foregroundColor(.primary)
                    }
                }
                
                // Future forecast days, shown only when isFutureForecastVisible is true
                if weatherManager.isFutureForecastVisible {
                    ForEach(weatherManager.availableForecastDates.dropFirst(), id: \.self) { date in
                        if let dayForecast = weatherManager.forecast(for: date) {
                            Divider()
                            HStack {
                                // Day of the week with icon
                                Label {
                                    Text(weatherManager.formattedDayLabel(for: date))
                                        .frame(width: 60, alignment: .leading)
                                } icon: {
                                    Image(systemName: dayForecast.symbol)
                                        .symbolRenderingMode(.multicolor) // Multicolor for forecast icons
                                }
                                
                                // Display the formatted date next to the day of the week
                                Text("\(date.formatted(.dateTime.month(.twoDigits).day(.twoDigits)))")
                                    .foregroundColor(.gray)
                                
                                Spacer()
                                
                                // High and low temperatures for the forecast day
                                Text("H:\(dayForecast.highTemp)")
                                Text("L:\(dayForecast.lowTemp)")
                                    .foregroundColor(Color.gray)
                                
                                // Hidden image to adjust spacing to match first line
                                Image(systemName: "chevron.up")
                                    .opacity(0)
                            }
                            .frame(height: 25)
                        }
                    }
                }
            }
        }
        .monospacedDigit()
        .task {
            // Fetch the weather when the view appears
            if let latitude = festival.latitude, let longitude = festival.longitude {
                await weatherManager.getWeather(latitude: latitude, longitude: longitude)
            }
        }
    }
    
    // MARK: - Weather Section
    private var weatherSectionNew: some View {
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
                                            .foregroundColor(Color.gray)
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
    }
    
    // MARK: - Map Section
    private var mapSection: some View {
        Section {
            if let latitude = festival.latitude, let longitude = festival.longitude {
                MapSnapshot(latitude: latitude, longitude: longitude)
                    .frame(height: 150)
                    .listRowInsets(EdgeInsets())
                    .overlay(
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .stroke(.ultraThinMaterial, lineWidth: 1)
                    )
            }
        }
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
    
    // MARK: - Navigation Bar Buttons
    // Favorite Button
    private var favoriteButton: some View {
        ColoredButton(systemImage: favoritesManager.isFavorite(festivalID: festival.id) ? "star.fill" : "star", tint: favoritesManager.isFavorite(festivalID: festival.id) ? .yellow : .secondary) {
            favoritesManager.toggleFavorite(for: festival.id)
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }
    
    // MARK: - Map Background - TESTING
    private var mapBackground: some View {
        Section {
            if let latitude = festival.latitude, let longitude = festival.longitude {
                MapSnapshot(latitude: latitude, longitude: longitude)
            }
        }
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
    NavigationStack {
        FestivalDetailViewBackup(festival: .sample)
            .environmentObject(SessionStore())
    }
}
