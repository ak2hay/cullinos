import { describe, expect, it } from "vitest";
import { invalidGstin } from "./gstin.util";

describe("gstin.util", () => {
  it("accepts a GSTIN and rejects a short value", () => {
    expect(invalidGstin("27AAAAA0000A1Z5")).toBeNull();
    expect(invalidGstin("27AAAAA0000A1Z")).toBe("Enter a valid GSTIN (15 characters)");
  });
});
