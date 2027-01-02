import SwiftUI

struct FestivalScheduleEditor: View {
    let festivalID: Int
    @Binding var proposal: FestivalScheduleProposal?
    @Environment(\.dismiss) private var dismiss
    @State private var collection: FestivalScheduleRepository.Collection?
    @State private var draft: FestivalScheduleProposal?
    @State private var selection = "new"
    @State private var loading = true
    @State private var error: String?
    @State private var attempt = 0
    @State private var discard = false
    @State private var drafts: [String: FestivalScheduleProposal] = [:]
    @State private var loadedSelection: String?

    init(festivalID: Int, proposal: Binding<FestivalScheduleProposal?>) {
        self.festivalID = festivalID
        _proposal = proposal
        _selection = State(initialValue: proposal.wrappedValue?.seasonId?.uuidString ?? "new")
    }

    var body: some View {
        NavigationStack {
            Form {
                if let collection {
                    Section {
                        Picker("Season", selection: $selection) {
                            Text("New season").tag("new")
                            if let proposal, let id = proposal.seasonId, !collection.items.contains(where: { $0.id == id }) {
                                Text("\(proposal.season.label) · No longer listed").tag(id.uuidString)
                            }
                            ForEach(collection.items) { season in
                                Text(season.label + (season.needsReview ? " · Needs review" : "")).tag(season.id.uuidString)
                            }
                        }
                        .accessibilityIdentifier("schedule.season-picker")
                        .disabled(loading || proposal != nil)
                    } footer: {
                        Text("Use a separate opening for each day when the gates close overnight. Leave unknown hours unset.")
                    }
                }
                if loading { ProgressView("Loading complete schedule…") }
                if let error {
                    Section {
                        Text(error).foregroundStyle(.secondary)
                        Button("Retry") { attempt += 1 }
                    }
                }
                if !loading, let value = draft {
                    ScheduleProposalFields(proposal: Binding(get: { draft ?? value }, set: { draft = $0 }))
                    if let missing = value.missingRequiredInput {
                        Section { Text(missing).font(.footnote).foregroundStyle(.secondary) }
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Schedule")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        if draft != nil && draft != proposal { discard = true } else { dismiss() }
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Use Changes") { proposal = draft; dismiss() }
                        .disabled(loading || draft == nil || error != nil || draft?.missingRequiredInput != nil)
                }
            }
            .confirmationDialog("Discard schedule changes?", isPresented: $discard, titleVisibility: .visible) {
                Button("Discard Changes", role: .destructive) { dismiss() }
            }
            .interactiveDismissDisabled(draft != nil && draft != proposal)
            .task(id: "\(selection):\(attempt)") { await load() }
        }
        .keyboardDismissBar()
    }

    @MainActor private func load() async {
        if let loadedSelection, let draft { drafts[loadedSelection] = draft }
        loading = true; error = nil
        do {
            let loaded: FestivalScheduleRepository.Collection
            if let collection { loaded = collection }
            else { loaded = try await FestivalScheduleRepository.shared.collection(festivalID: festivalID) }
            try Task.checkCancellation()
            collection = loaded
            if let cached = drafts[selection] {
                draft = cached
            } else if let proposal {
                draft = proposal
            } else if let season = loaded.items.first(where: { $0.id.uuidString == selection }) {
                let openings = try await FestivalScheduleRepository.shared.openings(seasonID: season.id)
                try Task.checkCancellation()
                draft = FestivalScheduleProposal(festivalId: festivalID, seasonId: season.id,
                    expectedVersion: loaded.scheduleVersion, season: ScheduleSeasonDraft(season),
                    dates: openings.map(ScheduleOpeningDraft.init), evidence: [ScheduleEvidenceDraft()])
            } else {
                draft = FestivalScheduleProposal(festivalId: festivalID, seasonId: nil,
                    expectedVersion: loaded.scheduleVersion, evidence: [ScheduleEvidenceDraft()])
            }
            loadedSelection = selection
            loading = false
        } catch {
            guard !Task.isCancelled else { return }
            self.error = error.localizedDescription; loading = false; draft = nil
        }
    }
}

private struct ScheduleProposalFields: View {
    @Binding var proposal: FestivalScheduleProposal
    var body: some View {
        Section("Season") {
            ScheduleTextRow("Name", text: $proposal.season.label)
            ScheduleNumberRow("Year", value: $proposal.season.year)
            ScheduleDateRow("First date", raw: $proposal.season.startDate)
            ScheduleDateRow("Last date", raw: $proposal.season.endDate)
            SchedulePicker("Dates", value: $proposal.season.dateStatus, options: ["tbd", "partial", "confirmed"])
            SchedulePicker("Status", value: $proposal.season.eventStatus, options: ["scheduled", "postponed", "cancelled"])
            SchedulePicker("Coverage", value: $proposal.season.scheduleCompleteness, options: ["unknown", "partial", "complete"])
            ScheduleTextRow("Timezone", text: $proposal.season.timezone)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
            ScheduleOptionalTextRow("Tickets", value: $proposal.season.ticketUrl, url: true)
        }
        Section {
            ForEach($proposal.dates) { $opening in
                NavigationLink {
                    ScheduleOpeningEditor(opening: $opening)
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(opening.theme ?? SchedulePicker.label(opening.eventType))
                        Text(FestivalSchedulePresentation.rangeLabel(opening.startDate, opening.endDate))
                            .font(.caption).foregroundStyle(.secondary)
                        if opening.status != "scheduled" { Text(SchedulePicker.label(opening.status)).font(.caption).foregroundStyle(.red) }
                    }
                }
                .accessibilityIdentifier("schedule.opening.\(opening.id)")
                .swipeActions {
                    if opening.recordID == nil {
                        Button("Remove", role: .destructive) { proposal.dates.removeAll { $0.id == opening.id } }
                    } else {
                        Button("Cancel opening", role: .destructive) { opening.status = "cancelled" }
                    }
                }
            }
            Button("Add Opening", systemImage: "plus") { proposal.dates.append(ScheduleOpeningDraft()) }
                .disabled(proposal.dates.count >= 400)
        } header: { Text("Opening Days & Special Events") }
        footer: { Text("Existing openings must be kept. Mark an opening cancelled if it will no longer take place. Complete coverage means every general-admission opening is included.") }
        Section("Source Evidence") {
            ForEach($proposal.evidence) { $evidence in
                VStack(alignment: .leading) {
                    ScheduleTextRow("Source URL", text: $evidence.url)
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    SchedulePicker("Source", value: $evidence.sourceType,
                        options: ["festival_website", "official_social", "organizer", "ticketing", "other"])
                    TextField("Announcement excerpt", text: $evidence.excerpt, axis: .vertical).lineLimit(3...6).keyboardDismissInput().accessibilityIdentifier("schedule.evidence-excerpt")
                    ScheduleOptionalTextRow("Published at", value: $evidence.publishedAt)
                }
                .swipeActions {
                    Button("Remove", role: .destructive) { proposal.evidence.removeAll { $0.id == evidence.id } }
                }
            }
            Button("Add Source", systemImage: "plus") { proposal.evidence.append(ScheduleEvidenceDraft()) }
                .disabled(proposal.evidence.count >= 20)
        }
        Section("Notes for Reviewer") {
            TextField("Optional notes", text: Binding(get: { proposal.submissionNotes ?? "" }, set: { proposal.submissionNotes = $0.isEmpty ? nil : $0 }), axis: .vertical)
                .lineLimit(3...6).keyboardDismissInput()
        }
    }
}

