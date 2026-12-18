import { describe, expect, it } from "vitest";
import { toRecord, toRows } from "@/components/list-editor";
import { extractPlaceholders, formatScore, scoreTone } from "./utils";

describe("extractPlaceholders", () => {
  it("returns unique names and ignores escaped braces", () => {
    expect(extractPlaceholders("{a} {{b}} {a} {c_1}")).toEqual(["a", "c_1"]);
  });
});

describe("scores", () => {
  it("maps scores to tones like the course report", () => {
    expect(scoreTone(9)).toBe("high");
    expect(scoreTone(6)).toBe("medium");
    expect(scoreTone(5)).toBe("low");
    expect(scoreTone(null)).toBe("none");
  });

  it("formats missing scores as a dash", () => {
    expect(formatScore(undefined)).toBe("—");
    expect(formatScore(7.25)).toBe("7.3");
  });
});

describe("key/value rows", () => {
  it("round-trips and drops blank keys", () => {
    const rows = [...toRows({ height: "cm" }), { key: " ", value: "x" }];
    expect(toRecord(rows)).toEqual({ height: "cm" });
  });
});
