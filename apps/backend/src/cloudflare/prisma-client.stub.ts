// Zero-WASM pure-JavaScript replacement for `@prisma/client` and `@prisma/adapter-pg`
// bundled into the Cloudflare Worker via `wrangler.jsonc` aliases.
// All runtime database operations run directly over `pg.Pool` (`$queryRaw`, `$executeRaw`, `runPgTransaction`).

const DECIMAL_BRAND = Symbol.for('iwm.prisma.decimal');

export class Decimal {
  readonly [DECIMAL_BRAND] = true;
  private readonly raw: string;

  constructor(value: string | number | bigint | Decimal) {
    if (value instanceof Decimal) {
      this.raw = value.raw;
    } else if (typeof value === 'bigint') {
      this.raw = value.toString();
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        throw new Error(`Invalid Decimal number: ${value}`);
      }
      this.raw = String(value);
    } else {
      const trimmed = String(value).trim();
      if (!trimmed) {
        throw new Error('Invalid empty Decimal string');
      }
      this.raw = trimmed;
    }
  }

  static isDecimal(value: unknown): value is Decimal {
    return (
      value instanceof Decimal ||
      (typeof value === 'object' &&
        value !== null &&
        (DECIMAL_BRAND in value ||
          (typeof (value as { toFixed?: unknown }).toFixed === 'function' &&
            typeof (value as { toNumber?: unknown }).toNumber === 'function' &&
            'd' in value &&
            'e' in value &&
            's' in value)))
    );
  }

  toNumber(): number {
    return Number(this.raw);
  }

  toString(): string {
    return this.raw;
  }

  toJSON(): string {
    return this.raw;
  }

  toFixed(digits?: number): string {
    return digits === undefined ? this.raw : Number(this.raw).toFixed(digits);
  }

  valueOf(): number {
    return Number(this.raw);
  }

  [Symbol.toPrimitive](hint: 'number' | 'string' | 'default'): number | string {
    return hint === 'string' ? this.raw : Number(this.raw);
  }
}

export class Sql {
  readonly strings: readonly string[];
  readonly values: readonly unknown[];

  constructor(rawStrings: readonly string[], rawValues: readonly unknown[]) {
    if (rawStrings.length - 1 !== rawValues.length) {
      if (rawStrings.length === 0) {
        throw new TypeError('Expected at least 1 string');
      }
      throw new TypeError(
        `Expected ${rawStrings.length} strings to have ${rawStrings.length - 1} values`,
      );
    }

    const strings: string[] = [];
    const values: unknown[] = [];

    let current = rawStrings[0] ?? '';
    for (let i = 0; i < rawValues.length; i += 1) {
      const val = rawValues[i];
      const nextStr = rawStrings[i + 1] ?? '';
      if (val instanceof Sql) {
        current += val.strings[0] ?? '';
        for (let j = 0; j < val.values.length; j += 1) {
          strings.push(current);
          values.push(val.values[j]);
          current = val.strings[j + 1] ?? '';
        }
        current += nextStr;
      } else {
        strings.push(current);
        values.push(val);
        current = nextStr;
      }
    }
    strings.push(current);

    this.strings = strings;
    this.values = values;
  }

  get sql(): string {
    let out = this.strings[0] ?? '';
    for (let i = 1; i < this.strings.length; i += 1) {
      out += `?${this.strings[i]}`;
    }
    return out;
  }

  get text(): string {
    let out = this.strings[0] ?? '';
    for (let i = 1; i < this.strings.length; i += 1) {
      out += `$${i}${this.strings[i]}`;
    }
    return out;
  }
}

export function sql(strings: TemplateStringsArray | readonly string[], ...values: unknown[]): Sql {
  return new Sql(strings, values);
}

export function raw(value: string): Sql {
  return new Sql([value], []);
}

export const empty = new Sql([''], []);

export function join(values: readonly unknown[], separator = ',', prefix = '', suffix = ''): Sql {
  if (values.length === 0) {
    throw new TypeError(
      'Expected `join([])` to be called with an array of multiple elements, but got an empty array',
    );
  }
  const strings: string[] = [prefix];
  for (let i = 1; i < values.length; i += 1) {
    strings.push(separator);
  }
  strings.push(suffix);
  return new Sql(strings, values);
}

export class PrismaClientKnownRequestError extends Error {
  code: string;
  meta?: Record<string, unknown>;
  clientVersion: string;

  constructor(
    message: string,
    options: { code: string; clientVersion?: string; meta?: Record<string, unknown> },
  ) {
    super(message);
    this.name = 'PrismaClientKnownRequestError';
    this.code = options.code;
    this.clientVersion = options.clientVersion ?? '0.0.0-zero-wasm';
    this.meta = options.meta;
  }
}

export const DbNull = Symbol.for('prisma.dbNull');
export const JsonNull = Symbol.for('prisma.jsonNull');
export const AnyNull = Symbol.for('prisma.anyNull');

export const Prisma = {
  Sql,
  Decimal,
  sql,
  raw,
  empty,
  join,
  PrismaClientKnownRequestError,
  DbNull,
  JsonNull,
  AnyNull,
};

export class PrismaClient {
  constructor() {
    throw new Error(
      'PrismaClient ORM (WASM) is disabled in Cloudflare Workers. Use pg.Pool via $queryRaw/$executeRaw/runPgTransaction.',
    );
  }
}

export class PrismaPg {
  constructor() {
    throw new Error('PrismaPg adapter is disabled in Cloudflare Workers. Use pg.Pool directly.');
  }
}
