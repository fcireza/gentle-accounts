import { test } from "node:test";
import assert from "node:assert/strict";
import { usageGlance, usageRows, type UsageSnapshot } from "../src/usage.ts";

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

test("a provider's rows: its name, plan and age, then a bar, the percent and the reset of every window", () => {
  const snapshot = at("anthropic", "Max", [["5h", 61.6, (4 * 60 + 41) * MIN], ["7d", 31, null], ["week", 14, (4 * 24 * 60 + 21 * 60) * MIN]]);
  assert.deepEqual(usageRows(snapshot, NOW, "en"), [
    "Anthropic Max · updated 2m ago",
    "▸ 5h ███████░░░░░ 62% · resets in 4h 41m",
    "▸ 7d ████░░░░░░░░ 31%",
    "▸ week ██░░░░░░░░░░ 14% · resets in 4d 21h",
  ]);
});

test("the rows follow the language, including the units of the times", () => {
  const snapshot = at("claude-bridge", undefined, [["5h", 28, (4 * 60 + 41) * MIN], ["week", 14, 21 * 60 * MIN]], 3 * 60 * MIN);
  assert.deepEqual(usageRows(snapshot, NOW, "es"), ["Claude · actualizado hace 3 h", "▸ 5h ███░░░░░░░░░ 28% · reinicia en 4 h 41 min", "▸ week ██░░░░░░░░░░ 14% · reinicia en 21 h 0 min"]);
});

test("ages and resets at the edges: just now, minutes, days, a reset in minutes, a reset already due", () => {
  const rows = (ago: number, resetIn: number) => usageRows(at("openai-codex", undefined, [["5h", 0, resetIn]], ago), NOW, "en");
  assert.deepEqual(rows(10_000, 30 * MIN), ["Codex · updated just now", "▸ 5h ░░░░░░░░░░░░ 0% · resets in 30m"]);
  assert.deepEqual(rows(2 * 86_400_000, -1), ["Codex · updated 2d ago", "▸ 5h ░░░░░░░░░░░░ 0% · resets now"]);
  assert.deepEqual(usageRows(at("openai-codex", undefined, [], 5 * MIN), NOW, "es"), ["Codex · actualizado hace 5 min"]);
});

test("the rows clamp the percent and strip control characters", () => {
  assert.deepEqual(usageRows({ ...at("anthropic", "M\u001bax", [["5\u0007h", 140, null]]) }, NOW, "en"), ["Anthropic Max · updated 2m ago", "▸ 5h ████████████ 100%"]);
});
