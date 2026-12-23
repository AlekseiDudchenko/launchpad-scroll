import type { Appearance, Application } from "../core/runtime.ts";
import type { PadEvent } from "../drivers/display.ts";
import type { Framebuffer, RGB } from "../graphics/framebuffer.ts";

interface Tile<Id extends string> {
  id: Id;
  label: string;
  top: number;
  color: RGB;
}

export class Launcher<Id extends string> implements Application<Id> {
  private readonly tiles: readonly Tile<Id>[];

  constructor(tiles: readonly Tile<Id>[]) {
    this.tiles = tiles;
  }

  tileAt(x: number, y: number): Tile<Id> | undefined {
    if (x < 2 || x >= 6) return;
    return this.tiles.find((tile) => y >= tile.top && y < tile.top + 2);
  }

  onInput(event: PadEvent): { launch: Id } | undefined {
    if (event.type !== "press") return;
    const tile = this.tileAt(event.x, event.y);
    if (tile) return { launch: tile.id };
  }

  onRender(frame: Framebuffer, { brightness }: Appearance): void {
    for (const tile of this.tiles) {
      const [r, g, b] = tile.color;
      const color: RGB = [Math.round(r * brightness), Math.round(g * brightness), Math.round(b * brightness)];
      for (let y = tile.top; y < tile.top + 2; y++) {
        for (let x = 2; x < 6; x++) frame.setPixel(x, y, color);
      }
    }
  }
}
