import "./style.css";
import { Launcher } from "../apps/launcher.ts";
import { PadTest } from "../apps/pad-test.ts";
import { ScrollingText, type ScrollDirection } from "../apps/scrolling-text.ts";
import { SnakeGame, type SnakeDirection } from "../apps/snake.ts";
import { Presentation } from "../core/presentation.ts";
import { Runtime, type AppContext, type Appearance } from "../core/runtime.ts";
import type { PadEvent, SystemButtonEvent } from "../drivers/display.ts";
import { LaunchpadXDriver } from "../drivers/launchpad-x.ts";
import { VirtualDriver } from "../drivers/virtual.ts";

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
const snakePlay = byId<HTMLButtonElement>("snake-play");
const snakeSpeed = byId<HTMLInputElement>("snake-speed");
const snakeWall = byId<HTMLSelectElement>("snake-wall");
const previewState = byId<HTMLOutputElement>("preview-state");
const appError = byId("app-error");
const grid = byId("grid");

type AppId = "home" | "scroll" | "pads" | "snake";
const appNames: Record<AppId, string> = {
  home: "Меню",
  scroll: "Бегущая строка",
  pads: "Проверка пэдов",
  snake: "Змейка",
};
const appButtons: Record<AppId, HTMLButtonElement> = {
  home: byId("mode-home"),
  scroll: byId("mode-scroll"),
  pads: byId("mode-pads"),
  snake: byId("mode-snake"),
};
const homeKey: SystemButtonEvent = { type: "systemButton", button: "home", action: "press" };

const preview = new VirtualDriver(grid);
const presentation = new Presentation(preview);
const launcher = new Launcher<AppId>([
  { id: "scroll", label: appNames.scroll, top: 1, color: [104, 173, 255] },
  { id: "pads", label: appNames.pads, top: 5, color: [174, 245, 139] },
  { id: "snake", label: appNames.snake, top: 3, color: [255, 192, 113] },
]);
const scroll = new ScrollingText(message.value);
scroll.speed = Number(speed.value);
scroll.setDirection(direction.value as ScrollDirection);
scroll.loop = loop.checked;
const padTest = new PadTest();
const snake = new SnakeGame();
const snakeKeys: Readonly<Partial<Record<string, SnakeDirection>>> = {
  ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
  KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right",
};
let lastPad: PadEvent | undefined;

function appearance(): Appearance {
  const color = Number.parseInt(colorInput.value.slice(1), 16);
  const factor = Number(brightness.value) / 100;
  return {
    brightness: factor,
    color: [
      Math.round(((color >> 16) & 255) * factor),
      Math.round(((color >> 8) & 255) * factor),
      Math.round((color & 255) * factor),
    ],
  };
}

function updateStatus(id: AppId): void {
  if (id === "scroll") {
    play.textContent = scroll.playing ? "Пауза" : "Старт";
    previewState.value = scroll.blanked ? "Погашен" : scroll.playing ? "Воспроизведение" : "Пауза";
  } else if (id === "pads") {
    previewState.value = lastPad
      ? `Ряд ${lastPad.y + 1}, столбец ${lastPad.x + 1}`
      : "Нажми пэд, чтобы включить или погасить клетку.";
  } else if (id === "snake") {
    const status = {
      ready: "Нажми пэд или «Старт»",
      running: "В игре",
      paused: "Пауза",
      wall: "Столкновение с краем",
      body: "Столкновение с хвостом",
      won: "Матрица заполнена",
    }[snake.phase];
    const label = {
      ready: "Старт",
      running: "Пауза",
      paused: "Продолжить",
      wall: "Играть снова",
      body: "Играть снова",
      won: "Играть снова",
    }[snake.phase];
    const description = `Счёт ${snake.score} · ${status}`;
    if (previewState.value !== description) previewState.value = description;
    if (snakePlay.textContent !== label) snakePlay.textContent = label;
  } else {
    previewState.value = "Синий — бегущая строка. Янтарный — змейка. Зелёный — проверка пэдов.";
  }
}

function showApplication(id: AppId): void {
  const focusWasOnGrid = grid.contains(document.activeElement);
  for (const [appId, button] of Object.entries(appButtons)) {
    button.setAttribute("aria-pressed", String(appId === id));
  }
  byId("scroll-controls").hidden = id !== "scroll";
  byId("playback").hidden = id !== "scroll";
  byId("pad-controls").hidden = id !== "pads";
  byId("snake-controls").hidden = id !== "snake";
  byId("snake-playback").hidden = id !== "snake";
  byId("color-control").hidden = id === "snake";
  preview.configurePads(id !== "scroll", id === "home" ? (x, y) => launcher.tileAt(x, y)?.label : undefined);
  appError.hidden = true;
  if (focusWasOnGrid) appButtons[id].focus();
}

function scopedEvents(context: AppContext): AddEventListenerOptions {
  const controller = new AbortController();
  context.onCleanup(() => controller.abort());
  return { signal: controller.signal };
}

function changePlayback(change: () => void): void {
  change();
  runtime.resetClock();
  runtime.refresh();
}

