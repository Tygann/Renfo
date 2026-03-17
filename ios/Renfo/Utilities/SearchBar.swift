import SwiftUI

struct SearchBar: View {
    @State private var searchText = ""
    
    var body: some View {
        HStack {
            Image(systemName: "magnifyingglass")
                .foregroundColor(.secondary)
            TextField("Search", text: $searchText, onEditingChanged: { (editingChanged) in
                if editingChanged {
//                    print("TextField focused")
//                    withAnimation {
//                    showSearchBar = true
//                    }
                } else {
//                    print("TextField focus removed")
                }
            })
//            .focused($isFocused)
//            .foregroundColor(.secondary)
            .autocorrectionDisabled()
            
            if searchText != "" {
                Button(action: {
                    searchText = ""
                }) {
                    Image(systemName: "multiply.circle.fill")
                        .foregroundColor(.secondary)
                }
            }
            
//            if showSearchBar {
//                Button(action: {
////                    withAnimation {
//                        isFocused = false
//                    showSearchBar = false
//                        searchText = ""
////                    }
//                }) {
//                    Text("Cancel")
//                }
//            }
        }
        .padding()
        .frame(maxHeight: .infinity)
        
//        .overlay(
//            RoundedRectangle(cornerRadius: 10, style: .continuous)
//                .stroke(.ultraThinMaterial, lineWidth: 2)
//        )
        
    }
}



