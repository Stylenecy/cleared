import { describe, expect, it } from "vitest";
import {
  encodeAbiParameters,
  encodeEventTopics,
  parseAbi,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { bookAbi } from "@cleared/sdk";
import { buildBook, closeCsv, refLabel, type RawLog } from "../web/lib/book";

const BOOK = "0x00000000000000000000000000000000000b00c0" as Address;
const TOKEN = "0x456569838f1d43009A91ebA4263147Afd7233483" as Address;
const VENDOR = "0x166F4C0Ffa36b44204374aA51E2cae4C8e151d5A" as Address;
const POISON = "0x166F5022A68693C76082fEa29649e06d719b1d5A" as Address;
const AGENT = "0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E" as Address;
const OWNER = "0xEDaDfbfe8A02a70990e04a65A6fd9802ADe691bD" as Address;
const ref = (s: string) => toHex(s, { size: 32 });
const tx = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;
const transfer = parseAbi([
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

let index = 0;
function bookLog(block: number, hash: Hex, eventName: string, args: Record<string, unknown>, data: Hex): RawLog {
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
function tokenLog(block: number, hash: Hex, from: Address, to: Address, value: bigint): RawLog {
  return {
    address: TOKEN,
    blockNumber: BigInt(block),
    transactionHash: hash,
    logIndex: index++,
    topics: encodeEventTopics({ abi: transfer, eventName: "Transfer", args: { from, to } }) as Hex[],
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
  };
}
const approved = (block: number, hash: Hex, r: string, payee: Address, amount: bigint) =>
  bookLog(
    block,
    hash,
    "BillApproved",
    { ref: ref(r), payee },
    encodeAbiParameters(
      [{ type: "uint256" }, { type: "bytes32" }, { type: "uint64" }, { type: "string" }],
      [amount, ref(`inv-${r}`), 0n, "Northwind Design Studio"],
    ),
  );
const paid = (block: number, hash: Hex, r: string, payee: Address, amount: bigint) =>
  bookLog(
    block,
    hash,
    "Paid",
    { ref: ref(r), payee, agent: AGENT },
    encodeAbiParameters([{ type: "uint256" }, { type: "bytes32" }], [amount, ref(`inv-${r}`)]),
  );
const rejected = (block: number, hash: Hex, r: string, reason: number, payee: Address, amount: bigint) =>
  bookLog(
    block,
    hash,
    "Rejected",
    { ref: ref(r), agent: AGENT },
    encodeAbiParameters(
      [{ type: "uint8" }, { type: "address" }, { type: "uint256" }, { type: "bytes32" }],
      [reason, payee, amount, ref(`inv-${r}`)],
    ),
  );

describe("bill book reconstruction", () => {
  const logs: RawLog[] = [
    tokenLog(10, tx(1), OWNER, BOOK, 2_000_000n),
    approved(11, tx(2), "NDS-0142", VENDOR, 250_000n),
    approved(11, tx(2), "LLA-2201", VENDOR, 180_000n),
    rejected(12, tx(3), "NDS-0142", 6, VENDOR, 500_000n),
    rejected(12, tx(3), "FAKE-1", 1, POISON, 9_000_000n),
    paid(13, tx(4), "NDS-0142", VENDOR, 250_000n),
    tokenLog(13, tx(4), BOOK, VENDOR, 250_000n),
    bookLog(14, tx(5), "BillCancelled", { ref: ref("LLA-2201") }, "0x"),
  ];
  const state = buildBook(BOOK, TOKEN, logs);

  it("tracks each approved bill to paid, owed or cancelled", () => {
    expect(state.bills.map((b) => [b.ref, b.status, b.amount])).toEqual([
      ["LLA-2201", "Cancelled", "0.18"],
      ["NDS-0142", "Paid", "0.25"],
    ]);
    const nds = state.bills.find((b) => b.ref === "NDS-0142")!;
    expect(nds.paidTx).toBe(tx(4));
    expect(nds.refused).toBe(1);
  });

  it("keeps refused claims as attempt history with plain reasons", () => {
    expect(state.attempts.map((a) => [a.ref, a.reason, a.amount])).toEqual([
      ["FAKE-1", "Not on the approved bill list", "9.00"],
      ["NDS-0142", "Amount differs from the approved bill", "0.50"],
    ]);
  });

  it("explains every token transfer out of the book", () => {
    expect(state.outflows).toEqual([
      expect.objectContaining({ matched: "bill", ref: "NDS-0142", amount: "0.25" }),
    ]);
    expect(state.summary).toMatchObject({
      approved: 2,
      paid: 1,
      open: 0,
      cancelled: 1,
      refused: 2,
      deposited: "2.00",
      paidOut: "0.25",
      unexplainedOut: "0.00",
    });
  });

  it("flags a transfer out that no book event explains", () => {
    const odd = buildBook(BOOK, TOKEN, [...logs, tokenLog(20, tx(9), BOOK, POISON, 1n)]);
    expect(odd.summary.unexplainedOut).toBe("0.000001");
    expect(odd.outflows[0]).toMatchObject({ matched: "unexplained", to: POISON.toLowerCase() });
  });

  it("ignores logs from other contracts", () => {
    const other = { ...logs[1], address: "0x0000000000000000000000000000000000000001" };
    expect(buildBook(BOOK, TOKEN, [other]).bills).toEqual([]);
  });

  it("exports a month-end CSV that a spreadsheet cannot execute", () => {
    const csv = closeCsv(state);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toContain('"bill_ref"');
    expect(lines).toHaveLength(1 + 2 + 2);
    expect(csv).toContain('"Paid exactly as approved"');
    expect(csv).toContain(`/tx/${tx(4)}`);
    const evil = closeCsv({ ...state, bills: [{ ...state.bills[0], name: "=HYPERLINK(1)" }] });
    expect(evil).toContain(`"'=HYPERLINK(1)"`);
  });

  it("labels bytes32 references as text when they are text", () => {
    expect(refLabel(ref("NDS-0142"))).toBe("NDS-0142");
    expect(refLabel(`0x${"ff".repeat(32)}`)).toBe(`0x${"ff".repeat(32)}`);
  });
});
