import { test } from "node:test";
import assert from "node:assert/strict";
import { alignColumns, cellWidth, usageGlance, usageLine, usageParts, type UsageSnapshot } from "../src/usage.ts";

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

const L = (n: number) => "━".repeat(n) + "─".repeat(10 - n);

test("a provider's line: its name, plan and age, then every window with a line, the percent and the reset", () => {
  const snapshot = at("anthropic", "Max", [["5h", 61.6, (4 * 60 + 41) * MIN], ["7d", 31, null], ["week", 14, (4 * 24 * 60 + 21 * 60) * MIN]]);
  assert.equal(usageLine(snapshot, NOW, "en"), `Anthropic Max · updated 2m ago · 💚 5h ${L(6)} 62% · resets in 4h 41m  │  💚 7d ${L(3)} 31%  │  💚 week ${L(1)} 14% · resets in 4d 21h`);
});

test("the line follows the language, including the units of the times", () => {
  const snapshot = at("claude-bridge", undefined, [["5h", 28, (4 * 60 + 41) * MIN], ["week", 14, 21 * 60 * MIN]], 3 * 60 * MIN);
  assert.equal(usageLine(snapshot, NOW, "es"), `Claude · actualizado hace 3 h · 💚 5h ${L(3)} 28% · reinicia en 4 h 41 min  │  💚 week ${L(1)} 14% · reinicia en 21 h 0 min`);
});

test("the level is a colored emoji before each window, because a modal row has one color: green, orange from 70% and red from 90%", () => {
  const marker = (percent: number) => usageLine(at("openai-codex", undefined, [["5h", percent, null]]), NOW, "en").split(" · ")[2].split(" ")[0];
  assert.equal(marker(0), "💚");
  assert.equal(marker(69), "💚");
  assert.equal(marker(70), "🧡");
  assert.equal(marker(89), "🧡");
  assert.equal(marker(90), "🔴");
  assert.equal(marker(100), "🔴");
});

test("ages and resets at the edges: just now, days, a reset in minutes, a reset already due, no windows", () => {
  const line = (ago: number, resetIn: number) => usageLine(at("openai-codex", undefined, [["5h", 0, resetIn]], ago), NOW, "en");
  assert.equal(line(10_000, 30 * MIN), `Codex · updated just now · 💚 5h ${L(0)} 0% · resets in 30m`);
  assert.equal(line(2 * 86_400_000, -1), `Codex · updated 2d ago · 💚 5h ${L(0)} 0% · resets now`);
  assert.equal(usageLine(at("openai-codex", undefined, [], 5 * MIN), NOW, "es"), "Codex · actualizado hace 5 min");
});

test("the line clamps the percent and strips control characters", () => {
  assert.equal(usageLine(at("anthropic", "M\u001bax", [["5\u0007h", 140, null]]), NOW, "en"), `Anthropic Max · updated 2m ago · 🔴 5h ${L(10)} 100%`);
});

const nb = (n: number) => "\u00a0".repeat(n);

test("the parts split a provider into who and how old on the left, and what it has used on the right", () => {
  const snapshot = at("anthropic", "Max", [["5h", 61.6, null]]);
  assert.deepEqual(usageParts(snapshot, NOW, "en"), { name: "Anthropic Max · updated 2m ago", detail: `💚 5h ${L(6)} 62%` });
  assert.equal(usageLine(snapshot, NOW, "en"), `Anthropic Max · updated 2m ago · 💚 5h ${L(6)} 62%`);
});

test("alignColumns keeps the names on the left and the details against the right edge", () => {
  assert.deepEqual(alignColumns([["extra", "no usage"], ["work · Anthropic", "5h 62%"], ["work · Codex", "5h 12%"]], 40), [
    `extra${nb(2 * 27)}no usage`,
    `work · Anthropic${nb(2 * 18)}5h 62%`,
    `work · Codex${nb(2 * 22)}5h 12%`,
  ]);
});

test("alignColumns leaves a gap even when a row is wider than the edge, and measures a no-break space as half a character", () => {
  assert.deepEqual(alignColumns([["a long name here", "and a long detail too"]], 10), [`a long name here${nb(4)}and a long detail too`]);
  assert.equal(cellWidth(`ab${nb(4)}c`), 5);
  assert.deepEqual(alignColumns([["just a name", ""]]), ["just a name"]);
  assert.deepEqual(alignColumns([]), []);
});
