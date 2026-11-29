// PUBLIC BY DESIGN. This is the signing key of Clerk, the agent that settles
// bills in the public ClearedBook on Aevum testnet. Its wallet holds only
// testnet gas. The book only pays a claim that matches an approved bill, field
// for field, on or after its due date, so the key does not decide where money
// goes. Never publish a key that holds funds.
export const PUBLIC_AGENT_KEY = "0xca164481a982d36ef407dc90252ddb6b9618b900c5bc87cf5db143b4bc808bc0" as const;
export const PUBLIC_AGENT_ADDRESS = "0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E" as const;
export const PUBLIC_BOOK = "0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74" as const;
export const BOOK_DEPLOY_BLOCK = 4462383n;
