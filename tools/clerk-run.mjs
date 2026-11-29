// Run Clerk's due-date pass from this machine (the server cron does the same
// with a live model). Extraction here is the deterministic template reader,
// labelled as such. Usage (from pagar/):
//   CLEARED_BOOK_BROADCAST=aevum-testnet node --import tsx tools/clerk-run.mjs
import { readFile, appendFile } from "node:fs/promises";
import { createPublicClient, createWalletClient, getAddress, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum } from "@cleared/sdk";

const { planRun, settleData } = await import("../web/lib/clerk.ts");
const { extractDeterministic } = await import("../web/lib/invoices.ts");
const env = Object.fromEntries(
  (await readFile(".env.deployer.local", "utf8"))
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const dep = JSON.parse(await readFile(".local/book-deployment.json", "utf8"));
const book = getAddress(dep.book);
const transport = http("https://rpc-test.qday.info");
const pub = createPublicClient({ chain: aevum, transport });
const plan = await planRun(pub, book, async (text) => ({ fields: extractDeterministic(text), source: "template reader (local run)" }));
for (const p of plan) console.log(p.ref, "|", p.doc, "|", p.reason);
if (!plan.length) {
  console.log("Nothing due today.");
  process.exit(0);
}
if (process.env.CLEARED_BOOK_BROADCAST !== "aevum-testnet") {
  console.log("Dry run. Set CLEARED_BOOK_BROADCAST=aevum-testnet to send.");
  process.exit(0);
}
const agent = privateKeyToAccount(env.PUBLIC_AGENT_PRIVATE_KEY);
const wallet = createWalletClient({ account: agent, chain: aevum, transport });
const hash = await wallet.sendTransaction({ to: book, data: settleData(plan), type: "legacy", gas: 300_000n + 120_000n * BigInt(plan.length) });
const receipt = await pub.waitForTransactionReceipt({ hash });
console.log(receipt.status, hash, "block", receipt.blockNumber);
await appendFile(".local/clerk-runs.log", `${new Date().toISOString()} ${hash} ${plan.map((p) => `${p.ref}:${p.reason}`).join("; ")}\n`);
