// node tests/snake-blocks.test.mjs : logic of the Snake Lab blocks (no Python needed)
import assert from "node:assert/strict";
import { BLOCKS, defaultColumns, addStep, removeStep, setVariant, prune, buildScript, tileAvailability, bestVariant, availability } from "../toolbox/snake-blocks.js";

const tea = [
  { name: "time_s", num: true, cat: false, mono: true, unique: 61 },
  { name: "temp_C", num: true, cat: false, unique: 61 },
  { name: "sigma_C", num: true, cat: false, const: true, unique: 1 },
];
const plants = [
  { name: "fertilizer", num: false, cat: true, levels: ["A", "B", "C"], unique: 3 },
  { name: "height_cm", num: true, cat: false, unique: 34 },
];
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const p = defaultColumns(tea);
ok(p.x === "time_s" && p.y === "temp_C" && p.sig === "sigma_C", "default columns of the tea table");
const ids = (s) => s.map((x) => x.id).join();
ok(ids(addStep([], "resid")) === "points,line,resid", "Residuals pulls Points and Line fit");
ok(ids(addStep([], "smooth")) === "points,smooth", "Smooth pulls Points");
ok(ids(addStep(addStep([], "describe"), "line")) === "describe,points,line", "order kept");
ok(ids(addStep(addStep([], "line"), "line")) === "points,line", "no duplicates");
const s3 = addStep([], "resid");
ok(removeStep(s3, "points", p, tea).steps.length === 0, "removing Points drops its dependants");
ok(ids(removeStep(s3, "line", p, tea).steps) === "points", "removing the fit drops Residuals");
ok(ids(setVariant(addStep([], "relate", "cat"), "relate", "num")) === "points,relate", "variant needing Points pulls it");
ok(tileAvailability("groups", p, tea) !== "", "no group column: groups tile unavailable");
ok(tileAvailability("groups", defaultColumns(plants), plants) === "", "groups available with fertilizer");
ok(availability("noise", "audit", { ...p, rows: 11 }, tea) !== "", "averaging test needs 32 readings");
ok(bestVariant("relate", defaultColumns(plants), plants) === "num", "relate defaults to numbers");
ok(prune(addStep([], "groups"), { ...defaultColumns(plants), group: "" }, plants).steps.length === 0, "prune drops groups without a column");

for (const b of BLOCKS) for (const v of (b.variants ? b.variants.map((q) => q[0]) : [""])) {
  if (availability(b.id, v, p, tea)) continue;
  const steps = addStep([], b.id, v);
  const r = buildScript(steps, p, tea, 61);
  steps.forEach((s, i) => ok(r.code.split("\n")[r.ranges[i][0] - 1].startsWith("# ── "), `${b.id}/${v}: range ${i} starts at its marker`));
  ok(r.code.includes("# ── Setup") && r.code.trimEnd().endsWith("plt.show()"), `${b.id}/${v}: header and footer`);
}
console.log(n, "checks passed");
