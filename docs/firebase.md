# iOS installation and Firebase sync

Champion's Atlas is an iOS app with a SvelteKit UI packaged locally in its
Capacitor WebView. Firebase Authentication provides Google sign-in, and Cloud
Firestore syncs saved teams and current Pokémon set snapshots. When the native
app has the required `VITE_FIREBASE_*` variables, an unauthenticated user is
redirected to `/login`. Without them, the app runs local-only and does not
initialize Firebase.

## Projects

| Purpose                     | Project ID             | Project number | Firestore                  |
| --------------------------- | ---------------------- | -------------- | -------------------------- |
| Production                  | `champions-atlas`      | 287669775623   | `(default)`, `us-central1` |
| Current iOS and development | `champions-atlas-test` | 809995612901   | `(default)`, `us-central1` |

Both projects use the Blaze plan and Firestore in native mode. The Firestore
location is permanent. `.firebaserc` defaults to `champions-atlas-test`; the
workflows pass `--project` explicitly, so only local commands use the default.

## iOS app

The Capacitor iOS project bundles the static app and uses native Google Sign-In.
Use a local install as the daily iPhone update loop; use TestFlight for
distribution and release checks. Local installs require Xcode 26 or later, the
existing paid Apple signing team, and a physical iPhone.

### One-time configuration

The checked-in iOS client ID, callback scheme, and Web OAuth client ID use
`champions-atlas-test`. Keep these values, the bundle ID
`com.maxwellward.championsatlas`, and the native sign-in bridge for local installs.
Use the matching Firebase web app configuration and automatic signing with the
paid team, not a Personal Team. If Xcode or iOS requests it, pair and trust the
iPhone and enable Developer Mode; a restart may be required.

Enable the App Group `group.com.maxwellward.championsatlas` for both the app
ID `com.maxwellward.championsatlas` and the extension ID
`com.maxwellward.championsatlas.shareextension` in the paid Apple developer
account. Both targets must be provisioned with this group to queue shared links.
The extension saves the link only; open Atlas to finish importing it.

Print the test project's web app SDK configuration for the native build:

```sh
npx firebase-tools apps:list WEB --project champions-atlas-test
npx firebase-tools apps:sdkconfig WEB <appId> --project champions-atlas-test
```

Deploy the Firestore rules to the test project before using sync, or access
fails with a permission error:

```sh
npx firebase-tools deploy --only firestore:rules --project champions-atlas-test
```

When sync fails, the app uploads the failure (time, step, error code and
message, app version, and whether the device was online and the app visible) to
`syncFailures` under the signed-in account. Up to 20 unsent reports wait on the
device. The rules let owners create and list only their own reports. Each report
sets `expireAt` 90 days out and is removed by a Firestore TTL policy on that
field. Enable it once per project:

```sh
gcloud firestore fields ttls update expireAt --collection-group=syncFailures --enable-ttl --project champions-atlas-test
```

For a different Firebase project, register an iOS app with the same bundle ID in
Firebase **Project settings** → **Your apps**, enable Google under
**Authentication** → **Sign-in method**, and download `GoogleService-Info.plist`.
Update all three public values in `ios/App/App/Info.plist` together:

- `GIDClientID`: the iOS `CLIENT_ID` from `GoogleService-Info.plist`.
- `GIDServerClientID`: the same project's Web OAuth client ID below.
- `CFBundleURLTypes`: an array containing a dictionary with a
  `CFBundleURLSchemes` array containing the iOS `REVERSED_CLIENT_ID`.

Set the four `VITE_FIREBASE_*` build variables to the same project's web app
configuration. Shell variables override `.env.local`. If the API key is not
already in Keychain, add it without putting the value in shell history:

```sh
security add-generic-password -s champions-atlas:firebase-api-key -a "$USER" -T "" -w
```

When switching Firebase projects, replace the stored key with that project's key:

```sh
security add-generic-password -s champions-atlas:firebase-api-key -a "$USER" -T "" -U -w
```

The Google Web OAuth client IDs are public configuration:

