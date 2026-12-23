import assert from "node:assert/strict";
import test from "node:test";
import { Launcher } from "../src/apps/launcher.ts";
import { Presentation } from "../src/core/presentation.ts";
import { Runtime, type Application } from "../src/core/runtime.ts";
import type { PadEvent } from "../src/drivers/display.ts";

type AppId = "home" | "work";
const press: PadEvent = { type: "press", source: "virtual", x: 2, y: 1, timestamp: 0, velocity: 1 };

function setup(work: () => Application<AppId>) {
  const active: AppId[] = [];
  const failures: { id: AppId; error: unknown }[] = [];
  const latest = new Uint8Array(192);
  const presentation = new Presentation({ render: (frame) => latest.set(frame.pixels) });
  const launcher = new Launcher<AppId>([{ id: "work", label: "Work", top: 1, color: [255, 0, 0] }]);
  const runtime = new Runtime<AppId>("home", { home: () => launcher, work }, presentation, {
    appearance: () => ({ color: [0, 0, 100], brightness: 1 }),
    activeChanged: (id) => active.push(id),
    framePresented: () => {},
    failed: (id, error) => failures.push({ id, error }),
  });
  runtime.start("home");
  return { runtime, active, failures, latest };
}

test("launch from the grid, route complete gestures to the active app and return home", () => {
  const lifecycle: string[] = [];
  const events: string[] = [];
  const { runtime, active, latest } = setup(() => ({
    onStart: (context) => {
      lifecycle.push("start");
      context.onCleanup(() => lifecycle.push("cleanup"));
    },
    onStop: () => lifecycle.push("stop"),
    onRender: (frame, style) => frame.setPixel(0, 0, style.color),
    onInput: (event) => {
      events.push(event.type);
      return undefined;
    },
  }));

  assert.equal(latest[30], 255);
  runtime.input({ ...press, x: 0 });
  assert.deepEqual(active, ["home"]);
  runtime.input(press);
  assert.deepEqual(active, ["home", "work"]);
  assert.deepEqual([...latest.slice(0, 3)], [0, 0, 100]);
  runtime.input({ ...press, type: "release" });
  assert.deepEqual(events, []);
  runtime.input(press);
  runtime.input({ ...press, type: "pressure", pressure: 0.5 });
  runtime.input({ ...press, type: "release" });
  runtime.input({ type: "systemButton", button: "home", action: "release" });
  assert.deepEqual(events, ["press", "pressure", "release"]);

  runtime.input({ type: "systemButton", button: "home", action: "press" });
  assert.deepEqual(active, ["home", "work", "home"]);
  assert.deepEqual(lifecycle, ["start", "stop", "cleanup"]);
  assert.deepEqual([...latest.slice(0, 3)], [0, 0, 0]);
  assert.equal(latest[30], 255);
});

test("a failed startup or render rolls back the frame and releases every registered resource", () => {
  for (const phase of ["start", "render"]) {
    const released: number[] = [];
    const { runtime, latest, active, failures } = setup(() => ({
      onStart: (context) => {
        context.onCleanup(() => released.push(1));
        context.onCleanup(() => { throw new Error("cleanup failed"); });
        context.onCleanup(() => released.push(3));
        if (phase === "start") throw new Error("startup failed");
      },
      onRender: (frame) => {
        frame.setPixel(0, 0, [0, 0, 100]);
        throw new Error("render failed");
      },
    }));
    runtime.start("work");
    assert.equal(active.at(-1), "home");
    assert.deepEqual(released, [3, 1]);
    assert.deepEqual([...latest.slice(0, 3)], [0, 0, 0]);
    assert.equal(latest[30], 255);
    assert.deepEqual(failures.map(({ id }) => id), ["work"]);
    assert.ok(failures[0].error instanceof AggregateError);
  }
});

test("scheduler resets time across navigation and recovers after an update failure", () => {
  const deltas: number[] = [];
  const { runtime, active, failures } = setup(() => ({
    onUpdate: (seconds) => {
      deltas.push(seconds);
      if (seconds > 0) throw new Error("update failed");
      return false;
    },
    onRender: () => {},
  }));
  runtime.tick(100);
  runtime.start("work");
  runtime.tick(5000);
  runtime.tick(5250);
  assert.deepEqual(deltas, [0, 0.25]);
  assert.deepEqual(active, ["home", "work", "home"]);
  assert.equal(failures[0].id, "work");
});
