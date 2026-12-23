import "./style.css";
import { PadTest } from "../apps/pad-test.ts";
import { ScrollingText, type ScrollDirection } from "../apps/scrolling-text.ts";
import { Presentation } from "../core/presentation.ts";
import type { PadEvent } from "../drivers/display.ts";
import { LaunchpadXDriver } from "../drivers/launchpad-x.ts";
import { VirtualDriver } from "../drivers/virtual.ts";
import type { RGB } from "../graphics/framebuffer.ts";

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: ${id}`);
  return element as T;
}

const message = byId<HTMLTextAreaElement>("message");
const speed = byId<HTMLInputElement>("speed");
const direction = byId<HTMLSelectElement>("direction");
const loop = byId<HTMLInputElement>("loop");
const colorInput = byId<HTMLInputElement>("color");
const brightness = byId<HTMLInputElement>("brightness");
const play = byId<HTMLButtonElement>("play");
const previewState = byId<HTMLOutputElement>("preview-state");
const scrollMode = byId<HTMLButtonElement>("mode-scroll");
const padMode = byId<HTMLButtonElement>("mode-pads");

const preview = new VirtualDriver(byId("grid"));
const presentation = new Presentation(preview);
const scroll = new ScrollingText(message.value);
scroll.speed = Number(speed.value);
scroll.setDirection(direction.value as ScrollDirection);
scroll.loop = loop.checked;
const padTest = new PadTest();
let mode: "scroll" | "pads" = "scroll";
let lastPad: PadEvent | undefined;
let lastTick: number | undefined;

function displayColor(): RGB {
  const color = Number.parseInt(colorInput.value.slice(1), 16);
  const factor = Number(brightness.value) / 100;
  return [
    Math.round(((color >> 16) & 255) * factor),
    Math.round(((color >> 8) & 255) * factor),
    Math.round((color & 255) * factor),
  ];
}

function redraw(): void {
  if (mode === "scroll") {
    scroll.render(presentation.frame, displayColor());
    play.textContent = scroll.playing ? "Пауза" : "Старт";
    previewState.value = scroll.blanked ? "Погашен" : scroll.playing ? "Воспроизведение" : "Пауза";
  } else {
    padTest.render(presentation.frame, displayColor());
    previewState.value = lastPad
      ? `Ряд ${lastPad.y + 1}, столбец ${lastPad.x + 1}`
      : "Нажми пэд, чтобы включить или погасить клетку.";
  }
  presentation.present();
  presentation.flushMidi(performance.now());
}

function setMode(next: "scroll" | "pads"): void {
  mode = next;
  lastTick = undefined;
  const testing = mode === "pads";
  scrollMode.setAttribute("aria-pressed", String(!testing));
  padMode.setAttribute("aria-pressed", String(testing));
  byId("scroll-controls").hidden = testing;
  byId("playback").hidden = testing;
  byId("pad-controls").hidden = !testing;
  preview.setInteractive(testing);
  redraw();
}

function onPad(event: PadEvent): void {
  if (mode === "pads" && padTest.onInput(event)) {
    lastPad = event;
    redraw();
  }
}

function tick(timestamp: number): void {
  const elapsed = lastTick === undefined ? 0 : (timestamp - lastTick) / 1000;
  lastTick = timestamp;
  if (mode === "scroll" && scroll.advance(elapsed)) redraw();
  presentation.flushMidi(timestamp);
  requestAnimationFrame(tick);
}

function changePlayback(change: () => void): void {
  change();
  lastTick = undefined;
  redraw();
}

scrollMode.onclick = () => setMode("scroll");
padMode.onclick = () => setMode("pads");
preview.subscribe(onPad);
byId("clear-pads").onclick = () => {
  padTest.clear();
  lastPad = undefined;
  redraw();
};
message.oninput = () => changePlayback(() => scroll.setText(message.value));
direction.onchange = () => changePlayback(() => scroll.setDirection(direction.value as ScrollDirection));
speed.oninput = () => {
  scroll.speed = Number(speed.value);
  byId<HTMLOutputElement>("speed-value").value = `${scroll.speed} столбцов/с`;
  lastTick = undefined;
};
loop.onchange = () => { scroll.loop = loop.checked; };
colorInput.oninput = redraw;
brightness.oninput = () => {
  byId<HTMLOutputElement>("brightness-value").value = `${brightness.value}%`;
  redraw();
};
play.onclick = () => changePlayback(() => scroll.togglePlayback());
byId("restart").onclick = () => changePlayback(() => scroll.restart());
byId("blank").onclick = () => changePlayback(() => scroll.blank());
document.querySelectorAll<HTMLButtonElement>("[data-text]").forEach((button) => {
  button.onclick = () => changePlayback(() => {
    message.value = button.dataset.text ?? "";
    scroll.setText(message.value);
    scroll.restart();
  });
});

const scan = byId<HTMLButtonElement>("scan");
const connect = byId<HTMLButtonElement>("connect");
const disconnect = byId<HTMLButtonElement>("disconnect");
const midiInput = byId<HTMLSelectElement>("midi-input");
const midiOutput = byId<HTMLSelectElement>("midi-output");
const midiStatus = byId("midi-status");
let midi: LaunchpadXDriver | undefined;

function selectPorts(select: HTMLSelectElement, ports: MIDIPort[]): void {
  const previous = select.value;
  select.replaceChildren();
  if (!ports.length || (ports.length > 1 && !ports.some((port) => port.id === previous))) {
    select.add(new Option(ports.length ? "Выбери порт" : "Не найден", ""));
  }
  for (const port of ports) select.add(new Option(port.name ?? port.id, port.id));
  if (ports.some((port) => port.id === previous)) select.value = previous;
}

function updateMidiControls(): void {
  const active = midi?.state === "connected" || midi?.state === "connecting" || midi?.state === "waiting";
  scan.disabled = active;
  connect.disabled = active || !midiInput.value || !midiOutput.value;
  disconnect.disabled = !active;
  midiInput.disabled = active || !midi?.inputs.length;
  midiOutput.disabled = active || !midi?.outputs.length;
}

function refreshPorts(): void {
  if (!midi) return;
  selectPorts(midiInput, midi.inputs);
  selectPorts(midiOutput, midi.outputs);
  updateMidiControls();
}

function setMidiStatus(status: string, state = "idle"): void {
  midiStatus.textContent = status;
  midiStatus.dataset.state = state;
}

function onMidiState(): void {
  if (!midi) return;
  const state = midi.state;
  const label = {
    idle: "MIDI отключён.",
    connecting: "Включаю Programmer Mode…",
    connected: "Launchpad X подключён.",
    waiting: "Связь прервана. Подключи Launchpad X снова.",
    error: `Ошибка MIDI. ${midi.error}`,
  }[state];
  presentation.setMidiDisplay(state === "connected" ? midi : undefined, performance.now());
  if (midi.state !== state) return;
  setMidiStatus(label, state);
  updateMidiControls();
}

scan.onclick = async () => {
  scan.disabled = true;
  try {
    if (!midi) {
      if (!navigator.requestMIDIAccess) throw new Error("Открой приложение в Chrome или Edge через localhost или HTTPS.");
      const access = await navigator.requestMIDIAccess({ sysex: true });
      midi = new LaunchpadXDriver(access);
      midi.subscribe(onPad);
      midi.subscribeConnection(onMidiState);
      access.addEventListener("statechange", refreshPorts);
    }
    refreshPorts();
    setMidiStatus(midi.inputs.length && midi.outputs.length
      ? "Выбери вход и выход Launchpad X."
      : "Launchpad X не найден. Проверь USB-кабель и MIDI-порты.");
  } catch (error) {
    setMidiStatus(`MIDI недоступен. ${String(error)}`, "error");
  } finally {
    updateMidiControls();
  }
};
midiInput.onchange = updateMidiControls;
midiOutput.onchange = updateMidiControls;
connect.onclick = () => { void midi?.connect(midiInput.value, midiOutput.value); };
disconnect.onclick = () => { void midi?.disconnect(); };
window.addEventListener("pagehide", () => { void midi?.disconnect(); });
document.addEventListener("visibilitychange", () => { lastTick = undefined; });

setMode("scroll");
requestAnimationFrame(tick);
