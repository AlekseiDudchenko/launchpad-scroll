import type { Framebuffer } from "../graphics/framebuffer.ts";

export interface DisplayDriver {
  render(frame: Framebuffer): void;
}

interface PadPosition {
  x: number;
  y: number;
  timestamp: number;
  source: "midi" | "virtual" | "keyboard";
}

export type PadEvent = PadPosition & (
  | { type: "press"; velocity: number }
  | { type: "release" }
  | { type: "pressure"; pressure: number }
);

export interface InputDriver {
  subscribe(listener: (event: PadEvent) => void): () => void;
}

export interface SystemButtonEvent {
  type: "systemButton";
  button: "home";
  action: "press" | "release";
}
