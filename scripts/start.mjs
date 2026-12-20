import "./compile.mjs";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { createServer } from "vite";
const { deploy, accounts } = await import("../src/chain.mjs");
const node = spawn(
  "anvil",
  [
    "--host",
    "127.0.0.1",
    "--port",
    "18545",
    "--silent",
    "--allow-origin",
    "http://127.0.0.1:5173",
  ],
  { stdio: ["ignore", "ignore", "inherit"] },
);
process.on("exit", () => node.kill());
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit());
node.on("exit", () => process.exit(1));
for (let i = 0; i < 50; i++) {
  await sleep(100);
  try {
    await accounts();
    break;
  } catch (e) {
    if (i === 49) throw e;
  }
}
const addr = await deploy();
console.log("AgentFi", addr);
const server = await createServer({
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  define: {
    "import.meta.env.VITE_SESSION": JSON.stringify(Date.now()),
    "import.meta.env.VITE_VAULT": JSON.stringify(addr),
  },
});
await server.listen();
server.printUrls();
