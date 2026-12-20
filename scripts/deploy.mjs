import "./compile.mjs";
const { deploy } = await import("../src/chain.mjs");
console.log("AgentFi", await deploy());
