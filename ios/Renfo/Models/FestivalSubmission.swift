import Foundation

// Preserve optional and historical proposal fields without applying moderation rules.
indirect enum SubmissionValue: Decodable, Equatable, Sendable {
    case string(String), number(Double), bool(Bool), object([String: SubmissionValue]), array([SubmissionValue]), null
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let v = try? c.decode(Bool.self) { self = .bool(v) }
        else if let v = try? c.decode(String.self) { self = .string(v) }
        else if let v = try? c.decode(Double.self) { self = .number(v) }
        else if let v = try? c.decode([String: SubmissionValue].self) { self = .object(v) }
        else { self = .array(try c.decode([SubmissionValue].self)) }
    }
    var nonemptyString: String? {
        guard case .string(let value) = self, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        return value
    }
    var object: [String: SubmissionValue] { if case .object(let v) = self { return v }; return [:] }
    var array: [SubmissionValue] { if case .array(let v) = self { return v }; return [] }
    var text: String {
        switch self {
        case .string(let v): return v.isEmpty ? "Not provided" : v
        case .number(let v): return v.formatted(.number.grouping(.never).precision(.fractionLength(0...15)))
        case .bool(let v): return v ? "Yes" : "No"
        case .null: return "Not provided"
        case .array(let v): return v.map(\.text).joined(separator: ", ")
        case .object(let v): return v.sorted { $0.key < $1.key }.map { "\(SubmissionField.label($0.key)): \($0.value.text)" }.joined(separator: "\n")
        }
    }
}

struct FestivalSubmission: Identifiable, Sendable {
    enum Kind: String, Sendable { case edit, create, schedule
        var title: String { switch self { case .edit: return "Festival Edit"; case .create: return "New Festival"; case .schedule: return "Schedule" } }
    }
    let key: String
    let kind: Kind
    var id: String { "\(kind.rawValue):\(key)" }
    let festivalID: Int?
    let festivalName: String?
    var status: String
    let createdAt: String?
    let reviewedAt: String?
    let notes: String?
    let reviewerNotes: String?
    let changes: [String: SubmissionValue]
    let schedule: [String: SubmissionValue]
    let assets: [SubmissionAsset]
    var submitter: String? = nil
    var submitterID: String? = nil
    var createdDate: Date? { Self.date(createdAt) }
    static func date(_ raw: String?) -> Date? {
        guard let raw else { return nil }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
    }
}

struct SubmissionAsset: Decodable, Identifiable, Sendable {
    let id: String
    let assetType: String
    let status: String
    let originalFilename: String?
    let previewPath: String?
    var title: String { SubmissionField.label(assetType) }
}

struct FestivalSubmissionRow: Decodable {
    let id: String
    let festivalId: Int?
    let festival: [String: SubmissionValue]?
    let status: String
    let createdAt: String?
    let reviewedAt: String?
    let submissionNotes: String?
    let reviewNotes: String?
    let proposedChanges: [String: SubmissionValue]?
    let scheduleProposal: [String: SubmissionValue]?
    let assets: [SubmissionAsset]?
    let submitter: [String: SubmissionValue]?
    let submittedBy: String?
    func submission(_ kind: FestivalSubmission.Kind) -> FestivalSubmission {
        FestivalSubmission(key: id, kind: kind, festivalID: festivalId,
            festivalName: festival?["name"]?.nonemptyString, status: status, createdAt: createdAt,
            reviewedAt: reviewedAt, notes: submissionNotes, reviewerNotes: reviewNotes,
            changes: proposedChanges ?? [:], schedule: scheduleProposal ?? [:], assets: assets ?? [], submitter: submitter?["username"]?.nonemptyString ?? submitter?["email"]?.nonemptyString ?? submittedBy, submitterID: submittedBy ?? submitter?["id"]?.nonemptyString)
    }
}

struct ScheduleSubmissionRow: Decodable {
    let id: String
    let festival_id: Int
    let status: String
    let created_at: String?
    let reviewed_at: String?
    let review_notes: String?
    let proposal: [String: SubmissionValue]
    let submitted_by: String?
    var submission: FestivalSubmission {
        FestivalSubmission(key: id, kind: .schedule, festivalID: festival_id, festivalName: nil,
            status: status, createdAt: created_at, reviewedAt: reviewed_at,
            notes: proposal["submissionNotes"]?.nonemptyString, reviewerNotes: review_notes,
            changes: [:], schedule: proposal, assets: [], submitter: submitted_by, submitterID: submitted_by)
    }
}

struct SubmissionField: Identifiable {
    let id: String
    let value: SubmissionValue
    var label: String { Self.label(id) }
    static func label(_ key: String) -> String {
        let labels = ["dateBegin": "Start Date", "dateEnd": "End Date", "timeBegin": "Start Time",
            "timeEnd": "End Time", "zip": "ZIP", "placeId": "Apple Place ID", "address": "Street",
            "lostAndFound": "Lost & Found", "ticketUrl": "Tickets", "url": "Source URL",
            "scheduleCompleteness": "Schedule Coverage", "eventStatus": "Event Status", "dateStatus": "Date Status",
            "logo": "Logo", "map": "Festival Map", "camp": "Campground Map", "x": "X"]
        if let label = labels[key] { return label }
        return key.replacingOccurrences(of: "([a-z])([A-Z])", with: "$1 $2", options: .regularExpression)
            .replacingOccurrences(of: "_", with: " ").capitalized
    }
    static func fields(_ object: [String: SubmissionValue], order: [String] = []) -> [SubmissionField] {
        let keys = order.filter { object[$0] != nil } + object.keys.filter { !order.contains($0) }.sorted()
        return keys.map { SubmissionField(id: $0, value: object[$0]!) }
    }
    static let groups: [(String, [String])] = [
        ("Festival", ["name", "abbreviation"]), ("Contact", ["phone", "email"]),
        ("Details", ["dateBegin", "dateEnd", "timeBegin", "timeEnd", "attendance", "established", "discontinued"]),
        ("Location", ["address", "city", "state", "zip", "latitude", "longitude", "placeId"]),
        ("Resources", ["website", "tickets", "lostAndFound"]),
        ("Social", ["facebook", "instagram", "x", "youtube"]), ("About", ["description"])
    ]
}