| Project                | Web OAuth client ID                                                        |
| ---------------------- | -------------------------------------------------------------------------- |
| `champions-atlas`      | `287669775623-7fjtghdh0utvroqlpjhgajhhaso7tpev.apps.googleusercontent.com` |
| `champions-atlas-test` | `809995612901-5t9ikagsdo6qqaug8rnpavg4ng7t72ri.apps.googleusercontent.com` |

### Install updates on an iPhone

Before switching between TestFlight and a local install, confirm your teams and
current sets have synced under the existing account. Preserve unsynced work with
the app's export controls. Do not uninstall the app or clear its storage. Both
installs use the same bundle identity: a local install replaces TestFlight, and
a later TestFlight install switches it back. Check your data on the device after
switching; preservation of every local record is not guaranteed. If Xcode rejects
the replacement, stop and preserve your data before deciding how to proceed.

Pair and trust the iPhone, enable Developer Mode and enable **Connect via network**
in Xcode's **Devices and Simulators** window. Initial pairing may require USB.
For routine updates, keep the Mac and paired iPhone online on the same Wi-Fi
network. Use the matching Firebase project configuration and the existing paid
signing team.

1. Load the API key at build time. Keychain asks for approval; if it blocks, approve
   the prompt rather than copying the key to a file.

   ```sh
   export VITE_FIREBASE_API_KEY="$(security find-generic-password -s champions-atlas:firebase-api-key -a "$USER" -w)"
   ```

2. Build, install, and launch the app over Wi-Fi:

   ```sh
   make ios IOS_DEVICE="Gengar Phone"
   ```

   This builds the shared UI, syncs Capacitor assets, builds the native app
   in Release configuration, discovers paired devices with
   `xcrun devicectl list devices --timeout 10`, then installs and launches the
   app using Apple's CLI. Installation works while the iPhone screen is closed,
   and launching prompts the phone to unlock. It does not open Xcode or attach a
   debugger. Rebuild and reinstall to package UI updates; Firebase Hosting
   cannot update an installed native bundle. Replace `Gengar Phone` with your
   device name or identifier. If the name is missing or ambiguous, use the
   identifier from the device list.

   The normal build reuses a valid catalog; UI changes do not require a full
   catalog or enrichment refresh. Do not use blank Firebase variables, the
   development server as the device asset source, or the TestFlight
   archive/upload script for this install.

3. With the iPhone online, sign in if needed, then confirm your existing teams and
   current sets are available or restored through the same account. A first launch
   may need online certificate verification.
4. Close Xcode if open, force-quit the app, and launch it from the
   home-screen icon. The bundled app requires no `server.url`, live-reload
   connection, or Mac process. Repeat the install steps only when you want an update.

Safari Web Inspector can inspect the embedded WebView's JavaScript and DOM when
the WebView is inspectable. Xcode is used for native code and logs. The Release
install does not guarantee WebView inspectability.

If the CLI install fails, open the native project with `npx cap open ios` and
use Xcode instead. Select the **App** scheme and your physical iPhone. Under
**Product** → **Scheme** → **Edit Scheme** → **Run** → **Info**, select
**Release** for **Build Configuration** and turn off **Debug executable**.
Verify automatic signing uses the paid team, then press **Run** or Command-R.

Local signing expires; an installation is not permanent. Check the actual
profile's `ExpirationDate` in Xcode's signing/profile details or by read-only
decoding the built app's `embedded.mobileprovision`. Do not export signing private
keys. Launch online before leaving the Mac.

Verify the device behavior before relying on it away from the Mac. With Xcode
closed and the phone disconnected, open Browse and Saved, make a reversible set
edit, and confirm it survives a force-quit and phone restart. With Wi-Fi off and
cellular on, check sign-in and sync. After an online sign-in, enable Airplane Mode,
force-quit and reopen the app, check Browse and saved teams, and confirm a
reversible edit survives relaunch and syncs to a second signed-in client after
reconnecting. Restore the edit. Also check that canceling sign-in leaves the login
screen idle and signing out returns to the account gate. Offline startup depends
on the persisted sign-in session and must be checked on the device; report an
authentication block rather than assuming it works.

