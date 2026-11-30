import { describe, expect, it } from "vitest";
import { checkAddressInput } from "../web/lib/address-input";

describe("optional address field on /key", () => {
  it("treats blank as empty", () => {
    expect(checkAddressInput("")).toBe("empty");
    expect(checkAddressInput("   ")).toBe("empty");
  });
  it("accepts a 0x address with 40 hex characters", () => {
    expect(checkAddressInput(`0x${"aB".repeat(20)}`)).toBe("valid");
  });
  it("flags anything else instead of ignoring it", () => {
    for (const bad of ["0x123", `0x${"g".repeat(40)}`, "vitalik.eth", `${"a".repeat(40)}`, `0x${"a".repeat(41)}`])
      expect(checkAddressInput(bad)).toBe("invalid");
  });
});
