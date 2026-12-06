// FestivalViewU.swift

import SwiftUI
import SDWebImageSwiftUI

/// The half-height map sheet can use the space below the Duo toolbar.
private struct FestivalSheetRowWidth: ViewModifier {
    let enabled: Bool

    @ViewBuilder func body(content: Content) -> some View {
        if #available(iOS 27.1, *) {
            content.modifier(VerticalSheetRowWidth(enabled: enabled))
        } else {
            content
        }
    }
}

@available(iOS 27.1, *)
private struct VerticalSheetRowWidth: ViewModifier {
    @Environment(\.toolbarVerticalEdge) private var railEdge
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @State private var sideIsClear = false

    let enabled: Bool

    func body(content: Content) -> some View {
        let edge: Edge.Set = switch railEdge {
        case .leading: .leading
        case .trailing: .trailing
        case nil: []
        }
        let mayWiden = enabled && !edge.isEmpty && verticalSizeClass == .regular

        content
            .ignoresSafeArea(.container, edges: mayWiden && sideIsClear ? edge : [])
            .background {
                if !edge.isEmpty {
                    Color.clear
                        .onGeometryChange(for: Bool.self) { proxy in
                            let bounds = CGRect(origin: .zero, size: proxy.size)
                            return !bounds.isEmpty && !proxy.reservedRegions(kind: .occlusion)
                                .contains { $0.frame.intersects(bounds) }
                        } action: { sideIsClear = $0 }
                        .ignoresSafeArea(.container, edges: edge)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
            }
    }
}

struct FestivalView: View {
    // Bindings from ContentView
    @Binding var searchText: String
    @Binding var detailFestival: Festival?
    @Binding var festivalLink: FestivalLink?
    private let allowsWideSheetRows: Bool

    init(
        searchText: Binding<String>,
        detailFestival: Binding<Festival?>,
        festivalLink: Binding<FestivalLink?> = .constant(nil),
        allowsWideSheetRows: Bool = false
    ) {
        _searchText = searchText; _detailFestival = detailFestival; _festivalLink = festivalLink
        self.allowsWideSheetRows = allowsWideSheetRows
    }

    // Environment & Managers
    @EnvironmentObject var dataManager: DataManager
    @EnvironmentObject private var sessionStore: SessionStore
    @ObservedObject private var favoritesManager = FavoritesManager.shared

    // Local UI State
    @State private var viewMode: ViewMode = ViewMode.loadFromUserDefaults()
    @AppStorage("groupOption") private var groupOptionRaw: String = GroupOption.none.rawValue
    private var groupOption: GroupOption {
        get { GroupOption(rawValue: groupOptionRaw) ?? .none }
        set { groupOptionRaw = newValue.rawValue }
    }
    @AppStorage("sortOption") private var sortOptionRaw: String = SortOption.name.rawValue
    private var sortOption: SortOption {
        get { SortOption(rawValue: sortOptionRaw) ?? .name }
        set { sortOptionRaw = newValue.rawValue }
    }
//    @State private var showActiveIndicator = UserDefaults.standard.bool(forKey: "showActiveIndicator")
    @AppStorage("showActiveIndicator") private var showActiveIndicator = false
    @State private var showCreateView = false
    @State private var showAccountView = false
    @State private var showSettingsView = false

    @Namespace var animation
    
    // Computed Data
    private var festivals: [Festival] { dataManager.festivals }
    private var favoriteFestivalIDs: Set<Int> { favoritesManager.favorites }
    private var displayedSections: [FestivalSection] {
        let sortedFestivals = sortedFestivals(for: filteredFestivals)

        switch groupOption {
        case .none:
            return [FestivalSection(title: "", festivals: sortedFestivals)]
        case .state:
            return Dictionary(grouping: sortedFestivals, by: \.stateName)
                .map { FestivalSection(title: $0.key, festivals: $0.value) }
                .sorted { $0.title < $1.title }
        case .status:
            return Dictionary(grouping: sortedFestivals) { $0.festivalStatus.rawValue }
                .map { FestivalSection(title: $0.key, festivals: $0.value) }
                .sorted {
                    (FestivalSection.statusOrder[$0.title] ?? 99, $0.title) <
                    (FestivalSection.statusOrder[$1.title] ?? 99, $1.title)
                }
        case .favorite:
            return Dictionary(grouping: sortedFestivals) {
                favoriteFestivalIDs.contains($0.id) ? "Favorites" : "Others"
            }
            .map { FestivalSection(title: $0.key, festivals: $0.value) }
            .sorted { $0.title < $1.title }
        }
    }

