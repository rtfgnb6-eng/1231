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

  test("accepts dots in local part and plus addressing (common valid patterns)", () => {
    // Dots and plus-tags are ubiquitous in real-world addresses (especially
    // Gmail). A regex tightening that rejects them would break many users.
    const r1 = validateEmail("first.last@example.com");
    assert.equal(r1.valid, true);
    assert.equal(r1.normalized, "first.last@example.com");

    const r2 = validateEmail("user+tag@example.com");
    assert.equal(r2.valid, true);
    assert.equal(r2.normalized, "user+tag@example.com");
  });

  test("accepts subdomains and hyphens in domain part", () => {
    // Multi-label domains and hyphenated hostnames are valid per RFC 1035.
    // Locking these in prevents a regex simplification from rejecting them.
    const r1 = validateEmail("a@mail.sub.example.com");
    assert.equal(r1.valid, true);
    assert.equal(r1.normalized, "a@mail.sub.example.com");

    const r2 = validateEmail("a@my-domain.com");
    assert.equal(r2.valid, true);
    assert.equal(r2.normalized, "a@my-domain.com");
  });

  test("documents that consecutive dots in domain are accepted (regex limitation)", () => {
    // The regex [^\s@]+\.[^\s@]+ does not reject ".." in the domain.
    // Pinning this behavior makes any future tightening a deliberate,
    // detected change rather than a silent one.
    const result = validateEmail("a@b..com");
    assert.equal(result.valid, true);
    assert.equal(result.normalized, "a@b..com");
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

  test("negative maxLength truncates from the end via slice (unexpected behavior)", () => {
    // slice(0, -1) removes the last character instead of returning an empty
    // or full string. Callers passing a computed maxLength that goes negative
    // would silently lose trailing data. Pinning this prevents a "fix" that
    // changes the contract without detecting the regression.
    assert.equal(sanitizeString("hello", -1), "hell");
    assert.equal(sanitizeString("hello", -3), "he");
  });

  test("truncation operates on UTF-16 code units, not Unicode code points", () => {
    // 𝕏 (U+1D54F) is an astral character encoded as a surrogate pair (2 code
    // units). Truncating to an odd count splits a pair, producing a lone
    // surrogate. Pinning this prevents a silent switch to code-point-based
    // truncation (e.g. [...str].slice) that would change output lengths.
    const input = "𝕏𝕏𝕏"; // 3 code points, 6 UTF-16 code units
    const result = sanitizeString(input, 3);
    assert.equal(result.length, 3);
    assert.equal(result.charCodeAt(2), 0xD835); // lone high surrogate
  });

  test("returns empty string for empty string input", () => {
    assert.equal(sanitizeString(""), "");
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

  test("does not crash when options is null (null-safety at trust boundary)", () => {
    // Without optional chaining, `null.min` throws a TypeError. A caller
    // with a nullable options object must not crash this parser.
    assert.deepEqual(parsePositiveInt(5, null), { valid: true, value: 5 });
    assert.deepEqual(parsePositiveInt(-1, null), { valid: false, value: null });
  });

  test("silently loses precision beyond Number.MAX_SAFE_INTEGER", () => {
    // Number("9007199254740993") coerces to 9007199254740992 (off by 1).
    // The function accepts it because it is still a finite integer. Pinning
    // this documents the precision-loss risk so a future safe-integer guard
    // is a deliberate change, not a silent one.
    assert.deepEqual(
      parsePositiveInt("9007199254740993"),
      { valid: true, value: 9007199254740992 },
    );
  });

  test("rejects -Infinity (symmetry with +Infinity rejection)", () => {
    assert.deepEqual(parsePositiveInt(-Infinity), { valid: false, value: null });
  });

  test("accepts binary numeric string via Number() coercion", () => {
    // Number("0b10") === 2. Documents another Number() coercion path that
    // bypasses decimal-only expectations.
    assert.deepEqual(parsePositiveInt("0b10"), { valid: true, value: 2 });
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

  test("array override silently merges numeric indices as string keys", () => {
    // Arrays are objects (typeof [] === "object"), so they pass the override
    // guard. Object.keys([9]) returns ["0"], which merges as a string key.
    // Pinning this prevents a future Array.isArray() rejection from silently
    // breaking callers that accidentally pass arrays.
    const result = mergeConfig({ a: 1 }, [9]);
    assert.deepEqual(result, { a: 1, 0: 9 });
  });

  test("array base is accepted (arrays are objects)", () => {
    // The base guard only checks typeof === "object" && !== null, so arrays
    // pass. The spread copies indices as string keys. Documenting this
    // prevents a future restriction from breaking array-base callers.
    const result = mergeConfig([1, 2], { 0: 9 });
    assert.deepEqual(result, { 0: 9, 1: 2 });
  });
});
