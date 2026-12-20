import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
function compile(name) {
  const [abi, bytecode] = execFileSync(
    ".venv/bin/vyper",
    ["-f", "abi,bytecode", "contracts/" + name + ".vy"],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n");
  return { abi: JSON.parse(abi), bytecode };
}
writeFileSync(
  "src/generated.json",
  JSON.stringify({ ...compile("AgentFi"), usdc: compile("MockUSDC") }),
);
