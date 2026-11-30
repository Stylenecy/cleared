"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { BookResponse } from "../../lib/book-chain";
import { ORIGIN_LABEL, type Attempt } from "../../lib/book";
import type { Config } from "../../lib/client";
import { AppShell } from "../components/app-shell/app-shell";
import { Address, Card, PageHeader, SectionHeader, StatusChip } from "../components/app-shell/ui";

const EXPLORER = "https://explorer-test.qday.info";
const tx = (hash: string) => `${EXPLORER}/tx/${hash}`;
const due = (unix: string) =>
  new Date(Number(unix) * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function Attempts({ list, empty }: { list: Attempt[]; empty: React.ReactNode }) {
  if (!list.length) return <p className="close-empty">{empty}</p>;
  return (
    <ul className="close-attempts">
      {list.slice(0, 40).map((a) => (
        <li key={`${a.txHash}:${a.ref}:${a.reasonCode}`}>
          <StatusChip label="Refused" />
          <span className="close-attempt-ref">{a.ref}</span>
          <span>{a.reason}</span>
          <span className="close-attempt-try">
            tried {a.amount} tUSD8 to <Address value={a.payee} copy={false} />
          </span>
          <span className="close-meta close-attempt-origin">{ORIGIN_LABEL[a.origin]}</span>
          <a href={tx(a.txHash)} target="_blank" rel="noreferrer">
            tx (explorer)
          </a>
        </li>
      ))}
    </ul>
  );
}

export default function Close() {
  const [book, setBook] = useState<BookResponse>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<Config>();
  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/book");
      if (!response.ok) throw new Error();
      setBook(await response.json());
    } catch {
      setError("Aevum RPC did not answer. Try again in a minute.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : undefined))
      .then((c) => c && setConfig(c))
      .catch(() => undefined);
  }, []);
  const s = book?.summary;
  return (
    <AppShell active="/close" config={config}>
      <main className="desk">
      <PageHeader
        title="Month-end close"
        description="Every approved bill, the payment that settled it, what is still owed, and every claim the book refused. Read from Aevum contract state."
        action={
          <a className="button primary" href="/api/book/csv" download>
            Export CSV
          </a>
        }
      />
      {error && (
        <div className="notice danger" role="alert">
          {error}{" "}
          <button type="button" className="button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
      {loading && !book && <p className="close-loading">Reading the bill book from Aevum…</p>}
      {s && book && (
        <>
          <section aria-label="Book totals">
            <p className="close-summary">
              {s.approved} bills are approved. {s.paid} {s.paid === 1 ? "is" : "are"} paid exactly as approved and {s.owed}{" "}
              {s.owed === 1 ? "is" : "are"} still owed
              {s.cancelled > 0 ? `, ${s.cancelled} cancelled` : ""}.
            </p>
            <p className={"close-summary " + (s.leftWithoutBill === "0.00" ? "close-balanced" : "close-unbalanced")}>
              tUSD8 that left without a bill: {s.leftWithoutBill}.
            </p>
          </section>
          <p className="close-meta close-equation">
            Book equation, from contract state: deposited {s.deposited} − withdrawn {s.withdrawn} − paid {s.paidOut} ={" "}
            {s.balance} tUSD8 held by <Address value={book.book} /> at block {book.latestBlock}.
          </p>

          <SectionHeader title="Bills" />
          <div
            className="close-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Approved bills, scrollable table"
          >
            <table className="close-table">
              <thead>
                <tr>
                  <th scope="col">Bill</th>
                  <th scope="col">Vendor</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Due</th>
                  <th scope="col">Status</th>
                  <th scope="col">Receipt</th>
                </tr>
              </thead>
              <tbody>
                {book.bills.map((b) => (
                  <tr key={b.refHex}>
                    <td data-label="Bill">{b.ref}</td>
                    <td data-label="Vendor">
                      {b.name}
                      <br />
                      <Address value={b.payee} />
                    </td>
                    <td data-label="Amount">{b.amount} tUSD8</td>
                    <td data-label="Due">{due(b.payAfter)}</td>
                    <td data-label="Status">
                      <StatusChip label={b.status} />
                      {b.refused > 0 && <span className="close-refused"> · {b.refused} refused</span>}
                    </td>
                    <td data-label="Receipt">
                      {b.paidTx ? (
                        <a href={tx(b.paidTx)} target="_blank" rel="noreferrer">
                          Payment
                        </a>
                      ) : b.paidBlock ? (
                        <a href={`${EXPLORER}/block/${b.paidBlock}`} target="_blank" rel="noreferrer">
                          Block {b.paidBlock}
                        </a>
                      ) : (
                        <span className="close-meta">None yet</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <SectionHeader title="Exceptions from Clerk">
            <span className="close-meta">What our agent read on a due date did not match the approved bill.</span>
          </SectionHeader>
          <Attempts list={book.exceptions} empty="No exceptions yet." />

          <SectionHeader title="Public attempts with the agent key">
            <span className="close-meta">
              Strangers signing with the public key. <Link href="/key">Add yours.</Link>
            </span>
          </SectionHeader>
          <Attempts list={book.publicAttempts} empty={<>None yet. <Link href="/key">Be the first.</Link></>} />

          <SectionHeader title="Our own test runs">
            <span className="close-meta">Scripted attacks we ran ourselves, kept apart so they do not inflate the public count.</span>
          </SectionHeader>
          <Attempts list={book.testAttempts} empty="None." />
          <p className="close-note">
            Origin labels come from a tag each sender adds to its own transaction. The tag is self-declared: anyone can copy
            it, so read it as a label, not as proof of who sent the claim. History covers block {book.historyFromBlock} onward.
          </p>
        </>
      )}
      </main>
    </AppShell>
  );
}
