import { decodeEventLog, formatUnits, hexToString, type Address, type Hex } from "viem";
import { bookAbi, bookReasons, billStatus } from "@cleared/sdk";

/** A raw log as returned by eth_getLogs (already shape-checked by the caller). */
export interface RawLog {
  address: string;
  blockNumber: bigint;
  transactionHash: Hex;
  logIndex: number;
  topics: Hex[];
  data: Hex;
}

/** One bill as stored in ClearedBook (read with billsPage). */
export interface StateBill {
  ref: Hex;
  name: string;
  payee: Address;
  amount: bigint;
  invoiceHash: Hex;
  payAfter: bigint;
  approvedAt: bigint;
  paidAt: bigint;
  paidBlock: bigint;
  status: number;
}

/** Who sent a claim, from the self-declared calldata suffix. Not proof: anyone can copy a tag. */
export type Origin = "clerk" | "ops" | "web" | "direct";
export const ORIGIN_LABEL: Record<Origin, string> = {
  clerk: "Clerk, our agent (self-declared tag)",
  ops: "Our test script (self-declared tag)",
  web: "Someone on /key (self-declared tag)",
  direct: "Someone with their own tools (no tag)",
};
export function originOf(input: string | undefined): Origin {
  const tail = (input ?? "").toLowerCase();
  if (tail.endsWith("636c65617265643a636c65726b")) return "clerk"; // "cleared:clerk"
  if (tail.endsWith("636c65617265643a6f7073")) return "ops"; // "cleared:ops"
  if (tail.endsWith("636c65617265643a776562")) return "web"; // "cleared:web"
  return "direct";
}

export interface Attempt {
  txHash: Hex;
  block: string;
  ref: string;
  /** True when the claimed reference is a bill in the book; only then is it shown as text. */
  known: boolean;
  reasonCode: number;
  reason: string;
  payee: Address;
  amount: string;
  origin: Origin;
}
export interface BookBill {
  ref: string;
  refHex: Hex;
  name: string;
  payee: Address;
  amount: string;
  amountRaw: string;
  invoiceHash: Hex;
  payAfter: string;
  status: "Owed" | "Paid" | "Cancelled";
  paidTx?: Hex;
  paidBlock?: string;
  refused: number;
}
export interface BookTotals {
  deposited: bigint;
  withdrawn: bigint;
  paid: bigint;
  balance: bigint;
}
export interface BookState {
  bills: BookBill[];
  exceptions: Attempt[];
  publicAttempts: Attempt[];
  testAttempts: Attempt[];
  summary: {
    approved: number;
    paid: number;
    owed: number;
    cancelled: number;
    refused: number;
    deposited: string;
    paidOut: string;
    withdrawn: string;
    balance: string;
    /** deposited - withdrawn - paid - balance, floored at 0: tUSD8 that left without a bill. */
    leftWithoutBill: string;
  };
}

/** 6-decimal token amount with at least two decimals. */
export function amount6(value: bigint): string {
  const [whole, fraction = ""] = formatUnits(value, 6).split(".");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}

/** Bill references are short ASCII labels stored as bytes32; fall back to hex. */
export function refLabel(ref: Hex): string {
  try {
    const text = hexToString(ref, { size: 32 }).replace(/\0+$/, "");
    if (text && /^[\x20-\x7e]+$/.test(text)) return text;
  } catch {
    /* not text */
  }
  return ref;
}
const shortHex = (h: string) => `${h.slice(0, 10)}…${h.slice(-4)}`;
const lower = (a: string) => a.toLowerCase();

/**
 * The book from contract state, plus refusals and payment receipts from logs.
 * Status always comes from state; logs only add receipts and attempt history.
 */