## Data model

A signed-in user owns a manifest at `users/{uid}` containing exactly
`schemaVersion: 3`, ordered `teamIds`, `teamHashes`, and
`updatedAt: serverTimestamp()`. `teamHashes[i]` is the first 32 hex characters
of the SHA-256 of the canonical form of team `teamIds[i]`. Each
`users/{uid}/teams/{teamId}` document contains one complete validated saved team,
including its immutable original and provenance. The
team's `id` matches its document ID. The manifest holds at most 2,000 unique IDs
(about 170 KB at the limit);
the client rejects IDs that Firestore cannot safely represent without changing
local identities. Filters, navigation, and the last-opened team stay device-local.

Each device stores the hashes of the last synced teams. A transaction reads the
manifest and only the team documents whose hash differs from the stored one, or
that have no stored hash, 50 at a time; an unchanged account costs one read.
Missing, malformed, or mismatched children stop sync without replacing local
teams or the sync baseline. A transaction writes at most 200 team documents or
deletions plus the manifest, which always describes what the cloud holds; any
remainder continues in the next pass. An unchanged result writes nothing. The
parent listener requests reconciliation; it never adopts partial snapshots
directly. Per-team documents avoid Firestore's 1 MiB document limit for combined
histories, though each team must still fit that limit.

An absent parent becomes an empty v3 manifest even when you have no teams. A
version 2 manifest (`teamIds` without hashes) is read in full once and replaced
by version 3 on the first write. A legacy parent with a valid `teams` array
migrates in one transaction: the client writes every resulting child and
replaces the parent, removing legacy `teams`, `activeTeamId`, and `browse`
fields. Unsupported schema versions stop sync and preserve existing data, so a
device on a build before version 3 stops syncing with "Cloud saved teams could
not be read" and keeps its own data until it is updated.

Rules permit only the owner to read the parent and its team children. Parent
creation requires the v3 or v2 manifest shape; v3 requires `teamHashes` to match
`teamIds` in length. Updates accept v3, v2 only while the stored parent is not
v3, and legacy writes only while both the stored and requested parent lack
`schemaVersion`. Removing all teams writes an empty manifest; only account
deletion deletes the parent. Child writes require the document ID to match the
saved-team ID. Other nested paths remain inaccessible. Deploy the rules before
shipping a build that writes v3.

The app listens for server changes and reconciles saved teams in Firestore
transactions. Sequential saves update the same team ID without making copies.
When two devices independently change the same team before receiving each
other's change, the last server-accepted save keeps the original ID and the
displaced edited version becomes a separate `(recovered)` team. A deletion
counts as an edit. Offline saves stay on the device until a later connection,
save, or **Retry sync**. Sync never truncates teams to fit the 2,000-team limit;
if reconciliation needs more room, it stops and leaves both versions intact.

## Current Pokémon sets

Current sets use a separate registry, not team documents. The device stores the
working registry under `champions-atlas:current-sets:v1`; the per-account record
`champions-atlas:sync:v2:{projectId}:{uid}` holds `setsBase` and `setsLocal`. Each entry
contains a member snapshot keyed by Browse identity; a Pokémon's second to sixth
copies use `{identity}copy2` through `{identity}copy6`. Mawile and Mawile-Mega
share an ID, while ordinary Floette and Floette-Eternal use different IDs.
Each registry supports at most 1,500 sets.

The registry manifest lives at
`users/{uid}/pokemonSetState/manifest`. Version 2 contains exactly
`schemaVersion: 2`, sorted unique `setIds`, a same-length `setHashes` list
holding one hash of `{id, member}` per ID, and `updatedAt: serverTimestamp()`.
A device skips reading child documents whose hash matches its local copy. A
version 1 manifest (no `setHashes`) stays readable and becomes version 2 on the
next sync; rules refuse to write version 1 over version 2. Each listed
`users/{uid}/pokemonSets/{id}` document contains exactly `{id, member}`, with
`id` matching the document ID. Owner rules allow reads, valid writes, and
deletes to these paths. A missing manifest means an empty registry; a new
account creates its empty manifest.
Malformed manifests, missing or invalid children, and mismatched IDs stop sync
without replacing either local working store or either sync baseline.

