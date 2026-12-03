#!/bin/zsh
# Builds the signed and notarized universal macOS app, DMG and updater archive
# on this Mac, for when GitHub's macOS runners aren't available. Asks for the
# passwords so they never end up in shell history.
#
# Needs: the Developer ID certificate in the login keychain, the updater key at
# ~/.tauri/downwrite.key, and the x86_64-apple-darwin Rust target.
set -euo pipefail
cd "${0:A:h}/.."

identity=$(security find-identity -v -p codesigning | grep -o '"Developer ID Application:[^"]*"' | head -1 | tr -d '"')
if [[ -z $identity ]]; then
  echo "No Developer ID Application certificate in the keychain." >&2
  exit 1
fi
export APPLE_SIGNING_IDENTITY=$identity
export APPLE_TEAM_ID=${identity##*\(}
APPLE_TEAM_ID=${APPLE_TEAM_ID%\)}
echo "Signing as: $APPLE_SIGNING_IDENTITY"

read "APPLE_ID?Apple ID email: "
read -s "APPLE_PASSWORD?App-specific password: "; echo
read -s "TAURI_SIGNING_PRIVATE_KEY_PASSWORD?Updater key password: "; echo
export APPLE_ID APPLE_PASSWORD TAURI_SIGNING_PRIVATE_KEY_PASSWORD
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/downwrite.key)"

npm run desktop:build -- --target universal-apple-darwin --bundles app,dmg --config src-tauri/tauri.release.conf.json
echo "Done. Output is in src-tauri/target/universal-apple-darwin/release/bundle/"
