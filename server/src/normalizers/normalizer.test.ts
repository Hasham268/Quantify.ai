import assert from "node:assert/strict";
import test from "node:test";
import { matchScore } from "./match";
import { deviationRatio, median, normalizeLine } from "./normalizer";

test("converts a 50kg bag rate into a rate per ton", () => {
  const result = normalizeLine({
    quotedQuantity: 800,
    quotedUnit: "bag",
    unitRate: 1300,
    totalPrice: null,
    taxStatus: "inclusive",
    boqUnit: "ton",
    boqQuantity: 40,
    estimatedRate: null,
    gstRate: 0.18,
    confidence: 0.9,
    reviewed: false,
  });
  assert.equal(result.normalizedUnitRate, 26000);
  assert.equal(result.normalizedQuantity, 40);
  assert.equal(result.flags.includes("UNIT_MISMATCH"), false);
});

test("converts square feet to square meters and grosses up exclusive GST", () => {
  const result = normalizeLine({
    quotedQuantity: 100,
    quotedUnit: "sft",
    unitRate: 100,
    totalPrice: null,
    taxStatus: "exclusive",
    boqUnit: "sqm",
    boqQuantity: 9.290304,
    estimatedRate: null,
    gstRate: 0.18,
    confidence: 0.9,
    reviewed: false,
  });
  const expected = Math.round(100 * (1 / 0.09290304) * 1.18 * 10000) / 10000;
  assert.equal(result.normalizedUnitRate, expected);
  assert.equal(result.comparable, true);
});

test("converts cubic feet to cubic meters", () => {
  const result = normalizeLine({
    quotedQuantity: 100,
    quotedUnit: "cft",
    unitRate: 230,
    totalPrice: null,
    taxStatus: "inclusive",
    boqUnit: "cum",
    boqQuantity: 2.8316846592,
    estimatedRate: null,
    gstRate: 0.16,
    confidence: 0.9,
    reviewed: false,
  });
  const expected = Math.round(230 * (1 / 0.028316846592) * 10000) / 10000;
  assert.equal(result.normalizedUnitRate, expected);
});

test("flags a unit family that cannot be converted", () => {
  const result = normalizeLine({
    quotedQuantity: 10,
    quotedUnit: "sft",
    unitRate: 100,
    totalPrice: null,
    taxStatus: "inclusive",
    boqUnit: "ton",
    boqQuantity: 10,
    estimatedRate: null,
    gstRate: 0.18,
    confidence: 0.9,
    reviewed: false,
  });
  assert.equal(result.normalizedUnitRate, null);
  assert.equal(result.flags.includes("UNIT_MISMATCH"), true);
});

test("flags rates more than 15 percent from the median", () => {
  assert.equal(median([310, 351, 450]), 351);
  const ratio = deviationRatio(450, [310, 351, 450]);
  assert.ok(ratio != null && ratio > 0.15);
  const close = deviationRatio(310, [310, 351, 450]);
  assert.ok(close != null && close < 0.15);
});

test("flags an arithmetic mismatch when quantity times rate disagrees with the quoted total", () => {
  const result = normalizeLine({
    quotedQuantity: 850,
    quotedUnit: "rft",
    unitRate: 330,
    totalPrice: 310500,
    taxStatus: "inclusive",
    boqUnit: "rft",
    boqQuantity: 850,
    estimatedRate: null,
    gstRate: 0.18,
    confidence: 0.9,
    reviewed: false,
  });
  assert.equal(result.flags.includes("ARITHMETIC_MISMATCH"), true);
});

test("flags a price outlier against the BOQ's own estimated rate when no peer bid exists", () => {
  const result = normalizeLine({
    quotedQuantity: 1450,
    quotedUnit: "sft",
    unitRate: 1850,
    totalPrice: null,
    taxStatus: "inclusive",
    boqUnit: "sft",
    boqQuantity: 1450,
    estimatedRate: 1450,
    gstRate: 0.18,
    confidence: 0.9,
    reviewed: false,
  });
  assert.equal(result.flags.includes("BUDGET_DEVIATION"), true);
});

test("matches a plain-language concrete item to a PCC BOQ line", () => {
  const score = matchScore(
    { id: "1", itemCode: "A-01", description: "PCC 1:4:8 in foundation" },
    { index: 0, itemCode: null, description: "Plain cement concrete 1:4:8" },
  );
  assert.ok(score >= 0.55);
});
