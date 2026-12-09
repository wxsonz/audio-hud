#!/usr/bin/env bash
# Adds an "audio-hud" launcher entry (fuzzel, KRunner, app menu) pointing at this checkout.
#   ./install.sh               the menu entry, with an action "audio-hud (what you hear)"
#   ./install.sh --autostart   also start audio-hud when you sign in (~/.config/autostart)
#   ./install.sh --uninstall   removes the menu entry and the autostart entry
set -euo pipefail
here="$(dirname "$(readlink -f "$0")")"
entry="${XDG_DATA_HOME:-$HOME/.local/share}/applications/audio-hud.desktop"
autostart="${XDG_CONFIG_HOME:-$HOME/.config}/autostart/audio-hud.desktop"
want_autostart=0
uninstall=0
for arg in "$@"; do
  case "$arg" in
    --autostart) want_autostart=1 ;;
    --uninstall) uninstall=1 ;;
    -h|--help) sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "install.sh: unknown option '$arg' (see --help)" >&2; exit 2 ;;
  esac
done

if (( uninstall )); then
  for f in "$entry" "$autostart"; do
    if [[ -e $f ]]; then rm -f "$f"; echo "removed $f"; fi
  done
  exit 0
fi

mkdir -p "$(dirname "$entry")"
cat > "$entry" <<DESKTOP
[Desktop Entry]
Type=Application
Name=audio-hud
GenericName=Audio analyser
Comment=Spectrogram, stereo radar, R128 loudness and nerd stats for what Spotify is playing
Keywords=audio;hud;spectrogram;loudness;r128;lufs;spotify;meter;analyser;analyzer;
Exec="$here/audio-hud"
Icon=$here/data/icon.svg
Terminal=false
Categories=AudioVideo;Audio;
Actions=heard;

[Desktop Action heard]
Name=audio-hud (what you hear)
Exec="$here/audio-hud" heard
DESKTOP
echo "installed $entry"

if (( want_autostart )); then
  mkdir -p "$(dirname "$autostart")"
  cat > "$autostart" <<DESKTOP
[Desktop Entry]
Type=Application
Name=audio-hud
Comment=Starts audio-hud when you sign in
Exec="$here/audio-hud"
Icon=$here/data/icon.svg
Terminal=false
X-GNOME-Autostart-enabled=true
DESKTOP
  echo "autostart on sign-in: $autostart"
fi

# what the launcher needs (it lists it; a warning here does not stop the install)
if ! "$here/audio-hud" check; then
  echo "warning: audio-hud is not ready yet: install the missing items listed above" >&2
fi
