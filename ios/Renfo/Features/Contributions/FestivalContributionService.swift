import Foundation

struct FestivalUpload: Codable, Identifiable, Equatable, Sendable {
    enum Kind: String, Codable, CaseIterable, Identifiable, Sendable {
        case logo, map, camp
        var id: String { rawValue }
        var title: String { switch self { case .logo: return "Logo"; case .map: return "Festival Map"; case .camp: return "Campground Map" } }
        var maxBytes: Int { (self == .logo ? 5 : 25) * 1024 * 1024 }
    }
    let kind: Kind
    let filename: String
    let contentType: String
    let data: Data
    var id: Kind { kind }
    func validate() throws {
        guard ["image/png", "image/jpeg", "image/webp"].contains(contentType), !data.isEmpty else {
            throw ContributionError.message("Choose a PNG, JPEG, or WebP image.")
        }
        guard data.count <= kind.maxBytes else {
            throw ContributionError.message("\(kind.title) must be \(kind.maxBytes / 1024 / 1024) MB or smaller.")
        }
    }
}

enum ContributionError: LocalizedError {
    case message(String)
    var errorDescription: String? { if case .message(let text) = self { return text }; return nil }
}

struct FestivalCreateSubmissionPayload: Encodable {
    let proposedFestival: [String: CodableValue]
    let submissionNotes: String
}

