import Foundation
import SwiftUI

@MainActor
final class WeatherManager: ObservableObject {
    @Published private(set) var forecast: FestivalWeatherForecast?
    @Published private(set) var isLoading=false
    @Published private(set) var failed=false
    private var scope:String?
    private var revision=UUID()
    @Published var isFutureForecastVisible = false

    private let weatherService: FestivalWeatherService

    init(weatherService: FestivalWeatherService = .shared) {
        self.weatherService = weatherService
    }

    func getWeather(latitude: Double, longitude: Double) async {
        guard !Task.isCancelled else{return}
        let key="\(latitude),\(longitude)"
        if scope != key {
            forecast=nil;isFutureForecastVisible=false
            scope=key
        }
        let token=UUID();revision=token
        isLoading=true;failed=false
        defer {if revision==token {isLoading=false}}
        do {
            let fresh=try await weatherService.fetchForecast(latitude:latitude,longitude:longitude)
            guard revision==token,scope==key,!Task.isCancelled else{return}
            forecast=fresh
        } catch {
            guard revision==token,scope==key,!Task.isCancelled else{return}
            // Keep the last successful forecast only for the very same place.
            // The view marks that forecast as stale and offers a retry.
            failed=true
        }
    }

    func matches(_ key:String)->Bool {scope==key}

    func clear() {
        revision=UUID();scope=nil;forecast=nil;failed=false;isLoading=false;isFutureForecastVisible=false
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
