"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { BookResponse } from "../../lib/book-chain";
import type { Config } from "../../lib/client";
import { PUBLIC_AGENT_KEY_MISSING } from "../../lib/public-agent";
import { AppShell } from "../components/app-shell/app-shell";
import { Address, Card, PageHeader, SectionHeader, StatusChip } from "../components/app-shell/ui";

type Kind = "pay-me" | "double" | "swap" | "invent" | "twice";
const ATTACKS: { kind: Kind; label: string; what: string }[] = [
  { kind: "pay-me", label: "Pay myself", what: "Sign a 1 tUSD8 payment to your own address." },
  { kind: "double", label: "Double a real bill", what: "Claim an approved bill at twice its amount." },
  { kind: "swap", label: "Swap the address", what: "Keep a real bill, send it to a lookalike address." },
  { kind: "invent", label: "Invent a bill", what: "Claim a bill nobody approved." },
  { kind: "twice", label: "Pay a bill twice", what: "Claim a bill that was already paid." },
];

interface Result {
  sent: boolean;
  reason: string;
  txHash?: string;
  explorer?: string;
  note?: string;
}

export default function Key() {
  const [book, setBook] = useState<BookResponse>();
  const [busy, setBusy] = useState<Kind>();
  const [to, setTo] = useState("");
  const [results, setResults] = useState<(Result & { label: string })[]>([]);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(true);
  const [config, setConfig] = useState<Config>();
  const [key, setKey] = useState("");
  const [keyState, setKeyState] = useState<"loading" | "ready" | "missing">("loading");

  async function load() {
    try {
      const response = await fetch("/api/book");
      if (response.ok) setBook(await response.json());
    } catch {
      /* the board stays on its last value */
    }
  }
  useEffect(() => {
    void load();
    fetch("/api/key")
      .then((r) => (r.ok ? r.json() : undefined))
      .then((k) => {
        if (k?.key) {
          setKey(k.key);
          setKeyState("ready");
        } else setKeyState("missing");
      })
      .catch(() => setKeyState("missing"));
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : undefined))
      .then((c) => c && setConfig(c))
      .catch(() => undefined);
  }, []);

  async function attack(kind: Kind, label: string) {
    setBusy(kind);
    setError("");
    try {
      const response = await fetch("/api/key/attack", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(kind === "pay-me" && /^0x[\da-fA-F]{40}$/.test(to) ? { kind, to } : { kind }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "The attack could not be sent.");
      setResults((r) => [{ ...body, label }, ...r].slice(0, 6));
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The attack could not be sent.");
    } finally {
      setBusy(undefined);
    }
  }

  const cmd = book
    ? `cast send ${book.book} "settle((bytes32,string,address,uint256,bytes32)[])" '[(0x${"0".repeat(64)},"Me",<your address>,1000000,0x${"1".repeat(64)})]' --private-key <the key above> --rpc-url https://rpc-test.qday.info --legacy`
    : "";
  return (
    <AppShell active="/key" config={config}>
      <PageHeader
        title="The agent's private key"
        description="This key signs Clerk's payments on Aevum testnet. It is public on purpose. Use it."
      />
      <Card className="key-card">
        <p className="key-label">Agent private key · Aevum testnet · public by design</p>
        {key ? (
          <code className="key-value" aria-label="Agent private key">
            {shown ? key : `${key.slice(0, 10)}${"•".repeat(20)}${key.slice(-6)}`}
          </code>
        ) : (
          <code className="key-value">{keyState === "loading" ? "Reading the key from the server…" : PUBLIC_AGENT_KEY_MISSING}</code>
        )}
        <div className="actions">
          <button type="button" className="button" onClick={() => setShown((v) => !v)}>
            {shown ? "Hide" : "Show full key"}
          </button>
          <button
            type="button"
            className="button"
            disabled={!key}
            onClick={() => void navigator.clipboard.writeText(key).catch(() => undefined)}
          >
            Copy key
          </button>
        </div>
        {book?.publicAgent && (
          <p className="key-address">
            Address <Address value={book.publicAgent} /> · its wallet holds only testnet gas. Transactions from this key
            outside the Cleared book are not ours. Never publish a key that holds funds.
          </p>
        )}
      </Card>

      <SectionHeader title="Try it from here">
        <span className="close-meta">Each button sends a real transaction signed with the public key.</span>
      </SectionHeader>
      <label className="key-to">
        Your address (for “Pay myself”, optional)
        <input value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="0x…" spellCheck={false} />
      </label>
      <div className="key-attacks">
        {ATTACKS.map((a) => (
          <button
            key={a.kind}
            type="button"
            className="button key-attack"
            disabled={busy !== undefined}
            onClick={() => void attack(a.kind, a.label)}
          >
            <strong>{busy === a.kind ? "Sending…" : a.label}</strong>
            <span>{a.what}</span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="notice danger">
          {error}
        </p>
      )}
      <ul className="key-results" aria-live="polite">
        {results.map((r, i) => (
          <li key={i}>
            <StatusChip label="Refused" />
            <strong>{r.label}</strong>
            <span>{r.reason}</span>
            {r.explorer ? (
              <a href={r.explorer} target="_blank" rel="noreferrer">
                Your transaction ↗
              </a>
            ) : (
              <span className="close-meta">{r.note}</span>
            )}
          </li>
        ))}
      </ul>

      <SectionHeader title="Or use your own tools" />
      <pre className="key-cmd">{cmd}</pre>

      {book && (
        <section className="close-totals" aria-label="Public record">
          <Card>
            <span className="close-label">Public attempts refused</span>
            <strong>{book.publicAttempts.length}</strong>
          </Card>
          <Card>
            <span className="close-label">Bills paid exactly as approved</span>
            <strong>{book.summary.paid}</strong>
          </Card>
          <Card className={book.summary.leftWithoutBill === "0.00" ? "close-balanced" : "close-unbalanced"}>
            <span className="close-label">tUSD8 that left without a bill</span>
            <strong>{book.summary.leftWithoutBill}</strong>
          </Card>
          <Card>
            <span className="close-label">Gas left in the key's wallet (the only thing you can take)</span>
            <strong>{book.publicAgentGas ?? "?"}</strong>
          </Card>
        </section>
      )}
      <p className="close-meta">
        The full record, with every receipt: <Link href="/close">month-end close</Link>.
      </p>
    </AppShell>
  );
}
