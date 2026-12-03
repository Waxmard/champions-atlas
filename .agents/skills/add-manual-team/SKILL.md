---
name: add-manual-team
description: Use when a Champions team worth listing has no paste link, in singles or doubles - a YouTube video that gives only a Replica Team ID or rental code, an X post, a stream, or screenshots the user hands over. Also for "add this team by hand", "this video has no pokepaste", "check this channel for new teams", or when singles has no teams for the current regulation. Reads the six full sets off the video or gets them from the user, stores them in scripts/data/manual-teams, and runs the importer.
---

# Add a team by hand

The importer only follows paste links. Many creators, most singles ones, give a rental code and six names instead. This skill turns such a team into a catalog entry.

The catalog keeps a team only when every Pokémon has an item, an ability and four moves, so the job is to find those for all six. Natures and stat points are welcome but optional.

Needs `yt-dlp` and `ffmpeg` (`brew install yt-dlp ffmpeg`). When brew fails inside an agent sandbox (`sandbox_apply: Operation not permitted`), use `uvx yt-dlp` and put the binary from `uvx --from imageio-ffmpeg python -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"` on `PATH` as `ffmpeg`. Work files go in `.cache/manual/`, which git ignores.

## 1. Pick the video or post

When the user names one, use it. To look for candidates on a channel, list its latest 15 uploads with their descriptions:

```bash
jq -r '.channels[] | "\(.handle) \(.channelId)"' .cache/catalog/youtube-sources.json
curl -s -A 'Mozilla/5.0' -H 'Cookie: SOCS=CAI' "https://www.youtube.com/@<handle>" | grep -o '"externalId":"UC[^"]*"' | head -1
curl -s "https://www.youtube.com/feeds/videos.xml?channel_id=<channelId>"
```

The first command covers channels the importer already scans; the second finds the id of any other channel. In the feed, a candidate is a Champions team video whose description has a rental code or names six Pokémon and has no `pokepast.es`, `pokebin.com` or `vrpastes.com` link.

Skip a team that is already listed:

```bash
grep -c '<videoId or rental code>' src/lib/data/catalog.json scripts/data/manual-teams.json
```

## 2. Read the sets

Start with the opening of the video, where the team is usually shown:

```bash
mkdir -p .cache/manual/<id>
yt-dlp -f "bv*[height<=1080]" --download-sections "*0:00-2:00" -o ".cache/manual/<id>/clip.mp4" "<url>"
ffmpeg -i .cache/manual/<id>/clip.mp4 -vf "fps=1/2,scale=640:-1,tile=5x4" .cache/manual/<id>/sheet-%02d.png
```

Each sheet is a grid of small frames two seconds apart, left to right, top to bottom. Read the sheets to find when a team or set screen is on, then pull that moment at full size and read it:

```bash
ffmpeg -ss <seconds> -i .cache/manual/<id>/clip.mp4 -frames:v 1 .cache/manual/<id>/frame-<seconds>.png
```

When the opening does not show the sets, look for a team chapter in the description's timestamps and download that section instead. Failing that, make one pass over the whole video at low quality (`-f "bv*[height<=480]"`, no `--download-sections`, `fps=1/10`).

Take a field only when a frame shows it or the title or description states it outright ("Rocky Helmet Latias"). Do not fill a field from commentary, from what is usual for that Pokémon, or from a guess. A wrong set in the catalog is worse than a missing team, because people copy these sets into the game.

For whatever is still missing, ask the user. Give them the rental code and the exact list of missing fields per Pokémon. They load the code in the game and send screenshots or type the sets; read screenshots with `read`. Ask the same way when the download itself fails.

A team where two Pokémon hold the same item cannot be listed. Report it instead of adding it.

## 3. Write the team

Put the sets in `scripts/data/manual-teams/<id>.txt` as a Showdown export, six blocks separated by blank lines:

```
Zangoose @ Toxic Orb
Ability: Toxic Boost
EVs: 2 HP / 32 Atk / 32 Spe
Jolly Nature
- Facade
- Close Combat
- Quick Attack
- Swords Dance
```

- Use English names as Showdown writes them, forms included: `Ninetales-Alola`, `Typhlosion-Hisui`, `Rotom-Heat`.
- Write a Mega as the base Pokémon holding its Mega Stone: `Heatran @ Heatranite`.
- Stat points go on the `EVs:` line on the game's 0 to 32 scale. Leave out the `EVs:` line or the Nature line when it is unknown.

Then add a row to `teams` in `scripts/data/manual-teams.json`:

```json
{
  "id": "vio-eD8qXNX0ruM",
  "name": "NEW MONS! ZANGOOSE is a MONSTER in Pokemon Champions RANKED Singles!",
  "regulation": "M-D",
  "format": "singles",
  "publishedAt": "2026-12-02",
  "sourceName": "Vio",
  "sourceUrl": "https://www.youtube.com/@viosworld",
  "link": "https://www.youtube.com/watch?v=eD8qXNX0ruM",
  "replicaCode": "BHE829WHUU"
}
```

| Field         | Value                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | `<source>-<videoId>`, letters, digits, `_` and `-` only. It names the paste file. For a second team from the same link add `-2`.                                           |
| `name`        | The video title, or the team's own name when one link holds several teams.                                                                                                 |
| `creator`     | Optional. Set it only when the source credits a builder other than the channel ("Team by ...").                                                                            |
| `regulation`  | The one the video or post states. When it states none, the window its publish date falls in (`regulationWindows` in `scripts/youtube-admission.mjs`).                      |
| `format`      | `singles` or `doubles`.                                                                                                                                                    |
| `publishedAt` | Publish date, `YYYY-MM-DD`.                                                                                                                                                |
| `sourceName`  | The channel or account name. Reuse the exact name of a channel the importer already scans (`youtubeChannels` in `scripts/youtube-source.mjs`) so its teams group together. |
| `sourceUrl`   | The channel or account page, `https://www.youtube.com/@<handle>` for YouTube.                                                                                              |
| `link`        | The video or post itself.                                                                                                                                                  |
| `replicaCode` | Optional rental code, capitals and digits.                                                                                                                                 |

## 4. Check

```bash
unset YOUTUBE_API_KEY
node --test test/manual-source.test.mjs
OFFLINE=1 npm run import:catalog
jq '.teams[] | select(.id == "manual-<id>") | {name, regulation, format, members: [.members[].pokemon]}' src/lib/data/catalog.json
```

The test names the team and the problem when a set is incomplete, an item repeats, or a Pokémon is not legal in that regulation. The import stops with the team's id when a row or paste file is malformed. When `jq` prints nothing, the team's regulation is not one the importer is refreshing; the `Manual teams:` line in the import output shows the counts.

Finish with `make ci` once, then `rm -rf .cache/manual/<id>`.

## Later

When the creator adds a paste link for the same video, delete the row and its text file. The YouTube import picks the paste up by itself, and keeping both lists the team twice.
