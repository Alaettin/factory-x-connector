"""Katalog -> Vertrag -> Transfer (HttpData-PULL) -> Daten abholen, Connector gegen sich selbst.
Gibt keine Tokens oder Schluessel aus. Aufruf: python -I scripts/ende_zu_ende.py .env.sliplane https://fx-gateway.sliplane.app pf-181363-nameplate
Optional 4. Argument: DSP-Basis fuer den Connector selbst (lokal http://fx-gateway:8080).
Optional --pfad "/health?probe=1": wird an den EDR-Endpunkt angehaengt (Assets mit proxyPath)."""
import json, sys, time, urllib.request, urllib.error

PFAD = ""
if "--pfad" in sys.argv:
    i = sys.argv.index("--pfad")
    PFAD = sys.argv[i + 1]
    del sys.argv[i:i + 2]

env = {}
for z in open(sys.argv[1], encoding="utf-8"):
    if "=" in z and not z.startswith("#"):
        k, v = z.rstrip("\n").split("=", 1)
        env[k] = v.strip().strip("'\"")
BASIS, ASSET = sys.argv[2].rstrip("/"), sys.argv[3]
KEY, DID = env["MANAGEMENT_API_KEY"], env["PARTICIPANT_ID"]
DSP = (sys.argv[4].rstrip("/") if len(sys.argv) > 4 else BASIS) + "/api/v1/dsp/2025-1"
PROTOKOLL = "dataspace-protocol-http:2025-1"
CTX = {"@vocab": "https://w3id.org/edc/v0.0.1/ns/", "odrl": "http://www.w3.org/ns/odrl/2/"}


def api(methode, pfad, daten=None):
    req = urllib.request.Request(BASIS + "/management" + pfad, method=methode,
                                 data=json.dumps(daten).encode() if daten is not None else None,
                                 headers={"X-Api-Key": KEY, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            t = r.read()
            return r.status, json.loads(t) if t else None
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")[:400]


def warte(pfad, ziel, fehler=("TERMINATED",), max_s=180):
    t0 = time.time()
    while time.time() - t0 < max_s:
        code, d = api("GET", pfad)
        st = d.get("state") if isinstance(d, dict) else None
        if st in ziel or st in fehler:
            return st, d, round(time.time() - t0)
        time.sleep(3)
    return st, d, round(time.time() - t0)


# 1. Katalog, Angebot fuer das Asset herausziehen
code, kat = api("POST", "/v3/catalog/request", {"@context": CTX, "@type": "CatalogRequest",
                "counterPartyAddress": DSP, "counterPartyId": DID, "protocol": PROTOKOLL,
                "querySpec": {"@type": "QuerySpec", "filterExpression": [
                    {"operandLeft": "https://w3id.org/edc/v0.0.1/ns/id", "operator": "=", "operandRight": ASSET}]}})
print("Katalog:", code)
ds = kat.get("dcat:dataset") or kat.get("dataset")
ds = ds[0] if isinstance(ds, list) else ds
pol = ds.get("odrl:hasPolicy") or ds.get("hasPolicy")
pol = pol[0] if isinstance(pol, list) else pol
angebot = pol["@id"]
print("Angebot gefunden fuer", ds.get("@id"))

# 2. Vertragsverhandlung
code, neg = api("POST", "/v3/contractnegotiations", {
    "@context": CTX, "@type": "ContractRequest", "counterPartyAddress": DSP, "protocol": PROTOKOLL,
    "policy": {"@context": "http://www.w3.org/ns/odrl.jsonld", "@id": angebot, "@type": "odrl:Offer",
               "assigner": DID, "target": ASSET, "permission": [{"action": "use"}]}})
print("Verhandlung gestartet:", code, neg if code != 200 else "")
nid = neg["@id"]
st, d, s = warte(f"/v3/contractnegotiations/{nid}", ("FINALIZED",))
print(f"Verhandlung: {st} nach {s} s", "" if st == "FINALIZED" else d.get("errorDetail") if isinstance(d, dict) else d)
if st != "FINALIZED":
    sys.exit(1)
vertrag = d["contractAgreementId"]

# 3. Transfer HttpData-PULL
code, tp = api("POST", "/v3/transferprocesses", {
    "@context": CTX, "@type": "TransferRequest", "counterPartyAddress": DSP, "protocol": PROTOKOLL,
    "contractId": vertrag, "transferType": "HttpData-PULL"})
print("Transfer gestartet:", code, tp if code != 200 else "")
tid = tp["@id"]
st, d, s = warte(f"/v3/transferprocesses/{tid}", ("STARTED", "COMPLETED"))
print(f"Transfer: {st} nach {s} s", "" if st in ("STARTED", "COMPLETED") else d.get("errorDetail") if isinstance(d, dict) else d)
if st not in ("STARTED", "COMPLETED"):
    sys.exit(1)

# 4. EDR holen und Daten ueber die oeffentliche Data Plane abrufen
for _ in range(10):
    code, edr = api("GET", f"/v3/edrs/{tid}/dataaddress")
    if code == 200:
        break
    time.sleep(3)
print("EDR:", code)
endpunkt = (edr.get("endpoint") or edr.get("edc:endpoint")).rstrip("/") + PFAD
token = edr.get("authorization") or edr.get("edc:authorization")
print("Endpunkt:", endpunkt)
t0 = time.time()
req = urllib.request.Request(endpunkt, headers={"Authorization": token})
try:
    with urllib.request.urlopen(req, timeout=120) as r:
        roh = r.read()
        print(f"Daten: {r.status} nach {round(time.time() - t0, 1)} s, {r.headers.get('Content-Type')}, "
              f"{len(roh)} Bytes: {roh[:200].decode(errors='replace')}")
except urllib.error.HTTPError as e:
    print("Daten FEHLER:", e.code, e.read()[:300])
    sys.exit(1)

# Gegenprobe: ohne Token muss die Data Plane ablehnen
try:
    urllib.request.urlopen(endpunkt, timeout=30)
    print("Gegenprobe FEHLER: ohne Token durchgelassen")
except urllib.error.HTTPError as e:
    print("Gegenprobe ohne Token:", e.code)
