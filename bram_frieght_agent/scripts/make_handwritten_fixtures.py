# Generates HAND-AUTHORED Shipment Reader fixtures for the 9 inbox emails (used until `npm run record`
# replaces them with live Claude output). Every evidence_text is a verbatim quote from the email/slip.
import json, os
NAMES = ["pickup_address","pickup_date","pickup_time_window","delivery_address","delivery_date","cargo_description",
         "pallets","gross_weight","net_weight","tare_weight","po_number","other_reference","driver_notes","handling_requirements"]
def F(value, raw=None, ev=None, status="clear", earlier=False, deferred=False, page=None):
    return {"value": value, "raw_text": raw if raw is not None else value, "evidence_text": ev if ev is not None else value,
            "read_status": status, "from_earlier_message": earlier, "deferred_to_attachment": deferred, "page": page}
NF = {"value": None, "raw_text": None, "evidence_text": None, "read_status": "not_found", "from_earlier_message": False, "deferred_to_attachment": False, "page": None}
def fields(**kw):
    return {n: kw.get(n, NF) for n in NAMES}
def email(is_booking, reqs, entity, hazards=(), urgency=(), nbt=None, thread=None):
    return {"is_booking_request": is_booking, "non_booking_type": nbt, "sender_entity": entity, "thread_note": thread,
            "hazard_mentions": [{"text": t, "is_negated": n} for t, n in hazards], "urgency_mentions": list(urgency),
            "requests": [{"label": l, "fields": f} for l, f in reqs]}
meta = {"model": "hand-authored", "promptVersion": "email-v1/attachment-v1", "recordedAt": "2026-12-19T16:10:00Z", "mode": "hand-authored (replace with npm run record)"}
ROT = "Waalhaven Oostzijde 88, 3087 BM Rotterdam, NL"
fx = {}
fx["email-01"] = email(True, [("Rotterdam -> Grosswallstadt", fields(
    pickup_date=F("2026-12-16", "Wednesday 2026-12-16", "Pickup: Wednesday 2026-12-16"),
    pickup_time_window=F("08:00-12:00", ev="2026-12-16, 08:00-12:00"),
    pickup_address=F(ROT),
    delivery_date=F("2026-12-17", "Thursday 2026-12-17", "Delivery: Thursday 2026-12-17"),
    delivery_address=F("Industriering 14, 63868 Grosswallstadt, DE"),
    cargo_description=F("bottled mineral water", ev="12 pallets of bottled mineral water"),
    pallets=F("12", "12 pallets", "12 pallets of bottled mineral water"),
    gross_weight=F("8,400 kg", "8,400 kg gross", "8,400 kg gross"),
    driver_notes=F("Tail lift required at delivery (no loading ramp on site).", "tail lift required at delivery (no loading ramp on site)", "Note for driver: tail lift required at delivery (no loading ramp on site)"),
))], "Kestrel Beverages BV")
def k2(dest, pal, kg, evd):
    return fields(
        pickup_date=F("2026-12-17", "Thursday 2026-12-17", "collecting on Thursday 2026-12-17"),
        pickup_address=F(ROT),
        delivery_date=F("2026-12-18", ev=evd),
        delivery_address=F(dest),
        cargo_description=F("bottled mineral water", ev=f"{pal} pallets of bottled mineral water"),
        pallets=F(str(pal), f"{pal} pallets", f"{pal} pallets of bottled mineral water"),
        gross_weight=F(kg, kg, f"{pal} pallets of bottled mineral water, {kg}"))
