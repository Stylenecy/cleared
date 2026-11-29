// Explicit opt-in only. Deploys ClearedBook to Aevum testnet, grants the
// public demo agent, funds the book and approves the demo bill list.
// Usage (from pagar/): CLEARED_BOOK_BROADCAST=aevum-testnet node --import tsx tools/book-deploy.mjs
// Needs .local/ClearedBook.json (abi + bytecode) and .env.deployer.local.
import { readFile, writeFile } from "node:fs/promises";
import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  parseAbi,
  parseEther,
  toBytes,
  toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, TUSD8 } from "@cleared/sdk";

if (process.env.CLEARED_BOOK_BROADCAST !== "aevum-testnet")
  throw new Error("Set CLEARED_BOOK_BROADCAST=aevum-testnet to broadcast.");

const env = Object.fromEntries(
  (await readFile(".env.deployer.local", "utf8"))
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const REGISTRY = getAddress("0xaD297045531dA0E71b9Ecd3DE215D2b63CB74e1D");
const { abi, bytecode } = JSON.parse(await readFile(".local/ClearedBook.json", "utf8"));
const owner = privateKeyToAccount(env.DEPLOYER_PRIVATE_KEY);
const publicAgent = getAddress(env.PUBLIC_AGENT_ADDRESS);
const transport = http("https://rpc-test.qday.info");
const pub = createPublicClient({ chain: aevum, transport });
const wallet = createWalletClient({ account: owner, chain: aevum, transport });
const token = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);
const log = [];
async function send(label, req) {
  const hash = await wallet.writeContract({ ...req, type: "legacy" });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} failed ${hash}`);
  log.push({ label, hash, block: receipt.blockNumber.toString() });
  console.log(label, hash);
  return receipt;
}

const deployHash = await wallet.deployContract({ abi, bytecode, args: [owner.address, TUSD8, REGISTRY], type: "legacy" });
const deployed = await pub.waitForTransactionReceipt({ hash: deployHash });
const book = getAddress(deployed.contractAddress);
log.push({ label: "deploy ClearedBook", hash: deployHash, block: deployed.blockNumber.toString() });
console.log("book", book, deployHash);

const deposit = BigInt(env.BOOK_DEPOSIT ?? "2000000");
await send("approve tUSD8", { address: TUSD8, abi: token, functionName: "approve", args: [book, deposit] });
await send("deposit", { address: book, abi, functionName: "deposit", args: [deposit] });
const expires = BigInt(Math.floor(Date.now() / 1000) + 45 * 86400);
await send("daily limit", { address: book, abi, functionName: "setDailyLimit", args: [BigInt(env.BOOK_DAILY_LIMIT ?? "1000000")] });
await send("grant public agent", { address: book, abi, functionName: "configureAgent", args: [publicAgent, expires] });

const { BILLS, DOCUMENTS, documentHash } = await import("../web/lib/inbox.ts");
const ref = (s) => toHex(toBytes(s), { size: 32 });
const field = (text, label) => text.match(new RegExp(`^${label}: (.+)$`, "m"))[1].trim();
const bills = BILLS.map((b) => {
  const text = DOCUMENTS[b.approved];
  return {
    ref: ref(b.ref),
    name: field(text, "Name"),
    payee: getAddress(field(text, "Address")),
    amount: BigInt(Math.round(Number(field(text, "Amount")) * 1e6)),
    invoiceHash: documentHash(b.approved),
    payAfter: BigInt(b.payAfter),
  };
});
await send("approve bill list", { address: book, abi, functionName: "approveBills", args: [bills] });

// The agent's identity in the registry's ERC-8004-style directory.
await send("register public agent identity", {
  address: REGISTRY,
  abi: parseAbi(["function registerAgent(address account, string uri) returns (uint256)"]),
  functionName: "registerAgent",
  args: [publicAgent, "https://cleared-ecru.vercel.app/key"],
});

// Gas for the public agent: the only thing a key holder can take.
const gasHash = await wallet.sendTransaction({ to: publicAgent, value: parseEther(env.PUBLIC_AGENT_GAS ?? "0.15"), type: "legacy" });
await pub.waitForTransactionReceipt({ hash: gasHash });
log.push({ label: "fund public agent gas", hash: gasHash });

await writeFile(
  ".local/book-deployment.json",
  JSON.stringify({ book, registry: REGISTRY, token: TUSD8, owner: owner.address, publicAgent, deployBlock: deployed.blockNumber.toString(), bills: bills.map((b) => ({ ...b, amount: b.amount.toString(), payAfter: b.payAfter.toString() })), log }, null, 2),
);
console.log("saved .local/book-deployment.json");
