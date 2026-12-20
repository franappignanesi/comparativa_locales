# SHUX Winter Selection Additions

Prices checked on December 19, 2026, for Argentina, before taxes. These are
editorial picks, not an automatic eligibility rule for future refreshes.

## Requested Games

| Game | Steam app | Steam USD | Discount | Note |
| --- | --- | ---: | ---: | --- |
| 007 First Light | 3768760 | 19.99 | 50% | Epic currently costs USD 19.67; included by explicit request |
| ACE COMBAT 8: WINGS OF THEVE | 2288340 | 39.19 | 30% | Humble USD 48.20 |
| Ghost of Tsushima DIRECTOR'S CUT | 2215430 | 24.99 | 50% | Epic USD 29.51; Humble USD 29.52 |
| It Takes Two | 1426210 | 7.99 | 80% | Epic currently costs USD 7.86; included by explicit request |

ACE COMBAT 8 already exists in the live generated catalog, but not in the older
checked-in source/cache. `winter-catalog-additions.json` keeps its verified Steam
identity available after a cache restore, without guessing identifiers elsewhere.

## Five Additional Picks

Criteria: recognizable paid base games, Steam discount above 25%, fresh prices,
at least one priced competing store, Steam strictly cheaper than every priced
competitor in the published catalog, and at most 5% above the recorded Steam low.
Full published history (`/api/history?gameId=...&full=1&region=AR`) was also checked.

| Game | Steam USD | Discount | Recorded Steam Low USD | Above Low | Other Priced Stores, USD |
| --- | ---: | ---: | ---: | ---: | --- |
| METAL GEAR SOLID V: THE PHANTOM PAIN | 8.99 | 40% | 8.99 | 0% | Humble 19.67 |
| Wolfenstein II: The New Colossus | 2.87 | 92% | 2.87 | 0% | GOG 4.67; Humble 5.90 |
| PAYDAY 2 | 0.49 | 90% | 0.48 | 2.08% | Epic 2.45 |
| Crypt of the NecroDancer | 0.69 | 90% | 0.68 | 1.47% | GOG 0.97; Humble 14.75 |
| Before Your Eyes | 0.57 | 90% | 0.56 | 1.79% | Epic 1.96; GOG 4.15; Humble 9.83 |

"Recorded low" means BARATEAM's available history for Steam in this region and
currency, not a guarantee about every sale since launch. A missing/unavailable
store price is not proof that the game is absent from that store. Competitor
prices do not include coupons, memberships or account-specific promotions.

## Sources

- BARATEAM's public regional catalog and full-history endpoints.
- Official Steam appdetails, `cc=ar`, for apps `3768760`, `2288340`, `2215430`,
  `1426210`, `287700`, `612880`, `218620`, `247080` and `1082430`. The current
  native prices and discounts matched all nine published Steam prices.
- Steam product pages: [007](https://store.steampowered.com/app/3768760/),
  [ACE COMBAT 8](https://store.steampowered.com/app/2288340/),
  [MGSV](https://store.steampowered.com/app/287700/),
  [Wolfenstein II](https://store.steampowered.com/app/612880/),
  [PAYDAY 2](https://store.steampowered.com/app/218620/),
  [Crypt of the NecroDancer](https://store.steampowered.com/app/247080/),
  [Before Your Eyes](https://store.steampowered.com/app/1082430/).
