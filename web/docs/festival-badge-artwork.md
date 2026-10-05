# Festival badge artwork

Admins can open **Badge Gallery** from Settings to review every custom medal,
including unearned artwork. Each festival with a `badgeKey` also exposes
**View Festival Badge** in its menu, available to signed-out visitors. Both use
the existing detail renderer in preview mode and hide attendance years/dates.
Previewing never awards a badge or submits a check-in. Back and Escape return to
the gallery or festival where the preview opened.

Store one transparent original per festival in the public `renfo-assets` R2 bucket,
under `badges/`. Use versioned filenames; a replacement gets a new version rather
than overwriting a cached original.

Image Transformations is enabled for `renfo.app`, with sources restricted to this
zone. The renderer requests two fixed widths: 276 pixels for the 92-pixel collection
badge and 780 pixels for the 260-pixel detail badge. These support displays up to
3x density without generating a different request for every device. `format=auto`
negotiates the delivery format. `onerror=redirect` falls back to the original on
transformation errors; unavailable artwork falls back to the festival logo.

Keep the polished silver hexagonal rim, frontal framing, upper-left lighting,
transparent margins, and enamel depth consistent. Adapt each festival's identity
inside the rim. Check all inscriptions against the source and review collection
and detail sizes before publishing. Keep attendance years outside the artwork.

The Images Free plan includes 5,000 unique transformations per month. Repeated
requests with the same parameters count once per month; each custom
badges uses at most two parameter combinations. R2 storage is billed separately.
See https://developers.cloudflare.com/images/pricing/.

Assignments belong to the API catalog in `api/lib/badge-artwork.js`. The badge
collection and successful check-in responses include an optional `festival.badgeKey`;
the web renderer consumes it without knowing festival IDs. To add artwork, upload
one versioned original to R2, add its festival ID and key to the API catalog, and
deploy the API. No frontend change or database migration is required. Festivals
without an assignment use the logo fallback. Existing iOS clients can ignore the
optional field. The committed originals
serve as reproducible source assets and browser-test fixtures, not pre-cached app
shell downloads. Do not add separate resized source files.

Maryland's source identity is the festival logo at `festivals/7/logo.2d24b4553056.png`
in R2. Preserve the goblet, jeweled crown, heart, oak leaves, and exact motto
`LET MERRIMENT ABOUND` when revising its medal. Its original is
`badges/maryland-enamel-v1.png`.

Maryland generation brief (built-in imagegen): adapt the source identity into the
Sherwood medal's frontal silver hexagonal silhouette, polished bevel, upper-left
lighting, recessed burgundy/navy enamel, and raised metallic outlines. Preserve
the goblet, crown with ermine trim, red heart, oak leaves, and exact festival name
and motto. Use transparent margins, no attendance years, no ivory disk, and no
external floor shadow.

## Batch 1

| Festival                        | ID  | Original                             | Source identity                                                                                                         |
| ------------------------------- | --- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Alabama Renaissance Faire       | 84  | `badges/alabama-enamel-v1.png`       | `festivals/84/logo.d8f7e197abdc.png`; crimson fleur-de-lis, crossed floral staffs, exact festival name                  |
| Selma Renaissance Faire         | 82  | `badges/selma-enamel-v1.png`         | `festivals/82/logo.9f2571d755e8.png`; mounted jouster, red horse, shield, `The Selma` and `Renaissance Faire` lettering |
| Winds of Time                   | 85  | `badges/winds-of-time-enamel-v1.png` | `festivals/85/logo.9534f5c469e7.png`; monochrome Roman-numeral clock, radial swords, gothic lettering and `Foundation`  |
| Clayshire Castle Medieval Faire | 77  | `badges/clayshire-enamel-v1.png`     | `festivals/77/logo.abe139ece16c.png`; navy-and-white castle crest, three fleur-de-lis, `Clayshire Castle` scroll        |
| Topeka Renaissance Festival     | 81  | `badges/topeka-enamel-v1.png`        | `festivals/81/logo.e85072aef8b4.png`; parchment, crossed axes, circular knotwork and radial emblem, exact festival name |

These originals use the Sherwood medal as the craftsmanship reference, with
the common silver rim and each festival's existing palette and insignia.

