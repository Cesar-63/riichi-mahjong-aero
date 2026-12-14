import sys
from PIL import Image
out = sys.argv[1]; ims = [Image.open(f'salida/mano_{i}.jpg').resize((426, 240)) for i in range(8)]
s = Image.new('RGB', (426 * 4, 480)); [s.paste(im, ((i % 4) * 426, (i // 4) * 240)) for i, im in enumerate(ims)]; s.save(out, quality=88)
