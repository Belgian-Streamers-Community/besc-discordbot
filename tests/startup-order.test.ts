import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Het CC aanvaardt een ledenlijst pas van een client die zich voor de server heeft aangemeld (runtimemelding).
// Bij een allereerste start moet de melding dus vóór de eerste volledige ledensync gebeuren.
test("Opstart: runtimemelding vóór de eerste volledige ledensync", () => {
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const report = main.indexOf("if (runtimeApi) { await report();");
  const members = main.indexOf("if (members) { void members.full();");
  assert.ok(report > 0 && members > 0, "beide opstartstappen aanwezig");
  assert.ok(report < members, "runtimemelding staat vóór de ledensync");
});
