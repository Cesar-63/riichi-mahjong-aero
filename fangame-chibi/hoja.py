"""Contact sheet of stills: hoja.py out.jpg t1 t2 ... (reads salida/fotos/t<t>.png)"""
import sys
from PIL import Image, ImageDraw
out, ts = sys.argv[1], sys.argv[2:]
w, h, cols = 426, 240, 4
rows = (len(ts) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows), 'black')
for i, t in enumerate(ts):
    im = Image.open(f'salida/fotos/t{t}.png').convert('RGB').resize((w, h))
    ImageDraw.Draw(im).text((6, 4), t, fill='yellow')
    sheet.paste(im, ((i % cols) * w, (i // cols) * h))
sheet.save(out, quality=88)
