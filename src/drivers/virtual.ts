import { type Framebuffer, HEIGHT, WIDTH } from "../graphics/framebuffer.ts";
import type { DisplayDriver, InputDriver, PadEvent } from "./display.ts";

export class VirtualDriver implements DisplayDriver, InputDriver {
  private readonly pads: HTMLButtonElement[] = [];
  private readonly listeners = new Set<(event: PadEvent) => void>();

  constructor(grid: HTMLElement) {
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const button = document.createElement("button");
        button.className = "pad";
        button.type = "button";
        button.setAttribute("aria-label", `Ряд ${y + 1}, столбец ${x + 1}`);
        button.addEventListener("pointerdown", (event) => {
          if (event.button !== 0 || button.disabled) return;
          button.setPointerCapture(event.pointerId);
          this.emit({ x, y, type: "press", velocity: 1, source: "virtual", timestamp: event.timeStamp });
        });
        button.addEventListener("lostpointercapture", (event) => {
          this.emit({ x, y, type: "release", source: "virtual", timestamp: event.timeStamp });
        });
        button.addEventListener("click", (event) => {
          if (event.detail !== 0) return;
          this.emit({ x, y, type: "press", velocity: 1, source: "keyboard", timestamp: event.timeStamp });
          this.emit({ x, y, type: "release", source: "keyboard", timestamp: event.timeStamp });
        });
        this.pads.push(button);
        grid.append(button);
      }
    }
  }

  configurePads(enabled: boolean, tileLabel?: (x: number, y: number) => string | undefined): void {
    this.pads.forEach((pad, index) => {
      const x = index % WIDTH;
      const y = Math.floor(index / WIDTH);
      const label = tileLabel?.(x, y);
      pad.disabled = !enabled || (tileLabel !== undefined && label === undefined);
      const coordinates = `Ряд ${y + 1}, столбец ${x + 1}`;
      pad.setAttribute("aria-label", label ? `${label}. ${coordinates}` : coordinates);
    });
  }

  subscribe(listener: (event: PadEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  render(frame: Framebuffer): void {
    this.pads.forEach((pad, index) => {
      const offset = index * 3;
      const red = frame.pixels[offset];
      const green = frame.pixels[offset + 1];
      const blue = frame.pixels[offset + 2];
      if (red || green || blue) {
        pad.style.setProperty("--pixel", `rgb(${red} ${green} ${blue})`);
      } else {
        pad.style.removeProperty("--pixel");
      }
    });
  }

  private emit(event: PadEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }
}
