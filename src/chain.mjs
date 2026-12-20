import {
  createWalletClient,
  encodeFunctionData,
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
  if (!/^\d+(\.\d{1,6})?$/.test(String(s)))
    throw Error("请输入非负金额，最多 6 位小数");
  return parseUnits(String(s), 6);
}
export const fmt = (n) => formatUnits(n, 6);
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
  const r = await client.waitForTransactionReceipt({ hash, timeout: 60000 });
  if (r.status !== "success") throw Error("交易回退 " + hash);
  return r;
}
export function tokenBalance(token, holder, blockNumber) {
  return client.readContract({
    address: token,
    abi: artifact.usdc.abi,
    functionName: "balanceOf",
    args: [holder],
    blockNumber,
  });
}
async function send(call, wallet) {
  await client.simulateContract(call);
  if (!wallet) return receipt(await client.writeContract(call));
  await wallet.check();
  if (call.account !== wallet.account) throw Error("钱包与金库负责人不一致");
  const hash = await wallet.request("eth_sendTransaction", [
    {
      from: wallet.account,
      to: call.address,
      data: encodeFunctionData(call),
      chainId: "0x7a69",
    },
  ]);
  return receipt(hash);
}
export async function action(
  address,
  account,
  functionName,
  args = [],
  wallet,
  onStep = () => {},
) {
  if (functionName === "deposit") {
    const token = await client.readContract({
      address,
      abi,
      functionName: "token",
    });
    const [amount] = args;
    if (amount <= 0n) throw Error("金额必须大于零");
    if ((await tokenBalance(token, account)) < amount)
      throw Error("钱包测试 USDC 余额不足");
    const allowance = await client.readContract({
      address: token,
      abi: artifact.usdc.abi,
      functionName: "allowance",
      args: [account, address],
    });
    if (allowance < amount) {
      onStep("请在 MetaMask 授权 " + fmt(amount) + " USDC");
      await send(
        {
          address: token,
          abi: artifact.usdc.abi,
          account,
          functionName: "approve",
          args: [address, amount],
        },
        wallet,
      );
    }
  }
  onStep("请在 MetaMask 确认金库交易");
  return send({ address, abi, account, functionName, args }, wallet);
}
export async function deploy(personalOwner) {
  const [a, b, c, d, e] = await accounts();
  const admin = personalOwner || a;
  if ([b, c, d, e].includes(admin))
    throw Error("请使用独立测试钱包，避免与助手或服务商账户重复");
  const token = (
    await receipt(
      await client.deployContract({
        account: a,
        ...artifact.usdc,
        args: [admin],
      }),
    )
  ).contractAddress;
  const address = (
    await receipt(
      await client.deployContract({
        account: a,
        abi,
        bytecode,
        args: [token, admin, b, c, d, e],
      }),
    )
  ).contractAddress;
  if (personalOwner) {
    if ((await client.getBalance({ address: admin })) < 10n ** 16n)
      await receipt(
        await client.sendTransaction({
          account: a,
          to: admin,
          value: 10n ** 17n,
        }),
      );
  } else {
    await action(address, a, "deposit", [units(100)]);
    await action(address, a, "allocate", [b, units(60)]);
    await action(address, a, "allocate", [c, units(30)]);
  }
  return address;
}
export async function personalVault(wallet, existing) {
  await wallet.check();
  const address = existing || (await deploy(wallet.account));
  const s = await snapshot(address, wallet.account);
  const block = await client.getBlock({ blockNumber: s.blockNumber });
  const remote = await wallet.request("eth_getBlockByNumber", [
    "0x" + s.blockNumber.toString(16),
    false,
  ]);
  if (remote?.hash !== block.hash)
    throw Error("请将 MetaMask 的 31337 网络 RPC 改为 http://127.0.0.1:18545");
  await wallet.check();
  return address;
}
export async function snapshot(address, admin) {
  const ids = await accounts();
  const block = await client.getBlock();
  const blockNumber = block.number;
  const read = (functionName, ...args) =>
    client.readContract({ address, abi, functionName, args, blockNumber });
  if (admin) ids[0] = admin;
  const token = await read("token");
  const [owner, balance, walletBalance, available, reserved, agents, logs] =
    await Promise.all([
      read("owner"),
      tokenBalance(token, address, blockNumber),
      tokenBalance(token, ids[0], blockNumber),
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
    ]);
  if (owner.toLowerCase() !== ids[0].toLowerCase())
    throw Error("负责人地址不匹配");
  const paid = logs.reduce(
    (sum, l) => sum + (l.eventName === "Paid" ? l.args.amount : 0n),
    0n,
  );
  return {
    ids,
    token,
    walletBalance,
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
  if (err.code === 4001) return "已取消钱包请求";
  if (err.code === -32002) return "请先处理 MetaMask 中等待确认的请求";
  const code = Object.keys(errors).find((k) => err.message.includes(k));
  return code
    ? "合约预检拒绝 · " + errors[code]
    : err.shortMessage || err.message;
}
