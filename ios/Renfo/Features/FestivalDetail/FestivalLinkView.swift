import SwiftUI

struct FestivalLinkView: View {
    let link: FestivalLink
    @EnvironmentObject private var dataManager: DataManager
    @Environment(\.dismiss) private var dismiss
    @State private var checked = false
    private var festival: Festival? { dataManager.festivals.first { link.matches(id: $0.id, slug: $0.slug) } }
    var body: some View {
        NavigationStack {
            Group {
                if let festival { FestivalDetailView(festival: festival) }
                else if dataManager.isLoading || !checked { ProgressView("Loading festival…") }
                else {
                    ContentUnavailableView {
                        Label(dataManager.loadErrorMessage == nil ? "Festival Unavailable" : "Unable to Load Festival", systemImage: "crown")
                    } description: {
                        Text(dataManager.loadErrorMessage ?? "This festival link no longer matches a published listing.")
                    } actions: {
                        Button("Try Again") { Task { await dataManager.fullRefresh() } }
                        ShareLink("Share Link", item: FestivalLink.shareURL(id: 0, slug: link.value))
                    }
                }
            }
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
        }
        .task(id: link.id) {
            checked = false
            if festival == nil { await dataManager.fullRefresh() }
            if !Task.isCancelled { checked = true }
        }
    }
}
