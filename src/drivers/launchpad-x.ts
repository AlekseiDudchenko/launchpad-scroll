import { Framebuffer } from "../graphics/framebuffer.ts";
import type { DisplayDriver, InputDriver, PadEvent } from "./display.ts";
import { decodePad, encodeFrame, programmerMode } from "./launchpad-x-protocol.ts";

type ConnectionState = "idle" | "connecting" | "connected" | "waiting" | "error";
type PortIdentity = Pick<MIDIPort, "id" | "name">;
interface PortSelection {
  input: PortIdentity;
  output: PortIdentity;
  allowNameFallback: boolean;
}
interface PortPair { input: MIDIInput; output: MIDIOutput }
interface Session extends PortPair { epoch: number; inProgrammerMode: boolean }

const BLACK_FRAME = encodeFrame(new Framebuffer());

function isLaunchpadMidi(port: MIDIPort): boolean {
  const name = port.name ?? "";
  return port.state === "connected" && /launchpad[\s_-]*x|\blpx\b/i.test(name) && !/daw/i.test(name);
}

function findPort<T extends MIDIPort>(ports: T[], wanted: PortIdentity, allowNameFallback: boolean): T | undefined {
  const exact = ports.find((port) => port.id === wanted.id);
  if (exact || !allowNameFallback) return exact;

  // A browser can assign new IDs after a USB replug. Only fall back to an unambiguous name.
  const matchingNames = ports.filter((port) => port.name === wanted.name);
  return matchingNames.length === 1 ? matchingNames[0] : undefined;
}

export class LaunchpadXDriver implements DisplayDriver, InputDriver {
  state: ConnectionState = "idle";
  error = "";
  private selection?: PortSelection;
  private session?: Session;
  private opening?: Session;
  private epoch = 0;
  private work: Promise<void> = Promise.resolve();
  private readonly portStates = new Map<string, MIDIPortDeviceState>();
  private readonly padListeners = new Set<(event: PadEvent) => void>();
  private readonly stateListeners = new Set<() => void>();

  private readonly access: MIDIAccess;
  private readonly waitForMode: () => Promise<void>;

  constructor(access: MIDIAccess, waitForMode = () => new Promise<void>((ready) => setTimeout(ready, 150))) {
    this.access = access;
    this.waitForMode = waitForMode;
    for (const port of [...access.inputs.values(), ...access.outputs.values()]) {
      this.portStates.set(port.type + port.id, port.state);
    }
    access.addEventListener("statechange", this.onPortState);
  }

  get inputs(): MIDIInput[] {
    return [...this.access.inputs.values()].filter(isLaunchpadMidi);
  }

  get outputs(): MIDIOutput[] {
    return [...this.access.outputs.values()].filter(isLaunchpadMidi);
  }

  subscribe(listener: (event: PadEvent) => void): () => void {
    this.padListeners.add(listener);
    return () => this.padListeners.delete(listener);
  }