private struct ScheduleOpeningEditor: View {
    @Binding var opening: ScheduleOpeningDraft
    var body: some View {
        Form {
            Section("Dates & Hours") {
                ScheduleDateRow("Opening date", raw: $opening.startDate)
                ScheduleDateRow("Closing date", raw: $opening.endDate)
                ScheduleDateRow("Opens", raw: $opening.openingTime, time: true)
                ScheduleDateRow("Closes", raw: $opening.closingTime, time: true)
                ScheduleDateRow("Last entry", raw: $opening.lastEntryTime, time: true)
            }
            Section("Event") {
                SchedulePicker("Type", value: $opening.eventType, options: ["general_admission", "after_hours", "school_day", "camping", "special_event"])
                SchedulePicker("Status", value: $opening.status, options: ["scheduled", "postponed", "cancelled"])
                ScheduleOptionalTextRow("Theme", value: $opening.theme)
                Picker("Icon", selection: Binding(get: { opening.icon ?? "" }, set: { opening.icon = $0.isEmpty ? nil : $0 })) {
                    Text("Default").tag("")
                    ForEach(["calendar-days", "beer", "anchor", "shield", "crown", "sparkles", "tree-pine", "music", "tent", "swords", "ghost", "flag"], id: \.self) { icon in
                        Label(SchedulePicker.label(icon), systemImage: FestivalSchedulePresentation.symbol(icon)).tag(icon)
                    }
                }.foregroundStyle(.secondary)
                TextField("Theme description", text: Binding(get: { opening.themeDescription ?? "" }, set: { opening.themeDescription = $0.isEmpty ? nil : $0 }), axis: .vertical).keyboardDismissInput()
            }
            Section("Admission") {
                ScheduleNumberRow("Minimum age", value: $opening.minimumAge)
                SchedulePicker("Admission", value: $opening.admissionType, options: ["unknown", "free", "included", "separate_ticket"])
                ScheduleOptionalTextRow("Tickets", value: $opening.ticketUrl, url: true)
            }
        }
        .navigationTitle("Opening").navigationBarTitleDisplayMode(.inline)
    }
}

