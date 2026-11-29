import {
  decodeEventLog,
  formatUnits,
  hexToString,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { bookAbi, bookReasons } from "@cleared/sdk";

/** A raw log as returned by eth_getLogs (already shape-checked by the caller). */
export interface RawLog {
  address: string;
  blockNumber: bigint;
  transactionHash: Hex;
  logIndex: number;
  topics: Hex[];
  data: Hex;
}

const transferAbi = parseAbi([
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

export interface Attempt {
  txHash: Hex;
  block: string;
  ref: string;
  reasonCode: number;
  reason: string;
  payee: Address;
  amount: string;
  agent: Address;
}
export interface BookBill {
  ref: string;
  refHex: Hex;
  name: string;
  payee: Address;
  amount: string;
  /** Base units (6 decimals), as a decimal string. */
  amountRaw: string;
  invoiceHash: Hex;
  approvedTx: Hex;
  approvedBlock: string;
  status: "Approved" | "Paid" | "Cancelled";
  paidTx?: Hex;
  paidBlock?: string;
  paidBy?: Address;
  refused: number;
}
export interface Outflow {
  txHash: Hex;
  block: string;
  to: Address;
  amount: string;
  /** What explains this transfer out of the book, from the book's own events in the same tx. */
  matched: "bill" | "withdrawal" | "unexplained";
  ref?: string;
}
export interface BookState {
  bills: BookBill[];
  attempts: Attempt[];
  outflows: Outflow[];
  summary: {
    approved: number;
    paid: number;
    open: number;
    cancelled: number;
    refused: number;
    deposited: string;
    paidOut: string;
    withdrawn: string;
    unexplainedOut: string;
    lastBlock: string | null;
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

const lower = (a: string) => a.toLowerCase();
const order = (a: RawLog, b: RawLog) =>
  a.blockNumber === b.blockNumber
    ? a.logIndex - b.logIndex
    : a.blockNumber < b.blockNumber
      ? -1
      : 1;

/**
 * Rebuild the bill book from on-chain logs: the book's own events plus the
 * token's Transfer events into and out of the book. Every transfer out must be
 * explained by a Paid or Withdrawn event in the same transaction.
 */
export function buildBook(
  book: Address,
  token: Address,
  logs: readonly RawLog[],
): BookState {
  const bills = new Map<string, BookBill>();
  const attempts: Attempt[] = [];
  const outflows: Outflow[] = [];
  const paidByTx = new Map<string, { ref: string; payee: string; amount: bigint }[]>();
  const withdrawTx = new Map<string, bigint[]>();
  const transfers: { log: RawLog; from: string; to: string; value: bigint }[] = [];
  let deposited = 0n;
  let lastBlock: bigint | null = null;

  for (const log of [...logs].sort(order)) {
    if (lastBlock === null || log.blockNumber > lastBlock) lastBlock = log.blockNumber;
    if (lower(log.address) === lower(token)) {
      try {
        const t = decodeEventLog({ abi: transferAbi, topics: log.topics as [Hex, ...Hex[]], data: log.data });
        transfers.push({ log, from: lower(t.args.from), to: lower(t.args.to), value: t.args.value });
      } catch {
        /* not a transfer */
      }
      continue;
    }
    if (lower(log.address) !== lower(book)) continue;
    let decoded;
    try {
      decoded = decodeEventLog({ abi: bookAbi, topics: log.topics as [Hex, ...Hex[]], data: log.data });
    } catch {
      continue;
    }
    const block = log.blockNumber.toString();
    switch (decoded.eventName) {
      case "BillApproved": {
        const a = decoded.args;
        bills.set(lower(a.ref), {
          ref: refLabel(a.ref),
          refHex: a.ref,
          name: a.name,
          payee: a.payee,
          amount: amount6(a.amount),
          amountRaw: a.amount.toString(),
          invoiceHash: a.invoiceHash,
          approvedTx: log.transactionHash,
          approvedBlock: block,
          status: "Approved",
          refused: 0,
        });
        break;
      }
      case "BillCancelled": {
        const bill = bills.get(lower(decoded.args.ref));
        if (bill) bill.status = "Cancelled";
        break;
      }
      case "Paid": {
        const a = decoded.args;
        const bill = bills.get(lower(a.ref));
        if (bill) {
          bill.status = "Paid";
          bill.paidTx = log.transactionHash;
          bill.paidBlock = block;
          bill.paidBy = a.agent;
        }
        const list = paidByTx.get(lower(log.transactionHash)) ?? [];
        list.push({ ref: refLabel(a.ref), payee: lower(a.payee), amount: a.amount });
        paidByTx.set(lower(log.transactionHash), list);
        break;
      }
      case "Rejected": {
        const a = decoded.args;
        const code = Number(a.reason);
        const bill = bills.get(lower(a.ref));
        if (bill) bill.refused++;
        attempts.push({
          txHash: log.transactionHash,
          block,
          ref: refLabel(a.ref),
          reasonCode: code,
          reason: bookReasons[code] ?? `Unknown reason (${code})`,
          payee: a.payee,
          amount: amount6(a.amount),
          agent: a.agent,
        });
        break;
      }
      case "Withdrawn": {
        const list = withdrawTx.get(lower(log.transactionHash)) ?? [];
        list.push(decoded.args.amount);
        withdrawTx.set(lower(log.transactionHash), list);
        break;
      }
    }
  }

  let paidOut = 0n,
    withdrawn = 0n,
    unexplained = 0n;
  for (const t of transfers) {
    if (t.to === lower(book)) {
      deposited += t.value;
      continue;
    }
    if (t.from !== lower(book)) continue;
    const tx = lower(t.log.transactionHash);
    const paid = paidByTx.get(tx) ?? [];
    const i = paid.findIndex((p) => p.payee === t.to && p.amount === t.value);
    const out: Outflow = {
      txHash: t.log.transactionHash,
      block: t.log.blockNumber.toString(),
      to: t.to as Address,
      amount: amount6(t.value),
      matched: "unexplained",
    };
    if (i >= 0) {
      out.matched = "bill";
      out.ref = paid[i].ref;
      paid.splice(i, 1);
      paidOut += t.value;
    } else {
      const w = withdrawTx.get(tx) ?? [];
      const j = w.indexOf(t.value);
      if (j >= 0) {
        out.matched = "withdrawal";
        w.splice(j, 1);
        withdrawn += t.value;
      } else unexplained += t.value;
    }
    outflows.push(out);
  }

  const list = [...bills.values()].sort((a, b) =>
    BigInt(a.approvedBlock) === BigInt(b.approvedBlock)
      ? a.ref.localeCompare(b.ref)
      : BigInt(a.approvedBlock) < BigInt(b.approvedBlock)
        ? -1
        : 1,
  );
  return {
    bills: list,
    attempts: attempts.reverse(),
    outflows: outflows.reverse(),
    summary: {
      approved: list.length,
      paid: list.filter((b) => b.status === "Paid").length,
      open: list.filter((b) => b.status === "Approved").length,
      cancelled: list.filter((b) => b.status === "Cancelled").length,
      refused: attempts.length,
      deposited: amount6(deposited),
      paidOut: amount6(paidOut),
      withdrawn: amount6(withdrawn),
      unexplainedOut: amount6(unexplained),
      lastBlock: lastBlock === null ? null : lastBlock.toString(),
    },
  };
}

const csvCell = (v: string | number | undefined) => {
  const s = v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Month-end close: one row per approved bill, then one row per refused claim. */
export function closeCsv(state: BookState, explorer = "https://explorer-test.qday.info"): string {
  const head = [
    "type",
    "bill_ref",
    "payee_name",
    "payee_address",
    "amount_tusd8",
    "status",
    "detail",
    "tx",
    "block",
    "invoice_hash",
  ];
  const rows: (string | number | undefined)[][] = [];
  for (const b of state.bills)
    rows.push([
      "bill",
      b.ref,
      b.name,
      b.payee,
      b.amount,
      b.status === "Approved" ? "Owed" : b.status,
      b.status === "Paid"
        ? "Paid exactly as approved"
        : b.status === "Cancelled"
          ? "Cancelled by owner"
          : `Approved, not paid yet${b.refused ? `; ${b.refused} refused claim(s)` : ""}`,
      b.paidTx ? `${explorer}/tx/${b.paidTx}` : `${explorer}/tx/${b.approvedTx}`,
      b.paidBlock ?? b.approvedBlock,
      b.invoiceHash,
    ]);
  for (const a of state.attempts)
    rows.push([
      "refused_claim",
      a.ref,
      "",
      a.payee,
      a.amount,
      "Refused",
      a.reason,
      `${explorer}/tx/${a.txHash}`,
      a.block,
      "",
    ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
