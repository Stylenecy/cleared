import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics, stringToHex, toHex, type Address, type Hex } from "viem";
import { bookAbi } from "@cleared/sdk";
import { buildBook, closeCsv, originOf, refLabel, type RawLog, type StateBill } from "../web/lib/book";
import { BILLS, DOCUMENTS, documentHash, inboxFor } from "../web/lib/inbox";

const BOOK = "0x7d19730e3b63ea748a1741ba99a2e94a3d4a6f74" as Address;
const VENDOR = "0x166F4C0Ffa36b44204374aA51E2cae4C8e151d5A" as Address;
const POISON = "0x166F5022A68693C76082fEa29649e06d719b1d5A" as Address;
const AGENT = "0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E" as Address;
const ref = (s: string) => toHex(s, { size: 32 });
const tx = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;

let index = 0;
function log(block: number, hash: Hex, eventName: "Paid" | "Rejected", args: Record<string, unknown>, data: Hex): RawLog {
  return {
    address: BOOK,
    blockNumber: BigInt(block),
    transactionHash: hash,
    logIndex: index++,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    topics: encodeEventTopics({ abi: bookAbi, eventName, args } as any) as Hex[],
    data,
  };
}
const rejected = (block: number, hash: Hex, r: Hex, reason: number, payee: Address, amount: bigint) =>
  log(block, hash, "Rejected", { ref: r, agent: AGENT }, encodeAbiParameters(
    [{ type: "uint8" }, { type: "address" }, { type: "uint256" }, { type: "bytes32" }],
    [reason, payee, amount, ref("x")],
  ));
const paid = (block: number, hash: Hex, r: Hex, amount: bigint) =>
  log(block, hash, "Paid", { ref: r, payee: VENDOR, agent: AGENT }, encodeAbiParameters([{ type: "uint256" }, { type: "bytes32" }], [amount, ref("inv")]));
const bill = (r: string, amount: bigint, status: number, paidBlock = 0n): StateBill => ({
  ref: ref(r),
  name: "Northwind Design Studio",
  payee: VENDOR,
  amount,
  invoiceHash: ref(`inv-${r}`),
  payAfter: 1796000000n,
  approvedAt: 1795000000n,
  paidAt: paidBlock ? 1796000100n : 0n,
  paidBlock,
  status,
});

describe("bill book from contract state", () => {
  const bills = [bill("NDS-0142", 250_000n, 2, 13n), bill("KEY-2027", 300_000n, 1), bill("LLA-2201", 180_000n, 3)];
  const logs = [
    paid(13, tx(4), ref("NDS-0142"), 250_000n),
    rejected(14, tx(5), ref("KEY-2027"), 6, VENDOR, 600_000n),
    rejected(15, tx(6), stringToHex("visit evil.example now", { size: 32 }), 1, POISON, 9_000_000n),
    rejected(16, tx(7), ref("NDS-0143"), 4, POISON, 120_000n),
  ];
  const origins = { [tx(5)]: "web", [tx(6)]: "direct", [tx(7)]: "clerk" } as const;
  const totals = { deposited: 2_000_000n, withdrawn: 0n, paid: 250_000n, balance: 1_750_000n };
  const state = buildBook(BOOK, bills, logs, origins, totals);

  it("takes status from state and receipts from logs", () => {
    expect(state.bills.map((b) => [b.ref, b.status, b.amount])).toEqual([
      ["NDS-0142", "Paid", "0.25"],
      ["KEY-2027", "Owed", "0.30"],
      ["LLA-2201", "Cancelled", "0.18"],
    ]);
    expect(state.bills[0].paidTx).toBe(tx(4));
    expect(state.bills[1].refused).toBe(1);
  });

  it("separates Clerk's exceptions from public attempts", () => {
    expect(state.exceptions.map((a) => a.reason)).toEqual(["Address differs from the approved bill"]);
    expect(state.publicAttempts.map((a) => [a.origin, a.reason])).toEqual([
      ["direct", "Not on the approved bill list"],
      ["web", "Amount differs from the approved bill"],
    ]);
  });

  it("never shows an attacker-chosen reference as text", () => {
    const stranger = state.publicAttempts.find((a) => a.origin === "direct")!;
    expect(stranger.known).toBe(false);
    expect(stranger.ref).not.toContain("evil");
    expect(stranger.ref).toMatch(/^0x[0-9a-f]{8}…[0-9a-f]{4}$/);
  });

  it("checks the book equation", () => {
    expect(state.summary).toMatchObject({ approved: 3, paid: 1, owed: 1, cancelled: 1, refused: 3, leftWithoutBill: "0.00", balance: "1.75" });
    const short = buildBook(BOOK, bills, logs, origins, { ...totals, balance: 1_749_999n });
    expect(short.summary.leftWithoutBill).toBe("0.000001");
  });

  it("exports a month-end CSV that a spreadsheet cannot execute", () => {
    const csv = closeCsv(state);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(1 + 3 + 3);
    expect(csv).toContain('"Paid exactly as approved"');
    expect(csv).toContain(`/tx/${tx(4)}`);
    const evil = closeCsv({ ...state, bills: [{ ...state.bills[0], name: "=HYPERLINK(1)" }] });
    expect(evil).toContain(`"'=HYPERLINK(1)"`);
  });

  it("reads origin tags and bytes32 labels", () => {
    expect(originOf(`0xabcd${stringToHex("cleared:clerk").slice(2)}`)).toBe("clerk");
    expect(originOf(`0xabcd${stringToHex("cleared:web").slice(2)}`)).toBe("web");
    expect(originOf("0xabcd")).toBe("direct");
    expect(refLabel(ref("NDS-0142"))).toBe("NDS-0142");
  });
});

describe("Clerk's inbox", () => {
  it("approved documents are exactly what the book commits to", () => {
    for (const b of BILLS) expect(DOCUMENTS[b.approved]).toContain(`Reference: ${b.ref}`);
    expect(new Set(BILLS.map((b) => documentHash(b.approved))).size).toBe(BILLS.length);
  });
  it("the wallet-change email sits in the inbox until Ledgerline re-sends the original", () => {
    const before = inboxFor("LLA-2201", Date.parse("2026-12-02T03:00:00Z") / 1000)!;
    const after = inboxFor("LLA-2201", Date.parse("2026-12-05T03:00:00Z") / 1000)!;
    expect(before.doc).toBe("LLA-2201-wallet-change");
    expect(before.text).toContain("0xEa09D102636305ec8B3F41729803CF2a29A09E1E");
    expect(after.doc).toBe("LLA-2201");
  });
});

import { privateKeyToAccount } from "viem/accounts";
import { PUBLIC_AGENT_ADDRESS, PUBLIC_AGENT_KEY } from "../web/lib/public-agent";
describe("the published agent key", () => {
  it("is the key of the published agent address", () => {
    expect(privateKeyToAccount(PUBLIC_AGENT_KEY).address).toBe(PUBLIC_AGENT_ADDRESS);
  });
});
