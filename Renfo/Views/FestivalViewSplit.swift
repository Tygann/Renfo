import SwiftUI
import SDWebImageSwiftUI

// MARK: - Festival View
struct FestivalViewSplit: View {
    // Environment and State Variables
    @EnvironmentObject var dataManager: DataManager
    @Environment(\.colorScheme) var colorScheme
    @State private var groupOption: GroupOption = GroupOption.loadFromUserDefaults()
    @State private var sortOption: SortOption = SortOption.loadFromUserDefaults()
    @State private var selectedFestival: Festival? = nil
    @State private var searchText = ""
    @State private var showMailView = false
    @State private var showSettingsView = false
    @State private var viewMode: ViewMode = ViewMode.loadFromUserDefaults()
    @State private var showActiveIndicator = UserDefaults.standard.bool(forKey: "showActiveIndicator")
//    @State private var columnVisibility = NavigationSplitViewVisibility.doubleColumn
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    
    // Observed Objects
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    
    // Computed Properties
    private var festivals: [Festival] { dataManager.festivals }
    
    // MARK: - View Body
    var body: some View {
//        NavigationSplitView {
        NavigationSplitView(columnVisibility: $columnVisibility) {
            List(selection: $selectedFestival) {
                festivalList
//                addFestival
            }
            .navigationTitle("Festivals")
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    // Settings Button
                    Button(action: {
                        showSettingsView.toggle()
                    }) {
                        Image(systemName: "person.crop.circle.fill")
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(.primary, .ultraThinMaterial)
                            .scaleEffect(1.5)
                    }
                }
                
                ToolbarItem(placement: .navigationBarTrailing) {
                    // Options Button
                    optionsMenu
                }
            }
            .toolbar(removing: .sidebarToggle)
            .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search")
            .navigationSplitViewColumnWidth(400)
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
            .overlay {
                if dataManager.isLoading {
                    ZStack {
                        // Background dimming to cover the entire screen
                        Color(UIColor.systemBackground)
                            .edgesIgnoringSafeArea(.all)
                        LoadingCrown()
                    }
                }
            }


        } detail: {
            // Detail: Show selected festival details or a placeholder.
            if let festival = selectedFestival {
                FestivalDetailView(festival: festival)
            } else {
//                Text("Select a festival")
//                    .foregroundStyle(.secondary)
                ContentUnavailableView(
                    "No selection",
                    systemImage: "list.fill",
                    description: Text("Select a festival")
                )
                
            }
        }
        .navigationSplitViewStyle(.balanced)
        .toolbar(removing: .sidebarToggle)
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
                    listItem(for: festival)
                        .tag(festival)
                        .onTapGesture {
                            selectedFestival = festival
                        }
                        .overlay {
                            if showActiveIndicator {
                                HStack {
                                    Spacer()
                                    ActiveIndicator(festival: festival)
                                }
                            }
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
        }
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
                .foregroundColor(.primary)
                .multilineTextAlignment(.center)
                .minimumScaleFactor(0.5)
                .lineLimit(2)
        }
        .padding(5)
        .frame(maxWidth: .infinity)
        .background {
            RoundedRectangle(cornerRadius: 10)
                .fill(Color.white.opacity(0.15))
                .strokeBorder(Color.white.opacity(0.2), lineWidth: 1)
        }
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
                    showActiveIndicator.toggle() // Toggle the visibility state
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
//        case .name:
//            return Dictionary(grouping: sortedFestivals) { String($0.name.prefix(1)) }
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
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        FestivalViewSplit()
            .environmentObject(DataManager())
            .environmentObject(SessionStore())
            .environmentObject(ThemeManager())
            .environmentObject(AppColorManager())
    }
}