Pennsylvania's source identity is `festivals/30/logo.15396ffc61bb.png` in R2.
Its original is `badges/pennsylvania-enamel-v1.png`. Preserve the gold `PRF`
lettering and amber fleur-de-lis/sunburst ornament. The built-in imagegen brief
uses that logo as the identity reference and Sherwood as the style reference:
frontal silver hexagonal rim, upper-left lighting, raised gold insignia over
burgundy enamel, exact inscriptions `Pennsylvania` and `Renaissance Faire`,
transparent margins, no attendance years, ivory circle, or external floor shadow.

Arkansas's source identity is `festivals/34/logo.3d70ecbf02c5.png` in R2.
Its original is `badges/arkansas-enamel-v1.png`. The built-in imagegen brief
adapts the logo's two burgundy dragons and mounted knight with `AR` shield into
Sherwood's frontal silver hexagonal rim, with green recessed enamel, raised gold
contours, upper-left lighting, and exact inscriptions `Arkansas` and
`Renaissance Festival`. Keep transparent margins and no attendance years,
ivory circle, or external floor shadow.

Scarborough's source identity is `festivals/3/logo.ffd47641bbb8.png` in R2.
Its original is `badges/scarborough-enamel-v1.png`. The built-in imagegen brief
preserves the gold rampant lion on a purple shield, jeweled crown and crossed
swords, with exact `Scarborough`, `Renaissance Festival`, and `EST. 1980`
inscriptions. Match Sherwood's frontal silver hexagonal bevel, upper-left lighting,
and raised enamel relief, using royal purple behind the heraldry. Keep transparent
margins and no attendance years, ivory circle, or external floor shadow.

Louisiana's source identity is `festivals/17/logo.d8cfe9c05108.png` in R2.
Its original is `badges/louisiana-enamel-v1.png`. The built-in imagegen brief
preserves the gold fleur-de-lis crown, crossed silver swords, crenellated shield,
and green/purple/red/gold quartered harlequin panels with exact `Louisiana` and
`RenFest` lettering. Match Sherwood's frontal silver hexagonal bevel, upper-left
lighting, and raised enamel relief over a deep blue interior. Keep transparent
margins and no attendance years, ivory circle, or external floor shadow.

## Batch 2

| Festival                                 | ID  | Original                                   | Source identity                                                                                                      |
| ---------------------------------------- | --- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Forest of Fae                            | 83  | `badges/forest-of-fae-enamel-v1.png`       | `festivals/83/logo.29a005495f36.jpg`; interlaced tree of life, leafy wreath, festival name                           |
| North Mississippi Renaissance Festival   | 86  | `badges/north-mississippi-enamel-v1.png`   | `festivals/86/logo.b6a5b12124e6.png`; sword, heraldic supporters, green/gold scrolls and original Faire lettering    |
| Sparta NJ Rennaisance Festival           | 78  | `badges/sparta-enamel-v1.png`              | `festivals/78/logo.86d003a77675.jpg`; quartered shield, gold lions/fleur-de-lis/bird, ivy and Sparta RenFaire scroll |
| NY Capital District Rennaisance Festival | 80  | `badges/ny-capital-district-enamel-v1.png` | `festivals/80/logo.93815d464f42.png`; red lettering and apple pierced by an arrow                                    |
| Sterling Renaissance Festival            | 25  | `badges/sterling-enamel-v1.png`            | `festivals/25/logo.64235bb6565b.png`; red Tudor rose, pale inner petals, green leaves; no lettering added            |

## Batch 3

| Festival                               | ID  | Original                                    | Source identity                                                                                                          |
| -------------------------------------- | --- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Ocean State Rennaisance Faire          | 79  | `badges/ocean-state-enamel-v1.png`          | `festivals/79/logo.7b77eb50d86b.png`; gold R/flagstaff, teal Ocean State banner, Renaissance Faire lettering             |
| Washington Midsummer Renaissance Faire | 61  | `badges/washington-midsummer-enamel-v1.png` | `festivals/61/logo.4605820f5e1e.png`; curled red and white Tudor rose, olive leaves and gold seed disk                   |
| Bristol Renaissance Faire              | 39  | `badges/bristol-enamel-v1.png`              | `festivals/39/logo.85460ff921b3.png`; burgundy sun face, alternating rays and circular festival name                     |
| Arizona Renaissance Festival           | 19  | `badges/arizona-enamel-v1.png`              | `festivals/19/logo.569e7b48162c.png`; mounted armored knight with red/green tunic and upright lance, purple/gold palette |
| Northern California Renaissance Faire  | 36  | `badges/northern-california-enamel-v1.png`  | `festivals/36/logo.cfee3d839630.png`; monochrome ornate lettering, crown, crossed spears and curled ribbons              |

