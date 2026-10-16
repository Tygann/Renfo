import SwiftUI

struct LaurelChip: View {
  let label: String
  var isSelected = false
  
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
    .foregroundStyle(isSelected ? Color.accentColor : Color.secondary)
    .fontWeight(.bold)
  }
}

#Preview {
  LaurelChip(label: "Est. 2015")
}




