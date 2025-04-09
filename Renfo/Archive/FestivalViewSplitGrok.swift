import SwiftUI
import SDWebImageSwiftUI

struct FestivalViewSplitGrok: View {
    // MARK: - Environment and State Variables
    @EnvironmentObject var dataManager: DataManager
    @Environment(\.colorScheme) var colorScheme
    @State private var groupOption: GroupOption = GroupOption.loadFromUserDefaults()
    @State private var sortOption: SortOption = SortOption.loadFromUserDefaults()
    @State private var searchText = ""
    @State private var showMailView = false
    @State private var showSettingsView = false
    @State private var viewMode: ViewMode = ViewMode.loadFromUserDefaults()
    @State private var showActiveIndicator = UserDefaults.standard.bool(forKey: "showActiveIndicator")
    @State private var selectedFestival: Festival? = nil // Selection state for NavigationSplitView
    @State private var columnVisibility = NavigationSplitViewVisibility.doubleColumn
    
    // MARK: - Observed Objects
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    
    // MARK: - Computed Properties
    private var festivals: [Festival] { dataManager.festivals }
    
    // MARK: - View Body
    var body: some View {
//        NavigationSplitView {
        NavigationSplitView(columnVisibility: $columnVisibility) {
            // Sidebar: Festival list with controls
            List {
                festivalList
                addFestival
            }
            
//            .scrollContentBackground(.hidden)
            .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search")
            .refreshable {
                await dataManager.loadFestivals()
            }
            .navigationTitle(Text("Festivals"))
            .toolbar {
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
                ToolbarItem(placement: .navigationBarTrailing) {
                    optionsMenu
                }
            }
            .navigationSplitViewColumnWidth(400)
//            .background(AnimatedMeshView())
            
        } detail: {
            // Detail Pane: Selected festival or placeholder
            if let selectedFestival = selectedFestival {
                FestivalDetailView(festival: selectedFestival)
            } else {
                Text("Select a festival")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color.clear)
            }
        }
        .navigationSplitViewStyle(.balanced)
        .onChange(of: groupOption) { _, newValue in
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
    }
    
    // MARK: - View Components
    
    /// Festival list, switching between list and grid views
    private var festivalList: some View {
        switch viewMode {
        case .list:
            AnyView(listView)
        case .grid:
            AnyView(gridView)
        }
    }
    
    /// List view with sections and NavigationLinks
    private var listView: some View {
        ForEach(groupedFestivals.keys.sorted(), id: \.self) { key in
            Section(header: Text(key)) {
                ForEach(groupedFestivals[key] ?? []) { festival in
                    NavigationLink(value: festival) {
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
//                .listRowBackground(Color.white.opacity(0.15))
//                .listRowSeparatorTint(Color.white.opacity(0.2))
            }
        }
    }
    
    /// Grid view with sections and NavigationLinks
    private var gridView: some View {
        ForEach(groupedFestivals.keys.sorted(), id: \.self) { key in
            Section(header: Text(key)) {
                ScrollView {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 150))]) {
                        ForEach(groupedFestivals[key] ?? []) { festival in
                            NavigationLink(value: festival) {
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
    
    /// List item layout for a festival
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
    
    /// Grid item layout for a festival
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
        .background(
            RoundedRectangle(cornerRadius: 10)
                .fill(Color.white.opacity(0.15))
                .strokeBorder(Color.white.opacity(0.2), lineWidth: 1)
        )
        .overlay(alignment: .topTrailing) {
            if showActiveIndicator {
                ActiveIndicator(festival: festival)
                    .padding(5)
            }
        }
    }
    
    /// Footer to add a new festival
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
    
    /// Options menu for view settings
    private var optionsMenu: some View {
        Menu {
            ControlGroup {
                Button {
                    viewMode = .list
                    viewMode.saveToUserDefaults()
                } label: {
                    Label("List View", systemImage: "list.bullet")
                }
                
                Button {
                    viewMode = .grid
                    viewMode.saveToUserDefaults()
                } label: {
                    Label("Grid View", systemImage: "square.grid.2x2")
                }
            }
            
            Section {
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
    
    /// Filtered festivals based on search text
    var filteredFestivals: [Festival] {
        if searchText.isEmpty {
            return festivals
        } else {
            return festivals.filter {
                $0.name.localizedCaseInsensitiveContains(searchText)
            }
        }
    }
    
    /// Grouping options for festivals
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
        
        private static let userDefaultsKey = "groupOption"
        
        func saveToUserDefaults() {
            UserDefaults.standard.set(self.rawValue, forKey: Self.userDefaultsKey)
        }
        
        static func loadFromUserDefaults() -> GroupOption {
            if let rawValue = UserDefaults.standard.string(forKey: Self.userDefaultsKey),
               let option = GroupOption(rawValue: rawValue) {
                return option
            }
            return .state
        }
    }
    
    /// Grouped festivals dictionary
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
    
    /// Sorting options for festivals
    enum SortOption: String, CaseIterable, Identifiable {
        case name, startDate
        
        var id: Self { self }
        
        var displayName: String {
            switch self {
            case .name: return "Name"
            case .startDate: return "Start Date"
            }
        }
        
        private static let userDefaultsKey = "sortOption"
        
        func saveToUserDefaults() {
            UserDefaults.standard.set(self.rawValue, forKey: Self.userDefaultsKey)
        }
        
        static func loadFromUserDefaults() -> SortOption {
            if let rawValue = UserDefaults.standard.string(forKey: userDefaultsKey),
               let option = SortOption(rawValue: rawValue) {
                return option
            }
            return .name
        }
    }
    
    /// Sorted festivals based on sort option
    private var sortedFestivals: [Festival] {
        switch sortOption {
        case .name:
            return filteredFestivals.sorted { $0.name < $1.name }
        case .startDate:
            return filteredFestivals.sorted { $0.daysUntilStart < $1.daysUntilStart }
        }
    }
    
    // MARK: - Mail Message
    
    /// Mail view for adding a festival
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

// MARK: - ViewMode Enum

enum ViewMode: String {
    case list, grid
    
    func saveToUserDefaults() {
        UserDefaults.standard.set(self.rawValue, forKey: "viewMode")
    }
    
    static func loadFromUserDefaults() -> ViewMode {
        if let rawValue = UserDefaults.standard.string(forKey: "viewMode"),
           let mode = ViewMode(rawValue: rawValue) {
            return mode
        }
        return .list
    }
}

// MARK: - Preview Provider

#Preview {
    FestivalViewSplitGrok()
        .environmentObject(DataManager())
        .environmentObject(SessionStore())
        .environmentObject(ThemeManager())
        .environmentObject(AppColorManager())
}