    // MARK: - Body
    @ViewBuilder private var accountToolbarImage: some View {
        if let url = sessionStore.avatarURL {
            AsyncImage(url: url) { phase in
                if let image = phase.image {
                    image.resizable().scaledToFill()
                } else {
                    Image(systemName: "person.crop.circle.fill").resizable().scaledToFit()
                }
            }
            .frame(width: 44, height: 44)
            .clipShape(Circle())
        } else {
            Image(systemName: "person.crop.circle.fill")
                .symbolRenderingMode(.palette)
                .foregroundStyle(.primary, .clear)
                .font(.system(size: 26))
                .frame(width: 44, height: 44)
        }
    }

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
            .modifier(FestivalSheetRowWidth(enabled: allowsWideSheetRows && viewMode == .list))
            .navigationTitle("Festivals")
            .toolbarTitleDisplayMode(.inlineLarge)
//            .toolbar { toolbarMenu }
//            .searchable(text: $searchText)

//            // Unified View
//            .toolbar {
//                // Search Bar
//                DefaultToolbarItem(kind: .search, placement: .bottomBar)
//                
//                ToolbarSpacer(.flexible, placement: .bottomBar)
//                
//                // Options Button
//                ToolbarItem(placement: .bottomBar) {
//                    optionsMenu
//                }
//                
//                ToolbarSpacer(.fixed, placement: .bottomBar)
//                
//                // Settings Button
//                ToolbarItem(placement: .bottomBar) {
//                    Button(action: {
//                        showSettingsView.toggle()
//                    }) {
//                        Image(systemName: "person.crop.circle.fill")
//                            .symbolRenderingMode(.palette)
//                            .foregroundStyle(.primary, .clear)
//                            .scaleEffect(1.5)
//                    }
////                    .buttonStyle(.glassProminent)
//                }
//            }
            
            
//            // Tab View
            .toolbar {
//                // Search Button
//                DefaultToolbarItem(kind: .search, placement: .primaryAction)
//
//                ToolbarSpacer(.fixed, placement: .primaryAction)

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
                        accountToolbarImage
                    }
                    .buttonStyle(.plain)
                    .glassEffect(.regular.interactive(), in: .circle)
                    .accessibilityLabel("Account")
                    .accessibilityHint("Open account and settings")
                }
                .sharedBackgroundVisibility(.hidden)
            }
        
//            .searchable(text: $searchText)
            .searchable(text: $searchText, placement: .navigationBarDrawer)
