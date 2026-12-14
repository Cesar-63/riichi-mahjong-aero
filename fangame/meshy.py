"""Tiny Meshy API helper. meshy.py post <endpoint> <json-file> | get <endpoint>/<id> | wait <endpoint> <id> | dl <url> <out> | balance"""
import json, sys, time, urllib.request
API = "https://api.meshy.ai/openapi/"
H = {"Authorization": "Bearer proxy-injected", "Content-Type": "application/json"}
def call(path, body=None):
    req = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), headers=H)
    try:
        return json.load(urllib.request.urlopen(req, timeout=120))
    except urllib.error.HTTPError as e:
        print(e.code, e.read().decode()[:1000]); sys.exit(1)
cmd = sys.argv[1]
if cmd == "post":
    print(json.dumps(call(sys.argv[2], json.load(open(sys.argv[3])))))
elif cmd == "get":
    print(json.dumps(call(sys.argv[2]), indent=1)[:4000])
elif cmd == "balance":
    print(call("v1/balance"))
elif cmd == "wait":
    ep, tid = sys.argv[2], sys.argv[3]
    while True:
        r = call(f"{ep}/{tid}")
        if r.get("status") in ("SUCCEEDED", "FAILED", "CANCELED", "EXPIRED"):
            print(json.dumps(r)); break
        time.sleep(15)
elif cmd == "dl":
    urllib.request.urlretrieve(sys.argv[2], sys.argv[3]); print("ok", sys.argv[3])
