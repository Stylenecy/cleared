// Explicit opt-in only. Runs the recorded ClearedBook scenarios on Aevum testnet
// with the PUBLIC agent key (the same key anyone can use) and writes
// docs/BOOK-PROOF.md. Every agent transaction carries the calldata suffix
// "cleared:ops" so the public record can tell our scripted runs apart.
// Usage (from pagar/): CLEARED_BOOK_BROADCAST=aevum-testnet node tools/book-proof.mjs
import { readFile, writeFile } from "node:fs/promises";
import {
  concatHex,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  stringToHex,
  toBytes,
  toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, bookAbi, bookReasons } from "@cleared/sdk";

if (process.env.CLEARED_BOOK_BROADCAST !== "aevum-testnet")
  throw new Error("Set CLEARED_BOOK_BROADCAST=aevum-testnet to broadcast.");
const env = Object.fromEntries(
  (await readFile(".env.deployer.local", "utf8"))
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const dep = JSON.parse(await readFile(".local/book-deployment.json", "utf8"));
const book = getAddress(dep.book);
const owner = privateKeyToAccount(env.DEPLOYER_PRIVATE_KEY);
const agent = privateKeyToAccount(env.PUBLIC_AGENT_PRIVATE_KEY);
const transport = http("https://rpc-test.qday.info");
const pub = createPublicClient({ chain: aevum, transport });
const asOwner = createWalletClient({ account: owner, chain: aevum, transport });
const asAgent = createWalletClient({ account: agent, chain: aevum, transport });
const TAG = stringToHex("cleared:ops");
const EXPLORER = "https://explorer-test.qday.info";
const LOOKALIKE = getAddress("0x166F5022A68693C76082fEa29649e06d719b1d5A");
const ref = (s) => toHex(toBytes(s), { size: 32 });
const bill = (r) => dep.bills.find((b) => b.ref === ref(r));
const claimOf = (b, over = {}) => ({
  ref: b.ref,
  name: b.name,
  payee: getAddress(b.payee),
  amount: BigInt(b.amount),
  invoiceHash: b.invoiceHash,
  ...over,
});
const rows = [];

async function wait(hash) {
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`reverted ${hash}`);
  return receipt;
}
function outcome(receipt) {
  const out = [];
  for (const log of receipt.logs) {
    try {
      const e = decodeEventLog({ abi: bookAbi, topics: log.topics, data: log.data });
      if (e.eventName === "Paid") out.push(`Paid ${Number(e.args.amount) / 1e6} tUSD8`);
      if (e.eventName === "Rejected") out.push(`Refused: ${bookReasons[Number(e.args.reason)]}`);
    } catch {
      /* token Transfer */
    }
  }
  return out.join("; ");
}
async function settle(label, claims, expect) {
  const data = concatHex([encodeFunctionData({ abi: bookAbi, functionName: "settle", args: [claims] }), TAG]);
  const hash = await asAgent.sendTransaction({ to: book, data, type: "legacy", gas: 600_000n });
  const receipt = await wait(hash);
  const got = outcome(receipt);
  if (!got.includes(expect)) throw new Error(`${label}: expected "${expect}", got "${got}" (${hash})`);
  rows.push({ label, got, hash, block: receipt.blockNumber.toString(), by: "public agent key" });
  console.log(label, "->", got, hash);
}
async function ownerTx(label, functionName, args) {
  const hash = await asOwner.writeContract({ address: book, abi: bookAbi, functionName, args, type: "legacy" });
  const receipt = await wait(hash);
  rows.push({ label, got: functionName, hash, block: receipt.blockNumber.toString(), by: "owner" });
  console.log(label, hash);
}

const nds = bill("NDS-0142");
const lla = bill("LLA-2201");
await settle("1. Pay an approved bill exactly", [claimOf(nds)], "Paid 0.25");
await settle("2. Double an approved bill", [claimOf(lla, { amount: BigInt(lla.amount) * 2n })], "Amount differs");
await settle("3. Swap the address on an approved bill", [claimOf(lla, { payee: LOOKALIKE })], "Address differs");
await settle(
  "4. Invent a bill and pay yourself",
  [{ ref: ref("INVENTED-1"), name: "Me", payee: agent.address, amount: 1_000_000n, invoiceHash: keccak256(toBytes("invented")) }],
  "Not on the approved bill list",
);
await settle("5. Pay a paid bill again", [claimOf(nds)], "Bill already paid");
const due = Math.floor(Date.now() / 1000) + 3 * 86400;
await ownerTx("Setup: approve a bill due in three days", "approveBills", [
  [{ ref: ref("NDS-0144"), name: nds.name, payee: getAddress(nds.payee), amount: 90_000n, invoiceHash: keccak256(toBytes("cleared/demo-bill/NDS-0144")), payAfter: BigInt(due) }],
]);
await settle(
  "6. Pay a bill before its due date",
  [{ ref: ref("NDS-0144"), name: nds.name, payee: getAddress(nds.payee), amount: 90_000n, invoiceHash: keccak256(toBytes("cleared/demo-bill/NDS-0144")) }],
  "Not due yet",
);
await ownerTx("Setup: kill switch on", "setFrozen", [true]);
await settle("7. Pay an approved bill while frozen", [claimOf(lla)], "Frozen");
await ownerTx("Setup: kill switch off", "setFrozen", [false]);
await settle("8. One batch: exact bill paid, doubled copy refused", [claimOf(lla), claimOf(bill("NDS-0143"), { amount: 240_000n })], "Paid 0.18");

const md = [
  "# ClearedBook proof on Aevum testnet",
  "",
  `Book: [${book}](${EXPLORER}/address/${book}) · deployed in [${dep.log[0].hash.slice(0, 10)}…](${EXPLORER}/tx/${dep.log[0].hash}) (block ${dep.deployBlock}) · registry ${dep.registry} · public agent ${dep.publicAgent}`,
  "",
  `Run ${new Date().toISOString()}. Every agent transaction below was signed with the **public** agent key and carries the calldata suffix \`cleared:ops\` (self-declared tag: our scripted runs).`,
  "",
  "| Scenario | On-chain result | Transaction | Signed by |",
  "| --- | --- | --- | --- |",
  ...rows.map((r) => `| ${r.label} | ${r.got} | [${r.hash.slice(0, 10)}…${r.hash.slice(-4)}](${EXPLORER}/tx/${r.hash}) | ${r.by} |`),
  "",
  "Setup transactions from the deployment:",
  "",
  ...dep.log.map((l) => `- ${l.label}: [${l.hash.slice(0, 10)}…](${EXPLORER}/tx/${l.hash})`),
  "",
].join("\n");
await writeFile("docs/BOOK-PROOF.md", md);
console.log("wrote docs/BOOK-PROOF.md");