  subscribeConnection(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  connect(inputId: string, outputId: string): Promise<void> {
    const inputs = this.inputs;
    const outputs = this.outputs;
    const input = inputs.find((port) => port.id === inputId);
    const output = outputs.find((port) => port.id === outputId);
    if (!input || !output) {
      this.setState("error", "Выбранный MIDI-порт недоступен.");
      return Promise.resolve();
    }
    this.epoch++;
    this.selection = {
      input: { id: input.id, name: input.name },
      output: { id: output.id, name: output.name },
      allowNameFallback: inputs.filter((port) => port.name === input.name).length === 1
        && outputs.filter((port) => port.name === output.name).length === 1,
    };
    this.setState("connecting");
    return this.enqueue();
  }

  disconnect(): Promise<void> {
    this.selection = undefined;
    this.epoch++;
    const active = this.session ?? this.opening;
    if (active) {
      // Send synchronously so an explicit disconnect and pagehide both restore Live Mode.
      try {
        this.restoreLiveMode(active);
      } catch {
        // Reconcile retries while the port remains available.
      }
    }
    return this.enqueue();
  }

  render(frame: Framebuffer): void {
    const active = this.session;
    if (!active || this.state !== "connected") return;

    try {
      active.output.send(encodeFrame(frame));
    } catch (error) {
      if (active.output.state === "disconnected") {
        this.epoch++;
        this.setState("waiting");
        void this.enqueue();
      } else {
        this.selection = undefined;
        this.setState("error", String(error));
        void this.enqueue();
      }
    }
  }

  private onMidiMessage = (event: MIDIMessageEvent): void => {
    if (!event.data || this.state !== "connected" || !this.selection || this.session?.epoch !== this.epoch) return;
    const pad = decodePad(event.data, event.timeStamp);
    if (pad) this.padListeners.forEach((listener) => listener(pad));
  };

  private onPortState = (event: MIDIConnectionEvent): void => {
    const port = event.port;
    if (!port) return;

    const key = port.type + port.id;
    if (this.portStates.get(key) === port.state) return;
    this.portStates.set(key, port.state);
    const current = this.session ?? this.opening;
    if (port.state === "disconnected" && current?.[port.type].id === port.id) this.epoch++;

    const selection = this.selection;
    if (!selection) return;
    const wanted = selection[port.type];
    if (isLaunchpadMidi(port) && port.name === wanted.name && port.id !== wanted.id) {
      const ports = port.type === "input" ? this.inputs : this.outputs;
      if (ports.some((candidate) => candidate.id === wanted.id)) selection.allowNameFallback = false;
    }
    void this.enqueue();
  };

  private enqueue(): Promise<void> {
    this.work = this.work.then(() => this.reconcile()).catch((error: unknown) => {
      this.selection = undefined;
      this.setState("error", String(error));
    });
    return this.work;
  }

  private async reconcile(): Promise<void> {
    const previous = this.session;
    if (previous) {
      if (this.selection && previous.epoch === this.epoch && this.available(previous)) return;
      this.session = undefined;
      await this.close(previous);
    }

    const selection = this.selection;
    if (!selection) {
      if (this.state !== "error") this.setState("idle");
      return;
    }

    const input = findPort(this.inputs, selection.input, selection.allowNameFallback);
    const output = findPort(this.outputs, selection.output, selection.allowNameFallback);
    if (!input || !output) {
      this.setState("waiting");
      return;
    }

    const session: Session = { input, output, epoch: this.epoch, inProgrammerMode: false };
    this.opening = session;
    this.setState("connecting");
    try {
      await input.open();
      await output.open();
      if (session.epoch !== this.epoch || !this.available(session)) return;

      output.send(programmerMode(true));
      session.inProgrammerMode = true;
      await this.waitForMode();
      if (session.epoch !== this.epoch || !this.available(session)) return;

      input.addEventListener("midimessage", this.onMidiMessage);
      this.session = session;
      selection.input = { id: input.id, name: input.name };
      selection.output = { id: output.id, name: output.name };
      this.setState("connected");
    } catch (error) {
      if (session.epoch === this.epoch && this.available(session)) throw error;
    } finally {
      this.opening = undefined;
      if (this.session !== session) {
        await this.close(session);
        if (this.selection && !this.available(session)) this.setState("waiting");
      }
    }
  }

  private available({ input, output }: PortPair): boolean {
    return input.state === "connected" && output.state === "connected";
  }

  private restoreLiveMode(session: Session): void {
    if (!session.inProgrammerMode || session.output.state !== "connected") return;
    try {
      session.output.send(BLACK_FRAME);
    } finally {
      session.output.send(programmerMode(false));
      session.inProgrammerMode = false;
    }
  }

  private async close(session: Session): Promise<void> {
    session.input.removeEventListener("midimessage", this.onMidiMessage);
    try {
      this.restoreLiveMode(session);
    } catch (error) {
      if (session.output.state === "connected") throw error;
    } finally {
      const results = await Promise.allSettled([session.input.close(), session.output.close()]);
      const failure = results.find((result, index) => {
        const port = index === 0 ? session.input : session.output;
        return result.status === "rejected" && port.state === "connected";
      });
      if (failure?.status === "rejected") throw failure.reason;
    }
  }

  private setState(state: ConnectionState, error = ""): void {
    if (this.state === state && this.error === error) return;
    this.state = state;
    this.error = error;
    this.stateListeners.forEach((listener) => listener());
  }
}