Arizona's stored logo is seasonal anniversary art. Its permanent medal retains
the knight and palette, replaces the temporary season lettering with the festival
name, and omits the anniversary number.

## Batch 4

| Festival                      | ID  | Original                           | Source identity                                                                                                       |
| ----------------------------- | --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Connecticut Renaissance Faire | 10  | `badges/connecticut-enamel-v1.png` | `festivals/10/logo.40394343c2b0.png`; black unicorn C silhouette, diamond eye, segmented circular ring                |
| Delaware Renaissance Faire    | 12  | `badges/delaware-enamel-v1.png`    | `festivals/12/logo.7af7ec3fd919.png`; sage Celtic knotwork and central peach flower, exact festival name              |
| Florida Renaissance Festival  | 14  | `badges/florida-enamel-v1.png`     | `festivals/14/logo.1f6f0c246e97.png`; illuminated red R/vines, green state name, blue F/Festival and colored diamonds |
| Georgia Renaissance Festival  | 15  | `badges/georgia-enamel-v1.png`     | `festivals/15/logo.b670f7e7dbbf.png`; friendly green dragon mascot, yellow eyes, white horns, purple spikes           |
| Idaho Renaissance Faire       | 41  | `badges/idaho-enamel-v1.png`       | `festivals/41/logo.3070beb396dd.png`; green shield, tree and swirling roots, pale-blue sky and Idaho Ren Fair script  |

## Batch 5

| Festival                               | ID  | Original                                 | Source identity                                                                                                             |
| -------------------------------------- | --- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Olde English Faire                     | 42  | `badges/olde-english-enamel-v1.png`      | `festivals/42/logo.57a01dc4b61c.png`; Stronghold castle courtyard and green blackletter venue name                          |
| Southern Indiana Renaissance Faire     | 43  | `badges/southern-indiana-enamel-v1.png`  | `festivals/43/logo.06ba08aa5ebd.png`; red rampant lion with blue claws/tongue, gold field and red heraldic bands            |
| The Renaissance Faire at Sleepy Hollow | 16  | `badges/sleepy-hollow-enamel-v1.png`     | `festivals/16/logo.9111a14c2dd6.png`; mounted armored jouster, striped lance, amber palette and Renaissance Faire lettering |
| Kansas City Renaissance Festival       | 44  | `badges/kansas-city-enamel-v1.png`       | `festivals/44/logo.c665b7cdc670.png`; monochrome castle/flags and ornate festival/venue lettering                           |
| Kentucky Highland Renaissance Festival | 45  | `badges/kentucky-highland-enamel-v1.png` | `festivals/45/logo.e9abe27cad99.png`; armored mounted knight, exact festival name and Since 2006 founding inscription       |

Sleepy Hollow's permanent artwork omits the temporary 17th Annual text and adds
its venue name. Southern Indiana's cropped source is reinterpreted as intact
heraldry. Kentucky's founding year is retained; attendance years remain separate.

## Batch 6

| Festival                              | ID  | Original                                | Source identity                                                                                                             |
| ------------------------------------- | --- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| King Richard's Faire                  | 20  | `badges/king-richards-enamel-v1.png`    | `festivals/20/logo.c90812825584.png`; golden crowned king head and red stacked festival name                                |
| Michigan Renaissance Festival         | 21  | `badges/michigan-enamel-v1.png`         | `festivals/21/logo.32166f8fd6f1.png`; white rearing unicorn on black shield, oak/flower ornament and state/festival scrolls |
| Minnesota Renaissance Festival        | 22  | `badges/minnesota-enamel-v1.png`        | `festivals/22/logo.79a5c22c2f63.png`; same heraldic identity as Michigan with Minnesota state scroll                        |
| Central Missouri Renaissance Festival | 47  | `badges/central-missouri-enamel-v1.png` | `festivals/47/logo.ac64bbce096b.png`; lion/griffin supporters, helmet, red/blue shield, gold fleur-de-lis and CMRF banner   |
| Age of Chivalry                       | 23  | `badges/age-of-chivalry-enamel-v1.png`  | `festivals/23/logo.ae3c6577cbd5.png`; calligraphic title and Renaissance Festival ribbon                                    |

