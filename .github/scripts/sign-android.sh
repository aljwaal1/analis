#!/usr/bin/env bash
set -euo pipefail
unsigned=$1
output=$2
build_tools=$3
: "${ANDROID_KEYSTORE_BASE64:?Missing release keystore}"
: "${ANDROID_KEYSTORE_PASSWORD:?Missing release keystore password}"
: "${ANDROID_KEY_ALIAS:?Missing release key alias}"
: "${ANDROID_KEY_PASSWORD:?Missing release key password}"
: "${EXPECTED_ANDROID_CERT_SHA256:?Missing expected signing fingerprint}"
expected=${EXPECTED_ANDROID_CERT_SHA256//:/}
expected=${expected,,}
# Preserve the identity of the existing public APK. A certificate migration
# requires a separate, explicitly reviewed plan (not a repository-variable edit).
[[ $expected == e52e57212102867a5e80225a846b6fbbc386a744cd17a3ec250a00c8ed63477d ]] ||
  { echo 'Expected fingerprint must match the existing public beta'; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
umask 077
printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$tmp/release.keystore"
"$build_tools/zipalign" -f -P 16 4 "$unsigned" "$tmp/aligned.apk"
"$build_tools/apksigner" sign --ks "$tmp/release.keystore" --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD \
  --out "$tmp/signed.apk" "$tmp/aligned.apk"
certs=$("$build_tools/apksigner" verify --print-certs "$tmp/signed.apk")
actual=$(sed -n 's/^Signer #[0-9][0-9]* certificate SHA-256 digest: //p' <<< "$certs")
[[ ${actual,,} == "$expected" ]] || { echo 'Release certificate does not match the pinned fingerprint'; exit 1; }
cp "$tmp/signed.apk" "$output"
