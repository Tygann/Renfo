import Foundation

struct FestivalWeatherForecast: Codable, Hashable {
    struct Current: Codable, Hashable {
        let temperature: String
        let symbolName: String
    }

    struct Day: Codable, Hashable, Identifiable {
        let id: String
        let dayLabel: String
        let dateLabel: String
        let symbolName: String
        let tempHigh: String
        let tempLow: String
        let precipChancePercent: Int?
    }

    let current: Current?
    let days: [Day]
}
