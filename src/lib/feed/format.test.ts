import { afterEach, describe, expect, it } from "vitest";

import { companyName, coverageLabel, formatPublished, webLink } from "./format";
import { makeStory } from "@/test-utils/feed-fixtures";

describe("formatPublished", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it("formats in UTC", () => {
    expect(formatPublished("2026-11-24T09:42:00.000Z")).toBe(
      "24 Nov · 09:42 UTC",
    );
    expect(formatPublished("2026-01-05T00:07:59.000Z")).toBe(
      "5 Jan · 00:07 UTC",
    );
  });

  it("ignores the machine timezone", () => {
    process.env.TZ = "Pacific/Kiritimati";
    // Guard: the change must really move local time, or this proves nothing.
    expect(new Date("2026-11-24T23:30:00.000Z").getDate()).toBe(25);
    expect(formatPublished("2026-11-24T23:30:00.000Z")).toBe(
      "24 Nov · 23:30 UTC",
    );
  });
});

describe("coverageLabel", () => {
  it("names a filing whatever its coverage count", () => {
    expect(coverageLabel(makeStory({ kind: "filing", coverageCount: 4 }))).toBe(
      "Filed document · original link",
    );
  });

  it("counts one link or a group", () => {
    expect(coverageLabel(makeStory({ coverageCount: 1 }))).toBe(
      "1 source link",
    );
    expect(coverageLabel(makeStory({ coverageCount: 3 }))).toBe(
      "3 reports grouped",
    );
  });
});

describe("companyName", () => {
  it.each([
    ["AAPL", "Apple Inc."],
    ["NVDA", "NVIDIA"],
    ["MSFT", "Microsoft"],
    ["MA", "Mastercard"],
    ["V", "Visa Inc."],
    ["KO", "Coca-Cola Company"],
  ])("names %s", (ticker, name) => {
    expect(companyName(ticker)).toBe(name);
  });

  it.each(["ZZZZ", "BRK.B"])("returns null for %s", (ticker) => {
    expect(companyName(ticker)).toBeNull();
  });
});

describe("webLink", () => {
  it.each([
    "https://example.com/a",
    "http://example.com/a?b=c#d",
    "HTTPS://EXAMPLE.COM/A",
  ])("keeps the web address %s", (url) => {
    expect(webLink(url)).toBe(url);
  });

  it.each([
    "javascript:alert(1)",
    " javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "mailto:a@example.com",
    "//example.com/a",
    "/relative",
    "not a url",
    "",
  ])("refuses %s", (url) => {
    expect(webLink(url)).toBeNull();
  });
});