Minnesota adapts the Michigan medal composition because their source identities
share the same unicorn crest; its state inscription remains distinct.

## Batch 7

| Festival                        | ID  | Original                             | Source identity                                                                                           |
| ------------------------------- | --- | ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| New Hampshire Renaissance Faire | 50  | `badges/new-hampshire-enamel-v1.png` | `festivals/50/logo.0701deb694c9.png`; blue/yellow tent, maple-leaf pennant, N.H.R.F. ribbon and Est. 2005 |
| New Jersey Renaissance Faire    | 51  | `badges/new-jersey-enamel-v1.png`    | `festivals/51/logo.bd03729a4859.png`; blue lion supporters, yellow NJ shield and sunburst                 |
| Santa Fe Renaissance Faire      | 52  | `badges/santa-fe-enamel-v1.png`      | `festivals/52/logo.255fd9a1ccaa.png`; red bird silhouette and circular outline                            |
| New York Renaissance Faire      | 24  | `badges/new-york-enamel-v1.png`      | `festivals/24/logo.67de6a9fada3.png`; human-faced golden sun, wavy rays and purple lettering              |
| Carolina Renaissance Festival   | 26  | `badges/carolina-enamel-v1.png`      | `festivals/26/logo.520d0d912bf8.png`; magenta illuminated R, teal/navy field and Huzzah ribbon            |

Carolina keeps the primary wordmark and Huzzah ribbon; the small artisan-marketplace subtitle is omitted for badge-size legibility.

## Batch 8

| Festival                       | ID  | Original                                    | Source identity                                                                                                                     |
| ------------------------------ | --- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Ohio Renaissance Festival      | 28  | `badges/ohio-enamel-v1.png`                 | `festivals/28/logo.2711a68fc4d6.png`; amber mounted jouster silhouette and left-pointing lance                                      |
| Medieval Fair of Norman        | 29  | `badges/medieval-fair-norman-enamel-v1.png` | `festivals/29/logo.fb12cd4b7bf9.png`; white unicorns, gold castle gate, crown and flowers on green/blue heraldry                    |
| Upstate Renaissance Faire      | 56  | `badges/upstate-enamel-v1.png`              | `festivals/56/logo.a683a51c8406.png`; pink blossom, pale stars, plumed knight and green/gold lettering                              |
| Siouxland Renaissance Festival | 57  | `badges/siouxland-enamel-v1.png`            | `festivals/57/logo.cb7c40a5a604.png`; quartered yellow/black shield, jester hat, swords, masks, griffin and Play in the Past ribbon |
| Tennessee Renaissance Festival | 58  | `badges/tennessee-enamel-v1.png`            | `festivals/58/logo.bfe490b8a99b.png`; black mounted knight, turquoise castles, red three-star shield and pennant                    |

## Batch 9

| Festival                  | ID  | Original                                  | Source identity                                                                                                       |
| ------------------------- | --- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Faire of Champions        | 4   | `badges/faire-of-champions-enamel-v1.png` | `festivals/4/logo.20d2a6c28e5b.png`; jeweled crown, black shield, riveted silver Y and three gold clovers             |
| Utah Renaissance Faire    | 59  | `badges/utah-enamel-v1.png`               | `festivals/59/logo.7eeed9ce1915.png`; illuminated black R, red/blue flourishes, gold panel and green Utah inscription |
| Vermont Renaissance Faire | 60  | `badges/vermont-enamel-v1.png`            | `festivals/60/logo.183fb24e291e.png`; notched shield with green mountain peaks and three white stars on blue sky      |
| Brevard Renaissance Fair  | 68  | `badges/brevard-enamel-v1.png`            | `festivals/68/logo.3a0d7584116d.png`; yellow royal crown and purple field                                             |
| Renaissance Cruise        | 67  | `badges/renaissance-cruise-enamel-v1.png` | `festivals/67/logo.f03eea63a646.png`; teal/cream cruise ship, palms, amber sunset and stylized waves                  |

## Batch 10

