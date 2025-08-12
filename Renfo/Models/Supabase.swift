import Foundation
import Supabase

// MARK: - Supabase Client Information
let supabase = SupabaseClient(
  supabaseURL: URL(string: "https://wtfywbnkrfqnktljvfcj.supabase.co")!,
  supabaseKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind0Znl3Ym5rcmZxbmt0bGp2ZmNqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MjM4NDQzMzAsImV4cCI6MjAzOTQyMDMzMH0.-P8v7xkqzvDS9TcLbZXc4ztBAmIOa7nXpB0knN5lBXU"
)

// MARK: - Supabase Functions
// Function to return the array of Festival objects
func fetchFestivals() async throws -> [Festival] {
    let festivals: [Festival] = try await supabase
        .from("festivals")
//        .select()
//        .select("*, festival_tags(*, tags(*))")
        .select("""
          *,
          festival_tags(*, tags(*)),
          festival_dates(*)
          """)
//        .order(column: "name", ascending: true)
        .execute()
        .value
//    print("Fetched festivals: \(festivals)") // Add this for debugging
    return festivals
}

// Function to update a field in the festivals table
func updateFestival(id: Int, field: String, value: String) async throws {
    try await supabase
        .from("festivals")
        .update([field: value])
        .eq("id", value: id)
        .select()  // Fetch the updated record
        .execute()
}

// Function to retrieve the entire user profile based on the userID
func fetchUserProfile(userID: String) async throws -> UserData {
    let userData: UserData = try await supabase
        .from("profiles")
        .select()
        .eq("id", value: userID)
        .single()  // Expect a single row
        .execute()
        .value
    return userData
}

// Function to update a field in the profiles table
func updateUserProfile(userID: String, field: String, value: String) async throws {
    try await supabase
        .from("profiles")
        .update([field: value])
        .eq("id", value: userID)
        .select()  // Fetch the updated record (optional)
        .execute()
}


//func updateFestival(id: Int, field: String, value: Any) async throws {
//    // Prepare the value to send based on its type
//    var finalValue: Encodable
//    
//    if let dateValue = value as? Date {
//        // Convert Date to String in ISO8601 format (JSON expects Date as a String)
//        let formatter = ISO8601DateFormatter()
//        finalValue = formatter.string(from: dateValue)
//    } else if let stringValue = value as? String {
//        finalValue = stringValue
//    } else if let intValue = value as? Int {
//        finalValue = intValue
//    } else if let boolValue = value as? Bool {
//        finalValue = boolValue
//    } else if let doubleValue = value as? Double {
//        finalValue = doubleValue
//    } else {
//        // If the value is of a type not supported, throw an error
//        throw NSError(domain: "Invalid type", code: 1, userInfo: nil)
//    }
//    
//    // Send the updated field to Supabase as a concrete type
//    try await supabase
//        .from("festivals")
//        .update([field: finalValue])  // Ensure value is either String, Int, etc.
//        .eq("id", value: id)          // Matching the correct festival ID
//        .select()                     // Optionally fetch the updated record
//        .execute()
//}


