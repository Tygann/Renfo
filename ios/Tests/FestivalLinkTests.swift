import Foundation
@main struct FestivalLinkTests {
    static func main() {
        func link(_ text: String) -> FestivalLink? { FestivalLink(url: URL(string: text)!) }
        precondition(link("renfo://f/42")?.value == "42")
        precondition(link("renfo://account/42") == nil)
        precondition(link("https://www.renfo.app/f/Age-of-Chivalry/")?.value == "age-of-chivalry")
        precondition(link("https://renfo.app/?festival=42")?.matches(id: 42, slug: nil) == true)
        precondition(link("https://renfo.app/f/age%20of%20chivalry")?.value == "age of chivalry")
        precondition(link("https://renfo.app/f/42?festival=17")?.value == "42")
        precondition(link("https://renfo.app/f/test")?.matches(id: 1, slug: " TEST ") == true)
        for value in ["https://evil.test/f/42", "https://renfo.app.evil.test/f/42", "http://renfo.app/f/42", "https://user@renfo.app/f/42", "https://renfo.app:444/f/42", "https://renfo.app/account", "https://renfo.app/f/", "https://renfo.app/f/a/b", "https://renfo.app/f/a%2Fb", "https://renfo.app/f/..", "https://renfo.app/?festival="] {
            precondition(link(value) == nil, value)
        }
        precondition(FestivalLink.shareURL(id: 42, slug: nil).absoluteString == "https://www.renfo.app/f/42")
        precondition(FestivalLink.shareURL(id: 42, slug: " Test ").absoluteString == "https://www.renfo.app/f/test")
        print("PASS: path/query links, slug/ID matching, canonical sharing and rejected external/malformed URLs")
    }
}
