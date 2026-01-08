import Foundation

// MARK: - Festival Struct
struct Festival: Decodable, Encodable, Identifiable, Hashable {
    var id: Int
    var name: String
    var abbreviation: String
    var address: String?
    var city: String?
    var state: String
    var stateName: String
    var zip: Int?
    var latitude: Double?
    var longitude: Double?
    var phone: String?
    var email: String?
    var dateBegin: String?
    var dateEnd: String?
    var timeBegin: String?
    var timeEnd: String?
    var attendance: Int?
    var established: Int?
    var discontinued: Bool?
    var description: String?
    var website: String?
    var tickets: String?
    var lostAndFound: String?
    var facebook: String?
    var instagram: String?
    var x: String?
    var youtube: String?
    var status: String?
    var modified: Date
    
    var festival_dates: [FestivalDate]?

    // Include the join data from the festival_tags table.
    var festival_tags: [FestivalTag]?
    
    // Computed property to extract just the Tag objects
    var tags: [Tag] {
        festival_tags?.compactMap { $0.tags } ?? []
    }
    
    // Computed property to convert dateBegin string to Date
    var dateBeginDate: Date? {
        guard let dateBegin = dateBegin else { return nil }
        return convertStringToDate(dateString: dateBegin)
    }

    // Computed property to convert dateEnd string to Date
    var dateEndDate: Date? {
        guard let dateEnd = dateEnd else { return nil }
        return convertStringToDate(dateString: dateEnd)
    }

    // Computed property to convert timeBegin string to Date
    var timeBeginDate: Date? {
        guard let timeBegin = timeBegin else { return nil }
        return convertStringToTime(timeString: timeBegin)
    }

    // Computed property to convert timeEnd string to Date
    var timeEndDate: Date? {
        guard let timeEnd = timeEnd else { return nil }
        return convertStringToTime(timeString: timeEnd)
    }
    
    // Computed property to determine the festival's status
//    var festivalStatus: FestivalStatus {
//        guard let dateBegin = dateBeginDate, let dateEnd = dateEndDate else { return .inactive }
//        let currentDate = Date()
//
//        if currentDate >= dateBegin && currentDate <= dateEnd {
//            return .active
//        } else if currentDate < dateBegin {
//            return .upcoming
//        } else {
//            return .inactive
//        }
//    }
    var festivalStatus: FestivalStatus {
        if discontinued ?? false { return .discontinued }
        guard let dateBegin = dateBeginDate, let dateEnd = dateEndDate else { return .inactive }
        let now = Date()
        if now >= dateBegin && now <= dateEnd { return .active }
        if now < dateBegin { return .upcoming }
        return .inactive
    }
    
    // Computed property to determine number of days until festival starts
//    var daysUntilStart: String {
//        guard let dateBegin = dateBeginDate else { return "" }
//        let calendar = Calendar.current
//        let startOfToday = calendar.startOfDay(for: Date())
//        let startOfBegin = calendar.startOfDay(for: dateBegin)
//        let days = calendar.dateComponents([.day], from: startOfToday, to: startOfBegin).day ?? 0
//        return "\(days)"
//    }
    var daysUntilStart: Int {
        guard let dateBegin = dateBeginDate else { return 0 }
        let calendar = Calendar.current
        let startOfToday = calendar.startOfDay(for: Date())
        let startOfBegin = calendar.startOfDay(for: dateBegin)
        return calendar.dateComponents([.day], from: startOfToday, to: startOfBegin).day ?? 0
    }
    
//    var daysUntilStart: String {
//        guard let dateBegin = dateBeginDate else { return "" }
//        let currentDate = Date()
//
//        let daysUntilStart = Calendar.current.dateComponents([.day], from: currentDate, to: dateBegin).day ?? 0
//        
//        return "\(daysUntilStart)"
//    }
}

