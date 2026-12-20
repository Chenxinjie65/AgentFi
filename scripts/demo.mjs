import assert from "node:assert/strict";
import {
  accounts,
  deploy,
  snapshot,
  action,
  tokenBalance,
  fmt,
  units as u,
} from "../src/chain.mjs";
const [a, b, c, d, e] = await accounts();
const address = await deploy();
const { token } = await snapshot(address);
const funds = (who) => tokenBalance(token, who);
const initial = [await funds(d), await funds(e)];
async function check(expected) {
  const s = await snapshot(address);
  const row = [
    s.balance,
    s.available,
    ...s.agents.map((x) => x.budget),
    s.agents[0].left,
  ].map(fmt);
  assert.deepEqual(row, expected.map(String));
  assert.equal(s.balance, s.available + s.reserved);
  assert.equal(s.paid, (await funds(d)) - initial[0]);
  assert.equal(s.paid, u(100) - s.balance);
  assert.equal(await funds(e), initial[1]);
  console.log("PASS", row.join(" / "));
}
const pay = (who, to, n) => action(address, who, "spend", [to, u(n)]);
await check([100, 10, 60, 30, 30]);
await pay(b, d, 10);
await check([90, 10, 50, 30, 20]);
for (const [to, n, pattern] of [
  [d, 21, /single limit/],
  [e, 5, /recipient denied/],
]) {
  await assert.rejects(pay(b, to, n), pattern);
  await check([90, 10, 50, 30, 20]);
}
await action(address, a, "set_enabled", [c, false]);
await assert.rejects(pay(c, e, 1), /agent paused/);
await check([90, 10, 50, 30, 20]);
await action(address, a, "reclaim", [c, u(30)]);
await check([90, 40, 50, 0, 20]);
await action(address, a, "allocate", [b, u(30)]);
await check([90, 10, 80, 0, 20]);
await pay(b, d, 20);
await check([70, 10, 60, 0, 0]);
await assert.rejects(pay(b, d, 1), /daily limit/);
await check([70, 10, 60, 0, 0]);
