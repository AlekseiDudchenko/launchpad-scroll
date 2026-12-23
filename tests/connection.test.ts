import assert from "node:assert/strict";
import test from "node:test";
import { PadTest } from "../src/apps/pad-test.ts";
import { Presentation } from "../src/core/presentation.ts";
import { LaunchpadXDriver } from "../src/drivers/launchpad-x.ts";
import { encodeFrame, programmerMode } from "../src/drivers/launchpad-x-protocol.ts";

class Port extends EventTarget {
  readonly name = "Launchpad X MIDI";
  readonly messages: number[][] = [];
  state = "connected";
  usable = false;

  readonly id: string;
  readonly type: "input" | "output";

  constructor(id: string, type: "input" | "output") {
    super();
    this.id = id;
    this.type = type;
  }

  async open() {
    this.usable = true;
    return this;
  }

  async close() {
    this.usable = false;
    return this;
  }

  send(bytes: Iterable<number>) {
    assert.equal(this.state, "connected");
    assert.equal(this.usable, true);
    this.messages.push([...bytes]);
  }
}

class Access extends EventTarget {
  inputs = new Map<string, Port>();
  outputs = new Map<string, Port>();

  change(port: Port, state: "connected" | "disconnected") {
    port.state = state;
    const event = new Event("statechange");
    this.dispatchEvent(Object.assign(event, { port }));
  }

  addPair(inputId: string, outputId: string) {
    const input = new Port(inputId, "input");
    const output = new Port(outputId, "output");
    this.inputs.set(inputId, input);
    this.outputs.set(outputId, output);
    return { input, output };
  }
}

function waitForState(driver: LaunchpadXDriver, state: LaunchpadXDriver["state"]) {
  if (driver.state === state) return Promise.resolve();
  return new Promise<void>((ready) => {
    const unsubscribe = driver.subscribeConnection(() => {
      if (driver.state !== state) return;
      unsubscribe();
      ready();
    });
  });
}

test("USB reconnect sends the latest complete frame after re-entering Programmer Mode", { timeout: 1000 }, async () => {
  const access = new Access();
  const first = access.addPair("input", "output");
  const midi = new LaunchpadXDriver(access as unknown as MIDIAccess, async () => {});
  const preview: number[][] = [];
  const presentation = new Presentation({ render: (frame) => preview.push([...frame.pixels]) });
  const pads = new PadTest();

  midi.subscribeConnection(() => presentation.setMidiDisplay(midi.state === "connected" ? midi : undefined, 0));
  midi.subscribe((event) => {
    if (pads.onInput(event)) {
      pads.render(presentation.frame, [255, 0, 0]);
      presentation.present();
    }
  });

  await midi.connect(first.input.id, first.output.id);
  assert.equal(midi.state, "connected");
  assert.deepEqual(first.output.messages[0], programmerMode(true));

  first.input.dispatchEvent(Object.assign(new Event("midimessage"), { data: Uint8Array.from([0x90, 81, 127]) }));
  assert.deepEqual(preview.at(-1)?.slice(0, 3), [255, 0, 0]);
  presentation.flushMidi(50);
  assert.deepEqual(first.output.messages.at(-1), [...encodeFrame(presentation.frame)]);

  access.change(first.input, "disconnected");
  access.change(first.output, "disconnected");
  await waitForState(midi, "waiting");
  const oldMessageCount = first.output.messages.length;
  presentation.frame.setPixel(7, 7, [3, 128, 255]);
  presentation.present();
  presentation.flushMidi(100);
  assert.equal(first.output.messages.length, oldMessageCount);

  const second = access.addPair("new-input-id", "new-output-id");
  access.change(second.input, "connected");
  access.change(second.output, "connected");
  await waitForState(midi, "connected");
  assert.deepEqual(second.output.messages, [programmerMode(true), [...encodeFrame(presentation.frame)]]);
  await midi.disconnect();
  assert.equal(midi.state, "idle");
  assert.deepEqual(second.output.messages.at(-1), programmerMode(false));
  assert.equal(second.input.usable || second.output.usable, false);
});

test("cancelling while Programmer Mode settles restores Live Mode and closes both ports", { timeout: 1000 }, async () => {
  const access = new Access();
  const { input, output } = access.addPair("input", "output");
  let looksReady!: () => void;
  let enteredMode!: () => void;
  const modeEntered = new Promise<void>((ready) => { enteredMode = ready; });
  const delay = new Promise<void>((ready) => { looksReady = ready; });
  const driver = new LaunchpadXDriver(access as unknown as MIDIAccess, () => {
    enteredMode();
    return delay;
  });

  const connecting = driver.connect(input.id, output.id);
  await modeEntered;
  const disconnecting = driver.disconnect();
  assert.deepEqual(output.messages.at(-1), programmerMode(false));
  looksReady();
  await Promise.all([connecting, disconnecting]);
  assert.equal(driver.state, "idle");
  assert.equal(input.usable || output.usable, false);
});

test("reconnect never takes over a second Launchpad with the same port names", { timeout: 1000 }, async () => {
  for (const secondAlreadyConnected of [true, false]) {
    const access = new Access();
    const first = access.addPair("first-input", "first-output");
    const initiallyPresent = secondAlreadyConnected ? access.addPair("other-input", "other-output") : undefined;
    const driver = new LaunchpadXDriver(access as unknown as MIDIAccess, async () => {});
    await driver.connect(first.input.id, first.output.id);

    const other = initiallyPresent ?? access.addPair("other-input", "other-output");
    if (!initiallyPresent) {
      access.change(other.input, "connected");
      access.change(other.output, "connected");
    }
    access.change(first.input, "disconnected");
    access.change(first.output, "disconnected");
    await waitForState(driver, "waiting");
    assert.equal(other.input.usable || other.output.usable, false);
    assert.deepEqual(other.output.messages, []);

    access.change(first.input, "connected");
    access.change(first.output, "connected");
    await waitForState(driver, "connected");
    assert.deepEqual(first.output.messages.at(-1), programmerMode(true));
    assert.deepEqual(other.output.messages, []);
    await driver.disconnect();
  }
});
