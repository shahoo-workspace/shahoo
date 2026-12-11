/** Network bucket key for an IP: the /24 of IPv4 (also IPv4-mapped IPv6), the /64 of IPv6. */
export function ipNetworkKey(ip: string): string {
  const value = ip.trim().toLowerCase();
  const v4 = value.match(/^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `v4:${v4[1]}.${v4[2]}.${v4[3]}`;
  if (!value.includes(":")) return `raw:${value}`;
  const [head, tail = ""] = value.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = value.includes("::")
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right]
    : left;
  return `v6:${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}`;
}
