# Imported schedule review — 2026-09-26

Research-only review of festival 70 and the ten records missing coordinates.
No published records, proposals, or bot monitoring state were written. This is
an evidence queue, not a verified cleanup of all 145 imported seasons. Re-fetch
the current API versions and all openings before preparing a submission.

| ID / festival | Finding from official source | Prepared action |
| --- | --- | --- |
| 70 Tennessee Medieval Faire | [Stored official site](https://tmfaire.com/medieval-faire/) remains unavailable. Renfo's only season spans 2024-10-05 through 2025-10-20. | Hold `6ef31da3-4bf8-4244-8ec9-02497dd6359a` for review; do not shorten or change its year without evidence. |
| 72 Piney Woods Faire | No official website is stored; this pass did not establish an authoritative source for the Huntsville, TX identity. | Resolve identity first. Do not substitute the similarly named Nacogdoches county fair. |
| 77 Clayshire Castle | [Official page](https://www.clayshirecastle.com/medieval-faire.html) confirms September 26–27, 2026; Saturday 10:00–18:00, Sunday 10:00–17:00. | Existing season `c7e7d86a-3e7d-424b-92c6-8182f9aabe50` matches. Candidate enrichment: two distinct opening rows with those hours, after venue/timezone verification. No new season needed. |
| 78 Sparta NJ | [Official page](https://www.spartanjrenfaire.com/) confirms September 5–6, 12–13, 19–20, 2026, 10:00–18:00. | Preserve matching season; six individual openings can be added after venue/timezone verification. Historical enrichment, not a new announcement. |
| 79 Ocean State | [Official page](https://www.osrenfaire.com/) matches August 28–30, 2026 and identifies Saugatucket Park, Wakefield. It distinguishes a pre-faire party. | Verify which dates are general admission versus the party before expanding into openings. |
| 80 NY Capital District | [Stored domain redirects to official replacement](https://www.nycdrf.com/). June 13–14 and 20–21, 2026, 11:00–18:00; Indian Ladder Farms, 342 Altamont Rd. | Matching range; candidate four openings. Record the canonical website for a separate identity-edit review. |
| 81 Topeka | [Official site](https://topekarenfest.com/) announces October 23–25, 2026: Friday Halloween Ball 18:00–22:00, Saturday/Sunday festival 10:00–18:00, Woodshed Event Center, 1901 N. Kansas Ave. Renfo contains only March 20–21, 2026. | A genuinely new **2026 Fall** season candidate. Keep existing spring season `93cd0a5d-6276-4ef4-b823-c1beded58cac`. Do not correct spring into fall. Outside the five-festival bot pilot; no submission made. |
| 82 Selma | [Official website](https://theselmarenfaire.com/) says March 21–22, March 27–28 and April 3–4 under its 2027 heading. [Linked official ticketing](https://theselmarenfaire.ticketspice.com/the-selma-renaissance-faire-iii-2027) lists March 20–21, March 27–28 and April 3–4 in date metadata, but ticket labels use other dates. | Conflict: preserve `ef2e48ca-bd98-4684-9ed2-0bfe10b7a569` (March 20–April 4). Do not choose a source or infer the intended weekend. Requires organizer clarification; no outreach sent. |
| 83 Forest of Fae | [Official homepage](https://forestoffae.com/) returned no extractable announcement text. | Keep existing November 14–22, 2026; browser/social verification remains unresolved. |
| 84 Alabama Renaissance Faire | [Official site](https://www.thealrenfaire.org/) matches October 24–25, 2026: Saturday 10:00–18:00, Sunday 12:00–18:00, free admission, Wilson Park in Florence. | Candidate two openings with different hours and free admission. Treat the separately ticketed feast/tea as distinct events, not daily faire hours. |
| 85 Winds of Time | [Official homepage](https://www.windsoftimefoundation.org/) did not supply a usable dated announcement in this pass. | Keep May 23–25, 2026; do not infer 2027. |

## Submission preparation rules

- Verify venue coordinates and IANA timezone before converting enrichment into
  API-ready proposals. This review did not geocode locations or guess map pins.
- Topeka's full event range includes a special Friday evening event. Use a
  distinct `special_event` row (supported by the current event-type enum),
  and leave completeness partial until the general-admission season boundary
  is resolved. Never claim all days are general admission merely to satisfy
  complete-schedule validation. No age restriction for the entire festival
  should be inferred from its adults-only bar.
- The existing seasonal range is not a continuous opening. Where daily hours
  are known, use one row per day, preserving any existing IDs on re-fetch.
- No source publication dates were verified; keep `publishedAt` null. Access
  date is not announcement date. Historical matching dates are not new editions.
- The earlier [five-festival pilot review](monitoring-pilot-smoke-check.md)
  documents Texas, Sherwood and Scarborough. Their matching dates remain
  evidence for enrichment, not permission to invent next year's dates.
