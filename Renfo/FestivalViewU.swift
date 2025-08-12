// FestivalViewU.swift

import SwiftUI
import SDWebImageSwiftUI

struct FestivalViewU: View {
    // MARK: – Bindings from ContentViewU
    @Binding var searchText: String
    @Binding var selectedFestival: Festival?

    // MARK: – Environment & Managers
    @EnvironmentObject var dataManager: DataManager
    @ObservedObject private var favoritesManager = FavoritesManager.shared

    // MARK: – Local UI State
    @State private var viewMode: ViewMode = ViewMode.loadFromUserDefaults()
    @State private var groupOption: GroupOption = GroupOption.loadFromUserDefaults()
    @State private var sortOption: SortOption = SortOption.loadFromUserDefaults()
    @State private var showActiveIndicator = UserDefaults.standard.bool(forKey: "showActiveIndicator")
    @State private var showMailView = false
    @State private var showSettingsView = false
    @State private var showingDetail = false

    // MARK: – Computed Data
    private var festivals: [Festival] { dataManager.festivals }

    // MARK: - Body
    var body: some View {
        NavigationStack {
            List {
                if viewMode == .list {
                    festivalList
                } else {
                    festivalGrid
                }

                // Footer
                footer
            }
            .listStyle(.insetGrouped)
            .navigationTitle("Festivals")
            .toolbarTitleDisplayMode(.inlineLarge)
//            .toolbar { toolbarMenu }
//            .searchable(text: $searchText)

            .toolbar {
//                // Search Button
//                DefaultToolbarItem(kind: .search, placement: .primaryAction)
//                
//                ToolbarSpacer(.fixed, placement: .primaryAction)
//                
                // Options Button
                ToolbarItem(placement: .primaryAction) {
                    optionsMenu
                }
                
                ToolbarSpacer(.fixed, placement: .primaryAction)
                
                // Settings Button
                ToolbarItem(placement: .primaryAction) {
                    Button(action: {
                        showSettingsView.toggle()
                    }) {
                        Image(systemName: "person.crop.circle.fill")
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(.primary, .clear)
                            .scaleEffect(1.5)
                    }
                }
            }
            .searchable(text: $searchText, placement: .navigationBarDrawer)
//            .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .always))
            .refreshable { await dataManager.loadFestivals() }
            .scrollContentBackground(.hidden)
//            .onChange(of: selectedFestival) { _, newFestival in
//                showingDetail = newFestival != nil
//            }
        }
//        .sheet(isPresented: $showingDetail) {
//            if let festival = selectedFestival {
//                NavigationStack {
//                    FestivalDetailView(festival: festival)
//                }
//            }
//        }
        
        // Settings & Mail sheets
        .sheet(isPresented: $showSettingsView) {
            NavigationStack {
                SettingsView()
                    .presentationBackground(.ultraThinMaterial)
                    .toolbar {
                        ToolbarItem(placement: .automatic) {
                            // Close Button
//                            Button("Done") { showSettingsView = false }
                            Button(role: .close) {
                                showSettingsView = false
                            }
                        }
                    }
            }
        }
        .sheet(isPresented: $showMailView) {
            mailMessage
        }
    }

    // MARK: – List Mode
    private var festivalList: some View {
        ForEach(groupedFestivals.keys.sorted(), id: \.self) { key in
            Section(header: Text(key)) {
                ForEach(groupedFestivals[key]!) { festival in
//                    NavigationLink(destination: FestivalDetailView(festival: festival)) {
//                        listItem(for: festival)
//                        .onTapGesture {
//                            selectedFestival = festival
//                        }
//                    }
                    
                    Button {
                      selectedFestival = festival
                      showingDetail = true
                    } label: {
//                      HStack {
//                        LogoImage(festival: festival)
//                          .frame(width: 40, height: 40)
//                          .clipShape(Circle())
//                          .shadow(radius: 3)
//
//                        Text(festival.name)
//                          .fontDesign(.rounded)
//
//                        Spacer()
//
//                        if showActiveIndicator {
//                          ActiveIndicator(festival: festival)
//                        }
//                      }
                        listItem(for: festival)
                      .contentShape(Rectangle())  // makes the whole row tappable
                    }
                    
                    .buttonStyle(.plain)         // remove default button styling
                    .swipeActions(edge: .trailing) {
                        Button {
                            favoritesManager.toggleFavorite(for: festival.id)
                        } label: {
                            Label(
                                favoritesManager.isFavorite(festivalID: festival.id) ? "Unfavorite" : "Favorite",
                                systemImage: favoritesManager.isFavorite(festivalID: festival.id) ? "star.slash" : "star"
                            )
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
            
            if showActiveIndicator {
                Spacer()
                ActiveIndicator(festival: festival)
            }
        }
    }

    // MARK: - Grid Mode
    private var festivalGrid: some View {
        ForEach(groupedFestivals.keys.sorted(), id: \.self) { key in
            Section(header: Text(key)) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(groupedFestivals[key]!) { fest in
                            Button {
                                selectedFestival = fest
                            } label: {
                                VStack(spacing: 4) {
                                    WebImage(url: imageURL(for: fest, type: .banner))
                                        .resizable()
                                        .scaledToFill()
                                        .frame(width: 120, height: 80)
                                        .clipped()
                                        .cornerRadius(8)

                                    Text(fest.name)
                                        .font(.caption)
                                        .lineLimit(1)
                                }
                                .frame(width: 120)
                            }
                        }
                    }
                    .padding(.vertical, 4)
                }
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
        }
    }

    // MARK: - Footer
    private var footer: some View {
        HStack {
            Text("Don't see a festival?")
            Button("Let's add it!") { showMailView = true }
                .foregroundColor(.blue)
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
    }

    // MARK: - Options Menu
    private var optionsMenu: some View {
        Menu {
//            ControlGroup {
//                Button {
//                    viewMode = .list
//                    viewMode.saveToUserDefaults() // Save the new view mode
//                } label: {
//                    Label("List View", systemImage: "list.bullet")
//                }
//                
//                Button {
//                    viewMode = .grid
//                    viewMode.saveToUserDefaults() // Save the new view mode
//                } label: {
//                    Label("Grid View", systemImage: "square.grid.2x2")
//                }
//            }
            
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
            Image(systemName: "ellipsis")
                .bold()
        }
    }

    // MARK: – Mail Compose
    private var mailMessage: some View {
        MailView(
            recipients: ["support@renfo.app"],
            subject: "Festival Request - Add",
            body: """
            Please fill out as many details as possible…
            """
        )
    }

    // MARK: – ViewMode / Group / Sort enums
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
            return .none  // Default value if not found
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
        }
    }
}

// MARK: – Preview

struct FestivalViewU_Previews: PreviewProvider {
    static var previews: some View {
        FestivalViewU(
            searchText: .constant(""),
            selectedFestival: .constant(nil)
        )
        .environmentObject(DataManager())
        .environmentObject(SessionStore())
        .environmentObject(ThemeManager())
        .environmentObject(AppColorManager())
    }
}
