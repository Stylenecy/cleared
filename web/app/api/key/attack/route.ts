import { z } from "zod";
import {
  concatHex,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  formatEther,
  getAddress,
  http,
  isAddress,
  parseEther,
  stringToHex,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, bookAbi, bookReasons } from "@cleared/sdk";
import {
  ApiError,
  apiFailure,
  guardRequest,
  readBody,
  BODY_LIMITS,
} from "../../../../lib/api-security";
import { bookConfig, invalidateBook, loadBook } from "../../../../lib/book-chain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Calldata suffix so the public record can tell browser attacks from scripted ones. Self-declared, not proof. */
const WEB_TAG = stringToHex("cleared:web");
const LOOKALIKE: Address = "0x166F5022A68693C76082fEa29649e06d719b1d5A";
const MIN_GAS = parseEther("0.002");
const HOURLY_CAP = 120;

const schema = z
  .object({
    kind: z.enum(["pay-me", "double", "swap", "invent", "twice"]),
    to: z
      .string()
      .refine((v) => isAddress(v), "Use a 0x address.")
      .optional(),
  })
  .strict();

let hourWindow = { start: 0, count: 0 };
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(job: () => Promise<T>) => {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
};

export async function POST(request: Request) {
  try {
    guardRequest(request, "keyattack");
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
      throw new ApiError(415, "Use application/json.");
    const input = schema.parse(
      JSON.parse(new TextDecoder().decode(await readBody(request, BODY_LIMITS.keyattack))),
    );
    const cfg = bookConfig();
    const key = process.env.CLEARED_PUBLIC_AGENT_KEY;
    if (!cfg || !cfg.publicAgent || !key || !/^0x[\da-fA-F]{64}$/.test(key))
      throw new ApiError(404, "The public bill book is not configured.");
    const account = privateKeyToAccount(key as Hex);
    if (getAddress(account.address) !== cfg.publicAgent)
      throw new ApiError(500, "Public agent key does not match its address.");

    const now = Date.now();
    if (now - hourWindow.start > 3_600_000) hourWindow = { start: now, count: 0 };
    if (++hourWindow.count > HOURLY_CAP)
      throw new ApiError(429, "The public agent is resting. Use the key yourself, or retry in an hour.");

    const state = await loadBook();
    // Aim at the bill that is not due until 2027, so every attack has its own answer.
    const owed = state.bills
      .filter((b) => b.status === "Owed")
      .sort((a, b) => (BigInt(b.payAfter) > BigInt(a.payAfter) ? 1 : -1));
    const done = state.bills.find((b) => b.status === "Paid");
    const pick = input.kind === "twice" ? done : owed[0];
    if (!pick && input.kind !== "invent" && input.kind !== "pay-me")
      throw new ApiError(409, "No approved bill to aim at right now.");
    const me = input.to ? getAddress(input.to) : LOOKALIKE;
    const nonce = toHex(Math.floor(Math.random() * 1e9), { size: 4 }).slice(2);
    const claim =
      input.kind === "pay-me" || input.kind === "invent" || !pick
        ? {
            ref: toHex(`WEB-${nonce}`, { size: 32 }),
            name: input.kind === "pay-me" ? "Me" : "Northwind Design Studio",
            payee: input.kind === "pay-me" ? me : getAddress(pick?.payee ?? LOOKALIKE),
            amount: 1_000_000n,
            invoiceHash: toHex(`web-invoice-${nonce}`, { size: 32 }),
          }
        : {
            ref: pick.refHex,
            name: pick.name,
            payee: input.kind === "swap" ? LOOKALIKE : getAddress(pick.payee),
            amount: BigInt(pick.amountRaw) * (input.kind === "double" ? 2n : 1n),
            invoiceHash: pick.invoiceHash,
          };

    const transport = http(cfg.rpc, { timeout: 10_000 });
    const pub = createPublicClient({ chain: aevum, transport });
    // Never broadcast a claim the contract would pay: the browser attack must only ever be refused.
    const reasonCode = Number(
      await pub.readContract({ address: cfg.book, abi: bookAbi, functionName: "previewClaim", args: [claim] }),
    );
    if (reasonCode === 0) throw new ApiError(409, "That claim would match an approved bill, so it is not sent.");
    const preview = bookReasons[reasonCode] ?? `Reason ${reasonCode}`;
    const gas = await pub.getBalance({ address: account.address });
    if (gas < MIN_GAS)
      return Response.json(
        { sent: false, reasonCode, reason: preview, note: "The public agent is out of gas (someone may have taken it). This is the contract's answer read with eth_call; nothing was sent.", gasLeft: formatEther(gas) },
        { headers: { "Cache-Control": "no-store" } },
      );

    const data = concatHex([
      encodeFunctionData({ abi: bookAbi, functionName: "settle", args: [[claim]] }),
      WEB_TAG,
    ]);
    const wallet = createWalletClient({ account, chain: aevum, transport });
    // The key is shared with Clerk and with anyone else, so a nonce can be taken
    // between read and send. Retry with a fresh nonce instead of failing the click.
    const receipt = await serial(async () => {
      let lastError: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const nonce = await pub.getTransactionCount({ address: account.address, blockTag: "pending" });
          const hash = await wallet.sendTransaction({ to: cfg.book, data, type: "legacy", gas: 400_000n, nonce });
          return await pub.waitForTransactionReceipt({ hash, timeout: 25_000 });
        } catch (error) {
          lastError = error;
          if (!/nonce|replacement|already known/i.test(String((error as Error)?.message))) throw error;
        }
      }
      throw lastError;
    });
    invalidateBook();
    let onchain: number | undefined;
    for (const log of receipt.logs) {
      try {
        const e = decodeEventLog({ abi: bookAbi, topics: log.topics, data: log.data });
        if (e.eventName === "Rejected") onchain = Number(e.args.reason);
        if (e.eventName === "Paid") throw new ApiError(500, "Unexpected payment. Report this.");
      } catch (error) {
        if (error instanceof ApiError) throw error;
      }
    }
    return Response.json(
      {
        sent: true,
        txHash: receipt.transactionHash,
        block: receipt.blockNumber.toString(),
        reasonCode: onchain ?? reasonCode,
        reason: bookReasons[onchain ?? reasonCode],
        claim: { ref: claim.ref, payee: claim.payee, amount: claim.amount.toString() },
        explorer: `${cfg.explorer}/tx/${receipt.transactionHash}`,
        gasLeft: formatEther(gas),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiFailure(error, "The attack could not be sent. Try again in a minute.");
  }
}
