import SwiftUI
import SDWebImageSwiftUI
import SDWebImage
import CoreLocation

// MARK: - Festival Detail View
struct FestivalDetailView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @Environment(\.horizontalSizeClass) var horizontalSizeClass
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    @StateObject private var weatherManager = WeatherManager()
    @ObservedObject private var locationManager = LocationManager.shared
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.locale) private var locale
    
    @State private var scrollOffset: CGFloat = 0
    @State private var expandedDuoHeaderHeight: CGFloat = 280
//    @State private var headerHeight: CGFloat = 0
    @State private var selectedTab: Int = 0 // Added for segmented control
    @State private var alertMessage: String? = nil
    @State private var showAlert = false
    @State private var isEditing = false
    @State private var showMailView = false
    @State private var showCardView = false
    @State private var showCheckIn = false
    @State private var cardOffset = CGSize.zero  // For swipe-to-dismiss
    @State private var hasMapImage: Bool = false
    @State private var hasCampImage: Bool = false
    @State private var imageAvailabilityScope:String?
    @State private var weatherRetry=UUID()
    @State private var animateGradient: Bool = false
    @State private var isAnimating = false
    @State private var dynamicColor: Color = .gray // Default color
    @State private var cardSnapshot: UIImage? = nil // Trading card snapshot
    @State private var logoLoaded: Bool = false
    @State private var showPopover = false
    @State private var showSignInAlert = false
    @State private var resolvedPlace: (key: FestivalPlaceLookupKey, coordinate: CLLocationCoordinate2D)?
    
    @Namespace var animation
    
    let festival: Festival

    private var addressLines: [String] {
        var lines: [String] = []
        if let address = festival.address, !address.isEmpty {
            lines.append(address)
        }
        let locality = [festival.city, festival.state, festival.zip]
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

    private var effectiveCoordinate: CLLocationCoordinate2D? {
        if let published = festival.coordinate, CLLocationCoordinate2DIsValid(published) { return published }
        return resolvedPlace?.key == FestivalPlaceResolver.shared.lookupKey(for: festival) ? resolvedPlace?.coordinate : nil
    }

    private var weatherLoadKey: String {
        if let coordinate = effectiveCoordinate {
            return "\(coordinate.latitude),\(coordinate.longitude)"
        }
        return "none"
    }

    private struct MetaItem: Identifiable {
        let id: String
        let title: String
        let value: String
        let valueColor: Color
    }

    private var metaItems: [MetaItem] {
        var items: [MetaItem] = []

        if festival.dateBegin != nil {
            items.append(
                MetaItem(
                    id: "status",
                    title: "STATUS",
                    value: festival.festivalStatusText,
                    valueColor: festival.festivalStatus == .active ? .green : .primary
                )
            )
        }

        if let attendance = festival.attendance {
            items.append(
                MetaItem(
                    id: "attendance",
                    title: "ATTENDANCE",
                    value: "\(attendance.formatted(.number.grouping(.automatic)))+",
                    valueColor: .primary
                )
            )
        }

        if let establishedYear = festival.established {
            items.append(
                MetaItem(
                    id: "established",
                    title: "ESTABLISHED",
                    value: String(establishedYear),
                    valueColor: .primary
                )
            )
        }

        // The catalog uses published coordinates, not a geocoding guess; show
        // an unavailable placeholder until we have a valid authorized fix.
        if let coordinate = festival.coordinate, CLLocationCoordinate2DIsValid(coordinate) {
            let distance = FestivalDistance.miles(from: locationManager.catalogCoordinate, to: coordinate)
            items.append(MetaItem(id: "distance", title: "DISTANCE",
                                  value: FestivalDistance.label(miles: distance, locale: locale) ?? "—",
                                  valueColor: .primary))
        }
        return items
    }
  
    var body: some View {
        if #available(iOS 27.1, *) {
            FestivalDetailToolbarLayout { edge in
                detailBody(railEdge: edge)
            }
        } else {
            detailBody(railEdge: nil)
        }
    }

    private func detailBody(railEdge: HorizontalEdge?) -> some View {
        List {
            // Reserve the expanded height. The pinned header collapses over the scrolling list.
            Spacer()
                .frame(height: railEdge == nil ? 195 : expandedDuoHeaderHeight)
                .listRowBackground(Color.clear)

            if selectedTab == 0 {
                // Information Tab
                metaSection
                detailsSection
                weatherSection
                addressSection
                resourcesSection
                aboutSection
                socialSection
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
//            ToolbarItem(placement: .topBarTrailing) { favoriteButton }
          ToolbarItem(placement: .topBarTrailing) { optionsMenu }
          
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
                .ignoresSafeArea(.container, edges: railEdge.map { $0 == .leading ? .leading : .trailing } ?? [])
        )
        .overlay(alignment: .top) {
            if railEdge != nil {
                let logoSize = duoHeaderLogoSize
                headerSection(railEdge: railEdge)
                    .onGeometryChange(for: CGFloat.self) { geometry in
                        // Exclude the collapse so scrolling never changes the list's spacer.
                        (geometry.size.height + (200 - logoSize)).rounded(.up)
                    } action: { height in
                        if height > 0, abs(height - expandedDuoHeaderHeight) >= 1 {
                            expandedDuoHeaderHeight = height
                        }
                    }
            } else {
                headerSection(railEdge: nil)
            }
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
        .sheet(isPresented: $showCheckIn) {
            FestivalCheckInView(festivals: [festival], selectedFestivalID: festival.id)
        }
        .onAppear {
            locationManager.refreshLocation()
        }
        .task(id:imageAvailabilityKey) {await checkImageAvailability()}
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { locationManager.refreshLocation() }
        }
        .task(id: FestivalPlaceResolver.shared.lookupKey(for: festival)) {
            let key = FestivalPlaceResolver.shared.lookupKey(for: festival)
            let coordinate = await FestivalPlaceResolver.shared.resolveCoordinate(for: festival)
            guard !Task.isCancelled else { return }
            resolvedPlace = coordinate.map { (key, $0) }
        }
        .task(id:"\(weatherLoadKey):\(weatherRetry):\(scenePhase == .active)") {
            guard scenePhase == .active else{return}
            if let coordinate=effectiveCoordinate {
                await weatherManager.getWeather(latitude:coordinate.latitude,longitude:coordinate.longitude)
            } else {weatherManager.clear()}
        }
        .onScrollGeometryChange(for: CGFloat.self) { geometry in
            return geometry.contentOffset.y + geometry.contentInsets.top
        } action: { oldValue, newValue in
            scrollOffset = newValue
//            print("Scroll Offset: \(scrollOffset)") // Debugging print statement
        }
    }
    
    // MARK: - Header Section
    private var duoHeaderLogoSize: CGFloat {
        max(200 - max(scrollOffset, 0), 40)
    }

    private func headerSection(railEdge: HorizontalEdge?) -> some View {
        let hasSideToolbar = railEdge != nil
        let logoSize: CGFloat = hasSideToolbar ? duoHeaderLogoSize : max(200 - scrollOffset, 40)
        return
        VStack {
            LogoImage(festival: festival)
//                .frame(height: 200)
//                .frame(height: max(200 - max(scrollOffset - 40, 0), 40))
//                .navigationTransition(.zoom(sourceID: festival.id, in: navigation))
                .frame(
                    width: logoSize,
                    height: logoSize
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
                .lineLimit(hasSideToolbar ? nil : 1)
                .textSelection(.enabled)
            
            headerButtons
//                .blendMode(.destinationOut)
        }
        .padding(.top, hasSideToolbar ? 12 : -50)
        .padding(.horizontal)
        .padding(.bottom)
        .frame(maxWidth: .infinity)
        .background {
            // Use the same header treatment in every posture. Only the backdrop
            // extends under the side toolbar; the controls keep their native insets.
            GeometryReader { geometry in
                RadialGradient(
                    colors: [dynamicColor, .primary.opacity(0.2)],
                    center: .center,
                    startRadius: 1,
                    endRadius: max(geometry.size.width, geometry.size.height)
                )
            }
            .glassEffect(.regular, in: .rect(cornerRadius: 1))
            .ignoresSafeArea(
                railEdge == nil ? .all : .container,
                edges: railEdge == .leading ? [.top, .leading] :
                    railEdge == .trailing ? [.top, .trailing] : .top
            )
        }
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

            headerActionButton("Directions", systemImage: "arrow.triangle.turn.up.right.circle.fill",
                               isDisabled: FestivalPlaceResolver.shared.appleMapsURL(for: festival, coordinate: effectiveCoordinate) == nil) {
                guard let url = FestivalPlaceResolver.shared.appleMapsURL(for: festival, coordinate: effectiveCoordinate) else {
                    return
                }
                openExternalURL(url.absoluteString)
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

  // MARK: - Meta Section
  @ViewBuilder
  private var metaSection: some View {
    Section {
      VStack {
//        Divider()
//          .overlay(Color.secondary)
        
//        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 0) {
            ForEach(Array(metaItems.enumerated()), id: \.element.id) { index, item in
              VStack(alignment: .center, spacing: 4) {
                Text(item.title)
                  .font(.caption)
                  .bold()
                  .foregroundStyle(.secondary)
                  .lineLimit(1)
                  .minimumScaleFactor(0.65)
                
                Text(item.value)
                  .fontWeight(.bold)
                  .fontDesign(.rounded)
                  .foregroundStyle(item.valueColor)
                  .lineLimit(1)
                  .minimumScaleFactor(0.7)
                  .if(item.id == "distance") { text in
                      text.accessibilityLabel("Straight-line distance")
                          .accessibilityValue(item.value == "—" ? "Unavailable" : item.value)
                          .accessibilityIdentifier("festival-detail.meta.distance")
                  }
              }
              .frame(maxWidth: metaItems.count > 3 ? .infinity : nil)

              if index < metaItems.count - 1 {
                Divider()
                  .overlay(Color.secondary)
                  .frame(height: 34)
                  .padding(.horizontal, metaItems.count > 3 ? 4 : 12)
              }
            }
            
//            // Status
//            if festival.dateBegin != nil {
//              VStack(alignment: .center, spacing: 4) {
//                Text("STATUS")
//                  .font(.caption)
//                  .bold()
//                  .foregroundStyle(.secondary)
//                
//                FestivalStatusLabel(festival: festival)
////                  .font(.title3.bold())
//                  .fontWeight(.bold)
//                  .fontDesign(.rounded)
//                  .foregroundStyle(festival.festivalStatus == .active ? .green : .primary)
////                  .foregroundStyle(festival.festivalStatus == "active" ? .green : .primary)
//              }
//              
//              Divider()
//                .overlay(Color.secondary)
//                .frame(height: 34)
//                .padding(.horizontal, 12)
//              
//            }
//            
//            // Attendance
//            if let attendance = festival.attendance {
//              VStack(alignment: .center, spacing: 4) {
//                Text("ATTENDANCE")
//                  .font(.caption)
//                  .bold()
//                  .foregroundStyle(.secondary)
//                
//                Text("\(attendance)+")
////                  .font(.title3.bold())
//                  .fontWeight(.bold)
//                  .fontDesign(.rounded)
//                  .foregroundStyle(.primary)
//              }
//              
//              
//              Divider()
//                .overlay(Color.secondary)
//                .frame(height: 34)
//                .padding(.horizontal, 12)
//            }
//            
//            // Established
//            if let establishedYear = festival.established {
//              VStack(alignment: .center, spacing: 4) {
//                Text("ESTABLISHED")
//                  .font(.caption)
//                  .bold()
//                  .foregroundStyle(.secondary)
//                
//                Text(String(establishedYear))
////                  .font(.title3.bold())
//                  .fontWeight(.bold)
//                  .fontDesign(.rounded)
//                  .foregroundStyle(.primary)
//              }
//            }
          }
          .frame(maxWidth: .infinity)
          .padding(.horizontal, metaItems.count > 3 ? 8 : 20)
//        }
//        Divider()
//          .overlay(Color.secondary)
      }
      .festivalSectionCardStyle()
      .listRowInsets(EdgeInsets())
//      .listRowBackground(Color.clear)
    }
  }
  
    // MARK: - Details Section
    private var detailsSection: some View {
//        Section(header: Text("Details")) {
        Section {
            if festival.discontinued == false {
                FestivalScheduleView(festival: festival)
                    .id("\(festival.id):\(festival.modified.timeIntervalSince1970)")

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
        Group {
            if effectiveCoordinate != nil,weatherManager.matches(weatherLoadKey),weatherManager.currentDay != nil {
                DisclosureGroup(
                    isExpanded: $weatherManager.isFutureForecastVisible,
                    content: {
                        ForEach(weatherManager.futureDays) { day in
                            Label {
                                HStack {
                                    Text(day.dayLabel)
                                        .frame(width: 60, alignment: .leading)
                                    Text(day.dateLabel)
                                        .foregroundColor(Color.secondary)
                                    Spacer()
                                    Text("H:\(day.tempHigh)")
                                    Text("L:\(day.tempLow)")
                                        .foregroundColor(Color.secondary)
                                }
                            } icon: {
                                Image(systemName: day.symbolName)
                                    .symbolRenderingMode(.multicolor)
                            }
                        }
                        .padding(.leading, -20)
                        .padding(.trailing, 18)
                    },
                    label: {
                        HStack {
                            Label {
                                Text(weatherManager.temp)
                            } icon: {
                                Image(systemName: weatherManager.symbol)
                                    .symbolRenderingMode(.multicolor)
                            }

                            Spacer()

                            Text("H:\(weatherManager.highTemp)")
                            Text("L:\(weatherManager.lowTemp)")
                                .foregroundColor(Color.secondary)
                            if weatherManager.isLoading {ProgressView().controlSize(.small)}
                            else if weatherManager.failed {
                                Button { weatherRetry=UUID() } label: {
                                    Image(systemName:"exclamationmark.circle")
                                }
                                .buttonStyle(.plain).foregroundStyle(.secondary)
                                .accessibilityLabel("Weather may be outdated. Retry.")
                                .accessibilityIdentifier("festival.weather.retry")
                            }
                        }
                    }
                )
                .accessibilityIdentifier("festival.weather.forecast")
            } else if effectiveCoordinate != nil {
                // Reserve the same native weather row before its first response.
                // Do not insert a new card above addresses and links on completion.
                HStack {
                    Label("Weather",systemImage:"cloud.fill").foregroundStyle(.secondary)
                    Spacer()
                    if weatherManager.matches(weatherLoadKey) && weatherManager.failed {
                        Button("Retry") {weatherRetry=UUID()}
                            .accessibilityIdentifier("festival.weather.retry")
                    } else {
                        ProgressView().controlSize(.small)
                            .accessibilityLabel("Loading weather")
                            .accessibilityIdentifier("festival.weather.loading")
                    }
                }
            }
        }
        .monospacedDigit()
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

                    if let coordinate = effectiveCoordinate {
                        MapSnapshot(latitude: coordinate.latitude, longitude: coordinate.longitude)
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
            if explicitMapImage || (imageAvailabilityScope==imageAvailabilityKey && hasMapImage) {
                ImageButton(festival: festival, type: .map, label: "Festival Map", systemImage: "map")
            }
            
            // Campground Map
            if explicitCampImage || (imageAvailabilityScope==imageAvailabilityKey && hasCampImage) {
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
    
  // MARK: - About Section
  private var aboutSection: some View {
    Section(header: Text("About")) {
      if let description = festival.description {
            Text(description)
          }
      }
      .festivalSectionCardStyle()
  }
  
  // MARK: - Social Section
  private var socialSection: some View {
    HStack(alignment: .center) {
      // Facebook
      if let facebookHandle = festival.facebook, !facebookHandle.isEmpty {
          SocialButton(image: Image("facebook"), url: "https://www.facebook.com/\(facebookHandle)")
      }
      
      // Instagram
      if let instagramHandle = festival.instagram, !instagramHandle.isEmpty {
        SocialButton(image: Image("instagram"), url: "https://www.instagram.com/\(instagramHandle)")
      }
      
      // X
      if let xHandle = festival.x, !xHandle.isEmpty {
        SocialButton(image: Image("x"), url: "https://www.x.com/\(xHandle)")
      }
      
      // YouTube
      if let youtubeHandle = festival.youtube, !youtubeHandle.isEmpty {
        SocialButton(image: Image("youtube"), url: "https://www.youtube.com/\(youtubeHandle)")
      }
    }
    .frame(maxWidth: .infinity)
    .listRowBackground(Color.clear)
    .listRowSeparator(.hidden)
  }
  
    // MARK: - Social Section Old
    private var socialSectionOld: some View {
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
        .onTapGesture {
            showPopover = true
        }
        .popover(isPresented: $showPopover, arrowEdge: .bottom) {
          Text("Contributor: ")
            // TODO: Add last modified variable to festival struct
//          Text("Contributor: \(festival.modifiedBy)")
            .presentationCompactAdaptation(.popover)
//            .presentationBackground(.ultraThinMaterial)
            .padding(.horizontal)
        }
    }
    
  // MARK: - Options Menu
  private var optionsMenu: some View {
    Menu {
      Section {
        ShareLink(item: FestivalLink.shareURL(id: festival.id, slug: festival.slug),
                  subject: Text(festival.name), message: Text("Explore \(festival.name) on Renfo")) {
          Label("Share", systemImage: "square.and.arrow.up")
        }

        // Favorite
        Button(action: {
          favoritesManager.toggleFavorite(for: festival.id)
          UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }) {
          if favoritesManager.isFavorite(festivalID: festival.id) {
            Label("Unfavorite", systemImage: "star.slash")
          } else {
            Label("Favorite", systemImage: "star")
          }
        }
        
        
        // Directions above already opens Apple Maps. Offer the actual
        // festival-specific check-in instead of the duplicate no-op action.
        if FestivalNearbyCheckIn.hasCheckInLocation(festival) {
          Button("Check In", systemImage: "checkmark.seal") { showCheckIn = true }
            .accessibilityIdentifier("festival-detail.check-in")
        }
        
        // Festival Card
        Button(action: {
          showCardView.toggle()
          UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }) {
          Label("Festival Card", systemImage: "lanyardcard")
        }
        
        
//        }
//
//          Section {
        
        // Edit Festival
        Button(action: {
          // Allow signed in users to edit, others to sign in
          if sessionStore.isSignedIn == true {
            isEditing.toggle()
          } else {
            showSignInAlert = true
          }
          UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }) {
          Label("Edit Festival", systemImage: "square.and.pencil")
        }
      }
    } label: {
      Image(systemName: "ellipsis")
        .bold()
    }
    .accessibilityLabel("Festival options")
    .accessibilityIdentifier("festival-detail.options")
  }
  
    // MARK: - Favorite Button
//    private var favoriteButton: some View {
//        Button(action: {
//            favoritesManager.toggleFavorite(for: festival.id)
//            UIImpactFeedbackGenerator(style: .light).impactOccurred()
//        }) {
//            if favoritesManager.isFavorite(festivalID: festival.id) {
//                Image(systemName:"heart.fill")
//                    .symbolRenderingMode(.multicolor)
//                    .symbolColorRenderingMode(.gradient)
//            } else {
//                Image(systemName:"heart")
//            }
//        }
//    }
    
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
        guard let url = URL(string: string), UIApplication.shared.canOpenURL(url) else { return }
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

    // MARK: - Public resource availability
    private var explicitMapImage:Bool {
        !(festival.mapKey ?? "").trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
    }
    private var explicitCampImage:Bool {
        !(festival.campKey ?? "").trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
    }
    private var imageAvailabilityKey:String {
        let urls=[ImageStore.remoteImageURL(for:festival,type:.map)?.absoluteString ?? "",ImageStore.remoteImageURL(for:festival,type:.camp)?.absoluteString ?? ""]
        return "\(festival.id):\(urls.joined(separator:"|"))"
    }
    private func checkImageAvailability() async {
        let key=imageAvailabilityKey
        if imageAvailabilityScope != key {
            hasMapImage=false;hasCampImage=false;imageAvailabilityScope=key
        }
        let status=await ImageStore.mapAvailabilityStatus(for:festival)
        guard !Task.isCancelled,imageAvailabilityScope==key else{return}
        // A transient HEAD failure isn't proof that a previously confirmed
        // map disappeared. Only a real missing result removes that row.
        if status.map != .unknown {hasMapImage=status.map == .available}
        if status.camp != .unknown {hasCampImage=status.camp == .available}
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

@available(iOS 27.1, *)
private struct FestivalDetailToolbarLayout<Content: View>: View {
    @Environment(\.toolbarVerticalEdge) private var edge
    @ViewBuilder let content: (HorizontalEdge?) -> Content

    var body: some View { content(edge) }
}
