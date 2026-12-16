export function stableJson(value: unknown): string {
  return stringifyStableWith(value, compareLocale);
}

export function sortStable(value: unknown): unknown {
  return sortStableWith(value, compareLocale);
}

export function stableJsonCodeUnit(value: unknown): string {
  return stringifyStableWith(value, compareCodeUnits);
}

export function sortStableCodeUnit(value: unknown): unknown {
  return sortStableWith(value, compareCodeUnits);
}

function compareLocale(left: string, right: string): number {
  return left.localeCompare(right);
}

function isArrayIndexKey(key: string): boolean {
  if (key.length === 0 || key.length > 10) return false;
  const first = key.charCodeAt(0);
  if (first < 0x30 || first > 0x39) return false;
  if (first === 0x30) return key.length === 1;
  const num = Number(key);
  return Number.isInteger(num) && num >= 0 && num < 0xffffffff && String(num) === key;
}

function stringifyStableWith(
  value: unknown,
  compareKeys: (left: string, right: string) => number,
): string {
  const result = serializeStableValue(value, compareKeys);
  return result as string;
}

function serializeStableValue(
  value: unknown,
  compareKeys: (left: string, right: string) => number,
): string | undefined {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "undefined" || typeof value === "function" || typeof value === "symbol") {
    return undefined;
  }
  if (typeof value === "bigint") return JSON.stringify(value);

  if (Array.isArray(value)) {
    const length = value.length;
    if (length === 0) return "[]";
    let out = "[";
    for (let index = 0; index < length; index += 1) {
      if (index > 0) out += ",";
      const serialized = serializeStableValue(value[index], compareKeys);
      out += serialized === undefined ? "null" : serialized;
    }
    return `${out}]`;
  }

  const record = value as Record<string, unknown>;
  if (
    Object.prototype.hasOwnProperty.call(record, "toJSON") &&
    typeof record.toJSON === "function"
  ) {
    return JSON.stringify(sortStableWith(value, compareKeys));
  }

  const keys = Object.keys(record);
  const keyCount = keys.length;
  if (keyCount === 0) return "{}";

  if (keyCount > 1) {
    let hasArrayIndex = false;
    let alreadySorted = true;
    for (let index = 0; index < keyCount; index += 1) {
      const key = keys[index]!;
      const first = key.charCodeAt(0);
      if (first >= 0x30 && first <= 0x39 && isArrayIndexKey(key)) {
        hasArrayIndex = true;
        break;
      }
      if (index > 0 && compareKeys(keys[index - 1]!, key) > 0) {
        alreadySorted = false;
      }
    }
    if (hasArrayIndex) {
      const indexKeys: string[] = [];
      const stringKeys: string[] = [];
      for (const key of keys) {
        if (isArrayIndexKey(key)) indexKeys.push(key);
        else stringKeys.push(key);
      }
      indexKeys.sort((left, right) => Number(left) - Number(right));
      stringKeys.sort(compareKeys);
      keys.length = 0;
      for (const key of indexKeys) keys.push(key);
      for (const key of stringKeys) keys.push(key);
    } else if (!alreadySorted) {
      keys.sort(compareKeys);
    }
  }

  let out = "{";
  let emitted = false;
  for (let index = 0; index < keyCount; index += 1) {
    const key = keys[index]!;
    const serialized = serializeStableValue(record[key], compareKeys);
    if (serialized === undefined) continue;
    if (emitted) out += ",";
    out += `${JSON.stringify(key)}:${serialized}`;
    emitted = true;
  }
  return `${out}}`;
}

function sortStableWith(
  value: unknown,
  compareKeys: (left: string, right: string) => number,
): unknown {
  if (Array.isArray(value)) return value.map((item) => sortStableWith(item, compareKeys));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => compareKeys(left, right))
      .map(([key, item]) => [key, sortStableWith(item, compareKeys)]),
  );
}

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
