import SwiftUI
import SDWebImageSwiftUI

// MARK: - Festival View
struct FestivalView: View {
    // Environment and State Variables
    @EnvironmentObject var dataManager: DataManager
    @Environment(\.colorScheme) var colorScheme
    @Environment(\.horizontalSizeClass) var horizontalSizeClass
    @State private var groupOption: GroupOption = GroupOption.loadFromUserDefaults()
    @State private var sortOption: SortOption = SortOption.loadFromUserDefaults()
    @State private var searchText = ""
    @State private var showMailView = false
    @State private var showSettingsView = false
    @State private var viewMode: ViewMode = ViewMode.loadFromUserDefaults()
    @State private var showActiveIndicator = UserDefaults.standard.bool(forKey: "showActiveIndicator")
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    @State private var selectedFestival: Festival? = nil
    @State private var backgroundFestival: Festival? = nil
    @State private var visibleFestivalIDs: Set<Festival.ID> = []
    
    // Observed Objects
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    
    // Computed Properties
    private var festivals: [Festival] { dataManager.festivals }
    
    // MARK: - View Body
    var body: some View {
        Group {
            if horizontalSizeClass == .regular {
                // MARK: iPad Layout
                NavigationSplitView(columnVisibility: $columnVisibility) {
                    List(selection: $selectedFestival) {
                        festivalList
//                        addFestival
                    }
                    .navigationTitle("Festivals")
                    .toolbar {
                        // Settings Button
                        ToolbarItem(placement: .navigationBarLeading) {
                            Button(action: {
                                showSettingsView.toggle()
                            }) {
                                Image(systemName: "person.crop.circle.fill")
                                    .symbolRenderingMode(.palette)
                                    .foregroundStyle(.primary, .ultraThinMaterial)
                                    .scaleEffect(1.5)
                            }
                        }
                        
                        // Options Button
                        ToolbarItem(placement: .navigationBarTrailing) {
                            optionsMenu
                        }
                    }
                    .toolbar(removing: .sidebarToggle)
//                    .scrollContentBackground(.hidden)
//                    .background(
//                        Color.black
//                            .blur(radius: 100)
//                            .overlay(.ultraThinMaterial)
//                            .edgesIgnoringSafeArea(.vertical)
//                    )
//                    .onChange(of: festival) { _, newFestival in
//                        // Fetch the average color of the festival logo
//                        if let url = imageURL(for: festival, type: .logo) {
//                            averageColorFromURL(url) { color in
//                                if let color = color {
//                                    dynamicColor = Color(uiColor: color)
//                                }
//                            }
//                        }
//                    }
                    .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search")
//                    .navigationSplitViewColumnWidth(350)
                    .refreshable {
                        await dataManager.loadFestivals()
                    }
                    .onChange(of: groupOption) { oldValue, newValue in
                        newValue.saveToUserDefaults()
                    }
                    .onChange(of: showActiveIndicator) { _, newValue in
                        UserDefaults.standard.set(newValue, forKey: "showActiveIndicator")
                    }
                    .sheet(isPresented: $showSettingsView) {
                        NavigationStack {
                            SettingsView()
                                .presentationBackground(.ultraThinMaterial)
                                .toolbar {
                                    ToolbarItem(placement: .confirmationAction) {
                                        // Close Button
                                        Button("Done") {
                                            showSettingsView = false
                                        }
                                    }
                                }
                        }
                    }
                    .sheet(isPresented: $showMailView) {
                        mailMessage
                    }
                } detail: {
                    if let festival = selectedFestival {
                        FestivalDetailView(festival: festival)
                    } else {
                        ContentUnavailableView(
                            "No Festival Selected",
                            systemImage: "crown.fill"
                        )
                        .foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .edgesIgnoringSafeArea(.all)
                .navigationSplitViewStyle(.balanced)
                .toolbar(removing: .sidebarToggle)
                .listStyle(.insetGrouped)
            } else {
                // MARK: iPhone Layout
                NavigationStack {
                    List {
                        festivalList
                        addFestival
                    }
                    .navigationTitle("Festivals")
                    .toolbar {
                        // Settings Button
                        ToolbarItem(placement: .navigationBarLeading) {
                            Button(action: {
                                showSettingsView.toggle()
                            }) {
                                Image(systemName: "person.crop.circle.fill")
                                    .symbolRenderingMode(.palette)
                                    .foregroundStyle(.primary, .ultraThinMaterial)
                                    .scaleEffect(1.5)
                            }
                        }
                        
                        // Options Button
                        ToolbarItem(placement: .navigationBarTrailing) {
                            optionsMenu
                        }
                    }
                    .scrollContentBackground(.hidden)
                    .background(
                        AnimatedMeshView()
                        
//                        Group {
//                            let visible = festivals.filter { visibleFestivalIDs.contains($0.id) }
//                            if !visible.isEmpty {
//                                blurredBackground(for: visible)
//                            } else {
//                                Color(UIColor.systemBackground)
//                                    .ignoresSafeArea()
//                            }
//                        }
//                        .animation(.smooth(duration: 0.5), value: visibleFestivalIDs)
                        .overlay(.ultraThinMaterial)
                    )
                    .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search")
                    .refreshable {
                        await dataManager.loadFestivals()
                    }
                    .onChange(of: groupOption) { oldValue, newValue in
                        newValue.saveToUserDefaults()
                    }
                    .onChange(of: showActiveIndicator) { _, newValue in
                        UserDefaults.standard.set(newValue, forKey: "showActiveIndicator")
                    }
                    .sheet(isPresented: $showSettingsView) {
                        NavigationStack {
                            SettingsView()
                                .presentationBackground(.ultraThinMaterial)
                                .toolbar {
                                    ToolbarItem(placement: .confirmationAction) {
                                        // Close Button
                                        Button("Done") {
                                            showSettingsView = false
                                        }
                                    }
                                }
                        }
                    }
                    .sheet(isPresented: $showMailView) {
                        mailMessage
                    }
//                    .overlay {
//                        if dataManager.isLoading {
//                            ZStack {
//                                // Background dimming to cover the entire screen
//        //                        Color(UIColor.systemBackground)
//        //                            .edgesIgnoringSafeArea(.all)
//                                LoadingCrown()
//                            }
//                        }
//                    }
                }
            }
        }
    }
    
    // MARK: - View Components
    // Festival list
    private var festivalList: some View {
        switch viewMode {
        case .list:
            AnyView(listView)
        case .grid:
            AnyView(gridView)
        }
    }
    
    enum ViewMode: String {
        case list, grid
        
        // Save the current view mode to UserDefaults
        func saveToUserDefaults() {
            UserDefaults.standard.set(self.rawValue, forKey: "viewMode")
        }
        
        // Load the view mode from UserDefaults, or return a default value
        static func loadFromUserDefaults() -> ViewMode {
            if let rawValue = UserDefaults.standard.string(forKey: "viewMode"),
               let mode = ViewMode(rawValue: rawValue) {
                return mode
            }
            return .list  // Default to list view if not found
        }
    }
    
    // List View
    private var listView: some View {
        ForEach(groupedFestivals.keys.sorted(), id: \.self) { key in
            Section(header: Text(key)) {
                ForEach(groupedFestivals[key] ?? []) { festival in
                    NavigationLink(destination: FestivalDetailView(festival: festival)) {
                        listItem(for: festival)
                    }
                    .swipeActions(edge: .trailing) {
                        Button {
                            favoritesManager.toggleFavorite(for: festival.id)
                            UIImpactFeedbackGenerator(style: .light).impactOccurred()
                        } label: {
                            if favoritesManager.isFavorite(festivalID: festival.id) {
                                Label("Unfavorite", systemImage: "star.slash")
                            } else {
                                Label("Favorite", systemImage: "star")
                            }
                        }
                        .tint(.yellow)
                    }
                    
                    // MARK: iPhone Only Modifiers
                    .if(horizontalSizeClass == .compact) { view in
                        view
                            .listRowBackground(Color.white.opacity(0.15))
                            .listRowSeparatorTint(Color.white.opacity(0.2))
                            .overlay {
                                if showActiveIndicator {
                                    HStack {
                                        Spacer()
                                        ActiveIndicator(festival: festival)
                                    }
                                }
                            }
                    }
                }
            }
        }
    }
    
    // Festival List Item
    private func listItem(for festival: Festival) -> some View {
        HStack {
            LogoImage(festival: festival)
                .frame(width: 40, height: 40)
                .clipShape(Circle())
                .shadow(radius: 3)
            
            Text(festival.name)
                .fontDesign(.rounded)
                .padding(.trailing, showActiveIndicator ? 0.4 : 0)
            
            // MARK: iPad Only
            if horizontalSizeClass == .regular {
                if showActiveIndicator {
                    Spacer()
                    ActiveIndicator(festival: festival)
                }
            }
        }
        // whenever this row scrolls into view, update the set of visible IDs (iPhone only)
        .onAppear {
            visibleFestivalIDs.insert(festival.id)
        }
        .onDisappear {
            visibleFestivalIDs.remove(festival.id)
        }
//        .redacted(reason: dataManager.isLoading ? .placeholder : [])
    }
    
    // Grid View
    private var gridView: some View {
        ForEach(groupedFestivals.keys.sorted(), id: \.self) { key in
            Section(header: Text(key)) {
                ScrollView {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 150))]) {
                        ForEach(groupedFestivals[key] ?? []) { festival in
                            NavigationLink(destination: FestivalDetailView(festival: festival)) {
                                gridItem(for: festival)
//                                gridItemTest(for: festival)
                            }
                        }
                    }
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }
        }
    }
    
    // Festival Grid Item
    private func gridItem(for festival: Festival) -> some View {
        VStack {
            LogoImage(festival: festival)
                .frame(width: 70, height: 70)
                .clipShape(Circle())
            
            Text(festival.name)
                .frame(height: 40)
                .fontDesign(.rounded)
//                .bold()
                .foregroundColor(.primary)
                .multilineTextAlignment(.center)
                .minimumScaleFactor(0.5)
                .lineLimit(2)
        }
        .padding(5)
        .frame(maxWidth: .infinity)
//        .background(colorScheme == .dark ? Color(UIColor.secondarySystemBackground) : .white)
        .background {
////            Image("trfbg")
////                .resizable()
 
//            RoundedRectangle(cornerRadius: 10)
//                .fill(.ultraThinMaterial)
//                .strokeBorder(.ultraThinMaterial, lineWidth: 2)
////                .mask(
////                    LinearGradient(colors: [Color.black,
////                                           Color.black,
////                                           Color.black.opacity(0),
////                                           Color.black.opacity(0)],
////                                  startPoint: .top,
////                                  endPoint: .bottom)

            RoundedRectangle(cornerRadius: 10)
                .fill(Color.white.opacity(0.15))
                .strokeBorder(Color.white.opacity(0.2), lineWidth: 1)
//                .strokeBorder(Color.white.opacity(0.8), lineWidth: 1)
//                .fill(.white)
//                .opacity(0.15)
//                .shadow(radius: 5)
        }

//        .background(
//            // Blurred name background
//            WebImage(url: imageURL(for: festival, type: .banner)) { image in
//                image.resizable()
//            } placeholder: {
//                Image("trfbg")
//                    .resizable()
//            }
//                .overlay {
//                    // Actual background image
//                    WebImage(url: imageURL(for: festival, type: .banner)) { image in
//                        image.resizable()
//                    } placeholder: {
//                        Image("trfbg")
//                            .resizable()
//                            .blur(radius: 1)
//                    }
//                    .clipped()
//                    .mask(LinearGradient(stops: [.init(color: .white, location: 0),
//                                                 .init(color: .white, location: 0.4),
//                                                 .init(color: .clear, location: 0.65),
//                                                 .init(color: .clear, location: 0.8)],
//                                         startPoint: .top, endPoint: .bottom))
//                    .background(.ultraThinMaterial)
//                }
//        )
        .overlay(alignment: .topTrailing) {
            if showActiveIndicator {
                HStack {
                    Spacer()
                    ActiveIndicator(festival: festival)
                }
                .padding(5)
            }
        }

    }
    
    // Festival Grid Item Test
    private func gridItemTest(for festival: Festival) -> some View {
        ZStack {
            // Background frame and name
            VStack {
                LogoImage(festival: festival)
                    .frame(width: 70, height: 70)
                    .clipShape(Circle())
//                Spacer()
                Text(festival.name)
                    .frame(height: 40)
                    .fontDesign(.rounded)
                //                .bold()
                    .foregroundColor(.clear)
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.1)
                    .lineLimit(1)
            }
            .padding(5)
            .frame(maxWidth: .infinity)
            .background(colorScheme == .dark ? Color(UIColor.secondarySystemBackground) : .white)
            .background(
                WebImage(url: imageURL(for: festival, type: .banner)) { image in
                    image.resizable()
                } placeholder: {
                    Image("trfbg")
                        .resizable()
                }
            )
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            
            VStack {
                // Foreground image and logo
                WebImage(url: imageURL(for: festival, type: .banner)) { image in
                    image.resizable()
                } placeholder: {
                    Image("trfbg")
                        .resizable()
                }
                .scaledToFit()
                .overlay(
                    LogoImage(festival: festival)
                        .frame(width: 70, height: 70)
                        .clipShape(Circle())
                )
                .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
                .padding(.horizontal, 10)
                .padding(.bottom, 10)
    //            .offset(y: -5)
                Text(festival.name)
                    .foregroundColor(.primary)
                    .minimumScaleFactor(0.1)
                    .lineLimit(1)
                    .padding(.horizontal, 5)
            }
        }
    }
    
    // Add Festival Footer
    private var addFestival: some View {
        HStack {
            Text("Don't see a festival?")
            Button(action: {
                self.showMailView.toggle()
            }) {
                Text("Let's add it!")
                    .foregroundColor(.blue)
            }
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
    }
    
    // MARK: - Options Menu
    private var optionsMenu: some View {
        Menu {
            ControlGroup {
                Button {
                    viewMode = .list
                    viewMode.saveToUserDefaults() // Save the new view mode
                } label: {
                    Label("List View", systemImage: "list.bullet")
                }
                
                Button {
                    viewMode = .grid
                    viewMode.saveToUserDefaults() // Save the new view mode
                } label: {
                    Label("Grid View", systemImage: "square.grid.2x2")
                }
            }
            
            Section {
                // Grouping Options
                Picker(selection: $groupOption) {
                    ForEach(GroupOption.allCases) { option in
                        Text(option.displayName)
                            .tag(option)
                    }
                } label: {
                    Label("Group By", systemImage: "rectangle.grid.1x2")
                    Text(groupOption.displayName)
                }
                .pickerStyle(.menu)
                
                // Sorting Options
                Picker(selection: $sortOption) {
                    ForEach(SortOption.allCases) { option in
                        Text(option.displayName)
                            .tag(option)
                    }
                } label: {
                    Label("Sort By", systemImage: "arrow.up.arrow.down")
                    Text(sortOption.displayName)
                }
                .pickerStyle(.menu)
            }
            
            Section {
                // Show/Hide Active Indicator
                Button(action: {
                    showActiveIndicator.toggle()
                }) {
                    if showActiveIndicator {
                        Label("Hide Indicator", systemImage: "eye.slash")
                    } else {
                        Label("Show Indicator", systemImage: "eye")
                    }
                }
            }
        } label: {
            Image(systemName: "ellipsis.circle.fill")
                .symbolRenderingMode(.palette)
                .foregroundStyle(.primary, .ultraThinMaterial)
                .scaleEffect(1.5)
        }
    }
    
    // MARK: - Search, Sort, and Group Components
    // Search Filter
    var filteredFestivals: [Festival] {
        if searchText.isEmpty {
            return festivals
        } else {
            return festivals.filter {
                $0.name.localizedCaseInsensitiveContains(searchText)
            }
        }
    }
    
    // Festival Group Options
    enum GroupOption: String, CaseIterable, Identifiable {
        case none, state, status, favorite
        
        var id: Self { self }
        
        var displayName: String {
            switch self {
            case .none: return "None"
            case .state: return "State"
            case .status: return "Status"
            case .favorite: return "Favorite"
            }
        }
        
        // UserDefaults key for saving the group option
        private static let userDefaultsKey = "groupOption"
            
        // Save the current group option to UserDefaults
        func saveToUserDefaults() {
            UserDefaults.standard.set(self.rawValue, forKey: Self.userDefaultsKey)
        }
            
        // Load the group option from UserDefaults, or return a default value
        static func loadFromUserDefaults() -> GroupOption {
            if let rawValue = UserDefaults.standard.string(forKey: userDefaultsKey),
               let option = GroupOption(rawValue: rawValue) {
                return option
            }
            return .state  // Default value if not found
        }
    }
    
    private var groupedFestivals: [String: [Festival]] {
        switch groupOption {
        case .none:
            return ["": sortedFestivals]
        case .state:
            return Dictionary(grouping: sortedFestivals) { $0.stateName }
        case .status:
            return Dictionary(grouping: sortedFestivals) { $0.festivalStatus.rawValue }
        case .favorite:
            return Dictionary(grouping: sortedFestivals) { favoritesManager.isFavorite(festivalID: $0.id) ? "Favorites" : "Others" }
        }
    }
    
    // Festival Sort Options
    enum SortOption: String, CaseIterable, Identifiable {
        case name, startDate
        
        var id: Self { self }
        
        var displayName: String {
            switch self {
            case .name: return "Name"
            case .startDate: return "Start Date"
            }
        }
        
        // UserDefaults key for saving the sort option
        private static let userDefaultsKey = "sortOption"
        
        // Save the current sort option to UserDefaults
        func saveToUserDefaults() {
            UserDefaults.standard.set(self.rawValue, forKey: Self.userDefaultsKey)
        }
        
        // Load the sort option from UserDefaults, or return a default value
        static func loadFromUserDefaults() -> SortOption {
            if let rawValue = UserDefaults.standard.string(forKey: userDefaultsKey),
               let option = SortOption(rawValue: rawValue) {
                return option
            }
            return .name  // Default value if not found
        }
    }

    private var sortedFestivals: [Festival] {
        switch sortOption {
        case .name:
            return filteredFestivals.sorted { $0.name < $1.name }
        case .startDate:
            return filteredFestivals.sorted { $0.daysUntilStart < $1.daysUntilStart }
//            return filteredFestivals.sorted { $0.dateBeginDate ?? Date.distantPast < $1.dateBeginDate ?? Date.distantPast }
        }
    }
    
    // MARK: - Mail Message
    private var mailMessage: some View {
        MailView(
            recipients: ["support@renfo.app"],
            subject: "Festival Request - Add",
            body: """
            Please fill out as many details as possible, leave other details blank and I'll do my best to look it up.                
            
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
//    private func blurredBackground(for festival: Festival) -> some View {
//        VStack {
//            WebImage(url: imageURL(for: festival, type: .logo))
//                .resizable()
//                .scaledToFit()
//                .blur(radius: 200)
////                .opacity(0.4)
//                .edgesIgnoringSafeArea(.top)
////                .ignoresSafeArea()
//      //          .transition(.opacity)
//            WebImage(url: imageURL(for: festival, type: .logo))
//                .resizable()
//                .scaledToFill()
//                .blur(radius: 200)
////                .opacity(0.2)
//                .ignoresSafeArea()
//      //          .transition(.opacity)
//        }
//
//    }
    
    private func blurredBackground(for festivals: [Festival]) -> some View {
        ZStack {
            ForEach(festivals) { fest in
                WebImage(url: imageURL(for: fest, type: .logo))
                    .resizable()
//                    .scaledToFit()                  // preserve aspect ratio
                    .frame(maxWidth: .infinity)     // fill horizontally
                    .clipped()                      // crop any overflow
                    .blur(radius: 100)               // blur effect
                    .opacity(0.5)                   // semi-transparent
                    .ignoresSafeArea()              // extend behind safe areas
            }
        }
    }
}

// MARK: - View Extension
extension View {
    @ViewBuilder
    func `if`<Content: View>(_ condition: Bool, transform: (Self) -> Content) -> some View {
        if condition {
            transform(self)
        } else {
            self
        }
    }
}

// MARK: - Preview Provider
#Preview {
    FestivalView()
        .environmentObject(DataManager())
        .environmentObject(SessionStore())
        .environmentObject(ThemeManager())
        .environmentObject(AppColorManager())
}
//struct FestivalView_Previews: PreviewProvider {
//    static var previews: some View {
//        Group {
//            // iPhone Preview
//            FestivalView()
////                .previewDevice("iPhone 14")
////                .previewDisplayName("iPhone Preview")
//                .previewDevice(PreviewDevice(rawValue: "iPhone 16"))
//                           .previewDisplayName("iPhone")
//                .environmentObject(DataManager())
//                .environmentObject(SessionStore())
//                .environmentObject(ThemeManager())
//                .environmentObject(AppColorManager())
//            
//            // iPad Preview
//            FestivalView()
////                .previewDevice("iPad Pro (11-inch) (3rd generation)")
////                .previewDisplayName("iPad Preview")
//                .previewDevice(PreviewDevice(rawValue: "iPad Air 5"))
//                            .previewDisplayName("iPad")
//                .environmentObject(DataManager())
//                .environmentObject(SessionStore())
//                .environmentObject(ThemeManager())
//                .environmentObject(AppColorManager())
//        }
//    }
//}
