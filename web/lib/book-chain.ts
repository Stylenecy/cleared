import {
  createPublicClient,
  getAddress,
  http,
  isAddress,
  parseAbi,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { aevum, bookAbi, TUSD8 } from "@cleared/sdk";
import { ApiError } from "./api-security";
import { buildBook, originOf, type BookState, type Origin, type RawLog, type StateBill } from "./book";
import { readBills } from "./clerk";
import snapshot from "./book-snapshot.json";

export const AEVUM_RPC = "https://rpc-test.qday.info";
export const EXPLORER = "https://explorer-test.qday.info";
/** Live log scan window on top of the committed snapshot (Aevum: 1,000 blocks per eth_getLogs, ~1 block/s). */
const LIVE_RANGES = 150n;

/** Public, non-secret configuration of the public bill book. */
export function bookConfig() {
  const book = process.env.CLEARED_BOOK;
  const agent = process.env.CLEARED_PUBLIC_AGENT;
  const from = process.env.CLEARED_BOOK_DEPLOY_BLOCK ?? "0";
  if (!book || !isAddress(book)) return undefined;
  return {
    book: getAddress(book),
    token: TUSD8 as Address,
    publicAgent: agent && isAddress(agent) ? getAddress(agent) : undefined,
    deployBlock: /^\d{1,12}$/.test(from) ? BigInt(from) : 0n,
    rpc: AEVUM_RPC,
    explorer: EXPLORER,
  };
}
export type BookConfig = NonNullable<ReturnType<typeof bookConfig>>;

export const aevumClient = (rpc = AEVUM_RPC): PublicClient =>
  createPublicClient({ chain: aevum, transport: http(rpc, { timeout: 8_000, retryCount: 1 }) }) as PublicClient;

const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);

type SnapshotLog = { address: string; blockNumber: string; transactionHash: string; logIndex: number; topics: string[]; data: string };
const toRaw = (l: SnapshotLog): RawLog => ({
  address: l.address,
  blockNumber: BigInt(l.blockNumber),
  transactionHash: l.transactionHash as Hex,
  logIndex: l.logIndex,
  topics: l.topics as Hex[],
  data: l.data as Hex,
});

async function getLogs(client: PublicClient, address: Address, from: bigint, to: bigint): Promise<RawLog[]> {
  const logs = await client.request({
    method: "eth_getLogs",
    params: [{ address, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }],
  });
  return (logs as { address: string; blockNumber: Hex; transactionHash: Hex; logIndex: Hex; topics: Hex[]; data: Hex }[]).map(
    (l) => ({
      address: l.address,
      blockNumber: BigInt(l.blockNumber),
      transactionHash: l.transactionHash,
      logIndex: Number(BigInt(l.logIndex)),
      topics: l.topics,
      data: l.data,
    }),
  );
}

export async function readBookState(cfg: BookConfig, client = aevumClient(cfg.rpc)) {
  const [bills, deposited, withdrawn, paid, balance, latest] = await Promise.all([
    readBills(client, cfg.book),
    client.readContract({ address: cfg.book, abi: bookAbi, functionName: "totalDeposited" }) as Promise<bigint>,
    client.readContract({ address: cfg.book, abi: bookAbi, functionName: "totalWithdrawn" }) as Promise<bigint>,
    client.readContract({ address: cfg.book, abi: bookAbi, functionName: "totalPaid" }) as Promise<bigint>,
    client.readContract({ address: cfg.token, abi: erc20, functionName: "balanceOf", args: [cfg.book] }) as Promise<bigint>,
    client.getBlockNumber(),
  ]);
  const stateBills: StateBill[] = bills.map(({ ref, bill }) => ({
    ref,
    name: bill.name,
    payee: bill.payee,
    amount: bill.amount,
    invoiceHash: bill.invoiceHash,
    payAfter: bill.payAfter,
    approvedAt: (bill as unknown as { approvedAt: bigint }).approvedAt,
    paidAt: (bill as unknown as { paidAt: bigint }).paidAt,
    paidBlock: (bill as unknown as { paidBlock: bigint }).paidBlock,
    status: bill.status,
  }));
  return { stateBills, totals: { deposited, withdrawn, paid, balance }, latest };
}

