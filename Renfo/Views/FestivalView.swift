import SwiftUI
import MessageUI

// MARK: - Festival View
struct FestivalView: View {
    // Environment and State Variables
    @EnvironmentObject var dataManager: DataManager
    @State private var groupOption: GroupOption = GroupOption.loadFromUserDefaults()
    @State private var sortOption: SortOption = .name
    @State private var searchText = ""
    @State private var showMailView = false
    @State private var mailResult: Result<MFMailComposeResult, Error>? = nil

    // Observed Objects
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    
    // Computed Properties
    private var festivals: [Festival] { dataManager.festivals }
    
    // MARK: - View Body
    var body: some View {
        List {
            festivalList
            addFestival
        }
        .navigationTitle("Festivals")
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                groupMenu
            }
        }
        .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search")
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
        .onChange(of: groupOption) { oldValue, newValue in
            newValue.saveToUserDefaults()
        }
        .sheet(isPresented: $showMailView) {
            MailView(result: self.$mailResult,
                     recipients: ["support@renfo.com"],
                     subject: "New Festival Request",
                     body: "Festival Details:")
        }
    }
    
    // MARK: - View Components
    // Festival list
    private var festivalList: some View {
        ForEach(groupedFestivals.keys.sorted(), id: \.self) { key in
            Section(header: Text(key)) {
                ForEach(groupedFestivals[key] ?? []) { festival in
                    NavigationLink(destination: FestivalDetailView(festival: festival)) {
                        festivalRow(for: festival)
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
    
    // Festival Row
    private func festivalRow(for festival: Festival) -> some View {
        HStack {
//            ImageLoader(festival: festival, type: .logo)
            LogoImage(festival: festival)
                .frame(width: 40, height: 40)
                .clipShape(Circle())
            
            Text(festival.name)
                .fontDesign(.rounded)
        }
    }
    
    // Add Festival Footer
    private var addFestival: some View {
        HStack {
            Text("Don't see a festival?")
            Button(action: {
                self.showMailView.toggle()
//                if MailView.canSendMail {
//                    showMailSheet = true
//                }
            }) {
                Text("Let's add it!")
                    .foregroundColor(.blue)
            }
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
    }
    
    // MARK: - Search, Sort, and Group Components
    // Festival Group Menu
    private var groupMenu: some View {
        Menu {
            Picker("Group By", selection: $groupOption) {
                Label("Name", systemImage: "textformat").tag(GroupOption.name)
                Label("State", systemImage: "map").tag(GroupOption.state)
                Label("Active", systemImage: "calendar").tag(GroupOption.status)
                Label("Favorite", systemImage: "star").tag(GroupOption.favorite)
            }
        } label: {
            Image(systemName: "ellipsis.circle")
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
    
    // Festival Sort Options
    enum SortOption {
        case name, startDate
    }

    private var sortedFestivals: [Festival] {
        switch sortOption {
        case .name:
            return filteredFestivals.sorted { $0.name < $1.name }
        case .startDate:
            return filteredFestivals.sorted { $0.dateBeginDate ?? Date.distantPast < $1.dateBeginDate ?? Date.distantPast }
        }
    }
    
    // Festival Group Options
    enum GroupOption: String {
        case name, state, status, favorite
        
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
        case .name:
            return Dictionary(grouping: sortedFestivals) { String($0.name.prefix(1)) }
        case .state:
            return Dictionary(grouping: sortedFestivals) { $0.stateName }
        case .status:
            return Dictionary(grouping: sortedFestivals) { $0.festivalStatus }
        case .favorite:
            return Dictionary(grouping: sortedFestivals) { favoritesManager.isFavorite(festivalID: $0.id) ? "Favorites" : "Others" }
        }
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        FestivalView()
            .environmentObject(DataManager())
    }
}
