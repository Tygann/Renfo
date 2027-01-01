import Foundation

actor FestivalWeatherService {
    static let shared = FestivalWeatherService()

    private struct CachedEntry {
        let forecast: FestivalWeatherForecast
        let expiresAt: Date
    }

    private struct WeatherResponsePayload: Decodable {
        let currentWeather: CurrentWeatherPayload?
        let forecastDaily: ForecastDailyPayload?
    }

    private struct CurrentWeatherPayload: Decodable {
        let temperature: Double?
        let conditionCode: String?
        let metadata: UnitsMetadata?
    }

    private struct ForecastDailyPayload: Decodable {
        let metadata: UnitsMetadata?
        let days: [ForecastDayPayload]?
    }

    private struct UnitsMetadata: Decodable {
        let units: String?
    }

    private struct ForecastDayPayload: Decodable {
        let forecastStart: String?
        let temperatureMax: Double?
        let temperatureMin: Double?
        let conditionCode: String?
        let precipitationChance: Double?
        let daytimeForecast: ForecastSegmentPayload?
        let overnightForecast: ForecastSegmentPayload?
    }

    private struct ForecastSegmentPayload: Decodable {
        let conditionCode: String?
        let precipitationChance: Double?
        let precipitationType: String?
    }

    private let apiClient: APIClient
    private var cache: [String: CachedEntry] = [:]
    private var inFlight:[String:Task<FestivalWeatherForecast,Error>]=[:]
    private let cacheTTL: TimeInterval = 10 * 60

    init(apiClient: APIClient = .shared) {
        self.apiClient = apiClient
    }

    func fetchForecast(latitude: Double, longitude: Double) async throws -> FestivalWeatherForecast {
        try Task.checkCancellation()
        let key=cacheKey(latitude:latitude,longitude:longitude)
        let now=Date()
        cache=cache.filter { $0.value.expiresAt>now }
        if let cached=cache[key] {return cached.forecast}
        if let pending=inFlight[key] {
            let forecast=try await pending.value
            try Task.checkCancellation()
            return forecast
        }
        let task=Task { [self] in
            defer {inFlight[key]=nil}
            var url=RenfoAPIConfig.weatherURL
            url.append(queryItems:[URLQueryItem(name:"lat",value:String(latitude)),URLQueryItem(name:"lng",value:String(longitude))])
            let response=try await apiClient.request(url:url,cachePolicy:.reloadIgnoringLocalCacheData)
            let payload=try apiClient.decode(WeatherResponsePayload.self,from:response)
            let forecast=mapForecast(from:payload)
            guard !forecast.days.isEmpty else {throw APIError.invalidResponse}
            cache[key]=CachedEntry(forecast:forecast,expiresAt:Date().addingTimeInterval(cacheTTL))
            return forecast
        }
        inFlight[key]=task
        let forecast=try await task.value
        try Task.checkCancellation()
        return forecast
    }

    private func mapForecast(from payload: WeatherResponsePayload) -> FestivalWeatherForecast {
        let units = payload.forecastDaily?.metadata?.units ?? payload.currentWeather?.metadata?.units
        let days = (payload.forecastDaily?.days ?? []).prefix(10).map { day in
            let symbol = symbolName(for: day.conditionCode ?? day.daytimeForecast?.conditionCode)
            let dayId = day.forecastStart ?? UUID().uuidString
            return FestivalWeatherForecast.Day(
                id: dayId,
                dayLabel: formatDayLabel(from: day.forecastStart, fallbackIndex: 0),
                dateLabel: formatDateLabel(from: day.forecastStart),
                symbolName: symbol,
                tempHigh: formatTemperature(day.temperatureMax, units: units),
                tempLow: formatTemperature(day.temperatureMin, units: units),
                precipChancePercent: maxPrecipChance(
                    day.precipitationChance,
                    day.daytimeForecast?.precipitationChance,
                    day.overnightForecast?.precipitationChance
                )
            )
        }

        let current = FestivalWeatherForecast.Current(
            temperature: formatTemperature(payload.currentWeather?.temperature, units: units),
            symbolName: symbolName(for: payload.currentWeather?.conditionCode)
        )

        let normalizedDays = days.enumerated().map { index, day in
            FestivalWeatherForecast.Day(
                id: day.id,
                dayLabel: formatDayLabel(from: day.id, fallbackIndex: index),
                dateLabel: day.dateLabel,
                symbolName: day.symbolName,
                tempHigh: day.tempHigh,
                tempLow: day.tempLow,
                precipChancePercent: day.precipChancePercent
            )
        }

        return FestivalWeatherForecast(current: current, days: normalizedDays)
    }

    private func cacheKey(latitude: Double, longitude: Double) -> String {
        "\(latitude.rounded(toPlaces: 4)),\(longitude.rounded(toPlaces: 4))"
    }

    private func formatTemperature(_ value: Double?, units: String?) -> String {
        guard let value, value.isFinite else { return "--" }
        let normalized = isMetric(units) ? (value * 9 / 5) + 32 : value
        return "\(Int(normalized.rounded()))°"
    }

    private func isMetric(_ units: String?) -> Bool {
        let normalized = String(units ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return ["m", "metric", "si", "c"].contains(normalized)
    }

    private func formatDayLabel(from value: String?, fallbackIndex: Int) -> String {
        guard let date = isoDate(from: value) else {
            return fallbackIndex == 0 ? "Today" : "Day \(fallbackIndex + 1)"
        }
        if Calendar.current.isDateInToday(date) || fallbackIndex == 0 {
            return "Today"
        }
        return date.formatted(.dateTime.weekday(.abbreviated))
    }

    private func formatDateLabel(from value: String?) -> String {
        guard let date = isoDate(from: value) else { return "" }
        return date.formatted(.dateTime.month(.abbreviated).day())
    }

    private func isoDate(from value: String?) -> Date? {
        let raw = String(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard raw.isEmpty == false else { return nil }

        if let date = ISO8601DateFormatter().date(from: raw) {
            return date
        }

        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: raw)
    }

    private func maxPrecipChance(_ values: Double?...) -> Int? {
        let normalized = values.compactMap { value -> Int? in
            guard let value, value.isFinite else { return nil }
            let percent = value <= 1 ? value * 100 : value
            let rounded = Int(percent.rounded())
            return rounded > 0 ? min(100, rounded) : nil
        }
        return normalized.max()
    }

    private func symbolName(for conditionCode: String?) -> String {
        let code = String(conditionCode ?? "").lowercased()
        if code.contains("thunder") || code.contains("storm") { return "cloud.bolt.fill" }
        if code.contains("snow") || code.contains("sleet") || code.contains("hail") { return "snowflake" }
        if code.contains("rain") || code.contains("drizzle") || code.contains("showers") { return "cloud.rain.fill" }
        if code.contains("wind") || code.contains("breezy") { return "wind" }
        if code.contains("fog") || code.contains("haze") || code.contains("smoke") { return "cloud.fog.fill" }
        if code.contains("clear") || code.contains("sunny") { return "sun.max.fill" }
        if code.contains("partly") || code.contains("mostlyclear") { return "cloud.sun.fill" }
        return "cloud.fill"
    }
}

private extension Double {
    func rounded(toPlaces places: Int) -> Double {
        let divisor = pow(10.0, Double(places))
        return (self * divisor).rounded() / divisor
    }
}