export interface BookResponse extends BookState {
  book: Address;
  publicAgent?: Address;
  /** Public by design: the demo agent's signing key. Its wallet holds only gas. */
  publicAgentKey?: string;
  publicAgentGas?: string;
  latestBlock: string;
  historyFromBlock: string;
  fetchedAt: string;
}

let cache: { key: string; expires: number; data: BookResponse } | undefined;
export async function loadBook(): Promise<BookResponse> {
  const cfg = bookConfig();
  if (!cfg) throw new ApiError(404, "The public bill book is not configured.");
  const key = `${cfg.book}:${cfg.deployBlock}`;
  if (cache && cache.key === key && cache.expires > Date.now()) return cache.data;
  const client = aevumClient(cfg.rpc);
  const { stateBills, totals, latest } = await readBookState(cfg, client);

  // Receipts: one exact-block lookup per paid bill.
  const logs: RawLog[] = [];
  const paidBlocks = [...new Set(stateBills.filter((b) => b.paidBlock > 0n).map((b) => b.paidBlock))];
  await Promise.all(paidBlocks.map(async (n) => logs.push(...(await getLogs(client, cfg.book, n, n)))));

  // Attempt history: committed snapshot plus a bounded live scan of recent blocks.
  const snap = snapshot as { book: string; throughBlock: string; logs: SnapshotLog[]; origins: Record<string, Origin> };
  const usable = snap.book.toLowerCase() === cfg.book.toLowerCase();
  if (usable) logs.push(...snap.logs.map(toRaw));
  const known = usable ? BigInt(snap.throughBlock) + 1n : cfg.deployBlock;
  let from = known > cfg.deployBlock ? known : cfg.deployBlock;
  const floor = latest - LIVE_RANGES * 1000n + 1n;
  if (from < floor) from = floor;
  const ranges: [bigint, bigint][] = [];
  for (let a = from; a <= latest; a += 1000n) ranges.push([a, a + 999n > latest ? latest : a + 999n]);
  let next = 0;
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      while (next < ranges.length) {
        const [a, b] = ranges[next++];
        logs.push(...(await getLogs(client, cfg.book, a, b)));
      }
    }),
  );

  // Origins: self-declared calldata tags of the newest attempt transactions.
  const origins: Record<string, Origin> = usable ? { ...snap.origins } : {};
  const pending = [...new Set(logs.map((l) => l.transactionHash.toLowerCase()))].filter((h) => !(h in origins)).slice(-80);
  await Promise.all(
    pending.map(async (hash) => {
      try {
        const tx = await client.getTransaction({ hash: hash as Hex });
        origins[hash] = originOf(tx.input);
      } catch {
        /* unknown origin stays "direct" */
      }
    }),
  );

  const gas = cfg.publicAgent ? await client.getBalance({ address: cfg.publicAgent }).catch(() => undefined) : undefined;
  // Full history only when the live scan starts right where the snapshot ends.
  const historyFromBlock = usable && from === known ? cfg.deployBlock : from;
  const data: BookResponse = {
    ...buildBook(cfg.book, stateBills, logs, origins, totals),
    book: cfg.book,
    publicAgent: cfg.publicAgent,
    publicAgentKey: /^0x[\da-fA-F]{64}$/.test(process.env.CLEARED_PUBLIC_AGENT_KEY ?? "")
      ? process.env.CLEARED_PUBLIC_AGENT_KEY
      : undefined,
    publicAgentGas: gas === undefined ? undefined : (Number(gas) / 1e18).toFixed(4),
    latestBlock: latest.toString(),
    historyFromBlock: historyFromBlock.toString(),
    fetchedAt: new Date().toISOString(),
  };
  cache = { key, expires: Date.now() + 15_000, data };
  return data;
}

/** Forget the cached book, e.g. right after this server sent a transaction. */
export function invalidateBook() {
  cache = undefined;
}
