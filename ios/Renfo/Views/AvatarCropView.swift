import SwiftUI

struct AvatarCropSelection: Identifiable {
    let id = UUID()
    let image: UIImage
    let ownerID: String
}

struct AvatarCropView: View {
    let selection: AvatarCropSelection
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.dismiss) private var dismiss
    @State private var zoom = 1.0
    @State private var horizontal = 0.0
    @State private var vertical = 0.0
    @State private var saving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    GeometryReader { geometry in
                        let side = geometry.size.width
                        let scale = max(side / selection.image.size.width, side / selection.image.size.height) * zoom
                        let width = selection.image.size.width * scale
                        let height = selection.image.size.height * scale
                        Image(uiImage: selection.image)
                            .resizable()
                            .frame(width: width, height: height)
                            .offset(x: horizontal * (width - side) / 2, y: vertical * (height - side) / 2)
                            .frame(width: side, height: side)
                            .background(Color(uiColor: .secondarySystemGroupedBackground))
                            .clipShape(Circle())
                    }
                    .aspectRatio(1, contentMode: .fit)
                    .accessibilityLabel("Account photo preview")
                } footer: {
                    Text("Adjust the photo to fit your avatar.")
                }
                Section("Position") {
                    cropSlider("Zoom", value: $zoom, range: 1...3)
                    cropSlider("Horizontal", value: $horizontal, range: -1...1)
                    cropSlider("Vertical", value: $vertical, range: -1...1)
                    Button("Reset") { zoom = 1; horizontal = 0; vertical = 0 }
                }
                if let errorMessage {
                    Section { Text(errorMessage).foregroundStyle(.red).accessibilityAddTraits(.updatesFrequently) }
                }
            }
            .disabled(saving)
            .navigationTitle("Adjust Photo")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.disabled(saving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Use Photo") { Task { await save() } }
                        .disabled(saving || sessionStore.isLoading)
                }
            }
            .overlay { if saving { ProgressView("Saving photo…").padding().background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16)) } }
            .interactiveDismissDisabled(saving)
        }
        .onChange(of: sessionStore.userID) { _, id in
            if id != selection.ownerID { dismiss() }
        }
    }

    private func cropSlider(_ title: String, value: Binding<Double>, range: ClosedRange<Double>) -> some View {
        VStack(alignment: .leading) {
            Text(title).font(.subheadline)
            Slider(value: value, in: range).accessibilityLabel(title)
        }
    }

    private func save() async {
        guard sessionStore.userID == selection.ownerID else { dismiss(); return }
        saving = true
        errorMessage = nil
        defer { saving = false }
        do {
            let png = try AvatarImageService.crop(selection.image, zoom: zoom, horizontal: horizontal, vertical: vertical)
            try await sessionStore.updateAvatar(png)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
