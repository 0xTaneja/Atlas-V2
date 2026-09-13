import { spawn } from "node:child_process";
const children = [
  ["tsx", ["watch", "server/index.ts"]],
  ["vite", ["--host", "0.0.0.0"]],
].map(([bin, args]) =>
  spawn(`node_modules/.bin/${bin}`, args as string[], {
    stdio: "inherit",
    env: process.env,
  }),
);
let closing = false;
function stop(code = 0) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 300);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
for (const child of children)
  child.on("exit", (code) => {
    if (!closing) stop(code ?? 1);
  });
