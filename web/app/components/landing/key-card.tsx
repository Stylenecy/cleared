"use client";

import { useEffect, useState } from "react";
import { PUBLIC_AGENT_KEY_MISSING } from "../../../lib/public-agent";

interface Pulse {
  reason: string;
  txHash: string;
  block: string;
  left: string;
  gas?: string;
}

// The first screen's promise, with the proof under it: the key itself, the
// worst case in one line, and the newest refusal read from Aevum.
export function KeyCard({ agentKey }: { agentKey?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const [pulse, setPulse] = useState<Pulse>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch("/api/book")
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((book) => {
        if (!alive || !book) return;
        setFailed(false);
        type Ev = { text: string; txHash: string; block: string };
        const who: Record<string, string> = {
          clerk: "Clerk",
          ops: "our test run",
          web: "someone on /key",
          direct: "someone with their own tools",
        };
        const events: Ev[] = [
          ...[...book.publicAttempts, ...book.exceptions, ...book.testAttempts].map(
            (a: { reason: string; txHash: string; block: string; origin: string }) => ({
              text: `${who[a.origin] ?? "someone"}, refused, ${a.reason.toLowerCase()}`,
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
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);
  return (
    <div className="intro-keycard">
      <p className="keycard-label">Clerk’s private key · Aevum testnet · public on purpose</p>
      <code className="keycard-key">{agentKey ?? PUBLIC_AGENT_KEY_MISSING}</code>
      <p className="keycard-worst">The worst you can do with it is pay our bills on time.</p>
      <div className="keycard-actions">
        <a className="keycard-go" href="/key">
          Try to get paid
        </a>
        <button
          type="button"
          className="keycard-copy"
          disabled={!agentKey}
          onClick={() =>
            void navigator.clipboard
              .writeText(agentKey ?? "")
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
        ) : failed ? (
          <>
            The bill book on Aevum did not answer.{" "}
            <button
              type="button"
              className="keycard-copy"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              Retry
            </button>
          </>
        ) : (
          "Reading the bill book on Aevum…"
        )}
      </p>
    </div>
  );
}
