import {
  createWalletClient,
  http,
  publicActions,
  parseUnits,
  formatUnits,
} from "viem";
import { foundry } from "viem/chains";
import artifact from "./generated.json" with { type: "json" };

const { abi, bytecode } = artifact;
const rpc = http("http://127.0.0.1:18545", { retryCount: 0, timeout: 3500 });
export const client = createWalletClient({
  chain: foundry,
  transport: rpc,
  cacheTime: 0,
  pollingInterval: 100,
}).extend(publicActions);
export function units(s) {
  if (!/^\d+(\.\d{1,15})?$/.test(String(s)))
    throw Error("请输入非负金额，最多 15 位小数");
  return parseUnits(String(s), 15);
}
export const fmt = (n) => formatUnits(n, 15);
export async function accounts() {
  const [id, version, list] = await Promise.all([
    client.getChainId(),
    client.request({ method: "web3_clientVersion" }),
    client.getAddresses(),
  ]);
  if (id !== 31337 || !/anvil/i.test(version) || list.length < 5)
    throw Error("请连接本地 Anvil 31337");
  return list.slice(0, 5);
}
async function receipt(hash) {
  const r = await client.waitForTransactionReceipt({ hash, timeout: 12000 });
  if (r.status !== "success") throw Error("交易回退 " + hash);
  return r;
}
export async function action(
  address,
  account,
  functionName,
  args = [],
  value = 0n,
) {
  const call = { address, abi, account, functionName, args, value };
  await client.simulateContract(call);
  return receipt(await client.writeContract(call));
}
export async function deploy() {
  const [a, b, c, d, e] = await accounts();
  const r = await receipt(
    await client.deployContract({ account: a, abi, bytecode }),
  );
  const address = r.contractAddress;
  await action(address, a, "deposit", [], units(100));
  for (const [who, to, cap, daily, budget] of [
    [b, d, 20, 30, 60],
    [c, e, 10, 20, 30],
  ]) {
    await action(address, a, "configure", [who, units(cap), units(daily)]);
    await action(address, a, "set_allowed", [who, to, true]);
    await action(address, a, "allocate", [who, units(budget)]);
  }
  return address;
}
export async function snapshot(address) {
  const ids = await accounts();
  const block = await client.getBlock();
  const blockNumber = block.number;
  const read = (functionName, ...args) =>
    client.readContract({ address, abi, functionName, args, blockNumber });
  const [owner, balance, available, reserved, agents, logs] = await Promise.all(
    [
      read("owner"),
      client.getBalance({ address, blockNumber }),
      read("available"),
      read("total_reserved"),
      Promise.all(
        ids.slice(1, 3).map(async (who) => {
          const [status, ...allowed] = await Promise.all([
            read("agent_status", who),
            ...ids.slice(3).map((to) => read("allowed", who, to)),
          ]);
          const [enabled, budget, cap, daily, spent, left] = status;
          return { who, enabled, budget, cap, daily, spent, left, allowed };
        }),
      ),
      client.getContractEvents({
        address,
        abi,
        fromBlock: 0n,
        toBlock: blockNumber,
        strict: true,
      }),
    ],
  );
  if (owner.toLowerCase() !== ids[0].toLowerCase())
    throw Error("负责人地址不匹配");
  const paid = logs.reduce(
    (sum, l) => sum + (l.eventName === "Paid" ? l.args.amount : 0n),
    0n,
  );
  return {
    ids,
    address,
    balance,
    available,
    reserved,
    paid,
    agents,
    logs,
    blockNumber,
  };
}
const errors = {
  "agent paused": "助手已暂停",
  "single limit": "超出单笔上限",
  "daily limit": "超出今日限额",
  "recipient denied": "收款方未获授权",
  "budget exceeded": "剩余任务预算不足",
  "zero amount": "金额必须大于零",
  "invalid limits": "单笔上限需大于零且不超过日限额",
  "insufficient available": "未分配资金不足",
};
export function explain(err) {
  const code = Object.keys(errors).find((k) => err.message.includes(k));
  return code
    ? "合约预检拒绝 · " + errors[code]
    : err.shortMessage || err.message;
}