Sync merges whole entries by ID. Independent species changes are retained; when
devices explicitly save competing snapshots for the same copy, the last
server-accepted save wins. Current-set conflicts do not create recovered teams.
Transactions stage at most 350 changed set documents and drain any remainder in
later passes. The separate manifest and collection leave the team manifest
unchanged, so older team-only clients cannot erase the current-set
index. Removing a copy on the In-game sets page drops its ID from the manifest
unless another device edited it since the last sync; the unlisted child
document stays until account deletion. Team deletion does not affect sets.
Builds that predate copies cannot read a registry holding a `copyN` ID.

`users/{uid}/pokemonSetState/counts` is legacy data from an earlier build. The
app no longer writes it, and the rules allow only read and delete so account
deletion can remove it.

Account switching validates and caches both local stores, then replaces both
under the existing owner guard. If the switch fails, the client restores both
original storage values and the former owner; if rollback fails, it marks the
owner interrupted. Sign-out preserves per-account snapshots. The current-set
manifest listener requests reconciliation rather than replacing local state.

Regulations the user sets on Unknown catalog teams are stored on the device under
`champions-atlas:regulations:v1` and sync through
`users/{uid}/catalogState/regulations`, which contains exactly
`schemaVersion: 1`, `entries` (at most 2,000 `{id, regulation, at}` entries), and
`updatedAt: serverTimestamp()`. Entries merge by team ID, keeping the newest
`at`; choosing "Regulation unknown" stores a `null` regulation so the undo syncs.
Labels are not partitioned per account: a device's labels merge into whichever
account signs in there. A malformed document stops this sync without changing
local labels.

The battle format (Doubles or Singles) is stored on the device under
`champions-atlas:battle-format:v1` and syncs through
`users/{uid}/profile/settings`, which contains exactly `schemaVersion: 1`,
`format`, `at`, and `updatedAt: serverTimestamp()`. The newest `at` wins. The
setting stays on the device across account switches; the next sync then
applies the newer of the two. A malformed document stops this sync without
changing the local setting.

Cloud set members are validated against their original document IDs before
normalization. When a canonical slot and a legacy Mega-Z duplicate both exist,
the canonical slot is kept and the duplicate is dropped without a prompt, in the
working registry, the account cache, and cloud data alike. The removal is
permanent: no backup, download, or archive key is kept. A lone legacy slot
normalizes to its canonical identity with its member unchanged, and entries whose
original id already matches the canonical id are never dropped. If distinct
legacy ids collapsed onto one canonical id, reading fails with the existing read
error instead of guessing.
Deferred local edits keep their canonical ID if the old Mega-Z ID no longer
matches the member. A later sync pass writes the canonical child without
blocking on that temporary local/cloud ID difference.

Sync then writes the canonical child and a manifest that no longer lists the
dropped legacy id. Old child documents remain unchanged and unlisted, because
sync never deletes set documents; account deletion removes them. Without a
connection, staging stops before any write and reports that cloud in-game sets
need a connection.

Reconciliation continues while a set editor is open, but its mounted form does
not refresh underneath you. If another device changes or deletes that team,
the next save is rejected against the latest local working copy and retains
your unsaved input. Close and reopen the editor to use the updated team.

Saved teams live in the IndexedDB database `champions-atlas-teams`, one record
per team, in store `teams`. Store `bases` keeps each account's team hashes from
its last sync, and store `stashes` keeps the teams of a signed-in account that is
not the active one; `champions-atlas:sync-owner:v2` tracks which account owns
the working list. The first launch of a build with IndexedDB storage moves
`champions-atlas:teams:v1` and the teams inside each account record into
IndexedDB in one transaction, keeping each account's baseline as hashes so the
next sync makes no `(recovered)` copies, then removes those localStorage copies.
An unreadable teams key stops the move and leaves everything untouched. First
sign-in adopts existing local teams with no stored hashes. When a pre-existing
cloud team has the same ID but different content, the cloud copy keeps that ID
and the local copy is recovered, because historical edit order cannot be
inferred. Signing out preserves the account's hashes and stash.

