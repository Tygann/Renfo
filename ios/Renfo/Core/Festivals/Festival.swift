import CoreLocation
import Foundation

struct Festival: Codable, Identifiable, Hashable {
    var id: Int
    var slug: String?
    var name: String
    var abbreviation: String
    var address: String?
    var city: String?
    var state: String
    var stateName: String
    var zip: String?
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
//    var status: String?  // No longer exists in the db
    var modified: Date
    var placeId: String?
    var logoKey: String?
    var badgeKey: String?
    var mapKey: String?
    var campKey: String?
    var festival_dates: [FestivalDate]?
    var festival_tags: [FestivalTag]?

    var tags: [Tag] {
        festival_tags?.compactMap(\.tags) ?? []
    }

    var coordinate: CLLocationCoordinate2D? {
        guard let latitude, let longitude else { return nil }
        return CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }

    var lat: Double? { latitude }
    var lng: Double? { longitude }

    var subtitle: String {
        [city, state].compactMap { value in
            guard let value else { return nil }
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : trimmed
        }
        .joined(separator: ", ")
    }

    var dateBeginDate: Date? {
        FestivalFormatters.localDate(dateBegin)
    }

    var dateEndDate: Date? {
        FestivalFormatters.localDate(dateEnd)
    }

    var timeBeginDate: Date? {
        FestivalFormatters.time(timeBegin)
    }

    var timeEndDate: Date? {
        FestivalFormatters.time(timeEnd)
    }

    var festivalStatus: FestivalStatus {
//        let explicitStatus = String(status ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
//        if discontinued == true || explicitStatus == "discontinued" {
        if discontinued == true {
            return .discontinued
        }

        let today = Calendar.current.startOfDay(for: Date())
        let startDay = dateBeginDate.map { Calendar.current.startOfDay(for: $0) }
        let endDay = dateEndDate.map { Calendar.current.startOfDay(for: $0) }

        if let startDay, let endDay {
            if today < startDay { return .upcoming }
            if today > endDay { return .inactive }
            return .active
        }

        if let startDay {
            return today < startDay ? .upcoming : .active
        }

        if let endDay {
            return today > endDay ? .inactive : .active
        }

        return .inactive
    }
  
    var festivalStatusText: String {
        switch festivalStatus {
        case .active:
            return "Active"
        case .upcoming:
            return "\(daysUntilStart) \(daysUntilStart == 1 ? "day" : "days")"
        case .inactive:
            return "Inactive"
        case .discontinued:
            return "Discontinued"
        }
    }

    var daysUntilStart: Int {
        guard festivalStatus == .upcoming, let start = dateBeginDate else { return 0 }
        let startOfToday = Calendar.current.startOfDay(for: Date())
        let startOfFestival = Calendar.current.startOfDay(for: start)
        return Calendar.current.dateComponents([.day], from: startOfToday, to: startOfFestival).day ?? 0
    }
}

extension Festival {
    static var sample: Festival {
        let sampleTag1 = Tag(id: 1, name: "Jousting")
        let sampleTag2 = Tag(id: 2, name: "Camping")
        let sampleTag3 = Tag(id: 3, name: "Live Music")

        let festivalTag1 = FestivalTag(festivalID: 1, featureID: 1, tags: sampleTag1)
        let festivalTag2 = FestivalTag(festivalID: 1, featureID: 2, tags: sampleTag2)
        let festivalTag3 = FestivalTag(festivalID: 1, featureID: 3, tags: sampleTag3)

        return Festival(
            id: 1,
            slug: "texas-renaissance-festival-tx",
            name: "Texas Renaissance Festival",
            abbreviation: "TRF",
            address: "21778 FM 1774",
            city: "Todd Mission",
            state: "TX",
            stateName: "Texas",
            zip: "77363",
            latitude: 30.25902,
            longitude: -95.83062,
            phone: "1234567890",
            email: "info@texrenfest.com",
            dateBegin: "2026-1-26",
            dateEnd: "2026-12-01",
            timeBegin: "09:00:00",
            timeEnd: "20:00:00",
            attendance: 500000,
            established: 1974,
            discontinued: false,
            description: "Huzzah and welcome to the Texas Renaissance Festival, a grand spectacle that transports visitors to an era of chivalry, merriment, and enchantment.",
            website: "https://www.texrenfest.com",
            tickets: "https://www.texrenfest.com/tickets",
            lostAndFound: nil,
            facebook: "texrenfest",
            instagram: "texrenfest",
            x: "texrenfest",
            youtube: "texasrenaissancefestival3257",
//            status: "Active",
            modified: Date(),
            placeId: nil,
            logoKey: nil,
            mapKey: nil,
            campKey: nil,
            festival_dates: nil,
            festival_tags: [festivalTag1, festivalTag2, festivalTag3]
        )
    }
}

