import { createWalletClient, getAddress, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, displayAmount } from "@cleared/sdk";
import { ApiError, apiFailure } from "../../../../lib/api-security";
import { aevumClient, bookConfig, invalidateBook } from "../../../../lib/book-chain";
import { extractDeterministic, extractInvoice, llmAvailable } from "../../../../lib/invoices";
import { planRun, settleData, type Extractor } from "../../../../lib/clerk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Clerk's daily run. Vercel Cron calls it once a day; anyone else may call it too,
// because it can only claim bills that are due, and the book decides what pays.
let lastRun = 0;
export async function GET() {
  try {
    if (Date.now() - lastRun < 5 * 60_000) throw new ApiError(429, "Clerk ran less than five minutes ago.");
    lastRun = Date.now();
    const cfg = bookConfig();
    const key = process.env.CLEARED_PUBLIC_AGENT_KEY;
    if (!cfg || !cfg.publicAgent || !key || !/^0x[\da-fA-F]{64}$/.test(key))
      throw new ApiError(404, "The public bill book is not configured.");
    const account = privateKeyToAccount(key as Hex);
    if (getAddress(account.address) !== cfg.publicAgent) throw new ApiError(500, "Agent key mismatch.");
    const client = aevumClient(cfg.rpc);
    const live = llmAvailable();
    const extract: Extractor = async (text) => {
      if (live) {
        const r = await extractInvoice(text, { useLLM: true });
        return {
          fields: { reference: r.invoice.reference, name: r.invoice.name, payee: r.invoice.payee, amount: displayAmount(r.invoice.amount) },
          source: r.source === "provider" ? "live model" : r.source,
        };
      }
      return { fields: extractDeterministic(text), source: "template reader" };
    };
    const plan = await planRun(client, cfg.book, extract);
    if (!plan.length)
      return Response.json({ ran: true, sent: false, note: "Nothing is due today." }, { headers: { "Cache-Control": "no-store" } });
    const wallet = createWalletClient({ account, chain: aevum, transport: http(cfg.rpc, { timeout: 10_000 }) });
    const nonce = await client.getTransactionCount({ address: account.address, blockTag: "pending" });
    const hash = await wallet.sendTransaction({
      to: cfg.book,
      data: settleData(plan),
      type: "legacy",
      nonce,
      gas: 300_000n + 120_000n * BigInt(plan.length),
    });
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 40_000 });
    invalidateBook();
    return Response.json(
      {
        ran: true,
        sent: true,
        txHash: hash,
        status: receipt.status,
        explorer: `${cfg.explorer}/tx/${hash}`,
        claims: plan.map((p) => ({ bill: p.ref, inbox: p.note, extraction: p.source, decision: p.reason })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiFailure(error, "Clerk could not finish its run.");
  }
}
