# Monitoring pilot: first-source smoke check

## Catalog source inventory

On November 25, 2026, a local probe checked the saved website of all 88 live
festivals. The check followed at most two redirects on the same host (with or
without `www`) and applied the monitor's 4 MiB body limit. It found 79 reachable
pages suitable for initial fingerprinting. This verifies retrieval from the
probe environment. Organizer ownership, supported fields, and Cloudflare CPU
headroom still require source-specific verification.

| Renfo festival | Source gap |
| --- | --- |
| Southeast Texas Renaissance Faire | Saved site returned a redirect outside the probe's allowed target. |
| Age of Chivalry | Saved site returned HTTP 403. Clark County has published prior event notices. |
| Mississippi Renaissance Festival | Saved site could not be reached. |
| North Dakota Renaissance Faire | Saved site redirected outside the allowed target. Confirm the relationship to Red River Valley Renaissance Faire before replacing it. |
| Rhode Island Renaissance Faire | No saved website. Resolve the listing's identity before mapping it to another faire's source. |
| Brevard Renaissance Fair | Saved site could not be reached. Space Coast Renaissance Fair is a separate event. |
| Tennessee Medieval Faire | Saved site could not be reached. Cloudflare previously received HTTP 525. |
| Piney Woods Faire | No saved website. |
| North Mississippi Renaissance Festival | No saved website. Historical social links require current organizer verification. |

## Integrated production pilot

The Renaissance Pleasure Faire organizer map image (about 443 KB) and its
source page both captured baselines on their first hosted attempts. They used
8.588 ms and 3.639 ms of CPU respectively and joined the recurring schedule.
Watching the page flags a changed map link. Watching the image flags changes
at the existing URL. Neither check writes an asset to R2.

The next four sources passed the hosted pilot and joined the daily schedule.
Renaissance Pleasure Faire used 6.556 ms CPU, New York 4.777 ms, Bristol
8.119 ms, and Clayshire Castle 3.110 ms. Each recorded its baseline on the first
attempt. This brought production to eight organizer schedule sources.

After streaming fingerprints and combining due selection with the job claim,
the hosted follow-up captured all three baselines on the first attempt. Ohio
used 7.060 ms CPU, Nebraska 8.051 ms, and New Hampshire 6.251 ms. The initial
recurring configuration includes those organizer homepages and Maryland.
It records source fingerprints without submitting catalog changes.

On November 25, 2026, the production Worker checked the Maryland Renaissance
Festival organizer homepage and stored one completed baseline in the Supabase
journal on its first attempt. The Cloudflare analytics window for that minute
contained one successful cron invocation with 12.555 ms of CPU time. That
exceeded the currently documented Workers Free cron budget of 10 ms.

The temporary one-minute cron was removed and the source runner was disabled
after the pilot. The public festival endpoint returned HTTP 200 afterward.
The pilot submitted no proposals. Keep the cron off until representative
hosted checks reliably fit the CPU budget.

## Earlier organizer source check

Checked 2026-09-26 (America/Chicago). This was a read-only check of the five
proposed pilot festivals' official websites against live Renfo seasons, not a
complete search across all social accounts. No bot-authenticated proposals or
monitoring records were created. The hosted runner is not enabled.

| Festival ID | Official source | Finding compared with Renfo | Action |
| --- | --- | --- | --- |
| 1 | [Texas Renaissance Festival](https://www.texrenfest.com/) | Oct 10–Nov 29, 2026 matches existing season. Website explicitly includes weekends and Thanksgiving Friday; admission hours and entry cutoff are available. | Do not create another season. Opening-day enrichment can be proposed after timezone verification. |
| 2 | [Sherwood Forest Faire](https://www.sherwoodforestfaire.com/) | Mar 6–Apr 25, 2027 matches existing season; March 19 is an additional Friday. Closing time is described as dusk. | Do not create another season or convert dusk into an invented clock time. |
| 3 | [Scarborough Renaissance Festival](https://www.srfestival.com/) | Apr 10–May 31, 2027 matches existing season. The same page promotes a differently named autumn event. | Keep the other event separate; do not mistake its dates/hours for the renaissance festival. |
| 70 | [Tennessee Medieval Faire](https://tmfaire.com/medieval-faire) | Website retrieval timed out; existing imported Oct 2024–Oct 2025 range is anomalous. | Requires further authoritative evidence; preserve history. |
| 77 | [Clayshire Castle Medieval Faire](https://www.clayshirecastle.com/medieval-faire.html) | Sept 26–27, 2026 matches existing season. Saturday and Sunday have different closing hours. | Do not create another season. Separate opening records are appropriate after venue/timezone verification. |

Summary: five considered; five first-source retrievals attempted; four readable
official sources; four already-known ranges; one unavailable source/anomalous
range; zero new season ranges discovered in this limited check; zero proposals;
zero published changes. This validates why checking existing season history,
handling unknown closing times, and distinguishing related events are necessary.
