// Free OpenStreetMap map: site circles (allowed distance) and each person's last check-in.
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { sitePoint } from "@/lib/geo";

const COLORS = { on_site: "#059669", away: "#e11d48", left: "#6b7280", missing: "#d97706", expected: "#0284c7" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export default function FieldMap({ sites = [], rows = [], height = 360 }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { scrollWheelZoom: false, attributionControl: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    map.current.setView([22.5, 78.9], 4);
    return () => {
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (!map.current) return;
    layer.current.clearLayers();
    const bounds = [];
    sites.forEach((s) => {
      const p = sitePoint(s);
      if (!p) return;
      bounds.push([p.lat, p.lng]);
      L.circle([p.lat, p.lng], { radius: Number(s.radius) || 200, color: "#c2410c", weight: 1.5, fillOpacity: 0.08 }).addTo(layer.current).bindPopup(`<b>${esc(s.name)}</b><br>${esc(s.city || "")}`);
      L.circleMarker([p.lat, p.lng], { radius: 4, color: "#c2410c", fillOpacity: 1 }).addTo(layer.current);
    });
    rows.forEach((r) => {
      const c = r.last;
      if (!c || c.lat == null) return;
      bounds.push([c.lat, c.lng]);
      L.circleMarker([c.lat, c.lng], { radius: 8, color: "#fff", weight: 2, fillColor: COLORS[r.state] || "#334155", fillOpacity: 1 })
        .addTo(layer.current)
        .bindPopup(`<b>${esc(r.name)}</b><br>${esc(r.site.name)}<br>${c.kind === "out" ? "Checked out" : "Checked in"} ${esc(c.time)} · ${c.distance_m != null ? `${esc(c.distance_m)} m from site` : "no site point"}`);
    });
    if (bounds.length === 1) map.current.setView(bounds[0], 15);
    else if (bounds.length) map.current.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
    setTimeout(() => map.current?.invalidateSize(), 50);
  }, [sites, rows]);

  return <div ref={el} style={{ height }} className="z-0 w-full overflow-hidden rounded-xl border border-border bg-muted" role="region" aria-label="Map of sites and check-ins" />;
}
