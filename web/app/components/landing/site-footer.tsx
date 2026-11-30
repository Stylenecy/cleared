import { DotWordmark } from "./dot-wordmark";
import { Wallpaper } from "./wallpaper";
import { BrandImage } from "../brand";

import { Clerk } from "./clerk";
import { PUBLIC_BOOK } from "../../../lib/public-agent";

const REPOSITORY_URL = "https://github.com/Stylenexy/cleared";
const columns = [
  {
    title: "Product",
    links: [
      ["Public key", "/key"],
      ["Month-end close", "/close"],
    ],
  },
  {
    title: "Developers",
    links: [
      ["Source code", REPOSITORY_URL],
      ["SDK", REPOSITORY_URL],
      ["Testnet proof", `${REPOSITORY_URL}/blob/main/docs/BOOK-PROOF.md`],
    ],
  },
  {
    title: "Aevum",
    links: [
      [
        "Bill book on explorer",
        `https://explorer-test.qday.info/address/${PUBLIC_BOOK}`,
      ],
      ["Starter kit", "https://github.com/qday-io/aevum-starter-kit"],
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer photo-section">
      <Wallpaper scene="footer" />
      <div className="footer-pill-links" aria-label="Continue exploring">
        {[
          ["GitHub", REPOSITORY_URL],
          ["Aevum explorer", `https://explorer-test.qday.info/address/${PUBLIC_BOOK}`],
          ["Public key", "/key"],
          ["Month-end close", "/close"],
        ].map(([label, href]) => (
          <a
            href={href}
            data-cursor="Open"
            key={label}
            {...(href.startsWith("https:")
              ? { target: "_blank", rel: "noreferrer" }
              : {})}
          >
            {label}
            
          </a>
        ))}
      </div>
      <div className="footer-peek" aria-hidden="true">
        <Clerk pose="peek" />
      </div>
      <div className="site-footer-grid">
        <div className="footer-brand">
          <a className="wordmark" href="/" aria-label="Cleared home">
            <BrandImage footer />
            Cleared
          </a>
          <p>The worst you can do with our agent’s key is pay our bills on time.</p>
        </div>
        {columns.map(({ title, links }) => (
          <div className="footer-column" key={title}>
            <h2>{title}</h2>
            <ul>
              {links.map(([label, href]) => (
                <li key={label}>
                  <a
                    href={href}
                    {...(href.startsWith("https:")
                      ? { target: "_blank", rel: "noreferrer" }
                      : {})}
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="footer-bottom">
        <span>Testnet prototype. Not audited. Test tokens only.</span>
        <span>Aevum Builder Challenge #1</span>
      </div>
      <DotWordmark />
    </footer>
  );
}
