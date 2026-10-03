# Reference prints

`instruments_reference.sql` loads reference prints so the AI recognises some
instruments before the hospital teaches it anything.

- Source: *Labeled Surgical Tools and Images*, D. Lavado, Kaggle
  `dilavado/labeled-surgical-tools` (also on Dataset Ninja), ODbL 1.0.
- These prints are derived from that database and are made available under the
  same licence, ODbL 1.0 (https://opendatacommons.org/licenses/odbl/1-0/).
- Instruments covered: INS-CIS-MAY (straight and curved Mayo scissors),
  INS-MAN-BIS (scalpel n°4), INS-PIN-ANA (straight dissection forceps).
- Method: every annotated instrument cropped from the train split, embedded with
  the app's own engine, summarised into 10 k-means prints per instrument
  (`scripts/reference/build_reference_sql.py`).
