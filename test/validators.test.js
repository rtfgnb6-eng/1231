import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  validateEmail,
  sanitizeString,
  parsePositiveInt,
  mergeConfig,
} from "../src/index.js";

// ---------------------------------------------------------------------------
// validateEmail
// ---------------------------------------------------------------------------

describe("validateEmail", () => {
  test("accepts a standard email and normalizes to lowercase", () => {
    const result = validateEmail("User@Example.COM");
    assert.equal(result.valid, true);
    assert.equal(result.normalized, "user@example.com");
  });

  test("trims surrounding whitespace before validating", () => {
    const result = validateEmail("  alice@test.org  ");
    assert.equal(result.valid, true);
    assert.equal(result.normalized, "alice@test.org");
  });

  test("rejects empty string", () => {
    assert.deepEqual(validateEmail(""), { valid: false, normalized: null });
  });

  test("rejects whitespace-only string", () => {
    assert.deepEqual(validateEmail("   "), { valid: false, normalized: null });
  });

  test("rejects non-string types", () => {
    assert.deepEqual(validateEmail(null), { valid: false, normalized: null });
    assert.deepEqual(validateEmail(undefined), { valid: false, normalized: null });
    assert.deepEqual(validateEmail(42), { valid: false, normalized: null });
    assert.deepEqual(validateEmail({}), { valid: false, normalized: null });
  });

  test("rejects email without @ symbol", () => {
    assert.deepEqual(validateEmail("notanemail"), { valid: false, normalized: null });
  });

  test("rejects email without domain TLD", () => {
    assert.deepEqual(validateEmail("a@b"), { valid: false, normalized: null });
  });

  test("rejects email with spaces in local part", () => {
    assert.deepEqual(validateEmail("a b@c.com"), { valid: false, normalized: null });
  });

  test("rejects email with multiple @ symbols", () => {
    assert.deepEqual(validateEmail("a@@b.com"), { valid: false, normalized: null });
  });

  test("rejects email exceeding 254 characters", () => {
    const longLocal = "a".repeat(250);
    assert.deepEqual(
      validateEmail(`${longLocal}@b.com`),
      { valid: false, normalized: null },
    );
  });

  test("accepts email at exactly 254 characters", () => {
    // 248 local + 1 (@) + 5 (b.com) = 254
    const local = "a".repeat(248);
    const result = validateEmail(`${local}@b.com`);
    assert.equal(result.valid, true);
  });

  test("accepts plus addressing in local part", () => {
    const result = validateEmail("alice+tag@example.com");
    assert.equal(result.valid, true);
    assert.equal(result.normalized, "alice+tag@example.com");
  });

  test("accepts dots in local part", () => {
    const result = validateEmail("alice.bob@example.com");
    assert.equal(result.valid, true);
    assert.equal(result.normalized, "alice.bob@example.com");
  });

  test("accepts hyphens and underscores in local part", () => {
    assert.equal(validateEmail("a-b@c.com").valid, true);
    assert.equal(validateEmail("a_b@c.com").valid, true);
  });

  test("rejects emails containing tab characters", () => {
    assert.deepEqual(validateEmail("a\t@b.com"), { valid: false, normalized: null });
  });
});

// ---------------------------------------------------------------------------
// sanitizeString
// ---------------------------------------------------------------------------

describe("sanitizeString", () => {
  test("passes through clean string unchanged", () => {
    assert.equal(sanitizeString("hello world"), "hello world");
  });

  test("returns empty string for non-string input", () => {
    assert.equal(sanitizeString(null), "");
    assert.equal(sanitizeString(undefined), "");
    assert.equal(sanitizeString(123), "");
    assert.equal(sanitizeString({}), "");
  });

  test("strips NUL and other control characters", () => {
    assert.equal(
      sanitizeString("hello\x00world\x01test"),
      "helloworldtest",
    );
  });

  test("preserves tab, newline, and carriage return", () => {
    assert.equal(sanitizeString("a\tb\nc\rd"), "a\tb\nc\rd");
  });

  test("strips DEL (0x7F) character", () => {
    assert.equal(sanitizeString("abc\x7Fdef"), "abcdef");
  });

  test("truncates to maxLength when exceeded", () => {
    const input = "x".repeat(50);
    assert.equal(sanitizeString(input, 10), "xxxxxxxxxx");
  });

  test("does not truncate when at exactly maxLength", () => {
    const input = "x".repeat(10);
    assert.equal(sanitizeString(input, 10), input);
  });

  test("uses default maxLength of 1000", () => {
    const input = "y".repeat(1001);
    const result = sanitizeString(input);
    assert.equal(result.length, 1000);
  });

  test("truncates to empty string when maxLength is 0", () => {
    assert.equal(sanitizeString("hello", 0), "");
  });

  test("returns empty string when input is only control characters", () => {
    assert.equal(sanitizeString("\x00\x01\x02"), "");
  });
});

// ---------------------------------------------------------------------------
// parsePositiveInt
// ---------------------------------------------------------------------------

