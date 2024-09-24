import SwiftUI

enum TabEnum: String, CaseIterable {
    case first = "First"
    case second = "Second"
}

struct SwiftUIView: View {
    @State var selection: TabEnum = .first

    var body: some View {
        NavigationStack {
            VStack {
                Picker("Picker", selection: $selection) {
                    ForEach(TabEnum.allCases, id: \.self) {
                        Text($0.rawValue)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)


                Form {
                    Text("Form Row 1")
                    Text("Form Row 2")
                }
            }
            .navigationTitle("New")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add") {

                    }
                }
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {

                    }
                }
            }
        }
    }
}

struct SwiftUIView_Previews: PreviewProvider {
    static var previews: some View {
        NavigationStack {
            SwiftUIView()
        }
    }
}
