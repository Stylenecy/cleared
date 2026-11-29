// Freeze ClearedBook events (with each transaction's self-declared origin tag)
// into web/lib/book-snapshot.json so the site never depends on a long live log
// scan. Read-only. Usage (from pagar/): node --import tsx tools/book-snapshot.mjs
import { readFile, writeFile } from "node:fs/promises";
import { createPublicClient, http } from "viem";
import { aevum } from "@cleared/sdk";
const { originOf } = await import("../web/lib/book.ts");
const dep = JSON.parse(await readFile(".local/book-deployment.json", "utf8"));
const client = createPublicClient({ chain: aevum, transport: http("https://rpc-test.qday.info", { timeout: 15_000, retryCount: 3 }) });
const latest = await client.getBlockNumber();
const logs = [];
for (let a = BigInt(dep.deployBlock); a <= latest; a += 1000n) {
  const b = a + 999n > latest ? latest : a + 999n;
  const got = await client.request({ method: "eth_getLogs", params: [{ address: dep.book, fromBlock: `0x${a.toString(16)}`, toBlock: `0x${b.toString(16)}` }] });
  for (const l of got)
    logs.push({ address: l.address, blockNumber: BigInt(l.blockNumber).toString(), transactionHash: l.transactionHash, logIndex: Number(BigInt(l.logIndex)), topics: l.topics, data: l.data });
}
const origins = {};
for (const hash of new Set(logs.map((l) => l.transactionHash.toLowerCase()))) {
  const tx = await client.getTransaction({ hash });
  origins[hash] = originOf(tx.input);
}
// Our own clicks on /key (tagged "web" like everyone's) are re-labelled as ours.
try {
  for (const line of (await readFile(".local/own-tx.txt", "utf8")).split(String.fromCharCode(10))) {
    const hash = line.trim().split(/\s+/)[0]?.toLowerCase();
    if (hash && hash in origins) origins[hash] = "ops";
  }
} catch {
  /* no own-tx list */
}
await writeFile("web/lib/book-snapshot.json", JSON.stringify({ book: dep.book, throughBlock: latest.toString(), logs, origins }, null, 1) + "\n");
console.log(`snapshot: ${logs.length} logs, ${Object.keys(origins).length} transactions, through block ${latest}`);
