import Foundation
import WeatherKit
import SwiftUI

@MainActor
class WeatherManager: ObservableObject {
    @Published var weather: Weather?
    @Published var selectedDate = Date() // Selected date defaults to today
    @Published var isFutureForecastVisible = false // Toggle for showing/hiding future forecast
    
    // Function to fetch weather data for latitude and longitude
    func getWeather(latitude: Double, longitude: Double) async {
        do {
            let weather = try await WeatherService.shared.weather(for: .init(latitude: latitude, longitude: longitude))
            await MainActor.run {
                self.weather = weather
                if let firstDay = weather.dailyForecast.first?.date {
                    self.selectedDate = firstDay
                }
            }
        } catch {
            print("Error fetching weather: \(error)")
            await MainActor.run {
                self.weather = nil
            }
        }
    }
    
    // Returns available forecast dates from daily forecast
    var availableForecastDates: [Date] {
        guard let weather = weather else { return [] }
        return weather.dailyForecast.map { $0.date }
    }
    
    // Returns the forecast for a specific date, including symbol, high, and low temps
    func forecast(for date: Date) -> (symbol: String, highTemp: String, lowTemp: String)? {
        guard let dayForecast = weather?.dailyForecast.first(where: { Calendar.current.isDate($0.date, inSameDayAs: date) }) else {
            return nil
        }
        let highTemp = dayForecast.highTemperature.converted(to: .fahrenheit).value.rounded()
        let lowTemp = dayForecast.lowTemperature.converted(to: .fahrenheit).value.rounded()
        let symbol = dayForecast.symbolName
        return (symbol: symbol, highTemp: "\(Int(highTemp))°", lowTemp: "\(Int(lowTemp))°")
    }
    
    // Current weather icon and temperature
    var symbol: String {
        weather?.currentWeather.symbolName ?? "xmark"
    }
    
    var temp: String {
        guard let temp = weather?.currentWeather.temperature else {
            return "Loading Weather Data"
        }
        let roundedTemp = temp.converted(to: .fahrenheit).value.rounded()
        return "\(Int(roundedTemp))°"
    }
    
    // Today's high and low temperatures
    var highTemp: String {
        guard let highTemp = weather?.dailyForecast.first?.highTemperature else {
            return "N/A"
        }
        let roundedHigh = highTemp.converted(to: .fahrenheit).value.rounded()
        return "\(Int(roundedHigh))°"
    }
    
    var lowTemp: String {
        guard let lowTemp = weather?.dailyForecast.first?.lowTemperature else {
            return "N/A"
        }
        let roundedLow = lowTemp.converted(to: .fahrenheit).value.rounded()
        return "\(Int(roundedLow))°"
    }
    
    // Format date to show "Today", "Saturday", "Sunday", etc.
    func formattedDayLabel(for date: Date) -> String {
        if Calendar.current.isDateInToday(date) {
            return "Today"
        } else {
            let dateFormatter = DateFormatter()
            dateFormatter.dateFormat = "EEEE"
            return dateFormatter.string(from: date)
        }
    }
}
