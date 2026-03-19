import Foundation
import SwiftUI

@MainActor
final class WeatherManager: ObservableObject {
    @Published var forecast: FestivalWeatherForecast?
    @Published var isFutureForecastVisible = false

    private let weatherService: FestivalWeatherService

    init(weatherService: FestivalWeatherService = .shared) {
        self.weatherService = weatherService
    }

    func getWeather(latitude: Double, longitude: Double) async {
        do {
            forecast = try await weatherService.fetchForecast(latitude: latitude, longitude: longitude)
        } catch {
            forecast = nil
        }
    }

    var currentDay: FestivalWeatherForecast.Day? {
        forecast?.days.first
    }

    var futureDays: [FestivalWeatherForecast.Day] {
        Array(forecast?.days.dropFirst() ?? [])
    }

    var symbol: String {
        forecast?.current?.symbolName ?? currentDay?.symbolName ?? "cloud.fill"
    }

    var temp: String {
        forecast?.current?.temperature ?? "--"
    }

    var highTemp: String {
        currentDay?.tempHigh ?? "--"
    }

    var lowTemp: String {
        currentDay?.tempLow ?? "--"
    }
}
