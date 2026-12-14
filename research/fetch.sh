#!/bin/sh
set -eu
folder=$(dirname "$0")
dest=$(cd "$1" && pwd)
while read -r year hash; do
  file="$dest/$year.txt"
  if [ ! -e "$file" ]; then
    curl --proto '=https' --proto-redir '=https' -fsSL --max-time 60 \
      "https://archive.org/download/HECCR1890/${year}_djvu.txt" -o "$file.part"
    echo "$hash  $file.part" | shasum -c -
    mv "$file.part" "$file"
    sleep 1
  fi
  echo "$hash  $file" | shasum -c -
done < "$folder/years.txt"
