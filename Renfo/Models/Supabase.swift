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
        .select()
        .execute()
        .value
    return festivals
}