| Festival                         | ID  | Original                                             | Source identity                                                                                                                               |
| -------------------------------- | --- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Sarasota Medieval Fair           | 75  | `badges/sarasota-enamel-v1.png`                      | `festivals/75/logo.d2205ab7c2ea.png`; wood-grain shield, riveted silver edges, crossed swords and gold wordmark; seasonal anniversary omitted |
| St. Petersburg Renaissance Faire | 66  | `badges/st-petersburg-enamel-v1.png`                 | `festivals/66/logo.eb6d6845ed8f.png`; angular amber lion head and dark spiked mane                                                            |
| Thornshire Renaissance Faire     | 71  | `badges/thornshire-enamel-v1.png`                    | `festivals/71/logo.56b7cf04f7a5.png`; red calligraphy and yellow rose on blue                                                                 |
| Mid Michigan Enchanted Forest    | 65  | `badges/mid-michigan-enchanted-forest-enamel-v1.png` | `festivals/65/logo.8037ce3a78b8.png`; white unicorn, blue dragon, forest/tree-root shield, ferns and Est. 2008; social icons omitted          |
| Cavern City Renaissance Festival | 64  | `badges/cavern-city-enamel-v1.png`                   | `festivals/64/logo.3b21c797740b.png`; plumed explorer with amber lantern inside brown/blue stalactite cavern                                  |

## Batch 11

| Festival                            | ID  | Original                                  | Source identity                                                                                                                                          |
| ----------------------------------- | --- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tennessee Medieval Faire            | 70  | `badges/tennessee-medieval-enamel-v1.png` | `festivals/70/logo.369928dc9333.png`; gold/red mounted knight, blue rearing horse, orange field and navy lettering band                                  |
| Enchanted Village Renaissance Faire | 76  | `badges/enchanted-village-enamel-v1.png`  | `festivals/76/logo.38523f15d2e5.png`; burgundy medieval wordmark, floral scrolls and sword dividers; Faire and Feast subtitle                            |
| Hynafol                             | 74  | `badges/hynafol-enamel-v1.png`            | `festivals/74/logo.f4ca1c27a26a.png`; three-crown shield and blackletter name; readable official header reference replaces white-on-white stored preview |
| Kerrville Renaissance Festival      | 69  | `badges/kerrville-enamel-v1.png`          | `festivals/69/logo.7cbeac39e3bd.png`; spread-wing eagle, orange stag shield, red-roof castle and crossed weapons; 2025 season omitted                    |
| Piney Woods Faire                   | 72  | `badges/piney-woods-enamel-v1.png`        | `festivals/72/logo.88ba225d650e.png`; three evergreen trees, leafy branches, sword, two lanterns and name scrolls                                        |

Hynafol's identity was checked against its [official header logo](https://hynafol.com/wp-content/uploads/2026/05/HYN-logo-white-hz-1.png). Its three crowns and wordmark are retained; the source festival logo record is unchanged.

## Batch 12

| Festival                        | ID  | Original                                    | Source identity                                                                                                                  |
| ------------------------------- | --- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Whispering Grove Faire          | 73  | `badges/whispering-grove-enamel-v1.png`     | `festivals/73/logo.a8cfdde0cc88.png`; ancient tree with leafy green canopy, braided roots and Celtic knotwork                    |
| Three Barons Renaissance Fair   | 35  | `badges/three-barons-enamel-v1.png`         | `festivals/35/logo.20e9b4477932.png`; green faceted star over sun/moon disk, three pennants and 3 Barons Fair wordmark           |
| Two Rivers Renaissance Faire    | 32  | `badges/two-rivers-enamel-v1.png`           | `festivals/32/logo.00f3ec45ef89.png`; gold griffins with blue wings pouring water, geometric shield and plumed helmet            |
| Koroneburg Renaissance Festival | 33  | `badges/koroneburg-enamel-v1.png`           | `festivals/33/logo.e9f28297ce4f.png`; red blackletter K and flourish on gold shield with green edging                            |
| Renaissance Pleasure Faire      | 8   | `badges/renaissance-pleasure-enamel-v1.png` | `festivals/8/logo.10230d653069.png`; golden sun face and wavy purple rays; adapted New York medal composition with distinct name |

## Batch 13

