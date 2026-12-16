import { test } from "node:test";
import assert from "node:assert/strict";
import { reel } from "./reel.js";

const SCREEN = 800, LONG = 2240;

function page() {
  const heard = {}, classes = new Set(), moves = [];
  const film = {
    style: { height: "" },
    classList: { add: (c) => classes.add(c), contains: (c) => classes.has(c) },
    get offsetHeight() {
      const held = /calc\((\d+)px/.exec(this.style.height);
      return held ? +held[1] + SCREEN : classes.has("long") ? LONG : SCREEN;
    },
    getBoundingClientRect() { return { bottom: this.offsetHeight - globalThis.scrollY }; },
  };
  Object.assign(globalThis, {
    scrollY: 0,
    addEventListener: (name, f) => (heard[name] ??= []).push(f),
    scrollTo: ({ top }) => { moves.push(top); globalThis.scrollY = top; },
  });
  const scroll = (y) => { globalThis.scrollY = y; heard.scroll.forEach((f) => f()); };
  return { film, moves, scroll, stage: { offsetHeight: SCREEN } };
}

test("on a phone the opening grows only once the canal is ready and the reader is at the top", () => {
  const { film, stage, scroll } = page();
  const roll = reel({ film, stage, phone: true, changed() {} });
  scroll(300);
  roll.ready();
  assert.equal(film.offsetHeight, SCREEN);
  scroll(0);
  assert.equal(film.offsetHeight, LONG);
});

test("losing the canal part way down never moves the reader or leaves more still picture to swipe past", () => {
  const { film, stage, scroll, moves } = page();
  const roll = reel({ film, stage, phone: true, changed() {} });
  roll.ready();
  scroll(900);
  roll.hold();
  assert.equal(globalThis.scrollY, 900);
  assert.deepEqual(moves, []);
  assert.equal(film.offsetHeight, 900 + SCREEN);
});
