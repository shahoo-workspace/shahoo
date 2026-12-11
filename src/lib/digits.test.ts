import assert from "node:assert/strict";
import test from "node:test";
import { formatFaNumber, latinDigit, toLatinDigits, toPersianDigits } from "./digits.ts";
import { formatTomanFromIrr, toPersianNum } from "./format.ts";

test("digit conversion both ways", () => {
  assert.equal(toLatinDigits("۰۹۱۲-٣٤٥ abc 7"), "0912-345 abc 7");
  assert.equal(toPersianDigits("Order 2026"), "Order ۲۰۲۶");
  assert.equal(latinDigit("۵"), "5");
  assert.equal(latinDigit("٥"), "5");
  assert.equal(latinDigit("x"), null);
});

test("Persian number display matches Intl fa-IR", () => {
  for (const value of [0, 7, 1000, 1990000, 123456789, -2500]) {
    assert.equal(
      formatFaNumber(value),
      new Intl.NumberFormat("fa-IR").format(value),
      String(value),
    );
  }
  assert.equal(formatTomanFromIrr(19_900_000), "۱٬۹۹۰٬۰۰۰ تومان");
  assert.equal(toPersianNum(42), "۴۲");
});
