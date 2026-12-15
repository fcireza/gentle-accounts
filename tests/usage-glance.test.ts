import { test } from "node:test";
import assert from "node:assert/strict";
import { alignColumns, usageGlance, usageLine, usageParts, type UsageSnapshot } from "../src/usage.ts";

const snap = (provider: string, windows: [string, number][]): UsageSnapshot => ({ provider, fetchedAt: 1, windows: windows.map(([label, usedPercent]) => ({ label, usedPercent, resetAt: null })) });

test("the glance shows the most used window of each provider, rounded", () => {
  assert.equal(usageGlance([snap("anthropic", [["5h", 61.6], ["7d", 31]]), snap("openai-codex", [["5h", 12]])]), "Anthropic 5h 62% · Codex 5h 12%");
});

test("a provider with a window at zero still shows a real 0, and no snapshots show nothing", () => {
  assert.equal(usageGlance([snap("openai-codex", [["5h", 0]])]), "Codex 5h 0%");
  assert.equal(usageGlance([]), "");
  assert.equal(usageGlance([snap("anthropic", [])]), "");
});

test("the glance clamps the percent and strips control characters from labels and ids", () => {
  assert.equal(usageGlance([snap("anthropic", [["5\u0007h", 140]])]), "Anthropic 5h 100%");
  assert.equal(usageGlance([snap("odd\u001bprovider", [["5h", 5]])]), "oddprovider 5h 5%");
});

test("the Claude bridge's provider id shows as Claude", () => {
  assert.equal(usageGlance([snap("claude-bridge", [["5h", 45]])]), "Claude 5h 45%");
});

const NOW = 1_700_000_000_000;
const MIN = 60_000;
const at = (provider: string, plan: string | undefined, windows: [string, number, number | null][], ago = 2 * MIN): UsageSnapshot => ({ provider, plan, fetchedAt: NOW - ago, windows: windows.map(([label, usedPercent, resetIn]) => ({ label, usedPercent, resetAt: resetIn === null ? null : NOW + resetIn })) });

const G = (n: number) => "🟩".repeat(n) + "⬛".repeat(10 - n);

test("a provider's line: its name and plan, every window with a bar, the percent and the reset, and the age", () => {
  const snapshot = at("anthropic", "Max", [["5h", 61.6, (4 * 60 + 41) * MIN], ["7d", 31, null], ["week", 14, (4 * 24 * 60 + 21 * 60) * MIN]]);
  assert.equal(usageLine(snapshot, NOW, "en"), `Anthropic Max · 5h ${G(6)} 62% · resets in 4h 41m  │  7d ${G(3)} 31%  │  week ${G(1)} 14% · resets in 4d 21h  │  updated 2m ago`);
});

test("the line follows the language, including the units of the times", () => {
  const snapshot = at("claude-bridge", undefined, [["5h", 28, (4 * 60 + 41) * MIN], ["week", 14, 21 * 60 * MIN]], 3 * 60 * MIN);
  assert.equal(usageLine(snapshot, NOW, "es"), `Claude · 5h ${G(3)} 28% · reinicia en 4 h 41 min  │  week ${G(1)} 14% · reinicia en 21 h 0 min  │  actualizado hace 3 h`);
});

test("the bar changes color with the level: green, amber from 70% and red from 90%", () => {
  const bar = (percent: number) => usageLine(at("openai-codex", undefined, [["5h", percent, null]]), NOW, "en").split(" ")[3];
  assert.equal(bar(69), "🟩".repeat(7) + "⬛".repeat(3));
  assert.equal(bar(70), "🟨".repeat(7) + "⬛".repeat(3));
  assert.equal(bar(89), "🟨".repeat(9) + "⬛");
  assert.equal(bar(90), "🟥".repeat(9) + "⬛");
  assert.equal(bar(100), "🟥".repeat(10));
});

test("ages and resets at the edges: just now, days, a reset in minutes, a reset already due, no windows", () => {
  const line = (ago: number, resetIn: number) => usageLine(at("openai-codex", undefined, [["5h", 0, resetIn]], ago), NOW, "en");
  assert.equal(line(10_000, 30 * MIN), `Codex · 5h ${G(0)} 0% · resets in 30m  │  updated just now`);
  assert.equal(line(2 * 86_400_000, -1), `Codex · 5h ${G(0)} 0% · resets now  │  updated 2d ago`);
  assert.equal(usageLine(at("openai-codex", undefined, [], 5 * MIN), NOW, "es"), "Codex · actualizado hace 5 min");
});

test("the line clamps the percent and strips control characters", () => {
  assert.equal(usageLine(at("anthropic", "M\u001bax", [["5\u0007h", 140, null]]), NOW, "en"), `Anthropic Max · 5h ${"🟥".repeat(10)} 100%  │  updated 2m ago`);
});

const nb = (n: number) => "\u00a0".repeat(n);

test("the parts split a provider into what it is and what it has used", () => {
  const snapshot = at("anthropic", "Max", [["5h", 61.6, null]]);
  assert.deepEqual(usageParts(snapshot, NOW, "en"), { name: "Anthropic Max", detail: `5h ${G(6)} 62%  │  updated 2m ago` });
  assert.equal(usageLine(snapshot, NOW, "en"), `Anthropic Max · 5h ${G(6)} 62%  │  updated 2m ago`);
});

test("alignColumns keeps the names on the left and starts every detail at the same place", () => {
  assert.deepEqual(alignColumns([["extra", "no usage"], ["work · Anthropic", "5h 62%"], ["work · Codex", "5h 12%"]]), [
    `extra${nb(4 + 2 * 11)}no usage`,
    `work · Anthropic${nb(4)}5h 62%`,
    `work · Codex${nb(4 + 2 * 4)}5h 12%`,
  ]);
});

test("alignColumns with one row, or none, only leaves the gap", () => {
  assert.deepEqual(alignColumns([["work", "5h 62%"]]), [`work${nb(4)}5h 62%`]);
  assert.deepEqual(alignColumns([]), []);
});
