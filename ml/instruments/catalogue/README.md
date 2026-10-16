# Can the Holtex catalogue drawings teach the AI? Measured: no

The catalogue the department gave as its reference list (Holtex « Instruments de
Chirurgie », 249 scanned pages) has a drawing of nearly every article. They are the only
pictures that cover the 570 instruments, so they were tried on 16/10/2026.

1. `ocr.py <catalogue.pdf>`: each page as an image, and its text read by OCR.
2. `dessins.py`: each drawing cut out of its page and named by the reference printed
   beside it (`HTX-<ref>`; articles merged in 1.3.1 go to the instrument kept). 459 of
   the 570 instruments got their drawing; a sample of 30 checked by eye, all right.
3. `eval_dessins.py`: real photos (Mendeley *SURGICAL TOOLS*, never trained on), each
   drawing as the only print of its instrument. Right = a drawing of the photo's family
   first (any of 13 dissecting forceps for a forceps photo).
4. `entrainer_dessins.py`: the photo training of `../entrainer.py` plus every drawing as
   its own instrument, dressed as a photo (grey, on a drape colour), and 8 photo types
   linked to their drawing (`pont_strict.json`). Every photo of the test types (scalpel,
   forceps, hemostat, scissors) left out: the situation of an instrument the AI knows
   only from its drawing.
5. `eval_mixte.py`: the drawings as prints next to 10 learned photos per instrument.

| Real photo of… | ImageNet model | 1.4.0 (photos of the type, no drawings) | Trained on drawings, type never seen in photos |
|---|---|---|---|
| dissecting forceps: right drawing first / in top 10 | 0 % / 5 % | 25 % / 87 % | 7.5 % / 71 % |
| hemostatic clamp | 0.6 % / 8 % | 22 % / 68 % | 0 % / 1.6 % |
| Mayo, scalpel, episiotomy, Spencer scissors | 0-1 % | 0-5 % | 0-5 % (chance) |

- The drawings land near photos only for types the network has seen in **photos**.
  Training on drawings did not carry over to types without photos.
- As prints next to the hospital's own photos they do harm: 62.8 % right first with 10
  learned photos per instrument, 44.9 % once the 459 drawings are added (55.5 % even with
  their scores lowered by 0.2), because drawings of other instruments win.

Nothing from the catalogue drawings goes into the AI: no prints, no weights. Each
instrument is learned from 3 to 10 photos taken on site.

## What they are used for: the agent's eyes, not the AI's

Since 1.4.1 the app shows an instrument's drawing beside its name: beside each AI
proposal (a photo, a whole tray) and, on request, in « Apprendre », so the agent checks
at a glance that it is the right instrument. `dessins_sql.py <out.sql>` writes them into
`public.instrument_dessins` (migration `20261016090000`), 459 of them, 320 px JPEG,
about 6 KB each. They stay in the hospital's database, readable only by signed-in
staff (`scripts/verify/dessins.sql`), and the SQL file is written outside the
repository: the drawings are Holtex's and are never committed or published.

Every drawing was paired with its instrument by `dessins.py`; the 186 doubtful pairings
(small next to the page's main drawing, far from their reference, shared, or found by
name) were checked by eye, and the 21 wrong or partial ones are left out
(`exclus.json`): a misleading picture is worse than none.