| Festival                            | ID  | Original                                 | Source identity                                                                                                                   |
| ----------------------------------- | --- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Colorado Renaissance Festival       | 9   | `badges/colorado-enamel-v1.png`          | `festivals/9/logo.d35cc65dde58.png`; silver mounted knight, purple/gold caparison/lance, red plume, crown and checkerboard shield |
| Midsummer Fantasy Renaissance Faire | 11  | `badges/midsummer-fantasy-enamel-v1.png` | `festivals/11/logo.fa1a40a374c2.png`; orange/red phoenix wings and flame curls, upright sword and MFRF initials                   |
| Camelot Days Medieval Festival      | 13  | `badges/camelot-days-enamel-v1.png`      | `festivals/13/logo.e1a5d1cc35f8.png`; stained-glass crowned king, blue/yellow panels and chalice                                  |
| Honokaʻa Renaissance Faire          | 40  | `badges/honokaa-enamel-v1.png`           | `festivals/40/logo.70b7c7f54eb2.png`; red/gold HRF shield, castle, sword and flags; name punctuation retained                     |
| Maine Renaissance Faire             | 18  | `badges/maine-enamel-v1.png`             | `festivals/18/logo.2e5d61f7d78b.png`; black dragon silhouette on yellow shield with purple edge                                   |

## Batch 14

| Festival                         | ID  | Original                            | Source identity                                                                                                            |
| -------------------------------- | --- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Montana Renaissance Festival     | 48  | `badges/montana-enamel-v1.png`      | `festivals/48/logo.4e0cde899ce6.png`; silver visor helmet, burgundy medieval lettering and olive/gold flourish             |
| Renaissance Festival of Nebraska | 49  | `badges/nebraska-enamel-v1.png`     | `festivals/49/logo.279a4abdf513.png`; battlement crown, red shield/silver cross, crossed swords and Nebraska ribbon        |
| North Dakota Renaissance Faire   | 53  | `badges/north-dakota-enamel-v1.png` | `festivals/53/logo.01e5c66c7cd2.png`; mirrored mounted knights, ND shield and crossed swords; monochrome identity retained |
| Great Lakes Medieval Faire       | 27  | `badges/great-lakes-enamel-v1.png`  | `festivals/27/logo.3887cb62a041.png`; purple swallowtail pennant with gold inset border and fleur-de-lis                   |
| Oregon Renaissance Faire         | 54  | `badges/oregon-enamel-v1.png`       | `festivals/54/logo.c5c3a3e4f23f.png`; green dragon curled around black O, spreading wing and coiling tail                  |

## Batch 15

| Festival                           | ID  | Original                                        | Source identity                                                                                                                       |
| ---------------------------------- | --- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Avalon Faire                       | 31  | `badges/avalon-enamel-v1.png`                   | `festivals/31/logo.081200a51152.png`; intersecting Celtic loops and flower tracery; silver relief over emerald enamel                 |
| Virginia Renaissance Faire         | 38  | `badges/virginia-enamel-v1.png`                 | `festivals/38/logo.4ee42f3d38de.png`; red phoenix, sunrise and green hills; long slogan omitted                                       |
| West Virginia Renaissance Festival | 62  | `badges/west-virginia-enamel-v1.png`            | `festivals/62/logo.fe2a28fcb72c.png`; riveted shield with WV RF initials and crossed swords with green/red grips                      |
| Tournament of Knights              | 63  | `badges/tournament-of-knights-enamel-v1.png`    | `festivals/63/logo.ec38000af847.png`; gold mounted jousting knight, shield and purple ribbon; seasonal 7th annual text omitted        |
| Alabama Medieval Fantasy Festival  | 37  | `badges/alabama-medieval-fantasy-enamel-v1.png` | `festivals/37/logo.e93badd6244d.png`; dragon crest, blue helmet, green mantling and Virtute et Labore motto; Kingdom subtitle omitted |

## Batch 16

| Festival                          | ID  | Original                               | Source identity                                                                                                          |
| --------------------------------- | --- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Mississippi Renaissance Festival  | 46  | `badges/mississippi-enamel-v1.png`     | `festivals/46/logo.e1fc30c4a27f.png`; navy rampant dragon on white shield, crown and crossed swords; slogan omitted      |
| Rhode Island Renaissance Faire    | 55  | `badges/rhode-island-enamel-v1.png`    | `festivals/55/logo.73263c941f8d.png`; gold medieval wordmark and divider on brown enamel; no invented festival emblem    |
| Southeast Texas Renaissance Faire | 5   | `badges/southeast-texas-enamel-v1.png` | `festivals/5/logo.63069e4789aa.png`; three silver armored knights, central shield, red field and gold scroll/interlacing |
