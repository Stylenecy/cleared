// Clerk's due-date run: read the book from contract state, take every approved
// bill whose due time has passed, read what is in the inbox for it today,
// extract the payment fields, and claim them. The book decides; Clerk never
// sees a key that can change the book.
import { timingSafeEqual } from "node:crypto";
import {
  concatHex,
  encodeFunctionData,
  keccak256,
  stringToHex,
  toBytes,
  toHex,
  type Address,
  type Hash,
  type Hex,
  type PublicClient,
} from "viem";
import { amount6, bookAbi, bookReasons } from "@cleared/sdk";
import { inboxFor } from "./inbox";
import { refLabel } from "./book";

export const CLERK_TAG = stringToHex("cleared:clerk");

/** Only the daily schedule (Vercel Cron sends `Bearer ${CRON_SECRET}`) may sign and send. */
export function isScheduledRun(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !authorization) return false;
  const given = Buffer.from(authorization);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface Extracted {
  reference: string;
  name: string;
  payee: string;
  amount: string;
}
export type Extractor = (text: string) => Promise<{ fields: Extracted; source: string }>;

export interface PlannedClaim {
  ref: string;
  doc: string;
  note: string;
  source: string;
  claim: { ref: Hex; name: string; payee: Address; amount: bigint; invoiceHash: Hash };
  reasonCode: number;
  reason: string;
}

type BookBillState = {
  name: string;
  payee: Address;
  amount: bigint;
  invoiceHash: Hash;
  payAfter: bigint;
  status: number;
};

/** Read every bill from contract state (not logs). */
export async function readBills(client: PublicClient, book: Address) {
  const count = (await client.readContract({ address: book, abi: bookAbi, functionName: "billCount" })) as bigint;
  const out: { ref: Hex; bill: BookBillState }[] = [];
  for (let start = 0n; start < count; start += 50n) {
    const [refs, page] = (await client.readContract({
      address: book,
      abi: bookAbi,
      functionName: "billsPage",
      args: [start, 50n],
    })) as unknown as [Hex[], BookBillState[]];
    refs.forEach((ref, i) => out.push({ ref, bill: page[i] }));
  }
  return out;
}

/** Build today's claims. Bills not yet due are skipped: Clerk pays on the due date, not before. */
export async function planRun(
  client: PublicClient,
  book: Address,
  extract: Extractor,
  now = Math.floor(Date.now() / 1000),
): Promise<PlannedClaim[]> {
  const bills = await readBills(client, book);
  const plan: PlannedClaim[] = [];
  for (const { ref, bill } of bills) {
    if (bill.status !== 1 || Number(bill.payAfter) > now) continue;
    const label = refLabel(ref);
    const item = inboxFor(label, now);
    if (!item) continue;
    const { fields, source } = await extract(item.text);
    let amount = 0n;
    try {
      amount = amount6(fields.amount);
    } catch {
      /* unreadable amount stays 0 and is refused */
    }
    const claim = {
      ref: /^[\x20-\x7e]{1,32}$/.test(fields.reference) ? toHex(fields.reference, { size: 32 }) : ref,
      name: fields.name.slice(0, 160),
      payee: (/^0x[\da-fA-F]{40}$/.test(fields.payee) ? fields.payee : "0x0000000000000000000000000000000000000000") as Address,
      amount,
      invoiceHash: keccak256(toBytes(item.text)),
    };
    const reasonCode = Number(
      await client.readContract({ address: book, abi: bookAbi, functionName: "previewClaim", args: [claim] }),
    );
    plan.push({
      ref: label,
      doc: item.doc,
      note: item.note,
      source,
      claim,
      reasonCode,
      reason: bookReasons[reasonCode] ?? `Reason ${reasonCode}`,
    });
  }
  return plan;
}

export function settleData(plan: readonly PlannedClaim[]): Hex {
  return concatHex([
    encodeFunctionData({ abi: bookAbi, functionName: "settle", args: [plan.map((p) => p.claim)] }),
    CLERK_TAG,
  ]);
}
