"""Each catalogue page: its scanned image (pages/pNNN.png) and the OCR of its text (ocr.json).
usage: python ocr.py <catalogue.pdf>   (run in the folder that will hold pages/ and ocr.json)"""
import json, sys
import pymupdf
from rapidocr_onnxruntime import RapidOCR
d = pymupdf.open(sys.argv[1])  # the Holtex catalogue PDF
ocr = RapidOCR()
out = {}
for n in range(d.page_count):
    p = d[n]
    pix = p.get_pixmap(dpi=100, alpha=False, colorspace=pymupdf.csRGB)
    f = f'pages/p{n:03d}.png'
    pix.save(f)
    res, _ = ocr(f)
    out[n] = [[b, t, float(s)] for b, t, s in (res or [])]
    if n % 20 == 0:
        print(n, len(out[n]), flush=True)
json.dump(out, open('ocr.json', 'w', encoding='utf-8'), ensure_ascii=False)
print('fini')
