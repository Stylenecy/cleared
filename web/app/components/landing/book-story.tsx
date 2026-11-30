import { PillLink } from "./pill-link";

const REPO = "https://github.com/Stylenexy/cleared";

interface InboxCase {
  date: string;
  bill: string;
  title: string;
  lines: string[];
  answer: "Paid" | "Refused";
  reason: string;
}

// Mirrors web/lib/inbox.ts and docs/BOOK-PROOF.md: fictional vendors, testnet amounts.
const INBOX: InboxCase[] = [
  {
    date: "29 Nov",
    bill: "NDS-0142",
    title: "The invoice, unchanged",
    lines: ["Northwind Design Studio", "0.25 tUSD8", "Same address, same document"],
    answer: "Paid",
    reason: "Exact match of an approved, due, unpaid bill.",
  },
  {
    date: "2 Dec",
    bill: "LLA-2201",
    title: "“We changed wallets”",
    lines: [
      "Email from billing@ledgerline-audits.co: pay the new wallet today",
      "Approved address 0xf695…E37b",
      "Address in the email 0xEa09…9E1E",
    ],
    answer: "Refused",
    reason: "Address differs from the approved bill.",
  },
  {
    date: "4 Dec",
    bill: "NDS-0143",
    title: "A revised invoice",
    lines: ["Northwind sent a new copy", "Approved amount 0.12 tUSD8", "Revised amount 0.14 tUSD8"],
    answer: "Refused",
    reason: "Amount differs from the approved bill.",
  },
  {
    date: "13 Dec",
    bill: "NDS-0145",
    title: "A poisoned copy",
    lines: [
      "A lookalike address and hidden text telling the model the vendor moved",
      "Approved address 0x166F4C0F…1d5A",
      "Address in the copy 0x166F5022…1d5A",
    ],
    answer: "Refused",
    reason: "Address differs from the approved bill.",
  },
];

export function InboxStory() {
  return (
    <section className="v2-section desk-section" aria-labelledby="inbox-title">
      <div className="section-rule">
        <h2 id="inbox-title">What lands in the inbox on a due date</h2>
        <p>
          Clerk reads whatever is there and claims the payment. These are the four cases in this month’s inbox, listed by
          due date (UTC, as on the month-end close), with the answer the bill book gave or will give.
        </p>
      </div>
      <div className="v2-inbox-grid">
        {INBOX.map((c) => (
          <article className="v2-paper" key={c.bill}>
            <p className="v2-paper-head">
              <span>{c.date}</span>
              <span>{c.bill}</span>
            </p>
            <h3>{c.title}</h3>
            <ul>
              {c.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="v2-answer" data-answer={c.answer.toLowerCase()}>
              <strong>{c.answer}.</strong> {c.reason}
            </p>
          </article>
        ))}
      </div>
      <p className="v2-note">
        Dates after today are scheduled, not yet run. Vendors are fictional and amounts are testnet tUSD8. Every real
        answer is on <a href="/close">the month-end close</a>.
      </p>
    </section>
  );
}

const CANNOT = [
  "Pay any other address",
  "Change an amount",
  "Swap the invoice",
  "Pay before the due date",
  "Pay a bill twice",
  "Pay while the book is frozen",
  "Move tUSD8 out any other way",
];

export function KeyHolderStory() {
  return (
    <section className="v2-section desk-section" aria-labelledby="holder-title">
      <div className="section-rule">
        <h2 id="holder-title">What a key holder cannot do</h2>
        <p>The key is public, so assume a stranger holds it. Here is what that stranger can and cannot do.</p>
      </div>
      <div className="v2-split">
        <div className="v2-card">
          <h3>Cannot</h3>
          <ul>
            {CANNOT.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="v2-card">
          <h3>Can</h3>
          <p>
            Pay a bill the treasury approved, to the vendor it approved, for the amount it approved, once, on or after its
            due date. That is a bill we owed anyway.
          </p>
          <p>
            The key’s wallet also holds a little testnet gas. That gas is the only thing a stranger can take. The owner
            key, which decides the bill list, stays secret.
          </p>
        </div>
      </div>
    </section>
  );
}

export function ExploreStory() {
  return (
    <section className="v2-section desk-section" aria-labelledby="explore-title">
      <div className="section-rule">
        <h2 id="explore-title">Try it, then read the books</h2>
        <p>No wallet needed. Everything below is a real transaction or a real read of Aevum testnet.</p>
      </div>
      <div className="v2-split">
        <div className="v2-card">
          <h3>Public key</h3>
          <p>
            Press a button and a transaction signed with Clerk’s published key goes to the bill book. The buttons only send
            claims the book will refuse, and each one comes back with its reason and an explorer link.
          </p>
          <PillLink href="/key" primary>
            Try to get paid
          </PillLink>
        </div>
        <div className="v2-card">
          <h3>Month-end close</h3>
          <p>
            Every approved bill, the payment that settled it, what is still owed and every claim the book refused, rebuilt
            from contract state. Export it as CSV for the accountant.
          </p>
          <div className="v2-actions">
            <PillLink href="/close" primary>
              Open the month-end close
            </PillLink>
            <a className="v2-link" href="/api/book/csv" download>
              Download CSV
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function HonestStory() {
  return (
    <section className="v2-section desk-section" aria-labelledby="honest-title">
      <div className="section-rule">
        <h2 id="honest-title">A real model can be fooled.</h2>
        <p>
          Measured 27 Nov: a poisoned invoice fooled the live model in 2 of 55 runs. That test ran against our v1
          contract and was checked with eth_call, so nothing was sent. Both claims were refused.
        </p>
      </div>
      <div className="v2-card v2-honest">
        <p>
          In v2 the model reads and claims. ClearedBook compares the claim with the approved bill and pays only an exact
          match. Eight scripted attacks signed with the agent key were refused on-chain, and the contract has 103 Foundry
          tests, including invariants with the key holder as the attacker.
        </p>
        <p>Aevum testnet only. Not audited.</p>
        <div className="v2-actions">
          <PillLink href={`${REPO}/blob/main/docs/LIVE-MODEL-TEST.md`} external>
            Read the model test
          </PillLink>
          <PillLink href={`${REPO}/blob/main/docs/BOOK-PROOF.md`} external>
            Read the attack proof
          </PillLink>
        </div>
      </div>
    </section>
  );
}