describe("parsePositiveInt", () => {
  test("parses a valid integer number", () => {
    assert.deepEqual(parsePositiveInt(42), { valid: true, value: 42 });
  });

  test("parses a numeric string", () => {
    assert.deepEqual(parsePositiveInt("42"), { valid: true, value: 42 });
  });

  test("rejects null and undefined", () => {
    assert.deepEqual(parsePositiveInt(null), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt(undefined), { valid: false, value: null });
  });

  test("rejects booleans", () => {
    assert.deepEqual(parsePositiveInt(true), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt(false), { valid: false, value: null });
  });

  test("rejects objects", () => {
    assert.deepEqual(parsePositiveInt({}), { valid: false, value: null });
  });

  test("rejects floating point numbers", () => {
    assert.deepEqual(parsePositiveInt(3.14), { valid: false, value: null });
  });

  test("rejects NaN", () => {
    assert.deepEqual(parsePositiveInt(NaN), { valid: false, value: null });
  });

  test("rejects Infinity", () => {
    assert.deepEqual(parsePositiveInt(Infinity), { valid: false, value: null });
  });

  test("rejects non-numeric strings", () => {
    assert.deepEqual(parsePositiveInt("abc"), { valid: false, value: null });
  });

  test("rejects empty string", () => {
    assert.deepEqual(parsePositiveInt(""), { valid: false, value: null });
  });

  test("enforces min constraint", () => {
    assert.deepEqual(
      parsePositiveInt(5, { min: 10 }),
      { valid: false, value: null },
    );
    assert.deepEqual(
      parsePositiveInt(10, { min: 10 }),
      { valid: true, value: 10 },
    );
  });

  test("enforces max constraint", () => {
    assert.deepEqual(
      parsePositiveInt(100, { max: 50 }),
      { valid: false, value: null },
    );
    assert.deepEqual(
      parsePositiveInt(50, { max: 50 }),
      { valid: true, value: 50 },
    );
  });

  test("rejects negative numbers by default (min=0)", () => {
    assert.deepEqual(parsePositiveInt(-1), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt(0), { valid: true, value: 0 });
  });

  test("does not throw on Symbol input (trust-boundary safety)", () => {
    // Number(Symbol()) throws TypeError; the function must return invalid
    // instead of propagating the exception to the caller.
    assert.deepEqual(parsePositiveInt(Symbol("x")), { valid: false, value: null });
  });

  test("accepts whitespace-padded numeric strings", () => {
    assert.deepEqual(parsePositiveInt(" 42 "), { valid: true, value: 42 });
  });

  test("accepts hex-notation strings (Number() coercion)", () => {
    assert.deepEqual(parsePositiveInt("0xFF"), { valid: true, value: 255 });
  });

  test("accepts exponential-notation strings (Number() coercion)", () => {
    assert.deepEqual(parsePositiveInt("1e2"), { valid: true, value: 100 });
  });

  test("rejects float strings", () => {
    assert.deepEqual(parsePositiveInt("3.14"), { valid: false, value: null });
  });

  test("rejects negative numeric strings by default (min=0)", () => {
    assert.deepEqual(parsePositiveInt("-5"), { valid: false, value: null });
  });

  test("accepts BigInt values that convert to safe integers", () => {
    assert.deepEqual(parsePositiveInt(42n), { valid: true, value: 42 });
  });

  test("rejects arrays (objects with typeof 'object')", () => {
    assert.deepEqual(parsePositiveInt([42]), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt([]), { valid: false, value: null });
  });

  test("rejects all values when min > max", () => {
    assert.deepEqual(
      parsePositiveInt(5, { min: 10, max: 3 }),
      { valid: false, value: null },
    );
    assert.deepEqual(
      parsePositiveInt(2, { min: 10, max: 3 }),
      { valid: false, value: null },
    );
  });
});

// ---------------------------------------------------------------------------
// mergeConfig
// ---------------------------------------------------------------------------

describe("mergeConfig", () => {
  test("returns a copy of base when no override provided", () => {
    const base = { a: 1, b: 2 };
    const result = mergeConfig(base);
    assert.deepEqual(result, { a: 1, b: 2 });
    assert.notEqual(result, base);
  });

  test("override values replace base values", () => {
    const result = mergeConfig({ a: 1, b: 2 }, { b: 99 });
    assert.deepEqual(result, { a: 1, b: 99 });
  });

  test("override can add new keys", () => {
    const result = mergeConfig({ a: 1 }, { b: 2 });
    assert.deepEqual(result, { a: 1, b: 2 });
  });

  test("undefined in override does NOT clobber base", () => {
    const result = mergeConfig({ a: 1, b: 2 }, { b: undefined });
    assert.deepEqual(result, { a: 1, b: 2 });
  });

  test("null in override DOES clobber base (explicit clear)", () => {
    const result = mergeConfig({ a: 1, b: 2 }, { b: null });
    assert.deepEqual(result, { a: 1, b: null });
  });

  test("does not mutate base or override", () => {
    const base = { a: 1, b: 2 };
    const override = { b: 3 };
    mergeConfig(base, override);
    assert.deepEqual(base, { a: 1, b: 2 });
    assert.deepEqual(override, { b: 3 });
  });

  test("throws TypeError for null base", () => {
    assert.throws(() => mergeConfig(null), TypeError);
  });

  test("throws TypeError for non-object base", () => {
    assert.throws(() => mergeConfig("string"), TypeError);
    assert.throws(() => mergeConfig(42), TypeError);
  });

  test("handles empty override object", () => {
    const result = mergeConfig({ a: 1 }, {});
    assert.deepEqual(result, { a: 1 });
  });

  test("handles empty base with override", () => {
    const result = mergeConfig({}, { a: 1 });
    assert.deepEqual(result, { a: 1 });
  });

  test("performs shallow merge — nested objects are replaced, not deep-merged", () => {
    const base = { config: { x: 1, y: 2 } };
    const override = { config: { y: 99 } };
    const result = mergeConfig(base, override);
    assert.deepEqual(result, { config: { y: 99 } });
  });

  test("returns copy of base when override is null", () => {
    const base = { a: 1, b: 2 };
    const result = mergeConfig(base, null);
    assert.deepEqual(result, { a: 1, b: 2 });
    assert.notEqual(result, base);
  });

  test("returns copy of base when override is a non-object primitive", () => {
    const base = { a: 1 };
    const result = mergeConfig(base, "not-an-object");
    assert.deepEqual(result, { a: 1 });
    assert.notEqual(result, base);
  });
});
