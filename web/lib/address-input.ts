export type AddressInput = "empty" | "valid" | "invalid";

/** Classify what a visitor typed into an optional address field. */
export function checkAddressInput(value: string): AddressInput {
  const v = value.trim();
  if (!v) return "empty";
  return /^0x[\da-fA-F]{40}$/.test(v) ? "valid" : "invalid";
}
