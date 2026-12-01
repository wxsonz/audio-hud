#!/usr/bin/env bash
# Adds an "audio-hud" launcher entry (fuzzel, KRunner, app menu) pointing at this checkout.
set -euo pipefail
here="$(dirname "$(readlink -f "$0")")"
dir="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$dir"
cat > "$dir/audio-hud.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=audio-hud
GenericName=Audio analyser
Comment=Spectrogram, stereo radar, R128 loudness and nerd stats for what Spotify is playing
Keywords=audio;hud;spectrogram;loudness;r128;lufs;spotify;meter;analyser;analyzer;
Exec=$here/audio-hud
Icon=audio-x-generic
Terminal=false
Categories=AudioVideo;Audio;
DESKTOP
echo "installed $dir/audio-hud.desktop"
