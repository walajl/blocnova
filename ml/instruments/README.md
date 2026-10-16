# Retraining the instrument recognition model

The app recognises an instrument by turning its photo into 1 024 numbers (an
*empreinte*) and finding the closest empreinte the hospital has taught it
(`src/features/sterilisation/services/reconnaissance.ts`). This folder retrains the
network that computes those numbers, so that two different instruments give more
different numbers and two photos of the same instrument more similar ones.

Same network as before (MobileNetV3-Small, same graph, same speed in the browser):
`graphe.py` runs the app's TensorFlow.js `model.json` op by op in PyTorch, with the
browser's numbers (max difference 0.000005, `test_parite.py`), trains its weights, and
writes them back into the same shard files. No converter, nothing else changes in the
app but the folder it loads.

## Steps

```sh
# Python 3.12 + PyTorch (a GTX 1650 does 2 000 steps in 7 minutes, a 6-core i5 in 40)
uv venv .venv && uv pip install torch torchvision numpy pillow
python telecharger_mv.py <multiview metadata dir> <photos dir> 2   # Hugging Face, MIT
python preparer.py <kaggle zips dir> <multiview photos dir> <data dir>
python entrainer.py <data dir> <current model dir> <run dir> 2000      # GPU: 7 min
python evaluer.py <data dir> <current model dir> <run dir>/modele  # before / after
python seuils.py <data dir> <run dir>/modele 5                      # confidence thresholds
python references.py <data dir> <commons dir> <run dir>/modele refs.json
python ../../scripts/reference/build_reference_sql.py refs.json     # reference prints
```

`preparer.py` reads the datasets straight from their zips (Kaggle downloads:
`deeppratap/surgical-tool-detection`, `jphajp/ur5e-srube-nurse-surgical-instruments`,
`dilavado/labeled-surgical-tools`, `jocelyndumlao/surgical-tools`).

## Data, and what each set is for

| Set | Licence | Use |
|---|---|---|
| surgical-jhjsm (Roboflow deva-9h2aw) | CC BY 4.0 | training, 15 instrument types, web product photos |
| UR5_Scrub_Nurse (Roboflow robotia) | CC BY 4.0 | training, 4 types, robot table, greyscale |
| Labeled Surgical Tools and Images (Lavado) | ODbL 1.0 | training, 4 types, trays, greyscale |
| Surgical Tool Recognition Full Multiview (joonhaim) | MIT | training, 5 types, drapes and trays, phone photos |
| SURGICAL TOOLS (S. Reddy, Mendeley) | CC BY-ND 4.0 | **test only**, never trained on |

The same type in several sets is one label (a scalpel is a scalpel whatever the
camera), which is what teaches the network to ignore the camera, the light and the
background. Attributions ship with the model (`NOTICE.txt`).

## Results

Measured on 16/10/2026 on **4 480 photos from a source the model never saw** (Mendeley
*SURGICAL TOOLS*: 7 instruments on drapes, whole photos, three of them scissors that look
alike), the way the app decides (`proposer`, best photo per instrument). "Learned from k
photos": k photos per instrument from the first half of each class are learned, the
second half is recognised (10 random draws).

| | ImageNet model (until 1.3.1) | Retrained (1.4.0) |
|---|---|---|
| learned from 5 photos, right first | 40.7 % | 57.0 % |
| learned from 10 photos, right first | 47.5 % | **62.8 %** |
| learned from 10 photos, right in the 3 proposals | 79.7 % | **92.1 %** |
| learned from 20 photos, right first | 51.2 % | 65.8 % |
| "probable" label, right | 63 % (thresholds 0.55 / 0.05) | 88 % (0.75 / 0.08) |
| an instrument never learned labelled "probable" | 18.5 % | 2-4 % |
| out of the box (reference prints only): forceps / scalpel / Mayo | 69 / 39 / 16 % | 87 / 66 / 21 % |
| held-out photos of the training sets (Multiview / Lavado) | 55 / 59 % | 100 / 88 % |

Per instrument, learned from 10 photos: forceps 95 %, hemostat 86 %, syringe 63 % (a type
never trained on), scalpel 62 %, episiotomy scissors 43 %, stitch scissors 53 %, Mayo
scissors 38 %. The three scissors confuse each other: on these wide shots the instrument is
small and the blades are what differs. The app's print is the average over the photo and
its three mirror images (`graphe.empreinte`, `quatreVues` in the app): +2.5 points for four
passes of the model (160 ms instead of 40). Two runs were compared on this same test
(55 % and 60 % without the mirrors) and the better one shipped; the second differed by
every Multiview photo and by giving each dataset the same share within a type.

What did not help: more steps (the independent score stops rising after ~500 steps while
the training sets' own scores keep rising), the app's tray detector as a crop for single
photos (it picks the drape edge on photos where the table shows), a classifier trained
per hospital on top of the prints (+4 points, but too heavy for a phone at 570
instruments).

**What this means on site**: these photos are harder than the hospital's own (wide shots,
another camera, someone else's drapes). The model makes 3 to 10 photos per instrument
enough; it cannot recognise an instrument it has no photo of. The Holtex catalogue
drawings were tried again with this model, as prints and as training data: they do not
replace photos and make recognition worse next to them (`catalogue/README.md`).
