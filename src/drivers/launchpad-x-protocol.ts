import { type Framebuffer, HEIGHT, WIDTH } from "../graphics/framebuffer.ts";
import type { PadEvent } from "./display.ts";

const HEADER = [0xf0, 0x00, 0x20, 0x29, 0x02, 0x0c];
const END_SYSEX = 0xf7;

export function programmerMode(enabled: boolean): number[] {
  return [...HEADER, 0x0e, Number(enabled), END_SYSEX];
}

export function encodeFrame(frame: Framebuffer): Uint8Array {
  const message = new Uint8Array(HEADER.length + 2 + WIDTH * HEIGHT * 5);
  message.set(HEADER);
  message[HEADER.length] = 0x03;
  let offset = HEADER.length + 1;

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const index = (y * WIDTH + x) * 3;
      message[offset++] = 0x03;
      message[offset++] = (HEIGHT - y) * 10 + x + 1;
      for (let channel = 0; channel < 3; channel++) {
        message[offset++] = Math.round(frame.pixels[index + channel] * 127 / 255);
      }
    }
  }
  message[offset] = END_SYSEX;
  return message;
}

export function decodePad(data: Uint8Array, timestamp: number): PadEvent | undefined {
  if (data.length !== 3) return;
  const [status, address, value] = data;
  const command = status & 0xf0;
  const x = address % 10 - 1;
  const y = HEIGHT - Math.floor(address / 10);
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;

  const pad = { x, y, timestamp, source: "midi" as const };
  if (command === 0x80 || (command === 0x90 && value === 0)) return { ...pad, type: "release" };
  if (command === 0x90) return { ...pad, type: "press", velocity: value / 127 };
  if (command === 0xa0) return { ...pad, type: "pressure", pressure: value / 127 };
}
