import { type Framebuffer, HEIGHT, type RGB, WIDTH } from "../graphics/framebuffer.ts";

const vectors = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
} as const;

export type SnakeDirection = keyof typeof vectors;
type Phase = "ready" | "running" | "paused" | "wall" | "body" | "won";
interface Cell { x: number; y: number }

const opposite: Record<SnakeDirection, SnakeDirection> = {
  up: "down", down: "up", left: "right", right: "left",
};
const headColor: RGB = [214, 255, 154];
const bodyColor: RGB = [112, 188, 93];
const foodColor: RGB = [255, 192, 113];

function occupies(cell: Cell, { x, y }: Cell): boolean {
  return cell.x === x && cell.y === y;
}

function applyBrightness([r, g, b]: RGB, brightness: number): RGB {
  return [Math.round(r * brightness), Math.round(g * brightness), Math.round(b * brightness)];
}

export class SnakeGame {
  speed = 4;
  wrap = false;
  private body: Cell[] = [];
  private food?: Cell;
  private heading: SnakeDirection = "right";
  private turns: SnakeDirection[] = [];
  private remainingSteps = 0;
  private phaseValue: Phase = "ready";
  private readonly random: () => number;

  constructor(random = Math.random) {
    this.random = random;
    this.reset();
  }

  get phase(): Phase {
    return this.phaseValue;
  }

  get score(): number {
    return this.body.length - 3;
  }

  private get finished(): boolean {
    return this.phase === "wall" || this.phase === "body" || this.phase === "won";
  }

  private get steeringDirection(): SnakeDirection {
    return this.turns.at(-1) ?? this.heading;
  }

  reset(): void {
    this.body = [{ x: 3, y: 4 }, { x: 2, y: 4 }, { x: 1, y: 4 }];
    this.food = this.placeFood();
    this.heading = "right";
    this.turns = [];
    this.remainingSteps = 0;
    this.phaseValue = "ready";
  }

  start(): void {
    if (this.finished) this.reset();
    this.phaseValue = "running";
  }

  pause(): void {
    if (this.phase !== "running") return;
    this.phaseValue = "paused";
    this.turns = [];
    this.remainingSteps = 0;
  }

  turn(direction: SnakeDirection): void {
    if (this.finished || this.turns.length === 2) return;

    const previous = this.steeringDirection;
    if (direction === previous || direction === opposite[previous]) return;
    this.turns.push(direction);
  }

  turnToward(x: number, y: number): void {
    const head = this.body[0];
    const [dx] = vectors[this.steeringDirection];
    if (dx === 0) {
      if (x !== head.x) this.turn(x < head.x ? "left" : "right");
    } else if (y !== head.y) {
      this.turn(y < head.y ? "up" : "down");
    }
  }

  advance(seconds: number): boolean {
    if (this.phase !== "running" || seconds <= 0) return false;

    const total = this.remainingSteps + seconds * this.speed;
    const steps = Math.floor(total + 1e-9);
    this.remainingSteps = Math.max(0, total - steps);
    for (let step = 0; step < steps && this.phase === "running"; step++) {
      this.move();
    }
    return steps > 0;
  }

  render(frame: Framebuffer, brightness: number): void {
    frame.clear();
    const tail = applyBrightness(bodyColor, brightness);
    for (const { x, y } of this.body) frame.setPixel(x, y, tail);
    const head = this.body[0];
    frame.setPixel(head.x, head.y, applyBrightness(headColor, brightness));
    if (this.food) frame.setPixel(this.food.x, this.food.y, applyBrightness(foodColor, brightness));
  }

  private move(): void {
    this.heading = this.turns.shift() ?? this.heading;
    const [dx, dy] = vectors[this.heading];
    const head = { x: this.body[0].x + dx, y: this.body[0].y + dy };
    if (this.wrap) {
      head.x = (head.x + WIDTH) % WIDTH;
      head.y = (head.y + HEIGHT) % HEIGHT;
    } else if (head.x < 0 || head.x >= WIDTH || head.y < 0 || head.y >= HEIGHT) {
      this.phaseValue = "wall";
      return;
    }

    const eating = this.food !== undefined && occupies(this.food, head);
    const occupiedLength = eating ? this.body.length : this.body.length - 1;
    for (let index = 0; index < occupiedLength; index++) {
      if (occupies(this.body[index], head)) {
        this.phaseValue = "body";
        return;
      }
    }

    this.body.unshift(head);
    if (eating) {
      this.food = this.placeFood();
      if (!this.food) this.phaseValue = "won";
    } else {
      this.body.pop();
    }
  }

  private placeFood(): Cell | undefined {
    const free: Cell[] = [];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const cell = { x, y };
        if (!this.body.some((segment) => occupies(segment, cell))) free.push(cell);
      }
    }
    return free[Math.floor(this.random() * free.length)];
  }
}
