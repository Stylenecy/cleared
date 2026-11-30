"use client";

import { useEffect, useState } from "react";
import { PUBLIC_AGENT_KEY, PUBLIC_AGENT_KEY_PLACEHOLDER } from "../../../lib/public-agent";

interface Pulse {
  reason: string;
  txHash: string;
  block: string;
  left: string;
  gas?: string;
}

// The first screen's promise, with the proof under it: the key itself, the
// worst case in one line, and the newest refusal read from Aevum.
export function KeyCard() {
  const [copied, setCopied] = useState(false);
  const [pulse, setPulse] = useState<Pulse>();
  useEffect(() => {
    let alive = true;
    fetch("/api/book")
      .then((r) => (r.ok ? r.json() : undefined))
      .then((book) => {
        if (!alive || !book) return;
        type Ev = { text: string; txHash: string; block: string };
        const events: Ev[] = [
          ...[...book.publicAttempts, ...book.exceptions, ...book.testAttempts].map(
            (a: { reason: string; txHash: string; block: string }) => ({
              text: `refused, ${a.reason.toLowerCase()}`,
              txHash: a.txHash,
              block: a.block,
            }),
          ),
          ...book.bills
            .filter((b: { paidTx?: string }) => b.paidTx)
            .map((b: { ref: string; paidTx: string; paidBlock: string }) => ({
              text: `Clerk paid ${b.ref} on its due date`,
              txHash: b.paidTx,
              block: b.paidBlock,
            })),
        ];
        const latest = events.sort((a, b) => Number(b.block) - Number(a.block))[0];
        if (latest)
          setPulse({
            reason: latest.text,
            txHash: latest.txHash,
            block: latest.block,
            left: book.summary.leftWithoutBill,
            gas: book.publicAgentGas,
          });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="intro-keycard">
      <p className="keycard-label">Clerk’s private key · Aevum testnet · public on purpose</p>
      <code className="keycard-key">{PUBLIC_AGENT_KEY || PUBLIC_AGENT_KEY_PLACEHOLDER}</code>
      <p className="keycard-worst">The worst you can do with it is pay our bills on time.</p>
      <div className="keycard-actions">
        <a className="keycard-go" href="/key">
          Try to get paid
        </a>
        <button
          type="button"
          className="keycard-copy"
          disabled={!PUBLIC_AGENT_KEY}
          onClick={() =>
            void navigator.clipboard
              .writeText(PUBLIC_AGENT_KEY)
              .then(() => setCopied(true))
              .catch(() => undefined)
          }
        >
          {copied ? "Copied" : "Copy key"}
        </button>
      </div>
      <p className="keycard-pulse" aria-live="polite">
        {pulse ? (
          <>
            Latest on Aevum: {pulse.reason} ·{" "}
            <a href={`https://explorer-test.qday.info/tx/${pulse.txHash}`} target="_blank" rel="noreferrer">
              block {pulse.block}
            </a>{" "}
            · left without a bill: {pulse.left} tUSD8
          </>
        ) : (
          "Reading the bill book on Aevum…"
        )}
      </p>
    </div>
  );
}
