import { getAddress, isAddress, keccak256, toBytes, type Address, type Hex } from "viem";
import { z } from "zod";
import { TUSD8 } from "@cleared/sdk";
import { ApiError } from "./api-security";
import { buildBook, type BookState, type RawLog } from "./book";
import { rpcRanges } from "./ledger";

export const AEVUM_RPC = "https://rpc-test.qday.info";
export const EXPLORER = "https://explorer-test.qday.info";
const TRANSFER = keccak256(toBytes("Transfer(address,address,uint256)"));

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

const quantity = z.string().regex(/^0x[\da-f]+$/i);
const hash = z.string().regex(/^0x[\da-f]{64}$/i);
const rpcLog = z.object({
  address: z.string().regex(/^0x[\da-f]{40}$/i),
  transactionHash: hash,
  blockNumber: quantity,
  logIndex: quantity,
  topics: z.array(hash).max(4),
  data: z.string().regex(/^0x(?:[\da-f]{2})*$/i),
});

export async function rpc(method: string, params: unknown[], url = AEVUM_RPC): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new ApiError(502, "Aevum RPC did not answer.");
  const body = (await response.json()) as { result?: unknown; error?: unknown };
  if (body.error !== undefined || body.result === undefined)
    throw new ApiError(502, "Aevum RPC did not answer.");
  return body.result;
}

const topicFor = (a: Address) => `0x${a.slice(2).toLowerCase().padStart(64, "0")}` as Hex;

/** Book events plus token transfers into and out of the book, read in 1,000-block ranges. */
export async function readBookLogs(cfg: NonNullable<ReturnType<typeof bookConfig>>) {
  const latest = BigInt(quantity.parse(await rpc("eth_blockNumber", [])));
  const ranges = rpcRanges(cfg.deployBlock, latest);
  const truncated = ranges.length > 0 && ranges[0][0] > cfg.deployBlock;
  const filters = (a: bigint, b: bigint) => {
    const span = { fromBlock: `0x${a.toString(16)}`, toBlock: `0x${b.toString(16)}` };
    return [
      { ...span, address: cfg.book },
      { ...span, address: cfg.token, topics: [TRANSFER, topicFor(cfg.book)] },
      { ...span, address: cfg.token, topics: [TRANSFER, null, topicFor(cfg.book)] },
    ];
  };
  const jobs = ranges.flatMap(([a, b]) => filters(a, b));
  const logs: RawLog[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        for (const l of z.array(rpcLog).parse(await rpc("eth_getLogs", [job])))
          logs.push({
            address: l.address,
            blockNumber: BigInt(l.blockNumber),
            transactionHash: l.transactionHash as Hex,
            logIndex: Number(BigInt(l.logIndex)),
            topics: l.topics as Hex[],
            data: l.data as Hex,
          });
      }
    }),
  );
  const unique = [...new Map(logs.map((l) => [`${l.transactionHash}:${l.logIndex}`, l])).values()];
  return { logs: unique, latest, truncated };
}

export interface BookResponse extends BookState {
  book: Address;
  publicAgent?: Address;
  /** Public by design: the demo agent's signing key. Its wallet holds only gas. */
  publicAgentKey?: string;
  latestBlock: string;
  fetchedAt: string;
  truncated: boolean;
}

let cache: { key: string; expires: number; data: BookResponse } | undefined;
export async function loadBook(): Promise<BookResponse> {
  const cfg = bookConfig();
  if (!cfg) throw new ApiError(404, "The public bill book is not configured.");
  const key = `${cfg.book}:${cfg.deployBlock}`;
  if (cache && cache.key === key && cache.expires > Date.now()) return cache.data;
  const { logs, latest, truncated } = await readBookLogs(cfg);
  const data: BookResponse = {
    ...buildBook(cfg.book, cfg.token, logs),
    book: cfg.book,
    publicAgent: cfg.publicAgent,
    publicAgentKey: /^0x[\da-fA-F]{64}$/.test(process.env.CLEARED_PUBLIC_AGENT_KEY ?? "")
      ? process.env.CLEARED_PUBLIC_AGENT_KEY
      : undefined,
    latestBlock: latest.toString(),
    fetchedAt: new Date().toISOString(),
    truncated,
  };
  cache = { key, expires: Date.now() + 10_000, data };
  return data;
}

/** Forget the cached book, e.g. right after this server sent a transaction. */
export function invalidateBook() {
  cache = undefined;
}
