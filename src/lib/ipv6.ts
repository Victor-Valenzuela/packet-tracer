import type { IpVersion, Topology } from "./types";

/** IPv6 helpers. Addresses are handled as unsigned 128-bit integers (BigInt). */

const ZERO = BigInt(0);
const ONE = BigInt(1);
const ALL = (ONE << BigInt(128)) - ONE;

export const ipVersion = (t: Pick<Topology, "ipVersion">): IpVersion => t.ipVersion ?? "v4";
export const usesV4 = (t: Pick<Topology, "ipVersion">) => ipVersion(t) !== "v6";
export const usesV6 = (t: Pick<Topology, "ipVersion">) => ipVersion(t) !== "v4";

/** Parses "2001:db8::1" (no prefix, no zone, no embedded IPv4). */
export function parseIp6(s: string | undefined): bigint | null {
  const t = (s ?? "").trim();
  if (!t || /[^0-9a-fA-F:]/.test(t)) return null;
  const halves = t.split("::");
  if (halves.length > 2) return null;
  const split = (x: string) => (x === "" ? [] : x.split(":"));
  const head = split(halves[0]);
  const tail = halves.length === 2 ? split(halves[1]) : [];
  let groups: string[];
  if (halves.length === 1) {
    if (head.length !== 8) return null;
    groups = head;
  } else {
    if (head.length + tail.length > 7) return null;
    groups = [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail];
  }
  let v = ZERO;
  for (const g of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    v = (v << BigInt(16)) | BigInt(parseInt(g, 16));
  }
  return v;
}

/** Eight 16-bit groups of an address. */
const groupsOf = (v: bigint): number[] =>
  Array.from({ length: 8 }, (_, i) => Number((v >> BigInt(16 * (7 - i))) & BigInt(0xffff)));

/** Compressed, upper-case form: 2001:DB8:10::1. */
export function fmtIp6(v: bigint): string {
  const g = groupsOf(v);
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (g[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen) {
      bestStart = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = (n: number) => n.toString(16).toUpperCase();
  if (bestLen < 2) return g.map(hex).join(":");
  const left = g.slice(0, bestStart).map(hex).join(":");
  const right = g.slice(bestStart + bestLen).map(hex).join(":");
  return `${left}::${right}`;
}

export interface Cidr6 {
  ip: bigint;
  prefix: number;
  net: bigint;
}

export const mask6 = (prefix: number): bigint => (prefix <= 0 ? ZERO : (ALL << BigInt(128 - prefix)) & ALL);

/** Parses "2001:db8:10::1/64". The prefix is mandatory. */
export function parseCidr6(s: string | undefined): Cidr6 | null {
  const t = (s ?? "").trim();
  const [a, p, ...rest] = t.split("/");
  if (rest.length || p === undefined || !/^\d{1,3}$/.test(p)) return null;
  const prefix = Number(p);
  const ip = parseIp6(a);
  if (ip === null || prefix < 1 || prefix > 128) return null;
  return { ip, prefix, net: ip & mask6(prefix) };
}

/** "2001:DB8:10::/64" */
export const key6 = (c: Cidr6) => `${fmtIp6(c.net)}/${c.prefix}`;
/** "2001:DB8:10::1/64" */
export const text6 = (c: Cidr6) => `${fmtIp6(c.ip)}/${c.prefix}`;
export const inSameNet6 = (c: Cidr6, ip: bigint) => (ip & mask6(c.prefix)) === c.net;

/** fe80::/10 */
export const isLinkLocal6 = (ip: bigint) => ip >> BigInt(118) === BigInt(0x3fa);
/** ff00::/8 */
export const isMulticast6 = (ip: bigint) => ip >> BigInt(120) === BigInt(0xff);

export interface Eui64 {
  /** The MAC address as six bytes, upper-case hex. */
  mac: string[];
  /** After inserting FF FE in the middle. */
  inserted: string[];
  /** Interface identifier with the U/L bit inverted: "021A:2BFF:FE3C:4D5E". */
  iid: string;
  firstByteBefore: string;
  firstByteAfter: string;
  /** Prefix + identifier, when a /64 prefix was given. */
  address?: string;
}

/** Modified EUI-64: MAC address to interface identifier (and, with a /64 prefix, to a full address). */
export function eui64(macText: string, prefixText?: string): Eui64 | null {
  const hex = macText.replace(/[^0-9a-fA-F]/g, "");
  if (hex.length !== 12 || /[^0-9a-fA-F:.\-\s]/.test(macText)) return null;
  const mac = hex.toUpperCase().match(/../g)!;
  const first = parseInt(mac[0], 16);
  const flipped = (first ^ 0x02).toString(16).toUpperCase().padStart(2, "0");
  const bytes = [flipped, mac[1], mac[2], "FF", "FE", mac[3], mac[4], mac[5]];
  const iid = [0, 2, 4, 6].map((i) => bytes[i] + bytes[i + 1]).join(":");
  let address: string | undefined;
  if (prefixText?.trim()) {
    const raw = prefixText.trim().replace(/\/64$/, "");
    const p = parseIp6(raw);
    if (p !== null && (p & ((ONE << BigInt(64)) - ONE)) === ZERO) {
      address = fmtIp6(p | BigInt("0x" + bytes.join("")));
    }
  }
  return {
    mac,
    inserted: [mac[0], mac[1], mac[2], "FF", "FE", mac[3], mac[4], mac[5]],
    iid,
    firstByteBefore: mac[0],
    firstByteAfter: flipped,
    address,
  };
}
