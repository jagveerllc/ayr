set -x
dmg=$(ls files/*mac-arm64.dmg)
mark() { xattr "$@" com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)"; }
mark -w "$dmg" 2>/dev/null || xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$dmg"
mkdir vol shots; hdiutil attach -nobrowse -mountpoint vol "$dmg"
cp -R "vol/Ayrport Player.app" /Applications/
app="/Applications/Ayrport Player.app"
xattr -r -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" "$app"
sw_vers; spctl --status
spctl --assess --verbose=4 --type execute "$app"
spctl --assess --verbose=4 --type open --context context:primary-signature "$dmg"
codesign --verify --deep --strict --verbose=2 "$app"
say_windows() {
  for p in CoreServicesUIAgent "System Settings" "Ayrport Player" SecurityAgent; do
    echo "== $p"
    osascript -e "tell application \"System Events\" to tell process \"$p\" to get {name, value of static texts, name of buttons} of windows" 2>&1 | cut -c1-900
  done
}
( open "$app"; echo "open: $?" ) & sleep 12
screencapture -x shots/1-open.png; say_windows
osascript -e 'tell application "System Events" to tell process "CoreServicesUIAgent" to click button "Done" of window 1' ; sleep 2
open "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security"; sleep 8
screencapture -x shots/2-settings.png
osascript -e 'tell application "System Events" to tell process "System Settings" to get entire contents of window 1' 2>&1 | tr ',' '\n' | grep -iE "button|static" | head -60
osascript <<'A'
tell application "System Events" to tell process "System Settings"
  repeat with one in (entire contents of window 1)
    try
      if (name of one) contains "Open Anyway" then
        click one
        exit repeat
      end if
    end try
  end repeat
end tell
A
sleep 5; screencapture -x shots/3-anyway.png; say_windows
# What the app keeps in the keychain, once it runs
xattr -r -d com.apple.quarantine "$app"; osascript -e 'tell application "System Events" to keystroke return' ; open "$app"; sleep 15
screencapture -x shots/4-runs.png; ps aux | grep -c "[A]yrport Player"
security find-generic-password -s "Ayrport Player Safe Storage"; security dump-keychain | grep -i ayrport
exit 0
