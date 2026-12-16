import { test } from "node:test";
import assert from "node:assert/strict";
import { avoidTransient } from "./webkit.js";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const keeps = (agent) => {
  const scope = { GPUTextureUsage: { RENDER_ATTACHMENT: 16, TRANSIENT_ATTACHMENT: 32 } };
  avoidTransient(agent, scope);
  assert.equal(scope.GPUTextureUsage.RENDER_ATTACHMENT, 16);
  return scope.GPUTextureUsage.TRANSIENT_ATTACHMENT !== undefined;
};

test("memoryless buffers are avoided only on the Safari versions whose graphics process they crash", () => {
  assert.equal(keeps(`${IPHONE} Version/27.2 Mobile/15E148 Safari/604.1`), false);
  assert.equal(keeps(`${IPHONE} CriOS/152.0.0.0 Mobile/15E148 Safari/604.1`), false);
  assert.equal(keeps(`${IPHONE} Version/27.0 Mobile/15E148 Safari/604.1`), true);
  assert.equal(keeps(`${IPHONE} Version/28.0 Mobile/15E148 Safari/604.1`), true);
  assert.equal(keeps("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36"), true);
});
