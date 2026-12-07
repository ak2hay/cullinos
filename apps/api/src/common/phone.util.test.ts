import { describe, expect, it } from "vitest";
import { invalidCustomerPhone, normalizeStaffPhone, staffPhoneLookupVariants } from "./phone.util";

describe("phone.util", () => {
  it("normalizes Indian mobiles", () => {
    expect(normalizeStaffPhone("+91 76660 71619")).toBe("917666071619");
    expect(normalizeStaffPhone("7666071619")).toBe("917666071619");
    expect(normalizeStaffPhone("917666071619")).toBe("917666071619");
  });

  it("rejects an Indian number that is not 10 national digits", () => {
    expect(invalidCustomerPhone("+91 78452254545")).toBe("Enter a 10-digit mobile number");
    expect(invalidCustomerPhone("+91 1234567890")).toBe("Enter a 10-digit mobile number");
    expect(invalidCustomerPhone("+91 9876543210")).toBeNull();
    expect(invalidCustomerPhone("9876543210")).toBeNull();
    expect(invalidCustomerPhone("+971501234567")).toBeNull();
  });

  it("builds lookup variants", () => {
    const v = staffPhoneLookupVariants("917666071619");
    expect(v).toContain("917666071619");
    expect(v).toContain("+917666071619");
    expect(v).toContain("7666071619");
  });
});
