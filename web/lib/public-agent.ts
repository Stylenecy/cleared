// The demo agent's signing key is public on the live site (first screen and /key)
// but is not committed to this repository: the deployment serves it from
// CLEARED_PUBLIC_AGENT_KEY. Keeping it out of git keeps key-sweeping bots that
// watch public commits away from its gas, and lets the owner replace it
// (revokeAgent + configureAgent + new env value) without a commit.
//
// The first agent key (0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E, in earlier
// commits) was revoked on-chain on 30 Nov 2026
// (tx 0xca61c67ee00a7c9839af4e9b6842f53111419400545a2fdfd54f77ab7e71b505)
// and can no longer settle anything in the book.
export const PUBLIC_AGENT_KEY_MISSING = "Key not configured on this deployment";
export const PUBLIC_AGENT_ADDRESS = "0x085195e5f902a4B5B8AE8628fC6b8C45eab0E011" as const;
export const REVOKED_AGENT_ADDRESS = "0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E" as const;
export const PUBLIC_BOOK = "0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74" as const;
export const BOOK_DEPLOY_BLOCK = 4462383n;

/** Server only: the published agent key, or undefined when this deployment has none. */
export function publicAgentKey(): string | undefined {
  const key = process.env.CLEARED_PUBLIC_AGENT_KEY ?? "";
  return /^0x[\da-fA-F]{64}$/.test(key) ? key : undefined;
}
