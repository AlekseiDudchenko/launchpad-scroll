import { textColumns } from "../graphics/font.ts";
import { type Framebuffer, HEIGHT, type RGB, WIDTH } from "../graphics/framebuffer.ts";

export type ScrollDirection = "left" | "right";

export class ScrollingText {
  speed = 8;
  loop = true;
  playing = true;
  blanked = false;
  position = 0;

  private columns: number[];
  private direction: ScrollDirection = "left";
  private remainingColumns = 0;

  constructor(text: string) {
    this.columns = textColumns(text);
  }

  setText(text: string): void {
    this.columns = textColumns(text);
    this.reset();
  }

  setDirection(direction: ScrollDirection): void {
    this.direction = direction;
    this.reset();
  }

  restart(): void {
    this.reset();
    this.playing = true;
  }

  blank(): void {
    this.blanked = true;
    this.playing = false;
  }

  togglePlayback(): void {
    if (this.playing) {
      this.playing = false;
      return;
    }
    if (this.blanked || this.position === this.endPosition) this.reset();
    this.playing = true;
  }

  advance(seconds: number): boolean {
    if (!this.playing || seconds <= 0) return false;

    const distance = this.remainingColumns + seconds * this.speed;
    const steps = Math.floor(distance + 1e-9);
    this.remainingColumns = Math.max(0, distance - steps);
    if (!steps) return false;

    const last = this.columns.length - WIDTH;
    const next = this.position + steps * (this.direction === "left" ? 1 : -1);
    if (this.loop) {
      const frameCount = last + 1;
      this.position = ((next % frameCount) + frameCount) % frameCount;
    } else {
      this.position = Math.min(last, Math.max(0, next));
      if (this.position === this.endPosition) this.playing = false;
    }
    return true;
  }

  render(frame: Framebuffer, color: RGB): void {
    frame.clear();
    if (this.blanked) return;

    for (let x = 0; x < WIDTH; x++) {
      const column = this.columns[this.position + x] ?? 0;
      for (let y = 0; y < HEIGHT; y++) {
        if (column & (1 << y)) frame.setPixel(x, y, color);
      }
    }
  }

  private get endPosition(): number {
    return this.direction === "left" ? this.columns.length - WIDTH : 0;
  }

  private reset(): void {
    this.position = this.direction === "left" ? 0 : this.columns.length - WIDTH;
    this.blanked = false;
    this.remainingColumns = 0;
  }
}
