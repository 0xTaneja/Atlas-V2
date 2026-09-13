import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { normalizeEmail } from "../server/auth-policy";

// Interactive setup keeps the secret out of shell history and never writes an environment file.
class PromptOutput extends Writable {
  hidden = false;
  _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    done: (error?: Error | null) => void,
  ) {
    if (!this.hidden) process.stdout.write(chunk);
    done();
  }
}
const output = new PromptOutput();
const prompt = createInterface({
  input: process.stdin,
  output,
  terminal: true,
});
async function ask(label: string, fallback = "", hidden = false) {
  if (fallback) return fallback;
  if (!process.stdin.isTTY)
    throw new Error(
      `Set ${label} in the process environment, or run this command in an interactive terminal.`,
    );
  process.stdout.write(`${label}${hidden ? " (hidden)" : ""}: `);
  output.hidden = hidden;
  try {
    return (await prompt.question("")).trim();
  } finally {
    output.hidden = false;
    if (hidden) process.stdout.write("\n");
  }
}
try {
  const appId = await ask("PRIVY_APP_ID", process.env.PRIVY_APP_ID);
  const secret = await ask(
    "PRIVY_APP_SECRET",
    process.env.PRIVY_APP_SECRET,
    true,
  );
  const emails = await ask(
    "ATLAS_EDITOR_EMAILS (comma-separated)",
    process.env.ATLAS_EDITOR_EMAILS,
  );
  if (!/^[\w-]+$/.test(appId) || !secret)
    throw new Error("A valid Privy App ID and App Secret are required.");
  const list = emails.split(",").map(normalizeEmail);
  if (!list.length || list.some((email) => !email))
    throw new Error("Provide valid editor email addresses.");
  prompt.close();
  console.log(
    "Starting Atlas with Privy email access. Configuration is held in this process only.",
  );
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/dev.ts"], {
    stdio: "inherit",
    env: {
      ...process.env,
      PRIVY_APP_ID: appId,
      PRIVY_APP_SECRET: secret,
      ATLAS_EDITOR_EMAILS: list.join(","),
    },
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => process.exit(code ?? 0));
} catch (error) {
  prompt.close();
  console.error(
    error instanceof Error ? error.message : "Could not start email sign-in.",
  );
  process.exitCode = 1;
}
