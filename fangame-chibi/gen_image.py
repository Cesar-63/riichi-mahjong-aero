"""Generate one image with OpenAI's image API. Usage: gen_image.py out.png size quality prompt-file"""
import base64, json, sys, urllib.request
out, size, quality, pfile = sys.argv[1:5]
prompt = open(pfile).read()
body = json.dumps({"model": "gpt-image-2", "prompt": prompt, "size": size, "quality": quality, "n": 1}).encode()
req = urllib.request.Request("https://api.openai.com/v1/images/generations", data=body,
    headers={"Authorization": "Bearer proxy-injected", "Content-Type": "application/json"})
try:
    r = json.load(urllib.request.urlopen(req, timeout=300))
except urllib.error.HTTPError as e:
    print(e.code, e.read().decode()[:800]); sys.exit(1)
open(out, "wb").write(base64.b64decode(r["data"][0]["b64_json"]))
print("ok", out, json.dumps(r.get("usage")))
