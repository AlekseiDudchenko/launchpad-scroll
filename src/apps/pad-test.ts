import type { PadEvent } from "../drivers/display.ts";
import { type Framebuffer, HEIGHT, type RGB, WIDTH } from "../graphics/framebuffer.ts";

export class PadTest {
  private readonly lit = new Uint8Array(WIDTH * HEIGHT);

  onInput(event: PadEvent): boolean {
    if (event.type !== "press") return false;

    const index = event.y * WIDTH + event.x;
    this.lit[index] ^= 1;
    return true;
  }

  clear(): void {
    this.lit.fill(0);
  }

  render(frame: Framebuffer, color: RGB): void {
    frame.clear();
    for (let index = 0; index < this.lit.length; index++) {
      if (this.lit[index]) frame.setPixel(index % WIDTH, Math.floor(index / WIDTH), color);
    }
  }
}
