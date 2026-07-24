/**
 * Input validation and data sanitization utilities.
 *
 * These functions guard against malformed or malicious input at trust
 * boundaries. Incorrect behavior here has a large blast radius, so the
 * edge cases are explicitly tested.
 */

/**
 * Validate that a string is a well-formed email address.
 *
 * @param {string} value
 * @returns {{ valid: boolean, normalized: string|null }}
 */
export function validateEmail(value) {
  if (typeof value !== "string") {
    return { valid: false, normalized: null };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 254) {
    return { valid: false, normalized: null };
  }

  // RFC 5321 practical subset: local@domain
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, normalized: null };
  }

  return { valid: true, normalized: trimmed.toLowerCase() };
}

/**
 * Sanitize a string for safe display by stripping control characters
 * and limiting length.
 *
 * @param {string} value
 * @param {number} [maxLength=1000]
 * @returns {string}
 */
export function sanitizeString(value, maxLength = 1000) {
  if (typeof value !== "string") {
    return "";
  }

  // Remove control characters (C0 controls except common whitespace)
  const sanitized = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");

  if (sanitized.length > maxLength) {
    return sanitized.slice(0, maxLength);
  }

  return sanitized;
}

/**
 * Parse a positive integer from arbitrary input.
 *
 * @param {*} value
 * @param {{ min?: number, max?: number }} [options]
 * @returns {{ valid: boolean, value: number|null }}
 */
export function parsePositiveInt(value, options = {}) {
  const min = typeof options.min === "number" ? options.min : 0;
  const max = typeof options.max === "number" ? options.max : Infinity;

  if (value === null || value === undefined) {
    return { valid: false, value: null };
  }

  // Accept numbers or numeric strings only — reject booleans, objects,
  // symbols, etc. Symbol must be excluded because Number(Symbol()) throws
  // a TypeError, violating the safe-parse contract.
  if (
    typeof value === "boolean" ||
    typeof value === "object" ||
    typeof value === "symbol"
  ) {
    return { valid: false, value: null };
  }

  // Reject empty strings — Number("") coerces to 0, which would be a false
  // positive. Also reject strings that contain only whitespace.
  if (typeof value === "string" && value.trim() === "") {
    return { valid: false, value: null };
  }

  const num = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(num)) {
    return { valid: false, value: null };
  }

  if (!Number.isInteger(num)) {
    return { valid: false, value: null };
  }

  if (num < min || num > max) {
    return { valid: false, value: null };
  }

  return { valid: true, value: num };
}

/**
 * Merge two configuration objects, with the second taking priority.
 * Only own enumerable properties are merged; null/undefined values in
 * the override do NOT clobber the base (explicit null required to clear).
 *
 * @template T
 * @param {T} base
 * @param {Partial<T>} [override]
 * @returns {T}
 */
export function mergeConfig(base, override) {
  if (base === null || typeof base !== "object") {
    throw new TypeError("mergeConfig: base must be a non-null object");
  }

  const result = { ...base };

  if (override && typeof override === "object") {
    for (const key of Object.keys(override)) {
      if (override[key] !== undefined) {
        result[key] = override[key];
      }
    }
  }

  return result;
}
