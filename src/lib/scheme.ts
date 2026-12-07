import { modelById } from "./catalog";
import { usesV4, usesV6 } from "./ipv6";
import type { Device, PortCfg, Scheme, SubIf, Topology } from "./types";

export const schemeOf = (t: Topology): Scheme => t.scheme ?? "advanced";

const mapPorts = (ports: Device["ports"], f: (c: PortCfg) => PortCfg): Device["ports"] =>
  Object.fromEntries(Object.entries(ports).map(([p, c]) => [p, f(c)]));

/**
 * Builds the topology that analysis and command generation actually use.
 * The stored topology keeps the data of every scheme (router subinterfaces AND
 * switch SVIs / routed ports); this picks the ones that apply to the chosen scheme.
 */
export function applyScheme(t: Topology): Topology {
  const scheme = schemeOf(t);
  const devices = t.devices.map((d): Device => {
    if (d.kind === "router") {
      if (scheme === "roas") {
        // A port with subinterfaces is a trunk toward a switch: its plain IP is not used.
        return {
          ...d,
          ports: mapPorts(d.ports, (c) => {
            if (!c.subifs?.length) return c;
            const { ip: _ip, ip6: _ip6, ll6: _ll6, dhcp6: _dhcp6, ...rest } = c;
            return rest;
          }),
        };
      }
      if (scheme === "core") {
        return {
          ...d,
          ports: mapPorts(d.ports, (c) => {
            const { subifs: _subifs, ...rest } = c;
            return rest;
          }),
        };
      }
      return d;
    }
    if (d.kind === "switch" && modelById(d.model).layer3) {
      if (scheme === "roas") {
        // Multilayer switch behaving as a plain L2 switch.
        const { svis: _svis, ...rest } = d;
        return {
          ...rest,
          routingOff: true,
          ports: mapPorts(d.ports, (c) => {
            const { routed: _routed, ...r } = c;
            return r;
          }),
        };
      }
      return {
        ...d,
        ports: mapPorts(d.ports, (c) => (c.routed ? { ...c, mode: "routed" as const } : c)),
      };
    }
    return d;
  });
  return applyIpVersion({ ...t, devices });
}

const noV4Subs = (subs: SubIf[]): SubIf[] => subs.map((s) => ({ vlan: s.vlan, ip: "", ip6: s.ip6 }));
const noV6Subs = (subs: SubIf[]): SubIf[] => subs.map((s) => ({ vlan: s.vlan, ip: s.ip }));

/** IPv6-only: every IPv4 address and every IPv4 service is dropped. */
function stripV4(t: Topology): Topology {
  const devices = t.devices.map((d): Device => {
    const { mgmt: _mgmt, dhcpServer: _dhcpServer, ...rest } = d;
    return {
      ...rest,
      ports: mapPorts(d.ports, (c) => {
        const { ip: _ip, subifs, ...r } = c;
        return subifs ? { ...r, subifs: noV4Subs(subifs) } : r;
      }),
      ...(d.svis ? { svis: noV4Subs(d.svis) } : {}),
      ...(d.kind === "pc" || d.kind === "server" || d.kind === "wrouter" ? { ip: "", gateway: "", useDhcp: false } : {}),
      ...(d.edge ? { edge: { ...d.edge, enabled: false } } : {}),
    };
  });
  const { routing: _routing, policy: _policy, ...rest } = t;
  return { ...rest, devices, ...(t.redundancy ? { redundancy: { ...t.redundancy, hsrp: [] } } : {}) };
}

/** IPv4-only: IPv6 data stays in the saved topology but is ignored. */
function stripV6(t: Topology): Topology {
  const devices = t.devices.map((d): Device => {
    const { ip6: _ip6, gateway6: _gateway6, dns6: _dns6, ip6Auto: _ip6Auto, ip6Static: _ip6Static, dhcp6: _dhcp6, ...rest } = d;
    return {
      ...rest,
      ports: mapPorts(d.ports, (c) => {
        const { ip6: _a, ll6: _b, dhcp6: _c, subifs, ...r } = c;
        return subifs ? { ...r, subifs: noV6Subs(subifs) } : r;
      }),
      ...(d.svis ? { svis: noV6Subs(d.svis) } : {}),
    };
  });
  return { ...t, devices };
}

/** Keeps the data of the address family in use. "dual" keeps both. */
export function applyIpVersion(t: Topology): Topology {
  if (usesV4(t) && usesV6(t)) return t;
  return usesV4(t) ? stripV6(t) : stripV4(t);
}

/**
 * Upgrades data saved by earlier versions, where a routed port was `mode: "routed"`.
 */
export function normalize(t: Topology): Topology {
  return {
    ...t,
    devices: t.devices.map((d) => ({
      ...d,
      ports: mapPorts(d.ports, (c) => {
        if (c.mode !== "routed") return c;
        return { ...c, mode: "access" as const, routed: true };
      }),
    })),
  };
}
