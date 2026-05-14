import SwiftUI

// MARK: - Festival Badge Detail View
struct FestivalBadgeDetailView: View {
  let festival: Festival
  private let attendanceYears: [Int]
  private let cols = [GridItem(.adaptive(minimum: 110), spacing: 12)]
  
  init(festival: Festival, attendanceYears: [Int]? = nil) {
    self.festival = festival
    self.attendanceYears = attendanceYears ?? Self.mockAttendanceYears(for: festival)
  }
  
  var body: some View {
//    ScrollView {
    VStack(spacing: 24) {
      FestivalBadge(festival: festival)
        .frame(width: 280, height: 280)
        .tilt3D()
      
      Text(festival.name)
        .font(.title3)
        .fontWeight(.semibold)
        .fontDesign(.rounded)
        .multilineTextAlignment(.center)
        .padding(.horizontal)
      
      LazyVGrid(columns: cols, spacing: 12) {
        ForEach(attendanceYears, id: \.self) { year in
          LaurelChip(label: String(year))
          LaurelChip(label: String(year))
          LaurelChip(label: String(year))
        }
      }
      
    }
    .padding()
//    }
  }
  
  private static func mockAttendanceYears(for festival: Festival) -> [Int] {
    let possibleYears = Array(2018...2026)
    let count = festival.id % 4 + 1
    let startIndex = festival.id % max(possibleYears.count - count, 1)
    
    return Array(possibleYears[startIndex..<(startIndex + count)])
  }
}

// MARK: - Preview
#Preview {
  NavigationStack {
    FestivalBadgeDetailView(festival: Festival.sample)
  }
  .environmentObject(DataManager())
}
