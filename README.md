# MatrixOS for Launchpad X

A browser-based 8×8 RGB display for the Novation Launchpad X. The virtual grid works without a controller.

## Run locally

Requires Node.js 22.18 or newer.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. In the launcher, select the blue tile for **Бегущая строка** or the green tile for **Проверка пэдов**. Select the amber tile for **Змейка**. In Snake, press a pad to start or turn relative to the head, or use the arrow keys or WASD. Speed and wall behavior are adjustable in the browser. Use **Меню** or Escape to return. You can also switch apps using the buttons above the grid. The pad test works with a mouse, touch or the keyboard. Use **Очистить** to reset all cells.

To run the standalone version of the original scrolling app, open `public/legacy.html` in a browser. The production build also includes it at `legacy.html`.

## Connect a Launchpad X

Use Chrome or Edge on localhost or HTTPS. Plug in the controller and close any other software controlling its lights. Click **Найти устройство**, allow Web MIDI with SysEx, select the input and output belonging to the same Launchpad X, and click **Подключить**.

In pad-test mode, press the four corner pads and confirm that the matching cells change on both displays. Unplug USB, change a cell in the preview, and plug the same controller back in. Once it is detected, MatrixOS enters Programmer Mode again and sends the current frame. The app reconnects by the selected port IDs. If a browser assigns new IDs, it falls back to matching by port name when there is one match and the name has not been shared by another connected port during the session. Click **Отключить** to clear the matrix and restore Live Mode.

The automated tests use simulated MIDI ports. Timing, pressure behavior, and reconnect still need verification on a physical Launchpad X.

## Check and build

```sh
npm test
npm run build
npm run preview
```

Vite writes the browser bundle to `dist/`.

- [MatrixOS architecture and roadmap](docs/MatrixOS_Architecture.md)
- [Novation LED lighting and pad layout](https://userguides.novationmusic.com/hc/en-gb/articles/24001475492498-Controlling-the-Launchpad-X-surface)
- [Novation MIDI ports and protocol](https://userguides.novationmusic.com/hc/en-gb/articles/24001489325330-MIDI-on-Launchpad-X)