// A journal contains no credentials. Files stay local until attached to the confirmed
// submission, and successful attachments are removed immediately from the journal.
actor FestivalContributionService {
    static let shared: FestivalContributionService = {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { return FestivalContributionService(directory: UITestFixtures.contributionDirectory) }
        #endif
        return FestivalContributionService()
    }()
    enum Kind: String, Codable, Sendable { case edit, create }
    struct Pending: Codable, Sendable {
        let key: UUID
        let kind: Kind
        let body: Data
        let startedAt: Date
        var submissionID: UUID?
        var attempted = false
        var uploads: [FestivalUpload]
        var uncertainCreate: Bool { kind == .create && attempted && submissionID == nil }
    }
    private let client: APIClient
    private let directory: URL
    private var busy: Set<String> = []
    init(client: APIClient = .shared, directory: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appending(path: "FestivalContributions")) {
        self.client = client; self.directory = directory
    }
    private func scope(_ userID: String, _ kind: Kind, _ festivalID: Int?) throws -> String {
        guard let user = UUID(uuidString: userID), kind == .create || (festivalID ?? 0) > 0 else { throw APIError.invalidResponse }
        return "\(user.uuidString).\(kind.rawValue).\(festivalID ?? 0)"
    }
    func pending(userID: String, kind: Kind, festivalID: Int?) throws -> Pending? {
        let url = directory.appending(path: try scope(userID, kind, festivalID) + ".plist")
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        return try PropertyListDecoder().decode(Pending.self, from: Data(contentsOf: url))
    }
    private func save(_ pending: Pending, scope: String) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var excluded = URLResourceValues(); excluded.isExcludedFromBackup = true
        var folder = directory; try folder.setResourceValues(excluded)
        let encoder = PropertyListEncoder(); encoder.outputFormat = .binary
        try encoder.encode(pending).write(to: directory.appending(path: scope + ".plist"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    func discard(userID: String, kind: Kind, festivalID: Int?) throws {
        let key = try scope(userID, kind, festivalID)
        guard !busy.contains(key) else { throw ContributionError.message("Wait for the current request to finish.") }
        let url = directory.appending(path: key + ".plist")
        if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
    }

    func submit(body: Data, uploads: [FestivalUpload], userID: String, kind: Kind, festivalID: Int?,
                tokenProvider: @Sendable (String) async throws -> String) async throws {
        let key = try scope(userID, kind, festivalID)
        guard !busy.contains(key) else { throw ContributionError.message("A submission is already in progress.") }
        busy.insert(key); defer { busy.remove(key) }
        var journal = try pending(userID: userID, kind: kind, festivalID: festivalID)
            ?? Pending(key: UUID(), kind: kind, body: body, startedAt: Date(), uploads: uploads)
        for upload in journal.uploads { try upload.validate() }
        guard Set(journal.uploads.map(\.kind)).count == journal.uploads.count else { throw APIError.invalidResponse }
        guard !journal.uncertainCreate else {
            throw ContributionError.message("The festival may already have been submitted. Check your submissions before sending it again.")
        }
        try save(journal, scope: key)
        if journal.submissionID == nil {
            let token = try await tokenProvider(userID)
            try Task.checkCancellation()
            journal.attempted = true
            try save(journal, scope: key)
            let response: APIResponse
            do {
                response = try await client.request(url: RenfoAPIConfig.apiBaseURL.appending(path: "api/festival-\(kind == .edit ? "edits" : "creates")"), method: "POST",
                    headers: ["Authorization": "Bearer \(token)"] .merging(kind == .edit ? ["Idempotency-Key": journal.key.uuidString] : [:]) { _, new in new }, body: journal.body)
            } catch {
                if case APIError.http(let status, _) = error, [400, 401, 403, 404, 409, 422].contains(status) {
                    // These API responses reject the write; an interrupted response does not.
                    try FileManager.default.removeItem(at: directory.appending(path: key + ".plist"))
                }
                throw error
            }
            struct Created: Decodable { let id: UUID; let status: String }
            let created = try client.decode(Created.self, from: response)
            if kind == .edit, created.id != journal.key { throw APIError.invalidResponse }
            journal.submissionID = created.id
            try save(journal, scope: key)
            guard created.status == "pending" || journal.uploads.isEmpty else {
                throw ContributionError.message("This submission has already been reviewed. Its remaining files cannot be attached.")
            }
        }
        while let upload = journal.uploads.first {
            let token = try await tokenProvider(userID)
            try Task.checkCancellation()
            let boundary = "Renfo-\(UUID().uuidString)"
            var multipart = Data()
            func append(_ value: String) { multipart.append(Data(value.utf8)) }
            append("--\(boundary)\r\nContent-Disposition: form-data; name=\"assetType\"\r\n\r\n\(upload.kind.rawValue)\r\n")
            // Keep untrusted file names out of multipart headers.
            let ext = upload.contentType == "image/png" ? "png" : upload.contentType == "image/webp" ? "webp" : "jpg"
            append("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(upload.kind.rawValue).\(ext)\"\r\nContent-Type: \(upload.contentType)\r\n\r\n")
            multipart.append(upload.data); append("\r\n--\(boundary)--\r\n")
            let id = journal.submissionID!
            let response = try await client.request(url: RenfoAPIConfig.apiBaseURL.appending(path: "api/festival-\(kind == .edit ? "edits" : "creates")/\(id.uuidString)/assets"), method: "POST",
                headers: ["Authorization": "Bearer \(token)", "Content-Type": "multipart/form-data; boundary=\(boundary)"], body: multipart)
            struct Uploaded: Decodable { let assetType: String; let status: String; let previewPath: String }
            let saved = try client.decode(Uploaded.self, from: response)
            guard saved.assetType == upload.kind.rawValue, saved.status == "uploaded",
                  saved.previewPath.lowercased() == "/api/submission-assets/\(kind.rawValue)/\(id.uuidString.lowercased())/\(upload.kind.rawValue)" else { throw APIError.invalidResponse }
            journal.uploads.removeFirst()
            try save(journal, scope: key)
        }
        _ = try await tokenProvider(userID)
        try FileManager.default.removeItem(at: directory.appending(path: key + ".plist"))
    }

    func recoveryCandidates(userID: String, tokenProvider: @Sendable (String) async throws -> String) async throws -> [FestivalSubmission] {
        guard let journal = try pending(userID: userID, kind: .create, festivalID: nil), journal.uncertainCreate else { return [] }
        let object = try JSONDecoder().decode([String: SubmissionValue].self, from: journal.body)
        let name = object["proposedFestival"]?.object["name"]?.nonemptyString ?? ""
        let notes = object["submissionNotes"]?.nonemptyString?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let token = try await tokenProvider(userID)
        let candidates = try await MySubmissionsService(client: client).submissions(accessToken: token)
        _ = try await tokenProvider(userID)
        return candidates.filter {
            $0.kind == .create && $0.status == "pending" && UUID(uuidString: $0.key) != nil &&
            $0.changes["name"]?.nonemptyString == String(name.prefix(200)) &&
            ($0.notes ?? "") == notes && ($0.createdDate ?? .distantPast) >= journal.startedAt.addingTimeInterval(-10)
        }
    }
    func recover(_ candidate: FestivalSubmission, userID: String, tokenProvider: @Sendable (String) async throws -> String) async throws {
        let key = try scope(userID, .create, nil)
        guard !busy.contains(key) else { throw APIError.invalidResponse }
        busy.insert(key); defer { busy.remove(key) }
        let candidates = try await recoveryCandidates(userID: userID, tokenProvider: tokenProvider)
        guard candidates.contains(where: { $0.id == candidate.id }),
              var journal = try pending(userID: userID, kind: .create, festivalID: nil), journal.uncertainCreate else { throw APIError.invalidResponse }
        journal.submissionID = UUID(uuidString: candidate.key)
        try save(journal, scope: key)
    }
}
