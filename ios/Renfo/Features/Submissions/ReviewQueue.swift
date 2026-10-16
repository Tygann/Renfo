import Foundation

struct ReviewQueueFilter: Equatable {
    enum Order: String, CaseIterable, Identifiable {
        case newest, oldest, reviewed
        var id: Self { self }
        var title: String { switch self { case .newest: return "Newest First"; case .oldest: return "Oldest First"; case .reviewed: return "Recently Reviewed" } }
    }
    var type = "all"
    var source = "all"
    var search = ""
    var order: Order = .newest
    func scoped(_ items: [FestivalSubmission]) -> [FestivalSubmission] {
        items.filter { (type == "all" || $0.kind.rawValue == type) && (source == "all" || ($0.submitterID ?? "unknown") == source) }
    }
    func visible(_ items: [FestivalSubmission], status: String, name: (FestivalSubmission) -> String) -> [FestivalSubmission] {
        let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
        func time(_ item: FestivalSubmission) -> Date {
            (order == .reviewed ? FestivalSubmission.date(item.reviewedAt) ?? item.createdDate : item.createdDate) ?? .distantPast
        }
        return scoped(items).filter { (status == "all" || $0.status == status) && (query.isEmpty || name($0).localizedCaseInsensitiveContains(query)) }
            .sorted { a, b in time(a) == time(b) ? a.id < b.id : order == .oldest ? time(a) < time(b) : time(a) > time(b) }
    }
    struct Source: Identifiable { let id: String; let name: String }
    static func sources(_ items: [FestivalSubmission]) -> [Source] {
        var names: [String: String] = [:]
        for item in items {
            let id = item.submitterID ?? "unknown"
            let name = id == "d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d" ? "Renfo Bot" : item.submitter.flatMap { $0 == id ? nil : $0 } ?? "Community Member"
            if names[id] == nil || name != "Community Member" { names[id] = name }
        }
        var occurrences: [String: Int] = [:]
        return names.sorted { $0.value == $1.value ? $0.key < $1.key : $0.value.localizedStandardCompare($1.value) == .orderedAscending }.map { id, name in
            occurrences[name, default: 0] += 1
            let count = occurrences[name]!
            return Source(id: id, name: count == 1 ? name : "\(name) (\(count))")
        }
    }
    static func overlap(_ items: [FestivalSubmission]) -> Bool {
        let targets = items.filter { $0.kind != .create }.compactMap(\.festivalID)
        return targets.count != Set(targets).count
    }
}

struct BulkApprovalResponse: Decodable, Sendable {
    struct Result: Decodable, Sendable {
        let type: String
        let id: String
        let approved: Bool
        let message: String?
    }
    let results: [Result]
}

struct BulkReviewOutcome: Identifiable, Sendable {
    enum State: Sendable { case approved, failed, uncertain, notAttempted }
    let submission: FestivalSubmission
    let state: State
    let message: String?
    var id: String { submission.id }
    var title: String { switch state { case .approved: return "Approved"; case .failed: return "Needs Attention"; case .uncertain: return "Result Uncertain"; case .notAttempted: return "Not Attempted" } }
}