enum FestivalStatus: String {
    case active = "Active"
    case upcoming = "Upcoming"
    case inactive = "Inactive"
    case discontinued = "Discontinued"
}


/// Shared browse policy: the list and map use the same literal search fields
/// and preference. Filtering never changes the published/cached catalog, so
/// existing details, invitations and check-in eligibility remain independent.
enum FestivalCatalogFilter {
    static let hideDiscontinuedKey = "hideDiscontinuedFestivals"

    static func normalizedQuery(_ query:String)->String {
        query.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
    }

    static func visible(_ festivals:[Festival], query:String, hideDiscontinued:Bool)->[Festival] {
        let q=normalizedQuery(query)
        return festivals.filter { festival in
            if hideDiscontinued && festival.festivalStatus == .discontinued {return false}
            if q.isEmpty {return true}
            // Match the web catalog's contiguous, case-insensitive substring
            // across name, city, state code, full state name and status. Use
            // the native status the user can actually see (not its countdown).
            let raw=festival.state.trimmingCharacters(in:.whitespacesAndNewlines)
            let code=stateNames[raw.uppercased()] != nil ? raw.uppercased() : stateCodes[raw.lowercased()] ?? raw
            let name=stateNames[code] ?? festival.stateName
            let hay=[festival.name,festival.city ?? "",code,name,festival.festivalStatus.rawValue].joined(separator:" ").lowercased()
            return hay.contains(q)
        }
    }

    // The public feed may omit stateName for old cached festivals. Keep the
    // same US state mapping as web rather than treating the repeated code as
    // the full name. Unknown regions retain their supplied name/code.
    private static let stateNames:[String:String] = [
        "AL":"Alabama", "AK":"Alaska", "AZ":"Arizona", "AR":"Arkansas",
        "CA":"California", "CO":"Colorado", "CT":"Connecticut", "DE":"Delaware",
        "DC":"District of Columbia", "FL":"Florida", "GA":"Georgia", "HI":"Hawaii",
        "ID":"Idaho", "IL":"Illinois", "IN":"Indiana", "IA":"Iowa",
        "KS":"Kansas", "KY":"Kentucky", "LA":"Louisiana", "ME":"Maine",
        "MD":"Maryland", "MA":"Massachusetts", "MI":"Michigan", "MN":"Minnesota",
        "MS":"Mississippi", "MO":"Missouri", "MT":"Montana", "NE":"Nebraska",
        "NV":"Nevada", "NH":"New Hampshire", "NJ":"New Jersey", "NM":"New Mexico",
        "NY":"New York", "NC":"North Carolina", "ND":"North Dakota", "OH":"Ohio",
        "OK":"Oklahoma", "OR":"Oregon", "PA":"Pennsylvania", "RI":"Rhode Island",
        "SC":"South Carolina", "SD":"South Dakota", "TN":"Tennessee", "TX":"Texas",
        "UT":"Utah", "VT":"Vermont", "VA":"Virginia", "WA":"Washington",
        "WV":"West Virginia", "WI":"Wisconsin", "WY":"Wyoming"
    ]
    private static let stateCodes=Dictionary(uniqueKeysWithValues:stateNames.map{($0.value.lowercased(),$0.key)})
}

private enum FestivalFormatters {
    static func localDate(_ value: String?) -> Date? {
        guard let value = value?.trimmingCharacters(in: .whitespacesAndNewlines), value.isEmpty == false else {
            return nil
        }

        let match = value.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression)
        if match != nil {
            let parts = value.split(separator: "-")
            guard parts.count == 3,
                  let year = Int(parts[0]),
                  let month = Int(parts[1]),
                  let day = Int(parts[2]) else {
                return nil
            }
            return Calendar.current.date(from: DateComponents(year: year, month: month, day: day))
        }

        if let date = ISO8601DateFormatter().date(from: value) {
            return date
        }

