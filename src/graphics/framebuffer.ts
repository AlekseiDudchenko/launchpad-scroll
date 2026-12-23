export const WIDTH = 8;
export const HEIGHT = 8;
export type RGB = readonly [red: number, green: number, blue: number];

export class Framebuffer {
  readonly pixels = new Uint8Array(WIDTH * HEIGHT * 3);

  clear(): void {
    this.pixels.fill(0);
  }

  setPixel(x: number, y: number, [red, green, blue]: RGB): void {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) {
      return;
    }
    const offset = (y * WIDTH + x) * 3;
    this.pixels[offset] = red;
    this.pixels[offset + 1] = green;
    this.pixels[offset + 2] = blue;
  }
}