private struct ScheduleTextRow: View {
    let title: String
    @Binding var text: String
    init(_ title: String, text: Binding<String>) { self.title = title; _text = text }
    var body: some View {
        LabeledInputRow(title) {
            TextField(title, text: $text).keyboardDismissInput().accessibilityIdentifier("schedule.input.\(title)")
        }
    }
}
private struct ScheduleOptionalTextRow: View {
    let title: String
    @Binding var value: String?
    var url = false
    init(_ title: String, value: Binding<String?>, url: Bool = false) { self.title = title; _value = value; self.url = url }
    var body: some View {
        ScheduleTextRow(title, text: Binding(get: { value ?? "" }, set: { value = $0.isEmpty ? nil : $0 }))
            .keyboardType(url ? .URL : .default).textInputAutocapitalization(url ? .never : .sentences)
    }
}
private struct ScheduleNumberRow: View {
    let title: String
    @Binding var value: Int?
    @State private var text = ""
    init(_ title: String, value: Binding<Int?>) { self.title = title; _value = value }
    var body: some View {
        ScheduleTextRow(title, text: $text).keyboardType(.numberPad)
            .onAppear { text = value.map(String.init) ?? "" }
            .onChange(of: text) { _, new in
                if new.isEmpty { value = nil }
                else if let number = Int(new) { value = number }
                else { text = value.map(String.init) ?? "" }
            }
    }
}
private struct SchedulePicker: View {
    let title: String
    @Binding var value: String
    let options: [String]
    init(_ title: String, value: Binding<String>, options: [String]) { self.title = title; _value = value; self.options = options }
    static func label(_ value: String) -> String { value == "tbd" ? "Not announced" : value.replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "-", with: " ").capitalized }
    var body: some View {
        Picker(title, selection: $value) {
            ForEach(options, id: \.self) { Text(Self.label($0)).tag($0) }
        }.foregroundStyle(.secondary)
    }
}
private struct ScheduleDateRow: View {
    let title: String
    @Binding var raw: String?
    var time = false
    init(_ title: String, raw: Binding<String?>, time: Bool = false) { self.title = title; _raw = raw; self.time = time }
    private var date: Date? { time ? FestivalSchedulePresentation.localTime(raw) : FestivalSchedulePresentation.calendarDate(raw) }
    var body: some View {
        if let date {
            HStack {
                DatePicker(title, selection: Binding(get: { self.date ?? date }, set: {
                    raw = FestivalSchedulePresentation.dateFormatter(time ? "HH:mm:ss" : "yyyy-MM-dd").string(from: $0)
                }), displayedComponents: time ? .hourAndMinute : .date)
                    .environment(\.timeZone, TimeZone(secondsFromGMT: 0)!)
                    .foregroundStyle(.secondary)
                Button { raw = nil } label: { Image(systemName: "minus.circle") }
                    .buttonStyle(.borderless).accessibilityLabel("Clear \(title)")
            }
        } else {
            HStack {
                Text(title).foregroundStyle(.secondary); Spacer()
                Button("Not announced") {
                    raw = FestivalSchedulePresentation.dateFormatter(time ? "HH:mm:ss" : "yyyy-MM-dd").string(from: Date())
                }.buttonStyle(.borderless).accessibilityLabel("Set \(title)")
            }
        }
    }
}
