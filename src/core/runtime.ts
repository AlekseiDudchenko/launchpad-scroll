import type { PadEvent, SystemButtonEvent } from "../drivers/display.ts";
import type { Framebuffer, RGB } from "../graphics/framebuffer.ts";
import type { Presentation } from "./presentation.ts";

export interface Appearance {
  color: RGB;
  brightness: number;
}

export interface AppContext {
  onCleanup(dispose: () => void): void;
}

export interface Application<Id extends string> {
  onStart?(context: AppContext): void;
  onUpdate?(seconds: number): boolean;
  onRender(frame: Framebuffer, appearance: Appearance): void;
  onInput?(event: PadEvent): { launch: Id } | { redraw: true } | undefined;
  onStop?(): void;
}

interface Session<Id extends string> {
  id: Id;
  app: Application<Id>;
  cleanup: Array<() => void>;
  heldPads: Set<string>;
}

interface RuntimeHost<Id extends string> {
  appearance(): Appearance;
  activeChanged(id: Id): void;
  framePresented(id: Id): void;
  failed(id: Id, error: unknown): void;
}

export class Runtime<Id extends string> {
  private session?: Session<Id>;
  private lastTick?: number;
  private readonly home: Id;
  private readonly apps: Record<Id, () => Application<Id>>;
  private readonly presentation: Presentation;
  private readonly host: RuntimeHost<Id>;

  constructor(home: Id, apps: Record<Id, () => Application<Id>>, presentation: Presentation, host: RuntimeHost<Id>) {
    this.home = home;
    this.apps = apps;
    this.presentation = presentation;
    this.host = host;
  }

  start(id: Id): void {
    if (this.session?.id === id) return;
    const previous = this.session?.id ?? id;
    try {
      this.stop();
    } catch (error) {
      this.recover(previous, error);
      return;
    }
    try {
      this.open(id);
    } catch (error) {
      this.recover(id, error);
    }
  }

  input(event: PadEvent | SystemButtonEvent): void {
    if (event.type === "systemButton") {
      if (event.button === "home" && event.action === "press") this.start(this.home);
      return;
    }

    const session = this.session;
    if (!session) return;
    const pad = `${event.source}:${event.x}:${event.y}`;
    if (event.type === "press") session.heldPads.add(pad);
    else if (!session.heldPads.has(pad)) return;
    if (event.type === "release") session.heldPads.delete(pad);

    try {
      const result = session.app.onInput?.(event);
      if (result && "launch" in result) this.start(result.launch);
      else if (result?.redraw) this.paint(session);
    } catch (error) {
      this.recover(session.id, error);
    }
  }

  tick(timestamp: number): void {
    const elapsed = this.lastTick === undefined ? 0 : Math.max(0, timestamp - this.lastTick) / 1000;
    this.lastTick = timestamp;
    const session = this.session;
    if (session) {
      try {
        if (session.app.onUpdate?.(elapsed)) this.paint(session);
      } catch (error) {
        this.recover(session.id, error);
      }
    }
    this.presentation.flushMidi(timestamp);
  }

  resetClock(): void {
    this.lastTick = undefined;
  }

  refresh(): void {
    const session = this.session;
    if (!session) return;
    try {
      this.paint(session);
    } catch (error) {
      this.recover(session.id, error);
    }
  }

  private open(id: Id): void {
    const session: Session<Id> = { id, app: this.apps[id](), cleanup: [], heldPads: new Set() };
    this.session = session;
    this.resetClock();
    session.app.onStart?.({
      onCleanup: (dispose) => {
        if (this.session === session) session.cleanup.push(dispose);
        else dispose();
      },
    });
    this.host.activeChanged(id);
    this.paint(session);
  }

  private paint({ id, app }: Session<Id>): void {
    this.presentation.frame.clear();
    app.onRender(this.presentation.frame, this.host.appearance());
    this.presentation.present();
    this.host.framePresented(id);
  }

  private stop(): void {
    const session = this.session;
    this.session = undefined;
    if (!session) return;

    const errors: unknown[] = [];
    try {
      session.app.onStop?.();
    } catch (error) {
      errors.push(error);
    } finally {
      for (const dispose of session.cleanup.reverse()) {
        try {
          dispose();
        } catch (error) {
          errors.push(error);
        }
      }
    }
    if (errors.length) throw new AggregateError(errors, "Application cleanup failed");
  }

  private recover(id: Id, error: unknown): void {
    const errors = [error];
    const disposeFailedSession = () => {
      try {
        this.stop();
      } catch (cleanupError) {
        errors.push(cleanupError);
      }
    };
    disposeFailedSession();

    if (id !== this.home) {
      try {
        this.open(this.home);
      } catch (homeError) {
        errors.push(homeError);
        disposeFailedSession();
      }
    }
    if (!this.session) {
      this.presentation.frame.clear();
      this.presentation.present();
    }
    this.host.failed(id, errors.length === 1 ? error : new AggregateError(errors));
  }
}
