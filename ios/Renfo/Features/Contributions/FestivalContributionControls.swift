import SwiftUI
import PhotosUI
import UniformTypeIdentifiers

struct FestivalContributionRecoverySection: View {
    @ObservedObject var store: FestivalContributionStore
    let userID: String
    let onSuccess: () -> Void
    var showCandidates: Binding<Bool>? = nil
    @State private var confirmDiscard = false
    var body: some View {
        if !store.isReady(userID: userID) && (!store.journalUnavailable || store.journalLoading) {
            Section {
                if store.journalLoading || store.journalOwner != userID { ProgressView("Checking saved submission…") }
                else { Button("Retry Loading Saved Submission") { Task { await store.load(userID: userID) } } }
            }
        }
        if store.isReady(userID: userID), let pending = store.pending {
            Section {
                Text(pending.uncertainCreate ? "The festival may already have been submitted. Check for the proposal before sending another one." : pending.submissionID == nil ? "Retry sends the original edit without creating a duplicate." : "Your proposal was submitted. \(pending.uploads.count) file(s) still need to be attached.")
                    .foregroundStyle(.secondary)
                if pending.uncertainCreate {
                    Button("Find My Submission") {
                        showCandidates?.wrappedValue = true
                    }
                    NavigationLink("View My Submissions") { MySubmissionsView() }
                } else {
                    Button(pending.submissionID == nil ? "Retry Original Submission" : "Retry Remaining Uploads") {
                        Task { if await store.submit(userID: userID) { onSuccess() } }
                    }
                }
                Button(pending.uncertainCreate ? "Start Over…" : "Discard Local Retry…", role: .destructive) { confirmDiscard = true }
            } header: { Text("Submission in Progress") }
            .disabled(store.isWorking || store.journalLoading)
            .confirmationDialog("Discard local retry?", isPresented: $confirmDiscard, titleVisibility: .visible) {
                Button("Discard Local Retry", role: .destructive) { Task { await store.discard(userID: userID) } }
            } message: {
                Text("This removes saved files and retry information from this device. It does not withdraw any proposal already sent. Check My Submissions first to avoid submitting a duplicate.")
            }
        }
        if store.isWorking { Section { ProgressView("Sending proposal and files…") } }
        if let error = store.error {
            Section {
                Text(error).foregroundStyle(.red).textSelection(.enabled)
                if store.journalUnavailable { Button("Retry Loading Saved Submission") { Task { await store.load(userID: userID) } } }
            }
        }
    }
}

