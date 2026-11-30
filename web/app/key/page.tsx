"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { BookResponse } from "../../lib/book-chain";
import type { Config } from "../../lib/client";
import { PUBLIC_AGENT_KEY_MISSING } from "../../lib/public-agent";
import { checkAddressInput } from "../../lib/address-input";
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
  const [keyState, setKeyState] = useState<"loading" | "ready" | "missing" | "failed">("loading");
  const [bookFailed, setBookFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  async function load() {
    try {
      const response = await fetch("/api/book");
      if (!response.ok) throw new Error();
      setBook(await response.json());
      setBookFailed(false);
    } catch {
      setBookFailed(true);
    }
  }
  function loadKey() {
    setKeyState("loading");
    fetch("/api/key")
      .then(async (r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((k) => {
        if (k?.key) {
          setKey(k.key);
          setKeyState("ready");
        } else setKeyState("missing");
      })
      .catch(() => setKeyState("failed"));
  }
  useEffect(() => {
    void load();
    loadKey();
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : undefined))
      .then((c) => c && setConfig(c))
      .catch(() => undefined);
  }, []);
  const toState = checkAddressInput(to);

  async function attack(kind: Kind, label: string) {
    if (kind === "pay-me" && toState === "invalid") {
      setError("");
      return;
    }
    setBusy(kind);
    setError("");
    try {
      const response = await fetch("/api/key/attack", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(kind === "pay-me" && toState === "valid" ? { kind, to } : { kind }),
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
      <main className="desk">
      <PageHeader
        title="The agent's private key"
        description="This key signs Clerk's payments on Aevum testnet. It is public on purpose. Use it."
      />
      <Card className="key-card">
        <p className="key-label">Agent private key · Aevum testnet · public on purpose</p>
        {key ? (
          <code className="key-value" aria-label="Agent private key">
            {shown ? key : `${key.slice(0, 10)}${"•".repeat(20)}${key.slice(-6)}`}
          </code>
        ) : (
          <code className="key-value">
            {keyState === "loading"
              ? "Reading the key from the server…"
              : keyState === "failed"
                ? "The key could not be read from the server."
                : PUBLIC_AGENT_KEY_MISSING}
          </code>
        )}
        {keyState === "failed" && (
          <div className="notice danger" role="alert">
            The server did not answer. <button type="button" className="button" onClick={loadKey}>Retry</button>
          </div>
        )}
        <div className="actions">
          <button type="button" className="button" onClick={() => setShown((v) => !v)}>
            {shown ? "Hide" : "Show full key"}
          </button>
          <button
            type="button"
            className="button"
            disabled={!key}
            onClick={() =>
              void navigator.clipboard
                .writeText(key)
                .then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                })
                .catch(() => undefined)
            }
          >
            {copied ? "Copied" : "Copy key"}
          </button>
        </div>
        {book?.publicAgent && (
          <>
            <p className="key-address">
              Address <Address value={book.publicAgent} />
            </p>
            <p className="key-address">
              Its wallet holds only testnet gas. Transactions from this key outside the Cleared book are not ours. Never
              publish a key that holds funds.
            </p>
          </>
        )}
      </Card>

      <SectionHeader title="Try it from here">
        <span className="close-meta">
          Each button sends a real transaction signed with the public key. The buttons never send a claim that would pay:
          they only send claims the book will refuse.
        </span>
      </SectionHeader>
      <label className="key-to">
        Your address (for “Pay myself”, optional)
        <input
          value={to}
          onChange={(e) => setTo(e.target.value.trim())}
          placeholder="0x…"
          spellCheck={false}
          aria-invalid={toState === "invalid"}
          aria-describedby="key-to-note"
        />
      </label>
      <p
        id="key-to-note"
        className={toState === "invalid" ? "notice danger" : "close-meta"}
        role={toState === "invalid" ? "alert" : undefined}
      >
        {toState === "invalid"
          ? "That is not an address. Use 0x followed by 40 hex characters, or clear the field. Pay myself is not sent until it is fixed."
          : "Leave it empty and Pay myself sends the 1 tUSD8 to our lookalike address instead of yours."}
      </p>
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
                Your transaction (explorer)
              </a>
            ) : (
              <span className="close-meta">{r.note}</span>
            )}
          </li>
        ))}
      </ul>

      <SectionHeader title="Or use your own tools" />
      {cmd ? (
        <pre className="key-cmd">{cmd}</pre>
      ) : (
        <p className="close-loading">{bookFailed ? "The command needs the record, which could not be read." : "Reading the record from Aevum…"}</p>
      )}

      {bookFailed && (
        <div className="notice danger" role="alert">
          The record could not be read from Aevum. <button type="button" className="button" onClick={() => void load()}>Retry</button>
        </div>
      )}
      {book && (
        <section aria-label="Public record">
          <p className="close-summary">
            {book.publicAttempts.length === 0
              ? "No stranger has tried yet. Our own test runs are listed on the month-end close."
              : `${book.publicAttempts.length} public ${book.publicAttempts.length === 1 ? "attempt" : "attempts"} with this key ${book.publicAttempts.length === 1 ? "has" : "have"} been refused.`}{" "}
            {book.summary.paid} of {book.summary.approved} approved bills{" "}
            {book.summary.paid === 1 ? "has" : "have"} been paid exactly as approved.
          </p>
          <p className={"close-summary " + (book.summary.leftWithoutBill === "0.00" ? "close-balanced" : "close-unbalanced")}>
            tUSD8 that left without a bill: {book.summary.leftWithoutBill}. Gas left in the key’s wallet (the only thing you can take):{" "}
            {book.publicAgentGas ?? "unknown"}.
          </p>
        </section>
      )}
      <p className="close-meta">
        The full record, with every receipt: <Link href="/close">month-end close</Link>.
      </p>
      </main>
    </AppShell>
  );
}
