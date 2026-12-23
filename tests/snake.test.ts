import assert from "node:assert/strict";
import test from "node:test";
import { SnakeGame } from "../src/apps/snake.ts";
import { Framebuffer, WIDTH } from "../src/graphics/framebuffer.ts";

function head(game: SnakeGame) {
  const frame = new Framebuffer();
  game.render(frame, 1);
  const offset = frame.pixels.findIndex((value, i) => i % 3 === 0 && value === 214);
  assert.notEqual(offset, -1, "the current head was rendered");
  const index = offset / 3;
  return { x: index % WIDTH, y: Math.floor(index / WIDTH) };
}

function moveDownToLowerRight(game: SnakeGame) {
  game.start();
  game.advance(0.5);
  game.turnToward(5, 7);
  game.advance(0.5);
  assert.deepEqual(head(game), { x: 5, y: 6 });
}

test("a pad in the same quadrant turns left when it is left of the head", () => {
  const game = new SnakeGame(() => 0);
  moveDownToLowerRight(game);

  game.turnToward(4, 5);
  game.advance(0.25);
  assert.deepEqual(head(game), { x: 4, y: 6 });
});

test("pressing on the same line keeps the current direction", () => {
  const game = new SnakeGame(() => 0);
  moveDownToLowerRight(game);

  game.turnToward(5, 5);
  game.advance(0.25);
  assert.deepEqual(head(game), { x: 5, y: 7 });
});

test("the scheduler carries fractional steps and pause clears buffered input", () => {
  const game = new SnakeGame(() => 0);
  game.start();
  assert.equal(game.advance(0.125), false);
  assert.equal(game.advance(0.125), true);
  assert.deepEqual(head(game), { x: 4, y: 4 });

  game.turn("up");
  game.turn("left");
  game.pause();
  assert.equal(game.advance(2), false);
  game.start();
  game.turn("left");
  game.advance(0.25);
  assert.deepEqual(head(game), { x: 5, y: 4 });
});

test("wall behavior can stop play or wrap the head around the grid", () => {
  const game = new SnakeGame(() => 0);
  game.start();
  game.advance(1.25);
  assert.equal(game.phase, "wall");
  assert.deepEqual(head(game), { x: 7, y: 4 });

  game.wrap = true;
  game.start();
  game.advance(1.25);
  assert.equal(game.phase, "running");
  assert.deepEqual(head(game), { x: 0, y: 4 });
});

test("food grows the snake, and only the departing tail may be crossed", () => {
  const oneMeal = [33.25 / 61, 0];
  const twoMeals = [33.25 / 61, 40.25 / 60, 0];

  for (const [randomValues, expectedScore, expectedPhase] of [
    [oneMeal, 1, "running"],
    [twoMeals, 2, "body"],
  ] as const) {
    const sequence = [...randomValues];
    const game = new SnakeGame(() => sequence.shift() ?? 0);
    game.start();
    game.advance(0.25);
    game.turn("down");
    game.advance(0.25);
    game.turn("left");
    game.advance(0.25);
    game.turn("up");
    game.advance(0.25);

    assert.equal(game.score, expectedScore);
    assert.equal(game.phase, expectedPhase);
  }
});