// The sheet is presented by FestivalCreateView, not a transient Form section.
struct FestivalCreationRecoveryView: View {
    @ObservedObject var store: FestivalContributionStore
    let userID: String
    let onSuccess: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var selected: FestivalSubmission?
    var body: some View {
        NavigationStack {
            List {
                if store.isWorking || (!store.candidatesLoaded && store.error == nil) { ProgressView("Checking submissions…") }
                if let error = store.error {
                    Text(error).foregroundStyle(.red)
                    if !store.isWorking { Button("Retry") { Task { await store.findCandidates(userID: userID) } } }
                }
                if !store.isWorking && store.candidatesLoaded && store.candidates.isEmpty {
                    Text("No matching pending proposal was found. Check My Submissions before starting over.").foregroundStyle(.secondary)
                }
                ForEach(store.candidatesLoaded && store.journalOwner == userID ? store.candidates : []) { candidate in
                    Button {
                        selected = candidate
                    } label: {
                        VStack(alignment: .leading) {
                            Text(candidate.changes["name"]?.text ?? "New Festival")
                            if let date = candidate.createdDate { Text(date, format: .dateTime).font(.caption).foregroundStyle(.secondary) }
                            Text(candidate.changes["address"]?.text ?? "").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            .navigationTitle("Find My Submission")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
            .alert("Use this proposal?", isPresented: Binding(get: { selected != nil }, set: { if !$0 { selected = nil } })) {
                Button("Attach Remaining Files") {
                    guard let candidate = selected else { return }
                    selected = nil; dismiss()
                    Task { if await store.recover(candidate, userID: userID) { onSuccess() } }
                }
                Button("Cancel", role: .cancel) { selected = nil }
            } message: { Text("Continue with this existing proposal without creating a new festival submission.") }
        }
        .task { await store.findCandidates(userID: userID) }
    }
}

struct FestivalAssetUploadSection: View {
    @Binding var uploads: [FestivalUpload]
    @Binding var isLoading: Bool
    var body: some View {
        Section {
            ForEach(FestivalUpload.Kind.allCases) { kind in
                FestivalAssetUploadRow(kind: kind, uploads: $uploads, isLoading: $isLoading)
                    .disabled(isLoading)
            }
        } header: { Text("Images") } footer: {
            Text("Optional PNG, JPEG, or WebP images. Logos up to 5 MB; maps up to 25 MB. Files are published only after approval.")
        }
    }
}

private struct FestivalAssetUploadRow: View {
    let kind: FestivalUpload.Kind
    @Binding var uploads: [FestivalUpload]
    @Binding var isLoading: Bool
    @State private var photo: PhotosPickerItem?
    @State private var showFiles = false
    @State private var showPhotos = false
    @State private var error: String?
    private var selected: FestivalUpload? { uploads.first { $0.kind == kind } }
    var body: some View {
        HStack {
            Text(kind.title).foregroundStyle(.secondary)
            Spacer()
            Menu {
                #if DEBUG && targetEnvironment(simulator)
                if UITestFixtures.enabled, ["attachments", "creation-recovery"].contains(UITestFixtures.scenario) {
                    Button("Fixture Photo") { fixtureImage("Photo.png") }
                    Button("Fixture File") { fixtureFile() }
                    Button("Fixture Invalid File") { fixtureImage("Invalid.png", invalid: true) }
                }
                #endif
                Button("Choose Photo", systemImage: "photo") { showPhotos = true }
                Button("Choose File", systemImage: "folder") { showFiles = true }
                if selected != nil { Button("Remove", role: .destructive) { uploads.removeAll { $0.kind == kind } } }
            } label: {
                if let selected {
                    HStack {
                        if let image = UIImage(data: selected.data) {
                            Image(uiImage: image).resizable().scaledToFit().frame(width: 32, height: 32).accessibilityHidden(true)
                        }
                        Text(selected.filename).lineLimit(1)
                    }
                } else { Label("Choose", systemImage: "photo.badge.plus") }
            }
            .accessibilityIdentifier("asset.\(kind.rawValue)")
            .accessibilityValue(selected?.filename ?? "none")
            .accessibilityLabel("\(kind.title), \(selected == nil ? "choose image" : "image selected")")
        }
        .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
        .alignmentGuide(.listRowSeparatorTrailing) { dimensions in dimensions.width }
        .photosPicker(isPresented: $showPhotos, selection: $photo, matching: .images)
        .fileImporter(isPresented: $showFiles, allowedContentTypes: [.png, .jpeg, UTType("org.webmproject.webp") ?? .image]) { result in
            do {
                let url = try result.get()
                try importFile(url)
            } catch { self.error = error.localizedDescription }
        }
        .onChange(of: photo) { _, item in
            guard let item else { return }
            isLoading = true
            Task { @MainActor in
                defer { isLoading = false; photo = nil }
                do {
                    guard let data = try await item.loadTransferable(type: Data.self), let image = UIImage(data: data) else { throw ContributionError.message("This photo could not be opened. Try choosing an image from Files.") }
                    // Preserve supported originals. Photos commonly supplies HEIC; convert
                    // those images because the API accepts only PNG/JPEG/WebP.
                    let upload: FestivalUpload
                    if data.starts(with: [0x89, 0x50, 0x4e, 0x47]) {
                        upload = FestivalUpload(kind: kind, filename: "Photo.png", contentType: "image/png", data: data)
                    } else if data.starts(with: [0xff, 0xd8, 0xff]) {
                        upload = FestivalUpload(kind: kind, filename: "Photo.jpg", contentType: "image/jpeg", data: data)
                    } else {
                        guard let jpeg = image.jpegData(compressionQuality: 0.9) else { throw ContributionError.message("This photo could not be converted.") }
                        upload = FestivalUpload(kind: kind, filename: "Photo.jpg", contentType: "image/jpeg", data: jpeg)
                    }
                    try replace(upload)
                } catch { self.error = error.localizedDescription }
            }
        }
        .alert("Image Error", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) { Button("OK") { error = nil } } message: { Text(error ?? "") }
    }
    private func importFile(_ url: URL) throws {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard size <= kind.maxBytes else { throw ContributionError.message("\(kind.title) must be \(kind.maxBytes / 1024 / 1024) MB or smaller.") }
        let type: String
        switch url.pathExtension.lowercased() { case "png": type = "image/png"; case "jpg", "jpeg": type = "image/jpeg"; case "webp": type = "image/webp"; default: throw ContributionError.message("Choose a PNG, JPEG, or WebP image.") }
        try replace(FestivalUpload(kind: kind, filename: url.lastPathComponent, contentType: type, data: Data(contentsOf: url)))
    }
    #if DEBUG && targetEnvironment(simulator)
    private func fixtureFile() {
        do {
            let url = UITestFixtures.contributionDirectory.appending(path: "File.png")
            try FileManager.default.createDirectory(at: UITestFixtures.contributionDirectory, withIntermediateDirectories: true)
            try UITestFixtures.png.write(to: url)
            try importFile(url)
        } catch { self.error = error.localizedDescription }
    }
    private func fixtureImage(_ filename: String, invalid: Bool = false) {
        do { try replace(FestivalUpload(kind: kind, filename: filename, contentType: "image/png", data: invalid ? Data("invalid".utf8) : UITestFixtures.png)) }
        catch { self.error = error.localizedDescription }
    }
    #endif
    private func replace(_ upload: FestivalUpload) throws {
        try upload.validate()
        guard UIImage(data: upload.data) != nil else { throw ContributionError.message("This file could not be opened as an image.") }
        uploads.removeAll { $0.kind == kind }; uploads.append(upload)
    }
}
