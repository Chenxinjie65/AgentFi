import assert from "node:assert/strict";
import { chromium } from "playwright";
import { toFunctionSelector } from "viem";
const browser = await chromium.launch();
const p = await browser.newPage();
p.setDefaultTimeout(7000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const btn = (name) => p.getByRole("button", { name, exact: true });
const wait = async (id, value) =>
  p.waitForFunction(
    ([id, value]) =>
      document.querySelector('[data-testid="' + id + '"]')?.textContent ===
      value,
    [id, value],
  );
const dialog = p.locator("dialog");
const confirm = async (label, n) => {
  await dialog.locator("input").fill(n);
  await btn("确认" + label).click();
};
const close = () => dialog.waitFor({ state: "detached" });
const url = "http://127.0.0.1:5173";
try {
  await p.goto(url);
  await btn("连接钱包").click();
  await p.getByText(/未检测到 MetaMask/).waitFor();
  // Emulate the extension boundary only. All transactions execute on Anvil.
  await p.addInitScript(() => {
    const handlers = {};
    let chain = "0x1";
    let count = 0;
    window.calls = [];
    window.ethereum = {
      isMetaMask: true,
      on: (name, f) => (handlers[name] = f),
      removeListener: (name) => delete handlers[name],
      async request({ method, params = [] }) {
        const rpc = async (method, params) => {
          const { result, error } = await (
            await fetch("http://127.0.0.1:18545", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: ++count,
                method,
                params,
              }),
            })
          ).json();
          if (error) throw Error(error.message);
          return result;
        };
        if (method === "eth_accounts" || method === "eth_requestAccounts")
          return [(await rpc("eth_accounts", []))[6]];
        if (method === "eth_chainId") return chain;
        if (method === "wallet_switchEthereumChain") throw { code: 4902 };
        if (method === "wallet_addEthereumChain") {
          chain = params[0].chainId;
          return;
        }
        if (method === "eth_sendTransaction") {
          window.calls.push(params[0].data.slice(0, 10));
          if (window.cancelAt === window.calls.length) throw { code: 4001 };
          params[0].gas = await rpc("eth_estimateGas", params);
        }
        return rpc(method, params);
      },
    };
    window.changed = () => handlers.accountsChanged([]);
  });
  await p.reload();
  await btn("存入").click();
  await wait("wallet", "1000");
  await wait("balance", "0");
  await p.evaluate(() => (window.cancelAt = 2));
  await confirm("存入资金", "12.123456");
  await dialog.getByText(/已取消钱包请求/).waitFor();
  await wait("balance", "0");
  await wait("wallet", "1000");
  await confirm("存入资金", "12.123456");
  await close();
  await wait("balance", "12.123456");
  await wait("wallet", "987.876544");
  await btn("提取").click();
  await confirm("提取资金", "13");
  await dialog.getByText(/未分配资金不足/).waitFor();
  await confirm("提取资金", "2.123456");
  await close();
  await wait("balance", "10");
  await wait("wallet", "990");
  assert.deepEqual(
    await p.evaluate(() => window.calls),
    [
      "approve(address,uint256)",
      "deposit(uint256)",
      "deposit(uint256)",
      "withdraw(uint256)",
    ].map((s) => toFunctionSelector(s)),
  );
  await btn("追加").first().click();
  await confirm("追加预算", "10");
  await close();
  await btn("提交支付").click();
  await wait("balance", "0");
  assert.equal(await p.evaluate(() => window.calls.length), 5);
  await p.evaluate(() => window.changed());
  await btn("连接钱包").click();
  await wait("wallet", "990");
  await wait("balance", "0");
  await btn("断开钱包").click();
  await wait("balance", "100");
  assert.deepEqual(errors, []);
  console.log(
    "PASS wallet connection, switch, exact approval, cancellation, deposit, withdrawal, allocation, agent autonomy, reconnect",
  );
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(-650), errors);
  throw e;
} finally {
  await browser.close();
}