//            .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .always))
            // OLD
            // .refreshable { await dataManager.loadFestivals() }
            // NEW
            .refreshable {
                await dataManager.fullRefresh()
            }
            .navigationDestination(item: $detailFestival) { festival in
                FestivalDetailView(festival: festival)
            }
            .scrollContentBackground(.hidden)
        }

        .fullScreenCover(item: $festivalLink) { link in FestivalLinkView(link: link) }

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
        .sheet(isPresented: $showCreateView) {
            FestivalCreateView().id(sessionStore.userID ?? "guest")
        }
        .sheet(isPresented: $showAccountView) { NavigationStack { AccountView() } }
    }

    // MARK: – List Mode
    private var festivalList: some View {
        ForEach(displayedSections) { section in
            Section(header: Text(section.title)) {
                ForEach(section.festivals) { festival in
                    Button {
                        detailFestival = festival
                    } label: {
                        listItem(for: festival)
                    }
                    .buttonStyle(.plain)
                    .navigationLinkIndicatorVisibility(showActiveIndicator ? .hidden : .visible)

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
//                .clipShape(Circle())
                .shadow(radius: 3)
            
            Text(festival.name)
                .fontDesign(.rounded)
                .padding(.trailing, showActiveIndicator ? 0.4 : 0)
            
            Spacer()
            
            if showActiveIndicator {
//                ActiveIndicator(festival: festival)
                FestivalStatusCountdown(festival: festival)
            }
        }
        .contentShape(Rectangle()) // Make the whole row tappable

    }

    // MARK: - Grid Mode
    private var festivalGrid: some View {
        ForEach(displayedSections) { section in
            Section(header: Text(section.title)) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(section.festivals) { fest in
                            Button {
                                detailFestival = fest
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
            Button("Let's add it!") { if sessionStore.isSignedIn { showCreateView = true } else { showAccountView = true } }
                .foregroundColor(.blue)
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
    }

    // MARK: - Options Menu
    private var optionsMenu: some View {
        Menu {
            Section {
                // Grouping Options
                Picker(selection: $groupOptionRaw) {
                    ForEach(GroupOption.allCases) { option in
                        Text(option.displayName)
                            .tag(option.rawValue)
                    }
                } label: {
                    Label("Group By", systemImage: "rectangle.grid.1x2")
                    Text(groupOption.displayName)
                }
                .pickerStyle(.menu)
                
                // Sorting Options
                Picker(selection: $sortOptionRaw) {
                    ForEach(SortOption.allCases) { option in
                        Text(option.displayName)
                            .tag(option.rawValue)
                    }
                } label: {
                    Label("Sort By", systemImage: "arrow.up.arrow.down")
                    Text(sortOption.displayName)
                }
                .pickerStyle(.menu)
            }
            
            Section {
                // Show/Hide Status Badges
                Button(action: {
                    showActiveIndicator.toggle()
                }) {
                    if showActiveIndicator {
                        Label("Hide Status Badges", systemImage: "eye.slash")
                    } else {
                        Label("Show Status Badges", systemImage: "eye")
                    }
                }
            }
        } label: {
            Image(systemName: "ellipsis")
                .bold()
        }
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
    private var filteredFestivals: [Festival] {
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
    }

    private func sortedFestivals(for festivals: [Festival]) -> [Festival] {
        switch sortOption {
        case .name:
            return festivals.sorted { $0.name < $1.name }
        case .startDate:
            return festivals.sorted {
                let lhsStatus = $0.festivalStatus
                let rhsStatus = $1.festivalStatus
                let lhsDate = $0.dateBeginDate ?? Date.distantFuture
                let rhsDate = $1.dateBeginDate ?? Date.distantFuture
                let lhsKey = FestivalSection.statusOrder[lhsStatus.rawValue] ?? 99
                let rhsKey = FestivalSection.statusOrder[rhsStatus.rawValue] ?? 99
                if lhsKey == 2 && rhsKey == 2 {
                    return lhsDate > rhsDate
                } else {
                    return (lhsKey, lhsDate) < (rhsKey, rhsDate)
                }
            }
        }
    }
}

private struct FestivalSection: Identifiable {
    let title: String
    let festivals: [Festival]

    var id: String { title }

    static let statusOrder: [String: Int] = [
        FestivalStatus.active.rawValue: 0,
        FestivalStatus.upcoming.rawValue: 1,
        FestivalStatus.inactive.rawValue: 2,
        FestivalStatus.discontinued.rawValue: 3
    ]
}

// MARK: – Preview
#Preview {
    @Previewable @State var searchText = ""
    @Previewable @State var detailFestival: Festival? = nil

    FestivalView(
        searchText: $searchText,
        detailFestival: $detailFestival
    )
    .environmentObject(DataManager())
    .environmentObject(SessionStore())
    .environmentObject(FestivalBadgeStore())
    .environmentObject(ThemeManager())
    .environmentObject(AppColorManager())
}
