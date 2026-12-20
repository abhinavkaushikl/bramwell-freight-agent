"""Generates banner-{dark,light}.svg, the animated logistics banner at the top of the README.

Usage (from the repository root): python3 docs/assets/make_banner.py docs/assets


A truck drives along a road through the booking pipeline, waits at a barrier until a person
approves, then delivers to the RouteGrid depot. Escalations branch off to Pieter.
Pure SVG + CSS keyframes (works inside <img> on GitHub), honours prefers-reduced-motion
(the static state is the finished journey).
"""
import sys
from pathlib import Path

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

LOOP = 12  # seconds
SANS = "Inter, 'Segoe UI', -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif"
MONO = "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace"

THEMES = {
    "dark": dict(
        bg1="#0d1117", bg2="#141a26", border="#273042", title="#f3f4f6", sub="#9aa4b2",
        road="#1c2330", roadEdge="#323c4e", dash="#5a6478", label="#d6dae1", muted="#6f7a8b",
        accent="#8b7cf6", accentSoft="#c4b5fd", ok="#34d399", warn="#f5a524", gate="#ef4444",
        depot="#222a38", depotLine="#5a6478", glow="0.55",
    ),
    "light": dict(
        bg1="#fbfaf7", bg2="#f3f0e9", border="#e4ded2", title="#1f2328", sub="#57606a",
        road="#e6e1d6", roadEdge="#cfc7b8", dash="#ffffff", label="#30363d", muted="#8a8f98",
        accent="#6d4aff", accentSoft="#a78bfa", ok="#1a7f5a", warn="#b45309", gate="#d1242f",
        depot="#ece7dc", depotLine="#a39b8b", glow="0.35",
    ),
}

ROAD_Y = 200
# (x, label, sublabel, lit-at percent)
STATIONS = [
    (110, "inbox", "emails + slip photo", 6.6),
    (290, "read", "Claude text + vision", 18.1),
    (470, "SOP checks", "§1–7, all failures", 29.6),
    (650, "duplicates", "snapshot + ledger", 41.1),
]
APPROVE_X = 842
DEPOT_X = 1060


def pct(p):
    return f"{p:.2f}%"


