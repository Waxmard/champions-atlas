#!/bin/sh
set -eu

cd "$CI_PRIMARY_REPOSITORY_PATH"

url="https://champions-atlas-test.web.app/ios/$CI_COMMIT.tar.gz"
archive="$(mktemp)"
attempt=1
until curl -fsSL --max-time 60 -o "$archive" "$url?attempt=$attempt"; do
  if [ "$attempt" -ge 60 ]; then
    echo "No web build for $CI_COMMIT. Run Deploy TestFlight on GitHub for this commit, then rebuild." >&2
    exit 1
  fi
  echo "Waiting for the web build of $CI_COMMIT (attempt $attempt)."
  attempt=$((attempt + 1))
  sleep 15
done
tar -xzf "$archive"

version="$(plutil -extract version raw -o - package.json)"
sed -i '' \
  -e "s/MARKETING_VERSION = .*;/MARKETING_VERSION = $version;/" \
  -e "s/CURRENT_PROJECT_VERSION = .*;/CURRENT_PROJECT_VERSION = $CI_BUILD_NUMBER;/" \
  ios/App/App.xcodeproj/project.pbxproj
