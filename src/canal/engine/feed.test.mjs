import { test } from "node:test";
import assert from "node:assert/strict";

test("the street map page still gets live bridges when REST is refused", async (t) => {
  const sockets = [];
  class Socket {
    readyState = 1;
    constructor() { sockets.push(this); }
    send() {}
    close() {}
  }
  Object.assign(globalThis, {
    window: globalThis,
    WebSocket: Socket,
    location: { search: "" },
    addEventListener() {},
    fetch: () => Promise.reject(new TypeError("Failed to fetch")),
    document: {
      documentElement: { lang: "en" },
      body: { classList: { contains: (name) => name === "street" } },
      getElementById: () => ({ textContent: "{}" }),
      addEventListener() {},
    },
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { feed, startFeed } = await import("./feed.js");
  startFeed();
  assert.equal(sockets.length, 1);
  const bridges = { MSS_VictoriaBridgeDownstream: { live: { status: "Closed", last_updated: "2026-12-16T15:00:00-05:00" } } };
  sockets[0].onmessage({ data: JSON.stringify({ type: "bridges", data: { bridges } }) });
  assert.equal(feed.state, "live");
  assert.equal(feed.bridges.get("MSS_VictoriaBridgeDownstream").status, "closed");
});
