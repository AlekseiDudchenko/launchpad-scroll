import type { DisplayDriver } from "../drivers/display.ts";
import { Framebuffer } from "../graphics/framebuffer.ts";

export class Presentation {
  readonly frame = new Framebuffer();
  private midiDisplay?: DisplayDriver;
  private pendingMidiFrame = false;
  private lastMidiFrameAt = -Infinity;

  private readonly preview: DisplayDriver;
  private readonly midiFramesPerSecond: number;

  constructor(preview: DisplayDriver, midiFramesPerSecond = 30) {
    this.preview = preview;
    this.midiFramesPerSecond = midiFramesPerSecond;
  }

  present(): void {
    this.preview.render(this.frame);
    if (this.midiDisplay) this.pendingMidiFrame = true;
  }

  setMidiDisplay(display: DisplayDriver | undefined, now: number): void {
    this.midiDisplay = display;
    this.pendingMidiFrame = Boolean(display);
    this.lastMidiFrameAt = -Infinity;
    this.flushMidi(now);
  }

  flushMidi(now: number): void {
    if (!this.midiDisplay || !this.pendingMidiFrame) return;
    if (now - this.lastMidiFrameAt < 1000 / this.midiFramesPerSecond) return;

    this.pendingMidiFrame = false;
    this.lastMidiFrameAt = now;
    this.midiDisplay.render(this.frame);
  }
}
