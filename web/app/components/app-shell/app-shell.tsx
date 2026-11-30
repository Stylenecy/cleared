"use client";

import Link from "next/link";
import type { Config } from "../../../lib/client";
import { BrandMark } from "../brand";

const navigation = [
  {
    href: "/key",
    label: "Public key",
    path: "M14 10a4 4 0 1 0-3.5 3.97L8 16.5V19h2.5v-2h2v-2l1.03-1.03A4 4 0 0 0 14 10Z M15.5 8.5h.01",
  },
  {
    href: "/close",
    label: "Month-end close",
    short: "Close",
    path: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3Z M9 8h6 M9 12h6",
  },
  // The model test from 27 Nov stays reachable: it is where a poisoned invoice fools the live model.
  // The v1 vault pages (/try, /app, /app/keys) stay live as evidence but are not in the v2 navigation.
  {
    href: "/attack",
    label: "Attack lab",
    path: "M9 3h6 M10 3v7L4 20h16l-6-10V3 M8 14h8",
  },
];

function NetworkStatus({
  config,
  frozen,
}: {
  config?: Config;
  frozen?: boolean;
}) {
  const name = config
    ? config.network === "aevum"
      ? "Aevum testnet"
      : config.network === "local"
        ? "Local Anvil"
        : "Demo mode"
    : "Loading network…";
  const chain =
    config?.network === "aevum"
      ? "44005"
      : config?.network === "local"
        ? "31337"
        : undefined;
  return (
    <div className="app-network" role="status">
      <p className="app-env-row">
        <span className="app-env-name">{name}</span>
        {chain && (
          <span className="app-env-meta" title={`Chain ID ${chain}`}>
            · chain {chain}
          </span>
        )}
      </p>
      {frozen !== undefined && (
        <p
          className="app-env-row"
          aria-label={`Payments: ${frozen ? "Frozen" : "Live"}`}
        >
          <span className="app-env-label">Payments</span>
          <span className={"app-env-state " + (frozen ? "is-frozen" : "is-live")}>
            {frozen ? "Frozen" : "Live"}
          </span>
        </p>
      )}
    </div>
  );
}

export function AppShell({
  children,
  active,
  config,
  frozen,
}: {
  children: React.ReactNode;
  active: string;
  config?: Config;
  frozen?: boolean;
}) {
  return (
    <div className="product-app">
      <aside className="app-sidebar" aria-label="Application sidebar">
        <Link className="app-brand" href="/" aria-label="Cleared home">
          <BrandMark />
          <span>Cleared</span>
        </Link>
        <nav className="app-nav" aria-label="Application navigation">
          {navigation.map((item) => (
            <Link
              key={item.href}
              data-demo={{ "/key": "nav-key", "/close": "nav-close", "/try": "nav-try", "/attack": "nav-attack", "/app": "nav-treasury", "/app/keys": "nav-controls" }[item.href]}
              href={item.href}
              aria-current={active === item.href ? "page" : undefined}
              title={item.label}
              aria-label={item.label}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={item.path} />
              </svg>
              <span className="nav-full">{item.label}</span>
              <span className="nav-short" aria-hidden="true">{"short" in item ? item.short : item.label}</span>
            </Link>
          ))}
        </nav>
        <NetworkStatus config={config} frozen={frozen} />
      </aside>
      <div className="app-workspace">
        <div className="app-compact-status">
          <NetworkStatus config={config} frozen={frozen} />
        </div>
        {children}
        <footer className="app-disclaimer">
          Testnet prototype · Not audited
        </footer>
      </div>
    </div>
  );
}