        return nil
    }

    static func time(_ value: String?) -> Date? {
        guard let value = value?.trimmingCharacters(in: .whitespacesAndNewlines), value.isEmpty == false else {
            return nil
        }

        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "HH:mm:ss"
        return formatter.date(from: value)
    }
}

func convertStringToDate(dateString: String) -> Date? {
    FestivalFormatters.localDate(dateString)
}

func convertStringToTime(timeString: String) -> Date? {
    FestivalFormatters.time(timeString)
}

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
        case startDate = "start_date"
        case endDate = "end_date"
    }
}


// Catalog distance is straight-line distance, not routing or proof of attendance.
// Keep this calculation aligned with the web catalog and separate from check-in.
enum FestivalDistance {
    static func miles(from origin: CLLocationCoordinate2D?, to destination: CLLocationCoordinate2D?) -> Double? {
        guard let origin, let destination,
              CLLocationCoordinate2DIsValid(origin), CLLocationCoordinate2DIsValid(destination) else { return nil }
        let radians = Double.pi / 180
        let latitude = (destination.latitude - origin.latitude) * radians
        let longitude = (destination.longitude - origin.longitude) * radians
        let a = pow(sin(latitude / 2), 2) + cos(origin.latitude * radians) *
            cos(destination.latitude * radians) * pow(sin(longitude / 2), 2)
        let clamped = min(1, max(0, a))
        return 3958.7613 * 2 * atan2(sqrt(clamped), sqrt(1 - clamped))
    }

    static func label(miles: Double?, locale: Locale = .current) -> String? {
        guard let miles, miles.isFinite, miles >= 0 else { return nil }
        let imperial = ["US", "GB", "LR", "MM"].contains(locale.region?.identifier ?? "US")
        let value = imperial ? miles : miles * 1.609344
        let unit = imperial ? "mi" : "km"
        let formatter = NumberFormatter()
        formatter.locale = locale
        formatter.numberStyle = .decimal
        formatter.usesGroupingSeparator = false
        formatter.roundingMode = .halfUp
        formatter.minimumFractionDigits = value < 10 ? 1 : 0
        formatter.maximumFractionDigits = formatter.minimumFractionDigits
        guard let number = formatter.string(from: NSNumber(value: max(value, 0.1))) else { return nil }
        return "\(value < 0.1 ? "<" : "")\(number) \(unit)"
    }

    static func sorted(_ festivals: [Festival], from origin: CLLocationCoordinate2D?) -> [Festival] {
        festivals.map { (festival: $0, distance: miles(from: origin, to: $0.coordinate)) }
            .sorted { lhs, rhs in
                switch (lhs.distance, rhs.distance) {
                case let (a?, b?) where a != b: return a < b
                case (_?, nil): return true
                case (nil, _?): return false
                default:
                    let comparison = lhs.festival.name.localizedCaseInsensitiveCompare(rhs.festival.name)
                    return comparison == .orderedSame ? lhs.festival.id < rhs.festival.id : comparison == .orderedAscending
                }
            }
            .map { $0.festival }
    }
}


// Discovery is advisory, not proof that a visit can be recorded. Keep the
// same one-mile active-festival shortlist as Renfo Web; the authenticated
// check-in endpoint still verifies fresh GPS, schedule and attendance.
struct FestivalNearbyCheckIn: Identifiable {
    let festival: Festival
    let distanceMiles: Double
    var id: Int { festival.id }

    static func hasCheckInLocation(_ festival: Festival) -> Bool {
        guard festival.discontinued != true, let coordinate = festival.coordinate else { return false }
        return CLLocationCoordinate2DIsValid(coordinate)
    }

    static func candidates(_ festivals: [Festival], from origin: CLLocationCoordinate2D) -> [Self] {
        festivals.compactMap { festival in
            guard hasCheckInLocation(festival), festival.festivalStatus == .active,
                  let distance = FestivalDistance.miles(from: origin, to: festival.coordinate),
                  distance.isFinite, distance <= 1 else { return nil }
            return Self(festival: festival, distanceMiles: distance)
        }.sorted { lhs, rhs in
            if lhs.distanceMiles != rhs.distanceMiles { return lhs.distanceMiles < rhs.distanceMiles }
            let comparison = lhs.festival.name.localizedCaseInsensitiveCompare(rhs.festival.name)
            return comparison == .orderedSame ? lhs.id < rhs.id : comparison == .orderedAscending
        }
    }
}
