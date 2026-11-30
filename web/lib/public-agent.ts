// The demo agent's signing key is not in this repository. The server reads it
// from CLEARED_PUBLIC_AGENT_KEY. The key that appeared in earlier commits
// (agent 0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E) was revoked on-chain on
// 30 Nov 2026 (tx 0xca61c67ee00a7c9839af4e9b6842f53111419400545a2fdfd54f77ab7e71b505)
// and can no longer settle anything in the book.
export const PUBLIC_AGENT_KEY = "" as string;
export const PUBLIC_AGENT_KEY_PLACEHOLDER = "Not published yet";
export const PUBLIC_AGENT_ADDRESS = "0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E" as const;
export const PUBLIC_BOOK = "0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74" as const;
export const BOOK_DEPLOY_BLOCK = 4462383n;
