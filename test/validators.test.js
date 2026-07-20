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

  test("rejects email with empty local part", () => {
    assert.deepEqual(validateEmail("@b.com"), { valid: false, normalized: null });
  });

  test("rejects email with leading-dot domain (no hostname before TLD)", () => {
    assert.deepEqual(validateEmail("a@.com"), { valid: false, normalized: null });
  });

  test("rejects embedded newlines, tabs, and carriage returns (CRLF injection guard)", () => {
    // Whitespace inside the local part is excluded by [^\s@]+. Locking this in
    // prevents a future regex relaxation from letting line breaks into a value
    // that may later flow into SMTP headers or log lines.
    assert.deepEqual(validateEmail("a\nb@c.com"), { valid: false, normalized: null });
    assert.deepEqual(validateEmail("a\tb@c.com"), { valid: false, normalized: null });
    assert.deepEqual(validateEmail("a\rb@c.com"), { valid: false, normalized: null });
  });

  test("rejects array and boolean inputs (non-string trust-boundary types)", () => {
    // Arrays and booleans commonly appear in loosely-typed JSON payloads and
    // must not slip past the typeof string guard at a trust boundary.
    assert.deepEqual(validateEmail(["a@b.com"]), { valid: false, normalized: null });
    assert.deepEqual(validateEmail(true), { valid: false, normalized: null });
    assert.deepEqual(validateEmail(false), { valid: false, normalized: null });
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

  test("strips backspace (0x08), vertical tab (0x0B), form feed (0x0C)", () => {
    assert.equal(sanitizeString("a\x08b\x0Bc\x0Cd"), "abcd");
  });

  test("strips shift-out (0x0E) through unit-separator (0x1F)", () => {
    assert.equal(sanitizeString("a\x0Eb\x1Fc"), "abc");
  });

  test("returns empty string when input is only control characters", () => {
    assert.equal(sanitizeString("\x00\x01\x02\x7F"), "");
  });

  test("truncates to empty string when maxLength is 0", () => {
    assert.equal(sanitizeString("hello", 0), "");
  });

  test("strips control characters before applying maxLength (order matters)", () => {
    // Control char at index 0: strip-then-truncate yields "ab", whereas
    // truncate-then-strip would yield "" (the leading NUL survives slicing).
    assert.equal(sanitizeString("\x00abc", 2), "ab");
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

  test("rejects whitespace-only string (would coerce to 0 via Number())", () => {
    assert.deepEqual(parsePositiveInt("   "), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt("\t\n"), { valid: false, value: null });
  });

  test("parses string '0' as valid zero", () => {
    assert.deepEqual(parsePositiveInt("0"), { valid: true, value: 0 });
  });

  test("rejects negative numeric string by default min", () => {
    assert.deepEqual(parsePositiveInt("-5"), { valid: false, value: null });
  });

  test("parses numeric string with surrounding whitespace", () => {
    assert.deepEqual(parsePositiveInt("  42  "), { valid: true, value: 42 });
  });

  test("rejects floating-point numeric string", () => {
    assert.deepEqual(parsePositiveInt("3.14"), { valid: false, value: null });
  });

  test("rejects 'Infinity' and 'NaN' strings", () => {
    assert.deepEqual(parsePositiveInt("Infinity"), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt("NaN"), { valid: false, value: null });
  });

  test("accepts hexadecimal numeric string (Number() parses 0x prefix)", () => {
    assert.deepEqual(parsePositiveInt("0x10"), { valid: true, value: 16 });
  });

  test("accepts scientific-notation numeric string (Number() parses exponent)", () => {
    assert.deepEqual(parsePositiveInt("1e2"), { valid: true, value: 100 });
  });

  test("rejects array input (typeof object, not a valid number)", () => {
    assert.deepEqual(parsePositiveInt([]), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt([42]), { valid: false, value: null });
  });

  test("enforces combined min and max constraints", () => {
    assert.deepEqual(
      parsePositiveInt(5, { min: 1, max: 10 }),
      { valid: true, value: 5 },
    );
    assert.deepEqual(
      parsePositiveInt(0, { min: 1, max: 10 }),
      { valid: false, value: null },
    );
    assert.deepEqual(
      parsePositiveInt(15, { min: 1, max: 10 }),
      { valid: false, value: null },
    );
  });

  test("treats null options as no constraints instead of throwing", () => {
    // Without null-safe access, `options.min` throws a TypeError. A caller
    // with a nullable options object must not crash this trust-boundary parser.
    assert.deepEqual(parsePositiveInt(5, null), { valid: true, value: 5 });
    assert.deepEqual(parsePositiveInt(-1, null), { valid: false, value: null });
  });

  test("rejects strings with embedded non-numeric characters", () => {
    // Number("42abc") -> NaN and Number("4 2") -> NaN; both must be rejected
    // so trailing garbage or pasted whitespace inside a value can't slip in.
    assert.deepEqual(parsePositiveInt("42abc"), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt("4 2"), { valid: false, value: null });
  });

  test("accepts explicit positive sign and leading zeros via Number() coercion", () => {
    assert.deepEqual(parsePositiveInt("+5"), { valid: true, value: 5 });
    assert.deepEqual(parsePositiveInt("007"), { valid: true, value: 7 });
  });

  test("negative min option allows negative integers (positive semantics depend on min)", () => {
    // The name says "positive", but a caller-supplied negative min widens the
    // accepted range below zero. Pin this contract so a refactor of the min/max
    // logic cannot silently break callers that rely on negative ranges.
    assert.deepEqual(parsePositiveInt(-5, { min: -10 }), { valid: true, value: -5 });
    assert.deepEqual(parsePositiveInt(-10, { min: -10 }), { valid: true, value: -10 });
    assert.deepEqual(parsePositiveInt(-11, { min: -10 }), { valid: false, value: null });
  });

  test("inverted min > max range rejects every value (empty range)", () => {
    // When min exceeds max the accepted range is empty; the comparison logic
    // (num < min || num > max) must reject all inputs, never silently allow one.
    assert.deepEqual(parsePositiveInt(7, { min: 10, max: 5 }), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt(100, { min: 10, max: 5 }), { valid: false, value: null });
    assert.deepEqual(parsePositiveInt(3, { min: 10, max: 5 }), { valid: false, value: null });
  });

  test("accepts Number.MAX_SAFE_INTEGER (safe integer upper bound)", () => {
    // Very large integers (e.g. database IDs, counts) must round-trip without
    // being rejected as non-finite or non-integer.
    assert.deepEqual(
      parsePositiveInt(Number.MAX_SAFE_INTEGER),
      { valid: true, value: Number.MAX_SAFE_INTEGER },
    );
    assert.deepEqual(
      parsePositiveInt("9007199254740991"),
      { valid: true, value: 9007199254740991 },
    );
  });

  test("accepts trailing-dot numeric string via Number() coercion", () => {
    // Number("5.") === 5, so a malformed trailing decimal point is accepted as
    // the integer 5. Documents this coercion edge so any future stricter
    // parsing is a deliberate, detected change rather than a silent one.
    assert.deepEqual(parsePositiveInt("5."), { valid: true, value: 5 });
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
    const base = { nested: { a: 1, b: 2 } };
    const override = { nested: { c: 3 } };
    const result = mergeConfig(base, override);
    assert.deepEqual(result, { nested: { c: 3 } });
  });

  test("ignores non-object override (false, 0, string) and returns copy of base", () => {
    const base = { a: 1 };
    assert.deepEqual(mergeConfig(base, false), { a: 1 });
    assert.deepEqual(mergeConfig(base, 0), { a: 1 });
    assert.deepEqual(mergeConfig(base, "str"), { a: 1 });
  });

  test("ignores inherited prototype properties, merging only own enumerable keys", () => {
    // The JSDoc promises only own enumerable properties are merged. Verifying
    // this prevents inherited fields (e.g. from a subclass instance used as an
    // override) from leaking into the merged config.
    const override = Object.create(
      { inherited: "should-not-leak" },
      { own: { value: "keep", enumerable: true } },
    );
    const result = mergeConfig({ a: 1 }, override);
    assert.deepEqual(result, { a: 1, own: "keep" });
    assert.equal(result.inherited, undefined);
  });
});
