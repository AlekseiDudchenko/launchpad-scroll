# Launchpad Scroll

Turn a Novation Launchpad X into an 8×8 RGB scrolling text display with Web MIDI.

## Features

- Cyrillic, Latin letters, digits and basic punctuation
- Live 8×8 preview (no hardware required)
- Adjustable text, color, brightness, speed and scrolling direction
- Loop, pause, restart and blank display
- USB MIDI connection and automatic Programmer Mode selection
- No external JavaScript dependencies; all processing is local

## Run on macOS

Connect your Launchpad X via USB, close other MIDI applications, and open `index.html` in Chrome or Edge. If MIDI access is blocked for local files, serve the repository locally:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open <http://localhost:8000/>. Click **Найти устройство**, allow MIDI access (including SysEx), choose the Launchpad X MIDI port (not DAW), then click **Подключить**. Click **Отключить** before leaving to clear the display and return to Live Mode.

## Hardware status

The MIDI implementation has not been tested on a physical Launchpad X. Other Launchpad models are not supported by this implementation.

## Documentation

- [Novation LED lighting](https://userguides.novationmusic.com/hc/en-gb/articles/24001475492498-Controlling-the-Launchpad-X-surface)
- [Novation MIDI protocol](https://userguides.novationmusic.com/hc/en-gb/articles/24001489325330-MIDI-on-Launchpad-X)
