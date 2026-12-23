import assert from "node:assert/strict";
import test from "node:test";
import { PadTest } from "../src/apps/pad-test.ts";
import { ScrollingText } from "../src/apps/scrolling-text.ts";
import { Presentation } from "../src/core/presentation.ts";
import { decodePad, encodeFrame } from "../src/drivers/launchpad-x-protocol.ts";
import { textColumns } from "../src/graphics/font.ts";
import { Framebuffer } from "../src/graphics/framebuffer.ts";

test("the frame clips invalid pixels and encodes all 64 Launchpad X pads", () => {
  const frame = new Framebuffer();
  frame.setPixel(0, 0, [255, 128, 0]);
  frame.setPixel(7, 7, [1, 0, 255]);
  frame.setPixel(8, 0, [255, 255, 255]);
  frame.setPixel(-1, 2, [255, 255, 255]);
  const packet = encodeFrame(frame);

  assert.equal(frame.pixels.length, 192);
  assert.equal(packet.length, 328);
  assert.deepEqual([...packet.slice(0, 12)], [240, 0, 32, 41, 2, 12, 3, 3, 81, 127, 64, 0]);
  assert.deepEqual([...packet.slice(-6)], [3, 18, 0, 0, 127, 247]);
  assert.equal(frame.pixels.filter(Boolean).length, 4);
});

test("presses, releases and per-pad pressure decode to logical coordinates", () => {
  const decode = (...data: number[]) => decodePad(Uint8Array.from(data), 42);
  const corners = [[81, 0, 0], [88, 7, 0], [11, 0, 7], [18, 7, 7]];
  for (const [address, x, y] of corners) {
    assert.deepEqual(decode(0x90, address, 127), { type: "press", x, y, velocity: 1, source: "midi", timestamp: 42 });
  }
  assert.equal(decode(0x82, 81, 5)?.type, "release");
  assert.equal(decode(0x90, 81, 0)?.type, "release");
  assert.deepEqual(decode(0xa0, 18, 63), {
    type: "pressure", x: 7, y: 7, pressure: 63 / 127, source: "midi", timestamp: 42,
  });
  assert.equal(decode(0xb0, 91, 127), undefined);
  assert.equal(decode(0x90, 89, 127), undefined);
  assert.equal(decode(0xd0, 11), undefined);
});

test("scroll retains elapsed time at both speeds across irregular frame cadence", () => {
  for (const speed of [8, 24]) {
    const scroll = new ScrollingText("Проверка скорости ".repeat(20));
    scroll.speed = speed;
    for (let second = 0; second < 3; second++) {
      for (let frame = 0; frame < 60; frame++) scroll.advance((frame % 2 ? 10 : 23 + 1 / 3) / 1000);
    }
    assert.equal(scroll.position, speed * 3);
  }
  assert.deepEqual(textColumns("ПРИВЕТ Ё"), textColumns("привет е\u0308"));
});

test("scroll can stop at an edge, restart in either direction and leave blank mode", () => {
  const scroll = new ScrollingText("ЯЯЯ");
  const frame = new Framebuffer();
  scroll.loop = false;
  scroll.advance(20);
  assert.equal(scroll.playing, false);
  scroll.togglePlayback();
  assert.equal(scroll.position, 0);
  assert.equal(scroll.playing, true);

  scroll.setDirection("right");
  const start = scroll.position;
  scroll.advance(1 / scroll.speed);
  assert.equal(scroll.position, start - 1);
  scroll.blank();
  scroll.render(frame, [255, 0, 0]);
  assert.equal(frame.pixels.some(Boolean), false);
  scroll.togglePlayback();
  assert.equal(scroll.blanked, false);
  assert.equal(scroll.position, start);
});

test("pad mode mirrors the latest frame and coalesces changes within the MIDI interval", () => {
  const preview: number[][] = [];
  const midi: number[][] = [];
  const presentation = new Presentation({ render: (frame) => preview.push([...frame.pixels]) }, 25);
  const hardware = { render: (frame: Framebuffer) => midi.push([...frame.pixels]) };
  const pads = new PadTest();

  const press = decodePad(Uint8Array.from([0x90, 81, 127]), 5)!;
  assert.equal(pads.onInput(press), true);
  pads.render(presentation.frame, [80, 90, 100]);
  presentation.present();
  presentation.setMidiDisplay(hardware, 0);
  assert.deepEqual(midi.at(-1), preview.at(-1));

  assert.equal(pads.onInput({ ...press, type: "release" }), false);
  assert.equal(pads.onInput(press), true);
  pads.render(presentation.frame, [80, 90, 100]);
  presentation.present();
  presentation.flushMidi(39);
  assert.equal(midi.length, 1);
  presentation.flushMidi(40);
  assert.equal(midi.length, 2);
  assert.deepEqual(midi.at(-1), preview.at(-1));
  assert.equal(midi.at(-1)?.some(Boolean), false);
});
