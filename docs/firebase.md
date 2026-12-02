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

## Secrets and continuous integration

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
JSON key for a service account with the **Cloud Datastore User** role). A push
misconfiguration fails only that last step, after the catalog is published.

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

### Daily catalog trigger

A Cloud Scheduler job in `champions-atlas-test` starts Refresh Catalog at 7:00
New York time through GitHub's API. GitHub's own scheduler ran it hours late.

1. Create a fine-grained personal access token for this repository only with
   **Actions: Read and write** and the longest expiry allowed. Store it in
   Keychain:

   ```sh
   security add-generic-password -s champions-atlas:github-dispatch-token -a "$USER" -T "" -w
   ```

2. Enable the APIs, then create the job:

   ```sh
   gcloud services enable cloudscheduler.googleapis.com monitoring.googleapis.com logging.googleapis.com --project champions-atlas-test
   export GITHUB_DISPATCH_TOKEN="$(security find-generic-password -s champions-atlas:github-dispatch-token -a "$USER" -w)"
   gcloud scheduler jobs create http refresh-catalog \
     --project=champions-atlas-test --location=us-central1 \
     --schedule='0 7 * * *' --time-zone='America/New_York' \
     --uri='https://api.github.com/repos/Waxmard/champions-atlas/actions/workflows/refresh-catalog.yml/dispatches' \
     --http-method=POST \
     --headers="Accept=application/vnd.github+json,Authorization=Bearer $GITHUB_DISPATCH_TOKEN,X-GitHub-Api-Version=2022-11-28,Content-Type=application/json" \
     --message-body='{"ref":"main"}' \
     --max-retry-attempts=3 --min-backoff=10m
   unset GITHUB_DISPATCH_TOKEN
   ```

3. To renew the token, store the new one with `-U` added to the Keychain
   command, load it as above, and run:

   ```sh
   gcloud scheduler jobs update http refresh-catalog \
     --project=champions-atlas-test --location=us-central1 \
     --update-headers="Authorization=Bearer $GITHUB_DISPATCH_TOKEN"
   ```

To start a run now, use
`gcloud scheduler jobs run refresh-catalog --project=champions-atlas-test --location=us-central1`.

Failures:

- A failed run opens a `Refresh Catalog failed` issue, or comments on the open
  one.
- A failed Scheduler call (expired token, GitHub down) emails
  maxward4@gmail.com through the Cloud Monitoring alert policy **Refresh Catalog
  trigger failed**, which matches `resource.type="cloud_scheduler_job" AND
resource.labels.job_id="refresh-catalog" AND severity>=ERROR`. Create it in
  the console under **Monitoring > Alerting > Create policy**, using that log
  query with an email notification channel.
- A paused or deleted job, or lapsed billing, produces no alert.

## Manual console steps

Two steps have no CLI equivalent:

1. Enable Google sign-in. Open **Authentication**, select **Sign-in method**, and
   enable **Google** in each project. The Identity Toolkit API rejects the
   provider without an OAuth client ID, which only the console provisions.
2. Accept the Firebase terms of service for the account, which happens when you
   first create or add a project in the console.