// MARK: - Sample Festival
// Extension to provide a sample instance of Festival for use in SwiftUI previews and testing.
extension Festival {
    static var sample: Festival {
        // Create some sample Tag objects:
        let sampleTag1 = Tag(id: 1, name: "Jousting")
        let sampleTag2 = Tag(id: 2, name: "Camping")
        let sampleTag3 = Tag(id: 3, name: "Live Music")
        
        // Wrap them in FestivalTag entries (the join records)
        let festivalTag1 = FestivalTag(festivalID: 1, featureID: 1, tags: sampleTag1)
        let festivalTag2 = FestivalTag(festivalID: 1, featureID: 2, tags: sampleTag2)
        let festivalTag3 = FestivalTag(festivalID: 1, featureID: 3, tags: sampleTag3)
        
        let festival = Festival(
            id: 1,
            name: "Texas Renaissance Festival",
            abbreviation: "TRF",
//            abbreviation: "AZRF",
            address: "21778 FM 1774",
            city: "Todd Mission",
            state: "TX",
//            state: "AZ",
            stateName: "Texas",
            zip: 77363,
            latitude: 30.25902,
            longitude: -95.83062,
            phone: "1234567890",
            email: "info@texrenfest.com",
            dateBegin: "2025-10-26", // Ensure format matches expected input.
            dateEnd: "2025-12-01", // Ensure format matches expected input.
            timeBegin: "09:00:00", // Ensure format matches expected input.
            timeEnd: "20:00:00", // Ensure format matches expected input.
            attendance: 500000,
            established: 1974,
            discontinued: false,
            description: "Huzzah and welcome to the Texas Renaissance Festival, a grand spectacle that transports visitors to an era of chivalry, merriment, and enchantment. Nestled in the heart of Texas, we are the largest and most acclaimed Renaissance-themed attraction in the United States.",
            website: "https://www.texrenfest.com",
            tickets: "https://www.texrenfest.com/tickets",
//            lostAndFound: "https://www.texrenfest.com/lost-and-found",
            facebook: "texrenfest",
            instagram: "texrenfest",
            x: "texrenfest",
            youtube: "texasrenaissancefestival3257",
            status: "Active",
            modified: Date(),
            festival_tags: [festivalTag1, festivalTag2, festivalTag3]
        )
        return festival
    }
}

// MARK: - Festival Enumerations
enum FestivalStatus: String {
    case active = "Active"
    case upcoming = "Upcoming"
    case inactive = "Inactive"
    case discontinued = "Discontinued"
}

// MARK: - Helper Functions
// Helper function to convert date string to Date
func convertStringToDate(dateString: String) -> Date? {
    let dateFormatter = DateFormatter()
    dateFormatter.dateFormat = "yyyy-MM-dd" // Adjust based on your date format
    return dateFormatter.date(from: dateString)
}

// Helper function to convert time string to Date
func convertStringToTime(timeString: String) -> Date? {
    let timeFormatter = DateFormatter()
    timeFormatter.dateFormat = "HH:mm:ss" // The format your time string is in
    return timeFormatter.date(from: timeString)
}

//private enum FestivalFormatters {
//    static let date: DateFormatter = {
//        let f = DateFormatter()
//        f.calendar = Calendar(identifier: .gregorian)
//        f.locale = Locale(identifier: "en_US_POSIX")
//        f.timeZone = TimeZone(secondsFromGMT: 0)
//        f.dateFormat = "yyyy-MM-dd"
//        return f
//    }()
//
//    static let time: DateFormatter = {
//        let f = DateFormatter()
//        f.calendar = Calendar(identifier: .gregorian)
//        f.locale = Locale(identifier: "en_US_POSIX")
//        f.timeZone = TimeZone(secondsFromGMT: 0)
//        f.dateFormat = "HH:mm:ss"
//        return f
//    }()
//}
//
//func convertStringToDate(dateString: String) -> Date? {
//    FestivalFormatters.date.date(from: dateString)
//}
//
//func convertStringToTime(timeString: String) -> Date? {
//    FestivalFormatters.time.date(from: timeString)
//}

struct FestivalTag: Codable, Hashable {
    let festivalID: Int
    let featureID: Int
    let tags: Tag
}

struct FestivalDate: Identifiable, Codable, Hashable {
  let id: Int
  let festivalId: Int
  let startDate: Date
  let endDate: Date

  enum CodingKeys: String, CodingKey {
    case id
    case festivalId = "festival_id"
    case startDate  = "start_date"
    case endDate    = "end_date"
  }
}