## Account deletion

**Delete account** in a collapsed section of **Settings** (opened from the
account menu) asks for confirmation and a fresh Google
sign-in, then stops sync, clears `champions-atlas:sync-owner:v2`, deletes the
cloud data, and deletes the Firebase Authentication user. The cloud data is
`users/{uid}` with its teams, current sets, set manifest, regulation labels, and
battle format setting,
plus every `pushTokens` and `syncFailures` document whose `uid` is the
account's. The rules let the owner list only their own tokens and reports, so
other devices' tokens and reports go too.

Saved teams and sets on the device stay. With the owner marker cleared, the next
sign-in adopts them as it does on first use, so an interrupted deletion never
lets a later sync erase them against an emptied cloud copy. If a step after the
fresh sign-in fails, the device signs out and shows an error; sign in and delete
again. Another device that is still signed in reconciles the emptied cloud copy
as deletions until its session ends.

Deploy the [updated rules](#one-time-configuration) before using it, or the
deletion fails with a permission error and signs the device out.

## Secrets and continuous integration

Until updated Firestore rules are deployed, child access fails visibly; successful local saves remain available
for **Retry sync**. After the version 3 team manifest is written, builds that
predate it fail their read validation instead of clearing local storage.
Install an updated client to use the new format.

The TestFlight workflow uses the GitHub `preview` environment and
`champions-atlas-test`. It reads `VITE_FIREBASE_API_KEY`,
`VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
`VITE_FIREBASE_APP_ID`, and `FIREBASE_TOKEN` from that environment. Create
`FIREBASE_TOKEN` with `npx firebase-tools login:ci` using an account with access
to the test project. The build inlines the four Firebase configuration values.
The same environment supplies `YOUTUBE_API_KEY`,
`ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY`,
`APPLE_CERTIFICATE_P12_BASE64`, `APPLE_CERTIFICATE_PASSWORD`,
`APPLE_DEVELOPMENT_CERTIFICATE_P12_BASE64`, and
`APPLE_DEVELOPMENT_CERTIFICATE_PASSWORD`. The archive uses the development
identity; the App Store Connect export uses the existing distribution identity.

To provide the development identity:

1. In Keychain Access, select `Apple Development: MAXWELL TANG WARD
(T566LH9G3M)` with its private key and export only that identity as a
   password-protected P12 outside the repository. Its team ID is `48TY2FP59S`.
   Do not create another certificate.
2. Store the export password in macOS Keychain. Add `-U` to replace an existing
   item. The command prompts for the password.

   ```sh
   security add-generic-password -s champions-atlas:apple-development-certificate-password -a "$USER" -T "" -w
   ```

3. In repository **Settings** → **Environments** → **preview** → **Environment
   secrets**, supply `APPLE_DEVELOPMENT_CERTIFICATE_P12_BASE64` and
   `APPLE_DEVELOPMENT_CERTIFICATE_PASSWORD`. Do not paste either into chat or
   logs. Alternatively, from the repository, set `P12_PATH` to the exported
   file's path and stream both secrets to GitHub:

   ```sh
   base64 -i "$P12_PATH" | gh secret set APPLE_DEVELOPMENT_CERTIFICATE_P12_BASE64 --env preview
   export APPLE_DEVELOPMENT_CERTIFICATE_PASSWORD="$(security find-generic-password -s champions-atlas:apple-development-certificate-password -a "$USER" -w)"
   printf '%s' "$APPLE_DEVELOPMENT_CERTIFICATE_PASSWORD" | gh secret set APPLE_DEVELOPMENT_CERTIFICATE_PASSWORD --env preview
   unset APPLE_DEVELOPMENT_CERTIFICATE_PASSWORD
   ```

4. Delete the temporary P12 after storing the secrets. Keep the original
   identity in Keychain and leave the distribution secrets unchanged.

The daily Refresh Catalog workflow sends the new-team push notifications
straight through Apple's push service after it deploys the catalog. It reads
three more `preview` secrets: `APNS_KEY_ID` and `APNS_KEY_P8` (an APNs auth key
for team `48TY2FP59S`, Sandbox & Production), and `FIREBASE_SERVICE_ACCOUNT` (a
JSON key for a service account with the **Cloud Datastore User** role). The app
stores each device token at `pushTokens/{token}` while **Settings →
Notifications → New teams** is on or the **Teams with your Pokémon** list has
at least one Pokémon,
and deletes it when both are off or notification permission is denied. The
document holds `uid`, `updatedAt`, and the device's notification settings:
`newTeams`, `newTeamsWithoutEvs`, `pokemon` (a list of names, at most 500),
`pokemonWithoutEvs`, and optionally `format` (`doubles` or `singles`).
`firestore.rules` allows only those fields, and the
workflow reads them to decide which banners each device gets; a missing boolean
counts as on, a missing list as empty, and a missing format as doubles. The
publish step compares the new catalog with the live bundle at
`CATALOG_ORIGIN` and records added teams per format: doubles as `latestBatch`
and singles as `singlesBatch`, each carried over from the live bundle until a
later publish adds teams of that format. The workflow records the announced
batch dates at `pushState/catalog` (`announced` for doubles, `announcedSingles`
for singles) and sends nothing for a format whose bundle has no batch or whose
batch was already announced. Each device gets banners only for its own format. A
push misconfiguration fails only that last step, after the catalog is published.

To check banners without waiting for a new batch, run **Actions** → **Send Test
Notification** with comma-separated catalog team IDs. It downloads the live
catalog, announces those teams to every registered device (or only the device
whose `pushTokens` document ID you enter) as if they were the latest batch, and
leaves `pushState/catalog` unchanged, so the next real batch still sends.

The release-please workflow reads the repository secret `RELEASE_PLEASE_TOKEN`
instead, because its job declares no environment.

Create `RELEASE_PLEASE_TOKEN` as a fine-grained personal access token for this
repository with **Contents: Read and write** and **Pull requests: Read and
write**, then store it as a repository secret. The workflow needs a token other
than `GITHUB_TOKEN` so release and merge events can trigger downstream workflows.

- Merging the Release Please pull request pushes a `CHANGELOG.md` change to
  `main`, which triggers `deploy-testflight.yml` to import, build, and deploy
  that commit. Pushes that do not change `CHANGELOG.md` do not deploy. To run it
  manually, select **Actions** → **Deploy TestFlight** →
  **Run workflow**, choose a branch or tag, and optionally select
  **Rebuild all historical regulations**.
- The workflow publishes the catalog, builds the app, deploys Firebase Hosting
  and Firestore rules to `champions-atlas-test`, and uploads the signed iOS build
  to TestFlight. It runs independently of CI and does not wait for CI checks.
- After upload, wait for Apple to process the build. Accept the TestFlight
  invitation if needed, open TestFlight on your iPhone, and install or update
  Champion's Atlas when the build becomes available. An upload does not install
  the build automatically.
- A [local Xcode install](#install-updates-on-an-iphone) skips Apple processing
  and TestFlight installation but does not deploy Firestore rules.
- A push to `main` also runs `release-please.yml`, which opens or updates a
  release pull request that bumps `package.json` and writes `CHANGELOG.md`. The
  workflow merges that pull request once the required status checks pass, then
  tags the release.

## Manual console steps

Two steps have no CLI equivalent:

1. Enable Google sign-in. Open **Authentication**, select **Sign-in method**, and
   enable **Google** in each project. The Identity Toolkit API rejects the
   provider without an OAuth client ID, which only the console provisions.
2. Accept the Firebase terms of service for the account, which happens when you
   first create or add a project in the console.
