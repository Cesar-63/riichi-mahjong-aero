"""Generate one image from a reference with OpenAI's image edit API. Usage: edit_image.py out.png size quality prompt-file ref.png"""
import base64, json, sys, uuid, urllib.request
out, size, quality, pfile, ref = sys.argv[1:6]
b = uuid.uuid4().hex
def field(name, value):
    return f'--{b}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
body = b''.join(field(k, v) for k, v in [('model', 'gpt-image-2'), ('prompt', open(pfile).read()), ('size', size), ('quality', quality), ('n', '1')])
body += f'--{b}\r\nContent-Disposition: form-data; name="image[]"; filename="ref.png"\r\nContent-Type: image/png\r\n\r\n'.encode() + open(ref, 'rb').read() + f'\r\n--{b}--\r\n'.encode()
req = urllib.request.Request("https://api.openai.com/v1/images/edits", data=body,
    headers={"Authorization": "Bearer proxy-injected", "Content-Type": f"multipart/form-data; boundary={b}"})
try:
    r = json.load(urllib.request.urlopen(req, timeout=400))
except urllib.error.HTTPError as e:
    print(e.code, e.read().decode()[:800]); sys.exit(1)
open(out, "wb").write(base64.b64decode(r["data"][0]["b64_json"]))
print("ok", out, json.dumps(r.get("usage")))
