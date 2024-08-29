import Foundation

// MARK: - Festival Struct
struct Festival: Decodable, Identifiable, Hashable {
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
    var modified: Date?
    
//    // Computed properties to convert dateBegin and dateEnd strings to Date
//    var dateBeginDate: Date? { convertStringToDate(dateString: dateBegin) }
//    var dateEndDate: Date? { convertStringToDate(dateString: dateEnd) }
//    var timeBeginDate: Date? { convertStringToTime(timeString: timeBegin) }
//    var timeEndDate: Date? { convertStringToTime(timeString: timeEnd) }
    
    // Computed property to convert dateBegin string to Date
    var dateBeginDate: Date? {
        guard let dateBegin = dateBegin else {
            return nil
        }
        return convertStringToDate(dateString: dateBegin)
    }

    // Computed property to convert dateEnd string to Date
    var dateEndDate: Date? {
        guard let dateEnd = dateEnd else {
            return nil
        }
        return convertStringToDate(dateString: dateEnd)
    }

    // Computed property to convert timeBegin string to Date
    var timeBeginDate: Date? {
        guard let timeBegin = timeBegin else {
            return nil
        }
        return convertStringToTime(timeString: timeBegin)
    }

    // Computed property to convert timeEnd string to Date
    var timeEndDate: Date? {
        guard let timeEnd = timeEnd else {
            return nil
        }
        return convertStringToTime(timeString: timeEnd)
    }
    
//    // Computed property to determine the festival's status
//    var festivalStatus: String {
//        guard let dateBegin = dateBeginDate, let dateEnd = dateEndDate else {
//            return "Inactive"
//        }
//        
//        let currentDate = Date()
//        
//        if currentDate >= dateBegin && currentDate <= dateEnd {
//            return "Active"
////        } else if currentDate < dateBegin {
////            return "Upcoming"
//        } else {
//            return "Inactive"
//        }
//    }
    
    // Computed property to determine the festival's status
    var festivalStatus: String {
        guard let dateBegin = dateBeginDate, let dateEnd = dateEndDate else { return "Inactive" }
        let currentDate = Date()
        return (currentDate >= dateBegin && currentDate <= dateEnd) ? "Active" : "Inactive"
    }
    
    // Computed property to determine number of days until festival starts
    var daysUntilStart: String {
        guard let dateBegin = dateBeginDate else { return "TBA" }
        let currentDate = Date()
        if currentDate >= dateBegin { return "0" }
        let daysUntilStart = Calendar.current.dateComponents([.day], from: currentDate, to: dateBegin).day ?? 0
        return "\(daysUntilStart)"
    }
    
//    // Computed property to determine number of days until festival starts
//    var daysUntilStart: String {
//        guard let dateBegin = dateBeginDate, let dateEnd = dateEndDate else {
//            return "TBA"
//        }
//
//        let currentDate = Date()
//
//        if currentDate >= dateBegin && currentDate <= dateEnd {
//            return "0"
//        } else if currentDate < dateBegin {
//            let daysUntilStart = Calendar.current.dateComponents([.day], from: currentDate, to: dateBegin).day ?? 0
//            return "\(daysUntilStart)"
//        } else {
//            return "TBA"
//        }
//    }
}

// MARK: - Sample Festival
// Extension to provide a sample instance of Festival for use in SwiftUI previews and testing.
extension Festival {
    static var sample: Festival {
        let festival = Festival(
            id: 1,
            name: "Texas Renaissance Festival",
            abbreviation: "TRF",
            address: "21778 FM 1774",
            city: "Todd Mission",
            state: "TX",
            stateName: "Texas",
            zip: 77363,
            latitude: 30.25902,
            longitude: -95.83062,
            phone: "1234567890",
            email: "info@texrenfest.com",
            dateBegin: "2024-10-12", // Ensure format matches expected input.
            dateEnd: "2024-12-01", // Ensure format matches expected input.
            timeBegin: "09:00:00", // Ensure format matches expected input.
            timeEnd: "20:00:00", // Ensure format matches expected input.
            established: 1974,
            discontinued: false,
            description: "The Texas Renaissance Festival is an annual Renaissance fair located in Todd Mission, Texas.",
            website: "https://www.texrenfest.com",
            tickets: "https://www.texrenfest.com/tickets",
            lostAndFound: "https://www.texrenfest.com/lost-and-found",
            facebook: "texrenfest",
            instagram: "texrenfest",
            x: "texrenfest",
            youtube: "texasrenaissancefestival3257",
            status: "Active",
            modified: Date()
        )
        return festival
    }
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
