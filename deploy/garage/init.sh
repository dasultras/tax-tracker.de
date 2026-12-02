#!/bin/sh
set -eu

layout=$(/garage layout show)
if printf '%s\n' "$layout" | grep -qx 'Current cluster layout version: 0'; then
  /garage layout assign -z local -c 1G "$(/garage node id -q)"
  /garage layout apply --version 1
fi

if ! /garage key info "$S3_ACCESS_KEY_ID" >/dev/null 2>&1; then
  /garage key import --yes -n tax-tracker "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null
fi

if ! /garage bucket info "$S3_BUCKET" >/dev/null 2>&1; then
  /garage bucket create "$S3_BUCKET"
fi

/garage bucket allow --read --write --key "$S3_ACCESS_KEY_ID" "$S3_BUCKET"
