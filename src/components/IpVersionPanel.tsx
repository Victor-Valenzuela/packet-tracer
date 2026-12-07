import { useState } from "react";
import { fmt, type Dict } from "../i18n";
import { eui64, ipVersion } from "../lib/ipv6";
import type { IpVersion, Topology } from "../lib/types";

interface Props {
  topo: Topology;
  setTopo: (f: (t: Topology) => Topology) => void;
  t: Dict;
}

const inputCls =
  "bg-black/40 border border-white/10 rounded px-2 py-1 text-sm font-mono text-blue-100 outline-none focus:border-blue-500";

/** Which address family the network uses, and a calculator for the interface identifier SLAAC builds. */
export default function IpVersionPanel({ topo, setTopo, t }: Props) {
  const tv = t.ipver;
  const ver = ipVersion(topo);
  const [mac, setMac] = useState("");
  const [prefix, setPrefix] = useState("");
  const result = mac.trim() ? eui64(mac, prefix) : null;
  const desc = { v4: tv.descV4, v6: tv.descV6, dual: tv.descDual }[ver];

  return (
    <div className="mb-8 p-6 bg-slate-900 rounded-3xl border border-white/5">
      <h3 className="mb-2 text-lg font-bold text-blue-400 uppercase italic">{tv.title}</h3>
      <p className="mb-4 text-sm text-slate-400 italic">{tv.intro}</p>
      <div className="flex flex-wrap gap-2 p-1 mb-4 bg-white/5 rounded-lg border border-white/10 w-fit" role="radiogroup">
        {(["v4", "v6", "dual"] as IpVersion[]).map((k) => (
          <button
            key={k}
            role="radio"
            aria-checked={ver === k}
            onClick={() => setTopo((cur) => ({ ...cur, ipVersion: k }))}
            className={`px-4 py-2 text-[11px] font-bold rounded uppercase tracking-tighter transition-all ${
              ver === k ? "bg-blue-500/20 text-blue-400" : "text-slate-500 hover:text-white"
            }`}
          >
            {tv[k]}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-300">{desc}</p>

      {ver !== "v4" && (
        <details className="mt-5 p-4 rounded-xl bg-black/30 border border-white/5">
          <summary className="text-sm font-bold tracking-widest text-slate-200 uppercase cursor-pointer">{tv.eui.title}</summary>
          <p className="mt-3 mb-3 text-sm text-slate-400">{tv.eui.help}</p>
          <div className="flex flex-wrap gap-4">
            <label className="text-xs text-slate-400">
              <span className="block mb-1 uppercase tracking-widest">{tv.eui.mac}</span>
              <input className={`${inputCls} w-56`} placeholder="00:1A:2B:3C:4D:5E" value={mac} onChange={(e) => setMac(e.target.value)} />
            </label>
            <label className="text-xs text-slate-400">
              <span className="block mb-1 uppercase tracking-widest">{tv.eui.prefix}</span>
              <input className={`${inputCls} w-56`} placeholder="2001:DB8:10::/64" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
            </label>
          </div>
          {mac.trim() && !result && <p className="mt-3 text-sm text-amber-300 italic">{tv.eui.invalid}</p>}
          {result && (
            <dl className="mt-4 space-y-2 text-sm">
              <div>
                <dt className="text-xs uppercase tracking-widest text-slate-500">{tv.eui.mac1}</dt>
                <dd className="font-mono text-blue-100">{result.mac.join(":")}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-slate-500">{tv.eui.step2}</dt>
                <dd className="font-mono text-blue-100">{result.inserted.join(":")}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-slate-500">
                  {fmt(tv.eui.step3, { a: result.firstByteBefore, b: result.firstByteAfter })}
                </dt>
                <dd className="font-mono text-blue-100">{result.iid}</dd>
              </div>
              {result.address && (
                <div>
                  <dt className="text-xs uppercase tracking-widest text-slate-500">{tv.eui.addr}</dt>
                  <dd className="font-mono text-emerald-300">{result.address}</dd>
                </div>
              )}
            </dl>
          )}
        </details>
      )}
    </div>
  );
}
