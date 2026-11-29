"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { BookResponse } from "../../lib/book-chain";
import { AppShell } from "../components/app-shell/app-shell";
import { Address, Card, PageHeader, SectionHeader, StatusChip } from "../components/app-shell/ui";

const EXPLORER = "https://explorer-test.qday.info";
const tx = (hash: string) => `${EXPLORER}/tx/${hash}`;

export default function Close() {
  const [book, setBook] = useState<BookResponse>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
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
  }, []);
  const s = book?.summary;
  return (
    <AppShell active="/close">
      <PageHeader
        title="Month-end close"
        description="Every approved bill, what it paid, and what is still owed. Read from Aevum, not from our database."
        action={
          <a className="button primary" href="/api/book/csv" download>
            Export CSV
          </a>
        }
      />
      {error && (
        <Card className="notice danger">
          <p role="alert">{error}</p>
          <button type="button" className="button" onClick={() => void load()}>
            Retry
          </button>
        </Card>
      )}
      {loading && !book && <p className="close-loading">Reading the bill book from Aevum…</p>}
      {s && book && (
        <>
          <section className="close-totals" aria-label="Book totals">
            <Card>
              <span className="close-label">Approved bills</span>
              <strong>{s.approved}</strong>
            </Card>
            <Card>
              <span className="close-label">Paid exactly as approved</span>
              <strong>{s.paid}</strong>
            </Card>
            <Card>
              <span className="close-label">Still owed</span>
              <strong>{s.open}</strong>
            </Card>
            <Card>
              <span className="close-label">Refused claims</span>
              <strong>{s.refused}</strong>
            </Card>
            <Card className={s.unexplainedOut === "0.00" ? "close-balanced" : "close-unbalanced"}>
              <span className="close-label">tUSD8 that left the book without a bill</span>
              <strong>{s.unexplainedOut}</strong>
            </Card>
          </section>

          <SectionHeader title="Bills">
            <span className="close-meta">
              Book <Address value={book.book} /> · block {book.latestBlock}
            </span>
          </SectionHeader>
          <div className="close-table-wrap">
            <table className="close-table">
              <thead>
                <tr>
                  <th scope="col">Bill</th>
                  <th scope="col">Vendor</th>
                  <th scope="col">Amount</th>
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
                    <td data-label="Status">
                      <StatusChip label={b.status === "Approved" ? "Owed" : b.status} />
                      {b.refused > 0 && <span className="close-refused"> {b.refused} refused</span>}
                    </td>
                    <td data-label="Receipt">
                      <a href={tx(b.paidTx ?? b.approvedTx)} target="_blank" rel="noreferrer">
                        {b.paidTx ? "Payment" : "Approval"} ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <SectionHeader title="Refused claims">
            <span className="close-meta">Attempt history. Nothing in this list moved money.</span>
          </SectionHeader>
          {book.attempts.length === 0 ? (
            <p className="close-empty">
              No refused claims yet. <Link href="/key">Try to make one.</Link>
            </p>
          ) : (
            <ul className="close-attempts">
              {book.attempts.slice(0, 50).map((a) => (
                <li key={`${a.txHash}:${a.ref}:${a.reasonCode}`}>
                  <StatusChip label="Refused" />
                  <span className="close-attempt-ref">{a.ref}</span>
                  <span>{a.reason}</span>
                  <span className="close-attempt-try">
                    tried {a.amount} tUSD8 to <Address value={a.payee} copy={false} />
                  </span>
                  <a href={tx(a.txHash)} target="_blank" rel="noreferrer">
                    tx ↗
                  </a>
                </li>
              ))}
            </ul>
          )}
          {book.truncated && (
            <p className="close-note">Only the newest blocks were scanned. Older events are on the explorer.</p>
          )}
        </>
      )}
    </AppShell>
  );
}
