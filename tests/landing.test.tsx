import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Home from "../web/app/page";
import { addressDiff } from "../web/app/components/landing/address-diff";
import { SiteFooter } from "../web/app/components/landing/site-footer";
import { Wallpaper } from "../web/app/components/landing/wallpaper";
import { KOPI_PAGI, KOPI_PAGI_LOOKALIKES } from "../web/lib/sample-addresses";

describe("landing address comparison", () => {
  it("marks exactly the differing characters in both complete sample addresses", () => {
    const lookalike = KOPI_PAGI_LOOKALIKES[0];
    for (const [address, against] of [
      [KOPI_PAGI, lookalike],
      [lookalike, KOPI_PAGI],
    ]) {
      const diff = addressDiff(address, against);
      expect(diff.map(({ character }) => character).join("")).toBe(address);
      expect(diff).toHaveLength(42);
      diff.forEach(({ different }, index) => {
        expect(different).toBe(
          address[index].toLowerCase() !== against[index].toLowerCase(),
        );
        if (index < 6 || index >= 38) expect(different).toBe(false);
      });
      expect(diff.some(({ different }) => different)).toBe(true);
    }
  });
  it("leaves an identical address unmarked", () => {
    expect(
      addressDiff(KOPI_PAGI, KOPI_PAGI).every(({ different }) => !different),
    ).toBe(true);
  });
});

describe("landing content", () => {
  it.each(["hero", "desk", "steel", "skyline", "footer", "colonnade"] as const)(
    "serves responsive local %s photography with appropriate loading priority",
    (scene) => {
      const html = renderToStaticMarkup(<Wallpaper scene={scene} />);
      expect(html).toContain(
        `media="(max-width: 767px)" srcSet="/walls/${scene}-sm.webp"`,
      );
      expect(html).toContain(`src="/walls/${scene}.webp"`);
      expect(html).toContain('decoding="async"');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain('alt=""');
      expect(html).toContain(
        `loading="${scene === "hero" ? "eager" : "lazy"}"`,
      );
      if (scene === "hero") expect(html).toContain('fetchPriority="high"');
      else expect(html).not.toContain('fetchPriority="high"');
    },
  );

  it("renders the clearing desk and every story in a readable static version", () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Approve the bills. Clerk pays on time."');
    expect(html).toContain("Hi, I&#x27;m Clerk. I pay this DAO’s contractors.");
    expect(html).toContain("Here’s my private key.");
    // The published key is on the first screen, with the worst case under it.
    // Without CLEARED_PUBLIC_AGENT_KEY the card says so instead of showing a key.
    expect(html).toContain('class="keycard-key">Key not configured on this deployment');
    expect(html).toContain("The worst you can do with it is pay our bills on time.");
    expect(html).toContain('href="/key"');
    expect(html).toContain("/clerk-hd/hi.webp");
    expect(html).toContain("/clerk-hd/present.webp");
    expect(html).not.toContain('class="eyebrow');
    expect(html).not.toContain('class="preview-strip"');
    for (const title of ["Read.", "Match.", "Pay."])
      expect(html).toContain(`<h3>${title}</h3>`);
    expect(html).not.toContain('data-animated="true"');
    expect(html).toContain("Illustrated sample");
    for (const title of [
      "What lands in the inbox on a due date",
      "What a key holder cannot do",
      "Try it, then read the books",
      "The model can be fooled. The book decides.",
    ])
      expect(html).toContain(title);
    expect(html).toContain("2 of 55 runs");
    expect(html).toContain("Address differs from the approved bill");
    expect(html).toContain('href="/close"');
    expect(html).not.toMatch(/name mismatch|verified vendor|vault|Let your agent pay|AI CAN|✦|[—–]/i);
    for (const object of ["terminal", "printer", "clerk-sticker"])
      expect(html).toContain(`src="/objects/${object}.webp"`);
    expect(html).not.toContain('src="/plates/');
    expect(html).toContain('src="/clerk-hd/hi.webp" width="805" height="1100"');
    expect(html).not.toContain('src="/clerk/');
    expect(html).not.toContain('class="story-clerk"');
    for (const field of ["NDS-0142", "BOOK ANSWER"]) expect(html).toContain(field);
    expect(html).toContain('role="switch" aria-checked="false"');
    expect(html).toContain("Interactive preview · no transaction");
    expect(html).not.toContain("7 on-chain scenarios");
  });
});

describe("shared footer", () => {
  it("provides all product and evidence links, with safe external-link attributes", () => {
    const html = renderToStaticMarkup(<SiteFooter />);
    for (const route of ["/key", "/close"]) expect(html).toContain(`href="${route}"`);
    for (const url of [
      "https://github.com/Stylenexy/cleared",
      "https://github.com/Stylenexy/cleared/blob/main/docs/BOOK-PROOF.md",
      "https://explorer-test.qday.info/address/0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74",
      "https://github.com/qday-io/aevum-starter-kit",
    ])
      expect(html).toContain(`href="${url}" target="_blank" rel="noreferrer"`);
    expect(html).toContain("Testnet prototype. Not audited. Test tokens only.");
    expect(html).toContain("Aevum Builder Challenge #1");
    expect(html).toContain('src="/mark-3d.webp"');
    expect(html).toContain('src="/clerk-hd/peek.webp"');
    expect(html).not.toContain("live-dot");
    expect(html).toContain("pay our bills on time");
    expect(html).toContain('class="footer-wordmark" aria-hidden="true"');
  });
});

describe("the published agent key on the first screen", () => {
  it("comes from the deployment environment and can be copied", () => {
    const before = process.env.CLEARED_PUBLIC_AGENT_KEY;
    const sample = `0x${"cd".repeat(32)}`;
    try {
      process.env.CLEARED_PUBLIC_AGENT_KEY = sample;
      const html = renderToStaticMarkup(<Home />);
      expect(html).toContain(`class="keycard-key">${sample}`);
      expect(html).not.toMatch(/class="keycard-copy"[^>]*disabled/);
    } finally {
      if (before === undefined) delete process.env.CLEARED_PUBLIC_AGENT_KEY;
      else process.env.CLEARED_PUBLIC_AGENT_KEY = before;
    }
  });
});
