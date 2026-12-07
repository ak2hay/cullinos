import { describe, expect, it } from "vitest";
import { temporaryPasswordPayload } from "./generate-password";

describe("temporaryPasswordPayload", () => {
  it("returns the password only when reveal is true", () => {
    expect(temporaryPasswordPayload(true, "secret-pass")).toEqual({ temporaryPassword: "secret-pass" });
    expect(temporaryPasswordPayload(false, "secret-pass")).toEqual({});
  });
});
