import { chromium } from "playwright";
import assert from "node:assert/strict";
const recording = process.env.RECORD === "1";
const browser = await chromium.launch({ slowMo: recording ? 470 : 0 });
const p = await browser.newPage({
  viewport: { width: 1366, height: 940 },
  recordVideo: recording
    ? { dir: "test-results", size: { width: 1366, height: 940 } }
    : undefined,
});
p.setDefaultTimeout(6000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const button = (name, ctx = p) =>
  ctx.getByRole("button", { name, exact: true });
const click = (name, ctx) => button(name, ctx).click();
const cards = p.locator("article"),
  B = cards.first(),
  C = cards.last();
const dialog = p.locator("dialog");
const confirm = async (name) => {
  await click("确认" + name, dialog);
  await dialog.waitFor({ state: "detached" });
};
const ready = async () => {
  await button("提交支付").waitFor();
  await p.waitForFunction(() => !document.querySelector("fieldset").disabled);
};
async function pay(n, expected) {
  await p.getByLabel("支付金额", { exact: true }).fill(String(n));
  await click("提交支付");
  await p.getByRole("status").filter({ hasText: expected }).waitFor();
  await ready();
  if (recording) await p.waitForTimeout(1200);
}
const check = async (...row) => {
  await ready();
  for (const [i, k] of ["balance", "budget0", "budget1"].entries())
    assert.equal(
      await p
        .getByTestId(k)
        .innerText()
        .then((v) => v.split(/\s/)[0]),
      String(row[i]),
    );
};
const money = async (label, n, ctx) => {
  await click(label, ctx);
  await dialog.locator("input").fill(String(n));
  await confirm(label + "资金");
};
try {
  await p.goto("http://127.0.0.1:5173");
  if (recording) {
    await ready();
    await p.screenshot({ path: "plan/AgentFi.png" });
  }
  await click("重新部署");
  await confirm("重新部署");
  await check(100, 60, 30);
  await pay(10, "付款成功");
  await check(90, 50, 30);
  await pay(21, "超出单笔上限");
  await p.locator(".pay select").selectOption("1");
  await pay(5, "收款方未获授权");
  await click("暂停", C);
  await ready();
  await click("研究助手");
  await pay(1, "助手已暂停");
  await click("回收", C);
  await confirm("回收预算");
  await check(90, 50, 0);
  await click("追加", B);
  await dialog.locator("input").fill("30");
  await confirm("追加预算");
  await check(90, 80, 0);
  await click("编程助手");
  await pay(20, "付款成功");
  await pay(1, "超出今日限额");
  await check(70, 60, 0);
  await click("活动记录");
  assert.equal(await p.locator(".log .bad").count(), 4);
  if (recording) {
    await p.waitForTimeout(2500);
    const video = p.video();
    await p.close();
    await video.saveAs("plan/AgentFi.webm");
    await video.delete();
  } else {
    await p.reload();
    await check(70, 60, 0);
    console.log("PASS browser demo + refresh");
    await money("存入", "2.5");
    await check(72.5, 60, 0);
    await money("提取", "2.5");
    await check(70, 60, 0);
    await click("编程助手额度设置");
    await dialog.locator("[name=daily]").fill("40");
    await confirm("额度设置");
    await B.locator(".permission").click();
    await dialog.locator("[name=vendor]").selectOption("1");
    await confirm("收款权限");
    await p.locator(".pay select").selectOption("1");
    await pay(10, "付款成功");
    await check(60, 50, 0);
    await click("恢复", C);
    await ready();
    await click("重新部署");
    await confirm("重新部署");
    await check(100, 60, 30);
    for (const width of [1366, 1024, 912, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 800 });
      assert.equal(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
        true,
        "overflow " + width,
      );
    }
    await pay(10, "付款成功");
    await check(90, 50, 30);
    assert.deepEqual(errors, []);
    console.log(
      "PASS funding, permissions, daily limit change, resume, reset and mobile",
    );
  }
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(0, 700), errors);
  throw e;
} finally {
  await browser.close();
}
