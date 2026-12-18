import { describe, expect, it } from "vitest";
import { edgeConfig } from "./edge-config";

const base = { EDGE_ORG_ID: "org1", CLOUD_API_URL: "https://api.cullinos.com/", EDGE_DEVICE_TOKEN: "t" };

describe("edgeConfig", () => {
  it("reads and trims settings", () => {
    expect(edgeConfig(base)).toEqual({ orgId: "org1", cloudUrl: "https://api.cullinos.com", token: "t" });
  });

  it("names every missing setting", () => {
    expect(() => edgeConfig({})).toThrow("EDGE_ORG_ID, CLOUD_API_URL, EDGE_DEVICE_TOKEN");
  });

  it("refuses plain http except localhost", () => {
    expect(() => edgeConfig({ ...base, CLOUD_API_URL: "http://api.cullinos.com" })).toThrow("https");
    expect(edgeConfig({ ...base, CLOUD_API_URL: "http://localhost:3000" }).cloudUrl).toBe("http://localhost:3000");
  });
});
