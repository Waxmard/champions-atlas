# Catalog snapshot

The catalog holds Pokémon Champions teams, mostly doubles, from the VGCPastes M-D, M-C, and M-B
spreadsheets, Victory Road's Champions replica-team and event pages, DevonCorp's M-A
collection, the published Poch.ms leaderboard, Smogon's singles sample-team
threads, hand-added teams from videos and posts without paste links, and direct
paste links from the complete public upload histories of the configured YouTube
VGC/Champions channels. Teams from a sheet
or index include parsed paste sets, and Poch.ms records include the set details
that page publishes. Missing natures and spreads remain unknown. A team is left
out, and counted as `low_data`, when any member lacks an item, an ability, or
four moves. A team is also left out, and counted as `repeated_item`, when two
members hold the same item. Singles teams come only from Poch.ms, the Smogon
sample teams, hand-added teams, and the Vio YouTube channel; every other source
is doubles-only.

Sources:

- VGCPastes M-D: the importer finds the current regulation's tab by its
  `Champions M-D` name. Earlier regulations are closed: their teams stay in the
  catalog, and only a full-history rebuild reads their tabs again.
- [VGCPastes M-C](https://docs.google.com/spreadsheets/d/1axlwmzPA49rYkqXh7zHvAtSP-TKbM0ijGYBPRflLSWw/edit#gid=2001945654)
- [VGCPastes M-B](https://docs.google.com/spreadsheets/d/1axlwmzPA49rYkqXh7zHvAtSP-TKbM0ijGYBPRflLSWw/edit#gid=1458357160)
- [Victory Road replica teams](https://victoryroad.pro/champions-replica/) lists
  Champions M-C and M-B teams under explicit regulation headings. The importer
  reads only those regulation tables and stops at the page's past formats
  section, which still holds Scarlet and Violet teams.
- Victory Road event pages, found through its
  [2027 season calendar](https://victoryroad.pro/2027-season-calendar/), cover
  Regulation M-D onward. The importer takes places 1 to 32 in each division,
  including Seniors and Juniors, and leaves out Global Challenges, which list no
  paste links. An event team whose sets and placing match a VGCPastes team for
  the same event is folded into that team. If a page that supplied teams before
  can no longer be read, the import fails and the published catalog stays.
- [DevonCorp M-A teams](https://devoncorp.press/resources/38-teams-for-pokemon-champions-regulation-m-a)
  is one fixed M-A collection. The importer reads its article body only, and
  never the site-wide pages or the `/api/` and `format=json` variants that its
  robots policy disallows.
- [Poch.ms](https://poch.ms/en/leaderboard) publishes its leaderboard as inline
  structured JSON, the only part the importer reads. It imports tournament
  entries and social teams, doubles or singles. Poch's tournament list is used
  only to find tournaments: each tournament's top 8 teams and placings come
  from the [Limitless](https://play.limitlesstcg.com/tournaments) standings
  API, because Poch's own order can list dropped players as finishers. A run
  fetches at most 40 standings, live tournaments first; the rest wait for a
  later run. A season number, a publication
  date, or a tier claim never sets a regulation. The inference order lives in
  `scripts/poch-source.mjs`; singles ranked-ladder posts use the windows
  below.
- Smogon sample teams come from two forum threads,
  [Battle Stadium Singles sample teams](https://www.smogon.com/forums/threads/battle-stadium-singles-sample-teams-all-gens.3746122/)
  and
  [Champions OU sample teams](https://www.smogon.com/forums/threads/champions-ou-sample-teams.3783102/).
  The importer does not read the threads. `scripts/data/smogon-samples.json`
  lists each team's name, creator, regulation, PokéPaste or Pokémon Showdown
  team link, and optional rental code, and is edited by hand. The importer
  fetches only those team links and imports the full sets with
  `format: 'singles'`. A link that cannot be fetched is skipped and logged,
  and a Showdown team whose format does not match its listed regulation is
  skipped. Add a row to that file to add a team.
- Hand-added teams cover videos and posts that show a team without a paste
  link. `scripts/data/manual-teams.json` lists them (see the `add-manual-team`
  skill for the row format), and `scripts/data/manual-teams/<id>.txt` holds
  each team's full sets.
- [pokeaimMD](https://www.youtube.com/@pokeaimMD),
  [Pokeaim+](https://www.youtube.com/@pokeaimplus),
  [CybertronVGC](https://www.youtube.com/@CybertronVGC),
  [PokeRoy](https://www.youtube.com/@PokeRoyVGC),
  [CloverBells](https://www.youtube.com/@CloverBells),
  [MainerGold](https://www.youtube.com/@MainerGold),
  [James Baek](https://www.youtube.com/@jameswbaekpkmn),
  [Vio](https://www.youtube.com/@viosworld), and
  [Justin Tang](https://www.youtube.com/@unironicpanda-vgc) are scanned through
  their complete public upload histories using YouTube Data API v3. Vio's teams
  are imported as singles. The importer
  follows each channel's uploads playlist and reads direct supported paste links
  in video descriptions. It does not follow shorteners, social posts, website
  indexes, comments, transcripts, or screen-only teams.
- Individual PokéPaste, VR Pastes, and original report/video/tournament links
  (including supplementary `Report / Video` and `Other Links` columns on
  VGCPastes sheets) are retained on each team.

The checked-in `scripts/data/champions-m-{a,b,c,d}.json` snapshots preserve official
form IDs and explicit normalized app identities. Their primary sources are:

| Regulation | Official notice                                                       | Eligible roster                                                                                                  |
| ---------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| M-A        | [M-A rules](https://champions-news.pokemon-home.com/en/page/751.html) | [M-A Pokémon](https://web-view.app.pokemonchampions.jp/battle/pages/events/rs177501629259kmzbny/en/pokemon.html) |
| M-B        | [M-B rules](https://champions-news.pokemon-home.com/en/page/776.html) | [M-B Pokémon](https://web-view.app.pokemonchampions.jp/battle/pages/events/rs178066986988lmoqpm/en/pokemon.html) |
| M-C        | [M-C rules](https://champions-news.pokemon-home.com/en/page/816.html) | [M-C Pokémon](https://web-view.app.pokemonchampions.jp/battle/pages/events/rs178713870219xeaaio/en/pokemon.html) |
| M-D        | [M-D rules](https://champions-news.pokemon-home.com/en/page/878.html) | [M-D Pokémon](https://web-view.app.pokemonchampions.jp/battle/pages/events/rs179440087330payxlf/en/pokemon.html) |

Update snapshots deliberately when official rules change; imports never fetch live
rosters. Keep full independent Mega maps: M-B's and M-C's notices announce additions
to the preceding sets. M-A's undifferentiated Mega Meowstic notice is interpreted
as covering both listed sexes. Crosswalks preserve exact forms: Maushold
`0925-000` is Family of Three in M-A/M-B; `0925-001` is Family of Four in M-C.
Ordinary Floette and Poké Ball Vivillon do not inherit eligibility from Eternal
Flower Floette or Fancy Vivillon. Snapshot validation fails before catalog
replacement if data is missing or malformed. Snapshot text contributes to the
source hash. A held item added in a later regulation (the snapshot's
`addedItems`) is ineligible earlier, and a team that fails its regulation moves
to the nearest one whose rules admit it. This gate does not validate movesets
and does not migrate personal or synced teams.

When no explicit regulation or unresolved format declaration exists, the video
date can estimate the regulation for a doubles candidate, using the windows in
`regulationWindows` (`scripts/youtube-admission.mjs`).

The [Victory Road regulation calendar](https://victoryroad.pro/champions-regulations/)
provides the outer calendar dates; those boundaries use UTC day precision, not
verified launch or closing times. The [official M-B notice](https://champions-news.pokemon-home.com/en/page/776.html)
provides the two 02:00 UTC transitions. The importer does not extrapolate beyond
these windows. Explicit regulation takes precedence: a tournament can use older
rules after a new regulation starts. Detail and saved-original views disclose
date inference with the source video link. It estimates rules active when shared,
not the tournament's actual rules or current legality. Singles teams dated from a
post disclose the post date with the X post link instead.

When a YouTube team declares more than one regulation (for example, a paste's
`Format:` note says M-C while the video title says M-D), the regulation rosters
decide: the one declared regulation whose roster admits all six Pokémon wins. If
several do, the one matching the video date wins. Otherwise the team is skipped.

For YouTube API key setup, GitHub Actions configuration, and import commands,
see [YouTube credentials in README](../README.md#youtube-credentials).

## Usage statistics

Two sources supply usage statistics for the set editor's suggestions:

- Smogon ladder stats, refreshed monthly by `npm run sync:ladder`, for doubles
  and singles.
- [Pikalytics](https://www.pikalytics.com/) tournament stats, refreshed at most
  once a day by `npm run sync:usage`, for doubles only. It covers the top 50
  Pokémon listed on its Markdown pages under `/ai/pokedex/`.

Pikalytics asks for attribution and has given no reuse permission, so
[Reuse conditions](#reuse-conditions) covers it like the other sources.

## Freshness and scheduling

`.github/workflows/refresh-catalog.yml` imports and publishes the catalog daily
at 7:00 New York time, started by a Cloud Scheduler job (see
[Daily catalog trigger](firebase.md#daily-catalog-trigger)), and by manual
dispatch through **Actions** → **Refresh Catalog** → **Run workflow**. The app
checks for newer validated bundles on launch, reconnection, and foreground.

The TestFlight workflow also imports the catalog. Both workflows set
`YOUTUBE_REFRESH=1` and recrawl YouTube discovery.
A failed import, tagging run, or build stops the upload or publication. A source
that fails without a usable cached copy throws before the atomic catalog write,
preserving the previous catalog. See [Assets and source
cache](#assets-and-source-cache) for fallback conditions. Dev, build, and typecheck
generate a missing catalog or rebuild one containing an ineligible team or one
built for a different current regulation. Otherwise
they reuse the catalog and restore assets; routine builds are not live data refreshes.

With `YOUTUBE_API_KEY` loaded, run `REFRESH=1 npm run import:catalog` locally for
a full-history rebuild and YouTube recrawl. To recrawl YouTube while retaining
the routine history policy, run `YOUTUBE_REFRESH=1 npm run import:catalog`.

`CHECK_SHEET=1` alone reuses discovery. `OFFLINE=1` never contacts YouTube. A
channel whose scan fails keeps its last completed scan, or without one its teams
from the previous catalog, and the import continues. When no channel can be
scanned, the import aborts before catalog replacement.

## Assets and source cache

`OFFLINE=1` controls source discovery, not asset downloads. Restart the
development server or rebuild after adding assets.

Stale-cache fallback (`ALLOW_STALE_SOURCE_CACHE=1`) is on for Deploy TestFlight
and the daily refresh; local imports can opt in. Any failed refresh uses the last
good copy: a network error, an HTTP error, a redirect, or a page that no longer
parses. A source with no usable copy stays fatal. An imported Victory Road event
that drops off the calendar is still read from its own page.

When the daily refresh used a cached copy or skipped a YouTube channel, it still
publishes and passes, and [pushes an alert to admins](firebase.md#refresh-alerts)
that names the sources. Deploy TestFlight only shows warnings.

## Reuse conditions

The owner enabled automated imports for personal use with attribution and local
caching, and accepted the unresolved reuse question for this combined source
data. That decision is not a license from any provider, and public access alone
grants no permission to redistribute. Generated catalogs and source caches are
ignored by Git.
