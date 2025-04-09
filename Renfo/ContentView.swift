import SwiftUI

// MARK: - Content View
struct ContentView: View {
    @EnvironmentObject var appColorManager: AppColorManager
    @Environment(\.horizontalSizeClass)

    var horizontalSize

    @State private var selectedIndex = 0

    // MARK: - View Body
    var body: some View {
        if horizontalSize == .regular {
            // MARK: - iPad Tab Bar
            TabView {
//                TabSection("Festivals") {
//                    Tab("All topics", systemImage: "pencil") {
//                        Text("This is the blog page")
//                    }
//
//                    Tab("Concurrency", systemImage: "pencil") {
//                        Text("This is the blog page")
//                    }
//
//                    Tab("Persistence", systemImage: "pencil") {
//                        Text("This is the blog page")
//                    }
//                }

                Tab("Festivals", systemImage: "crown.fill") {
//                    FestivalViewSplitGrok()
                    FestivalViewSplit()
//                    FestivalViewiPad()
//                    FestivalView()
                }

                Tab("Map", systemImage: "map.fill") {
                    MapView()
                }

//                // Settings Tab
//                Tab("Settings", systemImage: "gearshape.fill") {
//                    NavigationStack {
//                        SettingsView()
//                    }
//                }

//                Tab(role: .search) {
//                    Text("Search the site")
//                }
            }
            .accentColor(appColorManager.appColor.color)
//            .tabViewStyle(.sidebarAdaptable)
        } else {
            // MARK: - iPhone Tab Bar
            ZStack(alignment: .bottom) {
                // Switch on selectedIndex if you want different views per tab
                TabView(selection: $selectedIndex) {
                    FestivalView()
                        .toolbarBackground(.hidden, for: .tabBar)
                        .tag(0)

                    // Map tab – pass down the search bar binding
                    MapView()
                        .toolbarBackground(.hidden, for: .tabBar)
                        .tag(1)

//                    // Settings wrapped in NavigationStack if needed
//                    NavigationStack {
//                        SettingsView()
//                            .toolbarBackground(.hidden, for: .tabBar)
//                    }
//                    .tag(2)
                }

                // The floating tab bar overlay
                FloatingTabBar(selectedIndex: $selectedIndex)
            }
            .accentColor(appColorManager.appColor.color)
            .ignoresSafeArea(.keyboard)
//            .ignoresSafeArea(.keyboard, edges: .bottom)
        }
    }
}

// MARK: - Preview Provider
#Preview {
    ContentView()
        .environmentObject(SessionStore())
        .environmentObject(DataManager())
        .environmentObject(ThemeManager())
        .environmentObject(AppColorManager())
}

// MARK: - Floating Tab Bar
struct TabItem: Identifiable {
    let id = UUID()
    let iconName: String
    let title: String
}

let sampleTabs: [TabItem] = [
    TabItem(iconName: "crown.fill", title: "Festivals"),
    TabItem(iconName: "map.fill", title: "Map"),
//    TabItem(iconName: "person.crop.circle.fill", title: "Settings"),
//    TabItem(iconName: "magnifyingglass", title: "Search")
]

struct FloatingTabBar: View {
    @Binding var selectedIndex: Int
//    let tabs: [TabItem]

//    @Binding var showSearchBarInMap: Bool // Binding to control the map search bar

    var body: some View {
        HStack {
            ForEach(sampleTabs.indices, id: \.self) { index in
                let tab = sampleTabs[index]

                // Tab Bar
                Button(action: {
                    selectedIndex = index
//                    if index == 2 {
//                        if selectedIndex == 1 {
//                            // Already on the map tab, so show the search bar
//                            showSearchBarInMap = true
//                        } else {
//                            // Otherwise, switch to map tab
//                            selectedIndex = 1
//                        }
//                    } else {
//                        // Normal tab-switching logic
//                        selectedIndex = index
//                    }
                }) {
                    HStack {
                        Image(systemName: tab.iconName)
                            .font(.system(size: 20, weight: .semibold))
                            .foregroundColor(
                                selectedIndex == index ? .primary : .gray
                            )

//                        if selectedIndex == index {
//                            Text(tab.title)
//                                .font(.footnote)
//                                .foregroundColor(.primary)
//                        }
                    }
                    .padding(.horizontal, 10)
                }
            }
        }
        .padding(10)
        .background(
            Capsule()
//                .foregroundStyle(.ultraThinMaterial)
                .foregroundStyle(.thinMaterial)
                .shadow(color: Color.black.opacity(0.1), radius: 4, x: 0, y: 2)
        )
    }
}
