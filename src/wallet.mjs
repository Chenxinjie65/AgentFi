import { getAddress } from "viem";

const chainId = "0x7a69";
let announced;
if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", ({ detail }) => {
    if (detail?.info?.rdns === "io.metamask") announced = detail.provider;
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}
export async function connect() {
  const injected = window.ethereum;
  const provider =
    announced ||
    injected?.providers?.find((x) => x.isMetaMask) ||
    (injected?.isMetaMask ? injected : null);
  if (!provider) throw Error("未检测到 MetaMask，请安装或启用小狐狸扩展后刷新");
  const request = (method, params = []) => provider.request({ method, params });
  await request("eth_requestAccounts");
  if ((await request("eth_chainId")) !== chainId) {
    const change = () => request("wallet_switchEthereumChain", [{ chainId }]);
    try {
      await change();
    } catch (err) {
      if (err.code !== 4902) throw err;
      await request("wallet_addEthereumChain", [
        {
          chainId,
          chainName: "AgentFi Anvil",
          rpcUrls: ["http://127.0.0.1:18545"],
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        },
      ]);
      if ((await request("eth_chainId")) !== chainId) await change();
    }
  }
  const account = getAddress((await request("eth_accounts"))[0]);
  async function check() {
    if (
      (await request("eth_chainId")) !== chainId ||
      (await request("eth_accounts"))[0]?.toLowerCase() !==
        account.toLowerCase()
    )
      throw Error("钱包账户或网络已变化，请重新连接");
  }
  await check();
  return { account, provider, request, check };
}