fx["email-02"] = email(True, [
    ("Truck 1 – Frankfurt", k2("Hanauer Landstrasse 291, 60314 Frankfurt am Main, DE", 14, "9,800 kg", "Delivery: 2026-12-18 at Hanauer Landstrasse 291")),
    ("Truck 2 – Brussels", k2("Avenue du Port 86C, 1000 Brussels, BE", 10, "7,000 kg", "Delivery: 2026-12-18 at Avenue du Port 86C")),
], "Kestrel Beverages BV")
fx["email-03"] = email(True, [("Final schedule (Mon 14 Dec)", fields(
    pickup_date=F("2026-12-18", "2026-12-18 (07:00-11:00)", "Pickup: 2026-12-18 (07:00-11:00)"),
    pickup_time_window=F("07:00-11:00", ev="2026-12-18 (07:00-11:00)"),
    pickup_address=F("Scheldelaan 410, 2040 Antwerp, BE"),
    delivery_date=F("2026-12-19", ev="Delivery: 2026-12-19 at Rue de l'Industrie 44"),
    delivery_address=F("Rue de l'Industrie 44, 59000 Lille, FR"),
    cargo_description=F("polymer resin pellets", ev="16 pallets of polymer resin pellets, 12,400 kg"),
    pallets=F("16", "16 pallets", "Cargo unchanged: 16 pallets"),
    gross_weight=F("12,400 kg", "12,400 kg", "16 pallets of polymer resin pellets, 12,400 kg."),
    driver_notes=F("Security desk will text the gate PIN to the driver before arrival.", ev="Our security desk will text the gate PIN to the driver before arrival"),
    po_number=F("PO-88412", "purchase order PO-88412", "Please put our purchase order PO-88412 on the booking paperwork", earlier=True),
))], "Veldman Polymers Manufacturing BV", thread="Used the latest message (Mon 14 Dec, 'final schedule'): pickup 2026-12-18, delivery Lille 2026-12-19. Earlier versions (Lyon, 16/17 Dec) ignored. PO only appears in the original 10 Dec message.")
fx["email-04"] = email(True, [("Malmö -> Hamburg", fields(
    pickup_date=F("2026-12-16", ev="Pickup: 2026-12-16 at Terminalgatan 18"),
    pickup_address=F("Terminalgatan 18, 211 24 Malmö, SE"),
    delivery_address={**NF, "raw_text": "our Hamburg project site", "evidence_text": "our Hamburg project site"},
    cargo_description=F("flat-pack kitchen cabinets", ev="6 pallets of flat-pack kitchen cabinets"),
    pallets=F("6", "6 pallets", "6 pallets of flat-pack kitchen cabinets"),
    gross_weight=F("2,100 kg", "2,100 kg total", "(2,100 kg total)"),
))], "Solberg Kitchens AB")
fx["email-05"] = email(False, [], "Veldman Polymers Manufacturing BV", nbt="payment reminder (accounts receivable)")
fx["email-06"] = email(True, [("Dortmund -> Stuttgart", fields(
    pickup_date=F("2026-12-17", ev="Pickup: 2026-12-17 at Westfalendamm 190"),
    pickup_time_window=F("from 06:00", ev="(from 06:00)"),
    pickup_address=F("Westfalendamm 190, 44141 Dortmund, DE"),
    delivery_date=F("2026-12-18", ev="Delivery: 2026-12-18 at Heilbronner Strasse 86"),
    delivery_address=F("Heilbronner Strasse 86, 70191 Stuttgart, DE"),
    cargo_description=F("industrial backup battery units (lithium-ion, UN 3481)", ev="24 pallets of industrial backup battery units (lithium-ion, UN 3481)"),
    pallets=F("24", "24 pallets", "24 pallets of industrial backup battery units"),
    gross_weight=F("25.4 t", "25.4 t gross", "25.4 t gross"),
    driver_notes=F("The consignee receiving bay closes at 15:00.", ev="The consignee receiving bay closes at 15:00."),
))], "Alder Industrial Components GmbH", hazards=[("lithium-ion, UN 3481", False)])
fx["email-07"] = email(True, [("Bremen -> Hanover", fields(
    pickup_date=F("2026-12-15", ev="Pickup: 2026-12-15, 07:00-10:00"),
    pickup_time_window=F("07:00-10:00", ev="2026-12-15, 07:00-10:00"),
    pickup_address=F("Am Wall 112, 28195 Bremen, DE"),
    delivery_date=F("2026-12-16", ev="Delivery: 2026-12-16 at Vahrenwalder Strasse 205"),
    delivery_address=F("Vahrenwalder Strasse 205, 30165 Hanover, DE"),
    cargo_description=F("ceramic floor tiles", ev="18 pallets of ceramic floor tiles"),
    pallets=F("18", "18 pallets", "18 pallets of ceramic floor tiles"),
    gross_weight=F("16,200 kg", ev="18 pallets of ceramic floor tiles, 16,200 kg"),
))], "Harborstone Tiles GmbH", urgency=["URGENT", "tomorrow morning", "Please confirm ASAP"])
fx["email-08"] = email(True, [("Re-send: Rotterdam -> Düsseldorf", fields(
    pickup_date=F("15 Dec 2026", ev="Pickup: 15 Dec 2026, 08:00-12:00"),
    pickup_time_window=F("08:00-12:00", ev="15 Dec 2026, 08:00-12:00"),
    pickup_address=F("Waalhaven Oostzijde 88, 3087 BM Rotterdam"),
    delivery_date=F("16 Dec 2026", ev="Delivery: 16 Dec 2026 at Gewerbestr. 19"),
    delivery_address=F("Gewerbestr. 19, 40235 Düsseldorf"),
    cargo_description=F("sparkling water", ev="15 pallets of sparkling water"),
    pallets=F("15", "15 pallets", "15 pallets of sparkling water"),
    gross_weight=F("10,500 kg", ev="15 pallets of sparkling water, 10,500 kg"),
))], "Kestrel Beverages BV")
D = lambda: {**NF, "deferred_to_attachment": True}
fx["email-09"] = email(True, [("Cologne -> Strasbourg", fields(
    pickup_date=F("2026-12-17", ev="Pickup: 2026-12-17, 08:00-12:00"),
    pickup_time_window=F("08:00-12:00", ev="2026-12-17, 08:00-12:00"),
    pickup_address=F("Industriestrasse 52, 50735 Cologne, DE"),
    delivery_date=F("2026-12-18", ev="Delivery: 2026-12-18 at Rue de la Gare 14"),
    delivery_address=F("Rue de la Gare 14, 67000 Strasbourg, FR"),
    cargo_description=D(), pallets=D(), gross_weight=D(), handling_requirements=D(),
))], "Rhenish Packaging GmbH")
transcript = """WAREHOUSE LOADING SLIP / SCALE TICKET
SLIP NO: SLIP-4821
RHENISH PACKAGING GMBH · COLOGNE DOCK 4
WEIGHED: 2026-12-14 08:42
SHIPPER
Rhenish Packaging GmbH
Industriestrasse 52, 50735 Cologne, DE
DISPATCH REFERENCE
RP-OUT-2026-1217-B
Destination: Strasbourg, FR
CARGO DESCRIPTION   UNITS   GROSS WEIGHT
Corrugated cardboard cartons
(stretch-wrapped, non-hazardous)
11 EUR pallets
4,620 kg
SCALE TICKET SUMMARY
Total Pallets: 11 EUR pallets
Total Gross Weight: 4,620 kg (Tare 275 kg / Net 4,345 kg)
HANDLING NOTE FOR CARRIER
Keep dry — tarpaulin trailer required.
Checked by: [name] (Dock 4) · Scale ID: KGN-SC-09"""
P = lambda *a, **k: F(*a, page=1, **k)
slip = {"document_type": "warehouse loading slip / scale ticket", "transcript": transcript,
        "hazard_mentions": [{"text": "non-hazardous", "is_negated": True}],
        "unreadable_regions": [],
        "fields": fields(
            pickup_address=P("Industriestrasse 52, 50735 Cologne, DE"),
            delivery_address=P("Strasbourg, FR", ev="Destination: Strasbourg, FR"),
            cargo_description=P("Corrugated cardboard cartons", "Corrugated cardboard cartons (stretch-wrapped, non-hazardous)", "Corrugated cardboard cartons"),
            pallets=P("11", "11 EUR pallets", "Total Pallets: 11 EUR pallets"),
            gross_weight=P("4,620 kg", "Total Gross Weight: 4,620 kg", "Total Gross Weight: 4,620 kg"),
            net_weight=P("4,345 kg", "Net 4,345 kg", "Net 4,345 kg"),
            tare_weight=P("275 kg", "Tare 275 kg", "Tare 275 kg"),
            other_reference=P("RP-OUT-2026-1217-B", "DISPATCH REFERENCE RP-OUT-2026-1217-B", "RP-OUT-2026-1217-B"),
            handling_requirements=P("Keep dry — tarpaulin trailer required.", ev="Keep dry — tarpaulin trailer required."),
        )}
out = "evals/fixtures"
os.makedirs(out, exist_ok=True)
for k, v in fx.items():
    data = {"meta": meta, "email": v, "attachments": {"slip-4821.png": slip} if k == "email-09" else {}}
    json.dump(data, open(f"{out}/{k}.json", "w"), indent=2, ensure_ascii=False)
print("wrote", len(fx))