function bindScrollControls(context: AppContext): void {
  const options = scopedEvents(context);
  message.addEventListener("input", () => changePlayback(() => scroll.setText(message.value)), options);
  direction.addEventListener("change", () => changePlayback(() => {
    scroll.setDirection(direction.value as ScrollDirection);
  }), options);
  speed.addEventListener("input", () => {
    scroll.speed = Number(speed.value);
    byId<HTMLOutputElement>("speed-value").value = `${scroll.speed} столбцов/с`;
    runtime.resetClock();
  }, options);
  loop.addEventListener("change", () => { scroll.loop = loop.checked; }, options);
  play.addEventListener("click", () => changePlayback(() => scroll.togglePlayback()), options);
  byId("restart").addEventListener("click", () => changePlayback(() => scroll.restart()), options);
  byId("blank").addEventListener("click", () => changePlayback(() => scroll.blank()), options);
  document.querySelectorAll<HTMLButtonElement>("[data-text]").forEach((button) => {
    button.addEventListener("click", () => changePlayback(() => {
      message.value = button.dataset.text ?? "";
      scroll.setText(message.value);
      scroll.restart();
    }), options);
  });
}

function bindSnakeControls(context: AppContext): void {
  const options = scopedEvents(context);

  const updateSpeed = () => {
    snake.speed = Number(snakeSpeed.value);
    const unit = snake.speed < 5 ? "шага" : "шагов";
    byId<HTMLOutputElement>("snake-speed-value").value = `${snake.speed} ${unit}/с`;
  };
  const updateWalls = () => { snake.wrap = snakeWall.value === "wrap"; };
  updateSpeed();
  updateWalls();
  snakeSpeed.addEventListener("input", updateSpeed, options);
  snakeWall.addEventListener("change", updateWalls, options);
  snakePlay.addEventListener("click", () => changePlayback(() => {
    if (snake.phase === "running") snake.pause();
    else snake.start();
  }), options);
  byId("snake-reset").addEventListener("click", () => changePlayback(() => snake.reset()), options);

  document.addEventListener("keydown", (event) => {
    const inputDirection = snakeKeys[event.code];
    if (!inputDirection || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey
      || (event.target instanceof Element && event.target.closest("input, select, textarea"))) return;

    event.preventDefault();
    if (event.repeat) return;
    if (snake.phase === "running") snake.turn(inputDirection);
    else changePlayback(() => {
      snake.start();
      snake.turn(inputDirection);
    });
  }, options);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && snake.phase === "running") changePlayback(() => snake.pause());
  }, options);
}

const runtime = new Runtime<AppId>("home", {
  home: () => launcher,
  scroll: () => ({
    onStart: bindScrollControls,
    onUpdate: (seconds) => scroll.advance(seconds),
    onRender: (frame, style) => scroll.render(frame, style.color),
  }),
  snake: () => ({
    onStart: bindSnakeControls,
    onStop: () => snake.pause(),
    onUpdate: (seconds) => snake.advance(seconds),
    onInput: (event) => {
      if (event.type !== "press") return;
      const needsStart = snake.phase !== "running";
      if (needsStart) {
        snake.start();
        runtime.resetClock();
      }
      snake.turnToward(event.x, event.y);
      if (needsStart) return { redraw: true };
    },
    onRender: (frame, style) => snake.render(frame, style.brightness),
  }),
  pads: () => ({
    onStart: (context) => {
      byId("clear-pads").addEventListener("click", () => {
        padTest.clear();
        lastPad = undefined;
        runtime.refresh();
      }, scopedEvents(context));
    },
    onInput: (event) => {
      if (!padTest.onInput(event)) return;
      lastPad = event;
      return { redraw: true };
    },
    onRender: (frame, style) => padTest.render(frame, style.color),
  }),
}, presentation, {
  appearance,
  activeChanged: showApplication,
  framePresented: updateStatus,
  failed: (id, error) => {
    console.error(`MatrixOS application failed: ${id}`, error);
    appError.textContent = `Сбой приложения «${appNames[id]}». Выбери приложение в меню.`;
    appError.hidden = false;
  },
});

function onPad(event: PadEvent): void {
  runtime.input(event);
}

function tick(timestamp: number): void {
  runtime.tick(timestamp);
  requestAnimationFrame(tick);
}

appButtons.home.onclick = () => runtime.input(homeKey);
appButtons.scroll.onclick = () => runtime.start("scroll");
appButtons.snake.onclick = () => runtime.start("snake");
appButtons.pads.onclick = () => runtime.start("pads");
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !event.defaultPrevented && !event.repeat) runtime.input(homeKey);
});
preview.subscribe(onPad);
colorInput.oninput = () => runtime.refresh();
brightness.oninput = () => {
  byId<HTMLOutputElement>("brightness-value").value = `${brightness.value}%`;
  runtime.refresh();
};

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
document.addEventListener("visibilitychange", () => runtime.resetClock());

runtime.start("home");
requestAnimationFrame(tick);