def build(name, c):
    css = []
    # Road centre dashes always roll (the "moving" feel).
    css.append("@keyframes roll{from{stroke-dashoffset:0}to{stroke-dashoffset:-48}}")
    # Truck journey: drive to the barrier, wait for approval, drive to the depot, fade, repeat.
    css.append(
        "@keyframes drive{"
        f"0%{{transform:translateX(70px);opacity:0}}"
        f"4%{{transform:translateX(70px);opacity:1}}"
        f"46%{{transform:translateX(726px);opacity:1}}"
        f"56%{{transform:translateX(726px);opacity:1}}"
        f"78%{{transform:translateX(990px);opacity:1}}"
        f"92%{{transform:translateX(990px);opacity:1}}"
        f"97%,100%{{transform:translateX(990px);opacity:0}}}}"
    )
    # Station lights.
    for i, (_, _, _, t) in enumerate(STATIONS):
        css.append(
            f"@keyframes lit{i}{{0%,{pct(t)}{{opacity:0}}{pct(t + 2)}{{opacity:1}}92%{{opacity:1}}97%,100%{{opacity:0}}}}"
        )
    # Escalation spur draws when the truck passes SOP checks.
    css.append(
        "@keyframes spur{0%,29.6%{stroke-dashoffset:100;opacity:0}30.5%{opacity:1}36%{stroke-dashoffset:0;opacity:1}"
        "92%{stroke-dashoffset:0;opacity:1}97%,100%{stroke-dashoffset:0;opacity:0}}"
    )
    css.append(
        "@keyframes spurnode{0%,35%{opacity:0}37%{opacity:1}92%{opacity:1}97%,100%{opacity:0}}"
    )
    # Barrier arm lifts once a person approves.
    css.append(
        "@keyframes boom{0%,50%{transform:rotate(0deg)}55%{transform:rotate(78deg)}"
        "76%{transform:rotate(78deg)}80%,100%{transform:rotate(0deg)}}"
    )
    css.append(
        "@keyframes approve{0%,49%{opacity:0}51%{opacity:1}92%{opacity:1}97%,100%{opacity:0}}"
    )
    css.append(
        "@keyframes booked{0%,78%{opacity:0;transform:translateY(6px)}81%{opacity:1;transform:translateY(0)}"
        "92%{opacity:1;transform:translateY(0)}97%,100%{opacity:0;transform:translateY(0)}}"
    )
    css.append("@keyframes fadein{from{opacity:0}to{opacity:1}}")
    # Reduced motion: no animation; the base (static) state shows the finished journey.
    css.append(
        "@media (prefers-reduced-motion: reduce){[style*='animation'],.anim{animation:none !important}}"
    )
    style = "".join(css)

    A = lambda kf, extra="": f"animation:{kf} {LOOP}s linear infinite{extra}"

    parts = []
    parts.append(
        f'<svg viewBox="0 0 1200 320" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="t d">'
        f'<title id="t">Bramwell Freight · AI Booking Agent</title>'
        f'<desc id="d">A truck carries a booking request along a road: it leaves the inbox, the Shipment Reader '
        f'(Claude, text and vision) reads the email, SOP checks and the duplicate check run, escalations branch off '
        f'to Pieter, the truck waits at a barrier until a person approves, then delivers to the RouteGrid depot, '
        f'where the booking is confirmed only with a RouteGrid booking ID.</desc>'
        f"<style>{style}</style>"
        f'<defs><linearGradient id="bg-{name}" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{c["bg1"]}"/><stop offset="1" stop-color="{c["bg2"]}"/></linearGradient>'
        f'<radialGradient id="halo-{name}"><stop offset="0" stop-color="{c["accent"]}" stop-opacity="{c["glow"]}"/>'
        f'<stop offset="1" stop-color="{c["accent"]}" stop-opacity="0"/></radialGradient>'
        f'<radialGradient id="halo-ok-{name}"><stop offset="0" stop-color="{c["ok"]}" stop-opacity="{c["glow"]}"/>'
        f'<stop offset="1" stop-color="{c["ok"]}" stop-opacity="0"/></radialGradient></defs>'
    )
    # Card
    parts.append(
        f'<rect x="1" y="1" width="1198" height="318" rx="14" fill="url(#bg-{name})" stroke="{c["border"]}"/>'
    )
    # Title + subtitle
    parts.append(
        f'<text x="44" y="60" font-family="{SANS}" font-size="30" font-weight="700" fill="{c["title"]}">'
        f"Bramwell Freight · AI Booking Agent</text>"
        f'<text x="44" y="90" font-family="{SANS}" font-size="16" fill="{c["sub"]}">'
        f"Morning booking emails become checked, explainable RouteGrid bookings, and a person approves every truck</text>"
    )
    # Road
    parts.append(
        f'<rect x="44" y="{ROAD_Y-14}" width="1000" height="28" rx="14" fill="{c["road"]}" stroke="{c["roadEdge"]}"/>'
        f'<line x1="60" y1="{ROAD_Y}" x2="1030" y2="{ROAD_Y}" stroke="{c["dash"]}" stroke-width="2" '
        f'stroke-dasharray="24 24" style="{A("roll").replace(f"{LOOP}s", "1.1s")}" class="anim"/>'
    )
    # Escalation spur (up-right from SOP checks) to Pieter
    sx = STATIONS[2][0]
    parts.append(
        f'<path d="M{sx} {ROAD_Y-14} C {sx} 150, {sx+40} 132, {sx+88} 132" fill="none" stroke="{c["warn"]}" '
        f'stroke-width="2.5" stroke-dasharray="6 6" pathLength="100" stroke-linecap="round" '
        f'style="{A("spur")}" class="anim"/>'
        f'<g style="{A("spurnode")}" class="anim">'
        f'<circle cx="{sx+96}" cy="132" r="8" fill="none" stroke="{c["warn"]}" stroke-width="2.5"/>'
        f'<text x="{sx+112}" y="128" font-family="{MONO}" font-size="13" font-weight="700" fill="{c["warn"]}">escalate → Pieter</text>'
        f'<text x="{sx+112}" y="145" font-family="{SANS}" font-size="12" fill="{c["muted"]}">credit hold · over 24 t · dangerous goods</text>'
        f"</g>"
    )
    # Stations
    for i, (x, label, sub, _) in enumerate(STATIONS):
        parts.append(
            f'<circle cx="{x}" cy="{ROAD_Y}" r="22" fill="url(#halo-{name})" style="{A(f"lit{i}")}" class="anim"/>'
            f'<circle cx="{x}" cy="{ROAD_Y}" r="8" fill="{c["bg1"]}" stroke="{c["accent"]}" stroke-width="2.5"/>'
            f'<circle cx="{x}" cy="{ROAD_Y}" r="3.5" fill="{c["accent"]}" style="{A(f"lit{i}")}" class="anim"/>'
            f'<text x="{x}" y="{ROAD_Y+38}" text-anchor="middle" font-family="{MONO}" font-size="13" font-weight="700" fill="{c["label"]}">{label}</text>'
            f'<text x="{x}" y="{ROAD_Y+55}" text-anchor="middle" font-family="{SANS}" font-size="12" fill="{c["muted"]}">{sub}</text>'
        )
    # Approval barrier (human gate)
    ax = APPROVE_X
    parts.append(
        f'<rect x="{ax-3}" y="{ROAD_Y-46}" width="6" height="34" rx="2" fill="{c["label"]}"/>'
        f'<g style="transform-origin:{ax}px {ROAD_Y-42}px;{A("boom")}" class="anim">'
        f'<rect x="{ax-48}" y="{ROAD_Y-45}" width="48" height="6" rx="3" fill="{c["gate"]}"/>'
        f'<rect x="{ax-38}" y="{ROAD_Y-45}" width="8" height="6" fill="#ffffff"/>'
        f'<rect x="{ax-20}" y="{ROAD_Y-45}" width="8" height="6" fill="#ffffff"/>'
        f"</g>"
        f'<text x="{ax}" y="{ROAD_Y+38}" text-anchor="middle" font-family="{MONO}" font-size="13" font-weight="700" fill="{c["label"]}">approve</text>'
        f'<text x="{ax}" y="{ROAD_Y+55}" text-anchor="middle" font-family="{SANS}" font-size="12" fill="{c["muted"]}">a person decides</text>'
        f'<g style="{A("approve")}" class="anim">'
        f'<circle cx="{ax+24}" cy="{ROAD_Y-30}" r="9" fill="{c["ok"]}"/>'
        f'<path d="M{ax+19.5} {ROAD_Y-30} l3 3 l6 -6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
        f"</g>"
    )
    # RouteGrid depot (warehouse)
    dx = DEPOT_X
    parts.append(
        f'<path d="M{dx} {ROAD_Y+14} V{ROAD_Y-40} L{dx+45} {ROAD_Y-66} L{dx+90} {ROAD_Y-40} V{ROAD_Y+14} Z" '
        f'fill="{c["depot"]}" stroke="{c["depotLine"]}" stroke-width="2" stroke-linejoin="round"/>'
        f'<rect x="{dx+22}" y="{ROAD_Y-22}" width="46" height="36" rx="2" fill="none" stroke="{c["depotLine"]}" stroke-width="2"/>'
        + "".join(
            f'<line x1="{dx+22}" y1="{ROAD_Y-22+k*9}" x2="{dx+68}" y2="{ROAD_Y-22+k*9}" stroke="{c["depotLine"]}" stroke-width="1.2"/>'
            for k in range(1, 4)
        )
        + f'<text x="{dx+45}" y="{ROAD_Y+38}" text-anchor="middle" font-family="{MONO}" font-size="13" font-weight="700" fill="{c["label"]}">RouteGrid</text>'
        f'<text x="{dx+45}" y="{ROAD_Y+55}" text-anchor="middle" font-family="{SANS}" font-size="12" fill="{c["muted"]}">booked = 201 + ID</text>'
        f'<g style="{A("booked")}" class="anim">'
        f'<circle cx="{dx+45}" cy="{ROAD_Y-90}" r="26" fill="url(#halo-ok-{name})"/>'
        f'<circle cx="{dx+45}" cy="{ROAD_Y-90}" r="11" fill="{c["ok"]}"/>'
        f'<path d="M{dx+39.5} {ROAD_Y-90} l4 4 l7.5 -7.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'
        f"</g>"
    )
    # Truck (drawn around x=0, wheels on the road), moved by the drive keyframes.
    # Base transform = finished journey (used when motion is reduced).
    t_body = (
        f'<rect x="-50" y="{ROAD_Y-40}" width="66" height="30" rx="3" fill="{c["accent"]}"/>'
        f'<text x="-17" y="{ROAD_Y-21}" text-anchor="middle" font-family="{MONO}" font-size="10" font-weight="700" fill="#ffffff">BRAMWELL</text>'
        f'<path d="M19 {ROAD_Y-10} V{ROAD_Y-32} H38 L48 {ROAD_Y-20} V{ROAD_Y-10} Z" fill="{c["accentSoft"]}"/>'
        f'<path d="M23 {ROAD_Y-29} H36 L42 {ROAD_Y-21} H23 Z" fill="{c["bg1"]}" opacity="0.85"/>'
        f'<rect x="-52" y="{ROAD_Y-11}" width="102" height="4" rx="2" fill="{c["label"]}" opacity="0.55"/>'
        + "".join(
            f'<circle cx="{wx}" cy="{ROAD_Y-4}" r="6" fill="{c["label"]}"/><circle cx="{wx}" cy="{ROAD_Y-4}" r="2.4" fill="{c["road"]}"/>'
            for wx in (-36, -20, 36)
        )
    )
    parts.append(
        f'<g style="transform:translateX(990px);{A("drive")}" class="anim"><g transform="translate(0 6)">{t_body}</g></g>'
    )
    # Legend + tech line
    ly = 292
    parts.append(
        f'<circle cx="50" cy="{ly-4}" r="4.5" fill="{c["accent"]}"/>'
        f'<text x="62" y="{ly}" font-family="{SANS}" font-size="12.5" fill="{c["muted"]}">deterministic checks</text>'
        f'<circle cx="202" cy="{ly-4}" r="4.5" fill="{c["gate"]}"/>'
        f'<text x="214" y="{ly}" font-family="{SANS}" font-size="12.5" fill="{c["muted"]}">human gate</text>'
        f'<circle cx="310" cy="{ly-4}" r="4.5" fill="{c["warn"]}"/>'
        f'<text x="322" y="{ly}" font-family="{SANS}" font-size="12.5" fill="{c["muted"]}">escalation, never auto-booked</text>'
        f'<circle cx="520" cy="{ly-4}" r="4.5" fill="{c["ok"]}"/>'
        f'<text x="532" y="{ly}" font-family="{SANS}" font-size="12.5" fill="{c["muted"]}">confirmed only with a RouteGrid ID</text>'
        f'<text x="1156" y="{ly}" text-anchor="end" font-family="{MONO}" font-size="12.5" fill="{c["muted"]}">'
        f"Claude · TypeScript · React · SQLite</text>"
    )
    parts.append("</svg>")
    return "".join(parts)


for name, colours in THEMES.items():
    (OUT / f"banner-{name}.svg").write_text(build(name, colours), encoding="utf-8")
    print("wrote", OUT / f"banner-{name}.svg")
