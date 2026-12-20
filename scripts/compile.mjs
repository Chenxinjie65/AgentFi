import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const [abi, bytecode] = execFileSync(
  ".venv/bin/vyper",
  ["-f", "abi,bytecode", "contracts/AgentFi.vy"],
  { encoding: "utf8" },
)
  .trim()
  .split("\n");
writeFileSync(
  "src/generated.json",
  JSON.stringify({ abi: JSON.parse(abi), bytecode }),
);