export function buildBook(
  book: Address,
  bills: readonly StateBill[],
  logs: readonly RawLog[],
  origins: Readonly<Record<string, Origin>>,
  totals: BookTotals,
): BookState {
  const byRef = new Map<string, BookBill>();
  for (const b of bills) {
    const status = billStatus[b.status];
    byRef.set(lower(b.ref), {
      ref: refLabel(b.ref),
      refHex: b.ref,
      name: b.name,
      payee: b.payee,
      amount: amount6(b.amount),
      amountRaw: b.amount.toString(),
      invoiceHash: b.invoiceHash,
      payAfter: b.payAfter.toString(),
      status: status === "Paid" ? "Paid" : status === "Cancelled" ? "Cancelled" : "Owed",
      paidBlock: b.paidBlock > 0n ? b.paidBlock.toString() : undefined,
      refused: 0,
    });
  }
  const attempts: Attempt[] = [];
  const seen = new Set<string>();
  const sorted = [...logs].sort((a, b) =>
    a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1,
  );
  for (const log of sorted) {
    if (lower(log.address) !== lower(book)) continue;
    const key = `${lower(log.transactionHash)}:${log.logIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let decoded;
    try {
      decoded = decodeEventLog({ abi: bookAbi, topics: log.topics as [Hex, ...Hex[]], data: log.data });
    } catch {
      continue;
    }
    if (decoded.eventName === "Paid") {
      const bill = byRef.get(lower(decoded.args.ref));
      if (bill) bill.paidTx = log.transactionHash;
    } else if (decoded.eventName === "Rejected") {
      const a = decoded.args;
      const bill = byRef.get(lower(a.ref));
      if (bill) bill.refused++;
      const code = Number(a.reason);
      attempts.push({
        txHash: log.transactionHash,
        block: log.blockNumber.toString(),
        ref: bill ? bill.ref : shortHex(a.ref),
        known: !!bill,
        reasonCode: code,
        reason: bookReasons[code] ?? `Unknown reason (${code})`,
        payee: a.payee,
        amount: amount6(a.amount),
        origin: origins[lower(log.transactionHash)] ?? "direct",
      });
    }
  }
  attempts.reverse();
  const list = [...byRef.values()];
  const expected = totals.deposited - totals.withdrawn - totals.paid;
  const left = expected > totals.balance ? expected - totals.balance : 0n;
  return {
    bills: list,
    exceptions: attempts.filter((a) => a.origin === "clerk"),
    publicAttempts: attempts.filter((a) => a.origin === "web" || a.origin === "direct"),
    testAttempts: attempts.filter((a) => a.origin === "ops"),
    summary: {
      approved: list.length,
      paid: list.filter((b) => b.status === "Paid").length,
      owed: list.filter((b) => b.status === "Owed").length,
      cancelled: list.filter((b) => b.status === "Cancelled").length,
      refused: attempts.length,
      deposited: amount6(totals.deposited),
      paidOut: amount6(totals.paid),
      withdrawn: amount6(totals.withdrawn),
      balance: amount6(totals.balance),
      leftWithoutBill: amount6(left),
    },
  };
}

const csvCell = (v: string | number | undefined) => {
  const s = v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
const isoDay = (unix: string) => new Date(Number(unix) * 1000).toISOString().slice(0, 10);

/** Month-end close: one row per bill, then one row per refused claim. */
export function closeCsv(state: BookState, explorer = "https://explorer-test.qday.info"): string {
  const head = ["type", "bill_ref", "payee_name", "payee_address", "amount_tusd8", "due", "status", "detail", "receipt", "invoice_hash"];
  const rows: (string | number | undefined)[][] = [];
  for (const b of state.bills)
    rows.push([
      "bill",
      b.ref,
      b.name,
      b.payee,
      b.amount,
      isoDay(b.payAfter),
      b.status,
      b.status === "Paid"
        ? "Paid exactly as approved"
        : b.status === "Cancelled"
          ? "Cancelled by owner"
          : `Approved, not paid yet${b.refused ? `; ${b.refused} refused claim(s)` : ""}`,
      b.paidTx ? `${explorer}/tx/${b.paidTx}` : b.paidBlock ? `${explorer}/block/${b.paidBlock}` : "",
      b.invoiceHash,
    ]);
  for (const a of [...state.exceptions, ...state.publicAttempts, ...state.testAttempts])
    rows.push(["refused_claim", a.ref, ORIGIN_LABEL[a.origin], a.payee, a.amount, "", "Refused", a.reason, `${explorer}/tx/${a.txHash}`, ""]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
