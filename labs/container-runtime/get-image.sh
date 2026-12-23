#!/bin/sh
# Gets a small Linux (Alpine, about 4 MB) and unpacks it as an image with one layer.
set -eu
cd "$(dirname "$0")"

case "$(uname -m)" in
  arm64 | aarch64) arch=aarch64 ;;
  *) arch=x86_64 ;;
esac
from="https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases/$arch"

# One step after the other. In "curl | tar", nobody notices when curl fails.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsSL -o "$work/list" "$from/latest-releases.yaml"
name=$(sed -n 's/^ *file: \(alpine-minirootfs-.*\.tar\.gz\)$/\1/p' "$work/list")
curl -fsSL -o "$work/image.tar.gz" "$from/$name"

mkdir -p images/alpine/layer0
tar -xzf "$work/image.tar.gz" -C images/alpine/layer0
echo "$name is in images/alpine/layer0"
