import SwiftUI

struct LaurelChip: View {
  let label: String
  
  var body: some View {
    HStack {
//      Spacer()
      Image(systemName: "laurel.leading")
        .font(.system(size: 30))
      Text(label)
      Image(systemName: "laurel.trailing")
        .font(.system(size: 30))
//      Spacer()
    }
    .foregroundStyle(.secondary)
    .fontWeight(.bold)
  }
}

#Preview {
  LaurelChip(label: "Est. 2015")
}




