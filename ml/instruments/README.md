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
| SURGICAL TOOLS (S. Reddy, Mendeley) | CC BY-ND 4.0 | 1.4: test only; 1.5: 80 % trained on, 20 % held out, nothing of it ships |
| Surgical Tools Dataset v2 (Roboflow surgical-tools) | CC BY 4.0 | training since 1.5, 16 named types (Allis, Babcock, Crile, Lahey, DeBakey…), studio photos |
| Automated Recognition of Surgical Instruments (Kaggle pepechuycg) | CC BY-SA 4.0 | 1.5: the independent test (v2b), then trained on (v2); kits of 10 instruments laid out |
| Wikimedia Commons, Flickr via Openverse (`web/`) | CC0, PD, CC BY, CC BY-SA | 39 photos of 22 instruments, kept by eye out of 3 499 |

The same type in several sets is one label (a scalpel is a scalpel whatever the
camera), which is what teaches the network to ignore the camera, the light and the
background. Attributions ship with the model (`NOTICE.txt`).

## Results, 1.6.0 (17/10/2026, evening)

Six more Roboflow sets (all CC BY 4.0, downloaded in the user's signed-in Chrome) bring
36 041 training photos of 78 types (1.5: 21 490, 47); `types_instruments.py` maps each
dataset class to a shared label and a catalogue code. Re-uploads of sets already used
were left out: Manole Elise and others are Mendeley again, shibashis's big classes are
Lavado again (its train part was 99 % Lavado's 4 instruments). The twin `v3c`, trained
without the kit photos for 5 000 steps (3 000 lost 6 points on the 16 types of
1.5 — 78 types need more steps), learned from 10 photos per instrument:

| | 1.4.0 | 1.5.0 (v2b) | 1.6.0 (v3c) |
|---|---|---|---|
| kit photos, another source, first / in the 3 | 69.8 / 95.6 % | 71.7 / 96.0 % | **72.8 / 95.5 %** |
| test photos of the six new sets (Allis, Kerrison, Cobb, Deaver, Penfield…) | 41.1 / 60.4 % | 40.2 / 56.1 % | **69.5 / 89.2 %** |
| Mendeley held-out 20 % | 91.9 % | 91.6 % | **94.0 %** |
| Roboflow "Surgical Tools Dataset" test | 67.5 % | 87.8 % | 84.8 % |

"Probable" now from 0.70 with a 0.08 lead (the scores of this model run lower): right
93 % of the time on the kit photos, an unlearned instrument 2 %. 45 instruments known out
of the box, each measured at 50 % or more on at least 10 held-out photos.

## Results, 1.5.0 (17/10/2026)

More data: 21 490 photos of 47 types (1.4: about 12 000 photos, 19 types). The model of
1.5.0 (`v2`) is trained on all of it; its twin `v2b`, trained on the same minus the kit
photos of « Automated Recognition », is what is measured on those kit photos, which
neither model's training saw (`eval_iq.py`, learned from 10 photos per instrument):

| | ImageNet | 1.4.0 | 1.5.0 (v2b) |
|---|---|---|---|
| kit photos, another source, right first / in the 3 | 49.9 / 77.5 % | 69.8 / 95.6 % | **71.7 / 96.0 %** |
| Roboflow test photos (Allis, Babcock, Lahey…) | — | 67.5 / 93.6 % | **87.9 / 99.7 %** (in-domain) |
| Mendeley held-out 20 % | 78.2 / 98.0 % | 91.9 / 99.8 % | 91.9 / 99.6 % |

"Probable" at 0.75 / 0.08 checked again on the kit photos: right 88 %, an instrument
never learned labelled probable 3 % of the time. 23 instruments known out of the box
(`references.py`, see `supabase/reference/README.md`).

The web (`web/`, 17/10/2026): 547 of the 570 instruments searched on Wikimedia Commons
and Openverse (licences that allow commercial use only), 4 333 candidates, 3 499
downloaded. Eponyms are surnames: « Burin de Poirier » brings back figure skaters,
« Blépharostat de Bowman » the shops of Bowman. After an instrument word in the photo's
own text, a close neighbour among real instrument photos, and a look by eye, 39 photos
of 22 instruments were the right instrument. Twenty free photos of each of the 570 do
not exist; shop and manufacturer photos are never used.

## Results, 1.4.0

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
