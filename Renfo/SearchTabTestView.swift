import SwiftUI

struct SearchTabTestView: View {
    @State private var searchText = ""
    private let items = ["Apple", "Banana", "Cherry", "Date", "Elderberry", "Fig", "Grape"]

    // Filtered items based on search text
    private var filteredItems: [String] {
        if searchText.isEmpty { return items }
        return items.filter { $0.localizedCaseInsensitiveContains(searchText) }
    }

    var body: some View {
        TabView {
            Tab("Fruits", systemImage: "list.bullet") {
                NavigationStack {
                    List(filteredItems, id: \.self) { item in
                        Text(item)
                    }
                    .navigationTitle("Fruits")
                    .searchable(text: $searchText, prompt: "Search fruits")
                }
            }
            Tab("Other", systemImage: "star") {
                NavigationStack {
                    Text("Other Tab")
                        .navigationTitle("Other")
                }
            }
            Tab(role: .search) { }
        }
    }
}

#Preview {
    SearchTabTestView()
}
