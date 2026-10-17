"""One table for the datasets' instrument types: (dataset, class) -> (training label, catalogue code).

The training label is shared by the same instrument across datasets (an Allis forceps is
one type whatever the camera); the catalogue code, when there is one, is what reference
prints are built for (references.py). A class missing here keeps its own label
(`<dataset>/<class>`, entrainer.etiquette) and gets no reference print.
"""

T = {
    # plastic surgery instruments (Roboflow surgical-instruments/plastic-surgery-instruments)
    ('pls', 'allis-forceps'): ('allis', 'INS-PIN-ALL'), ('pls', 'artery_forceps'): ('hemostat', None),
    ('pls', 'bone_cutter'): ('bone-cutter', None), ('pls', 'bone_nibblers'): ('pince-gouge', 'INS-PIN-GOU'),
    ('pls', 'curette'): ('curette', None), ('pls', 'devor_retractor'): ('deaver', 'INS-ECA-DEA'),
    ('pls', 'dressing_sissors'): ('dressing-scissors', None), ('pls', 'farabeuf_retractor'): ('farabeuf', 'INS-ECA-FAR'),
    ('pls', 'iris_forceps'): ('pince-iris', None), ('pls', 'lister_bandage_sissors'): ('lister', 'INS-CIS-LIS'),
    ('pls', 'malleable_retractor'): ('malleable', 'INS-VAL-MAL'), ('pls', 'metzembaum_sissors'): ('metzenbaum', 'INS-CIS-MET'),
    ('pls', 'needle_holder'): ('porte-aiguille', 'INS-POR-AIG'), ('pls', 'osteotome'): ('osteotome', None),
    ('pls', 'self_retaining_retractor'): ('autostatique', None), ('pls', 'stevens_sissors'): ('stevens', 'INS-CIS-STE'),
    ('pls', 'toothed_forceps'): ('pince-griffes', 'INS-PIN-GRI'), ('pls', 'towel_clips'): ('backhaus', 'INS-PIN-BAC'),
    ('pls', 'us_army_double_ended_retractor'): ('army-navy', 'HTX-IE341'),
    # surgical tools (Roboflow surgical-tools-zm293/surgical-tools-isqzi)
    ('stz', 'Alexander Periosteotome'): ('alexander', None), ('stz', 'Anoscope'): ('anuscope', None),
    ('stz', 'Babcock forceps'): ('babcock', 'INS-PIN-BAB'), ('stz', 'Bayonet Kerrison Punch Upward Cutting'): ('kerrison', 'INS-PIN-KER'),
    ('stz', 'Biopsy Punch'): ('biopsy-punch', None), ('stz', 'Bone Mallet'): ('maillet', 'INS-MAI-CHI'),
    ('stz', 'Bone Saw'): ('bone-saw', None), ('stz', 'Bone-Cutter'): ('bone-cutter', None),
    ('stz', 'Bone-Nibbler'): ('pince-gouge', 'INS-PIN-GOU'), ('stz', 'Bovie'): ('bovie', None),
    ('stz', 'Cartilage Crusher'): ('cartilage-crusher', None), ('stz', 'Clip Applier'): ('clip-applier', 'INS-COE-CLI'),
    ('stz', 'Cobb Elevator'): ('cobb', 'HTX-IR086'), ('stz', 'Curved Mayo Scissor'): ('ciseaux courbes', 'INS-CIS-MAY'),
    ('stz', 'DeBakey Atraumatic Multi-Purpose Clamp'): ('clamp-debakey', 'INS-CLA-DEB'), ('stz', 'allis-forceps'): ('allis', 'INS-PIN-ALL'),
    ('stz', 'curette'): ('curette', None), ('stz', 'curved-artery-forceps'): ('hemostat', None), ('stz', 'dever-retractor'): ('deaver', 'INS-ECA-DEA'),
    # Yui (Roboflow yui-o9ay7/instruments-ovmfr, neuro and spine)
    ('yui', '3mm Kerrison-8'): ('kerrison', 'INS-PIN-KER'), ('yui', '4mm Kerrison-8'): ('kerrison', 'INS-PIN-KER'),
    ('yui', 'Kerrison-8'): ('kerrison', 'INS-PIN-KER'), ('yui', 'Adson Tiss Forcep'): ('adson', 'INS-PIN-ADS'),
    ('yui', 'Allis Tissue Forcep'): ('allis', 'INS-PIN-ALL'), ('yui', 'Anderson-Adson Scalp Retractor'): ('anderson-adson', None),
    ('yui', 'COBB'): ('cobb', 'HTX-IR086'), ('yui', 'Curette-1 Angled'): ('curette', None), ('yui', 'Curette-1 Straight'): ('curette', None),
    ('yui', 'Curved Leksell Rongeur'): ('pince-gouge', 'INS-PIN-GOU'), ('yui', 'Cushing Dressing Bayonet Forcep'): ('cushing', 'HTX-IP350'),
    ('yui', 'Cylindrical Mallet Wooden'): ('maillet', 'INS-MAI-CHI'), ('yui', 'Freer Elevator'): ('freer', None),
    ('yui', 'Gerald Forcep Teeth'): ('gerald', None), ('yui', 'Knife Handle-3'): ('scalpel', 'INS-MAN-BI3'),
    ('yui', 'Knife Handle-4'): ('scalpel', 'INS-MAN-BIS'), ('yui', 'no-7'): ('manche-7', 'INS-MAN-BI7'),
    ('yui', 'Large Lamina Spreader With Teeth'): ('lamina-spreader', None), ('yui', 'Mayo Hegar Needle Holder'): ('porte-aiguille', 'HTX-IP294'),
    ('yui', 'Penifield Dissector-1'): ('penfield', 'INS-DIS-PEN'), ('yui', 'Penifield Dissector-4'): ('penfield', 'INS-DIS-PEN'),
    ('yui', 'STR. Dahmen Osteotome'): ('osteotome', None), ('yui', 'Schmidt Hemostatic Forcep'): ('hemostat', None),
    ('yui', 'Suction-10'): ('aspiration', None), ('yui', 'Suction-12'): ('aspiration', None),
    ('yui', 'Suture Scissor'): ('ciseaux-fils', 'INS-CIS-FIL'), ('yui', 'Whistle Large Gelpi Retractors'): ('gelpi', 'INS-ECA-GEL'),
    ('yui', 'Woodson elevator long'): ('woodson', None),
    # SITI (Roboflow surgical-instrument-tracker-and-identifier-siti/identify-surgical-instruments)
    ('siti', 'Adson_Forceps_Non_Tooth'): ('adson', 'INS-PIN-ADS'), ('siti', 'Adson_Forceps_Tooth'): ('adson-griffes', 'INS-PIN-ADG'),
    ('siti', 'Adson_Periosteal_ELEV_CVD_16.5cm'): ('elevateur-adson', 'HTX-IE322'), ('siti', 'Allis_Forceps_15.2cm'): ('allis', 'INS-PIN-ALL'),
    ('siti', 'Army_Navy_Ret_Double_Ended_20.3cm'): ('army-navy', 'HTX-IE341'), ('siti', 'Artery_Clamp_CVD_140mm'): ('hemostat', None),
    ('siti', 'Artery_Clamp_STR'): ('hemostat', None), ('siti', 'Bandage_Scissors_CVD_14.5cm'): ('lister', 'INS-CIS-LIS'),
    ('siti', 'Basin_Kidney_500ml'): ('haricot', 'INS-HAR-REN'), ('siti', 'Bone_Curette_No2.0_6.75IN'): ('curette', None),
    ('siti', 'Bone_Rongeure_DoubleAction_STR'): ('pince-gouge', 'INS-PIN-GOU'), ('siti', 'CTS_Ret'): ('cts-retractor', None),
    ('siti', 'Dressing_Forceps_Non_Tooth_14cm'): ('forceps', 'INS-PIN-ANA'), ('siti', 'Frazier_Suction_Guide'): ('frazier', 'INS-CAN-FRA'),
    ('siti', 'Frazier_Suction_Tube_No11'): ('frazier', 'INS-CAN-FRA'), ('siti', 'Freer'): ('freer', None),
    ('siti', 'Kocher_STR_5.5IN'): ('kocher', 'INS-PIN-KOC'), ('siti', 'Metzenbaum_CVD_BH_11.5cm'): ('metzenbaum', 'INS-CIS-MET'),
    ('siti', 'Metzenbaum_CVD_BH_14.6cm'): ('metzenbaum', 'INS-CIS-MET'), ('siti', 'Mosquito_CVD_125mm'): ('mosquito', 'INS-PIN-HAL'),
    ('siti', 'Needle_Holder_STR_14.2cm'): ('porte-aiguille', 'INS-POR-AIG'), ('siti', 'Needle_Holder_STR_18.1cm'): ('porte-aiguille', 'INS-POR-AIG'),
    ('siti', 'Needle_Holder_STR_20.0cm'): ('porte-aiguille', 'INS-POR-AIG'), ('siti', 'Periosteal_Wood_Small'): ('woodson', None),
    ('siti', 'Scalpe_Blade_Handle_No3'): ('scalpel', 'INS-MAN-BI3'), ('siti', 'Senn_Ret_Blunt'): ('senn', 'INS-ECA-SEN'),
    ('siti', 'Sponge_Holder_STR_17.8cm'): ('foerster', 'INS-PIN-FOE'), ('siti', 'Suture_Scissors_STR'): ('ciseaux-fils', 'INS-CIS-FIL'),
    ('siti', 'Tissue_Forceps_Tooth_14.6cm'): ('pince-griffes', 'INS-PIN-GRI'), ('siti', 'Towel_Clip_13.3cm'): ('backhaus', 'INS-PIN-BAC'),
    ('siti', 'Weitlaner_Rets_Sharp_14cm'): ('weitlaner', 'INS-ECA-WEI'),
    # ASTRA (astra-juyrg/astra-surgical-instruments-erspj) and rsi (s-workspace-wmaw6/surgical-instruments-rsi)
    ('astra', 'Adson Dressing Forceps'): ('adson', 'INS-PIN-ADS'), ('astra', 'Babcock Tissue Forceps'): ('babcock', 'INS-PIN-BAB'),
    ('astra', 'Halsted Mosquito Forceps'): ('mosquito', 'INS-PIN-HAL'), ('astra', 'Mayo Hegar Needle Holder'): ('porte-aiguille', 'HTX-IP294'),
    ('astra', 'Operating Scissors'): ('ciseaux droits', None), ('astra', 'Scalpel Handle 3'): ('scalpel', 'INS-MAN-BI3'),
    ('rsi', 'adson-forceps'): ('adson', 'INS-PIN-ADS'), ('rsi', 'artery-forceps'): ('hemostat', None),
    ('rsi', 'kidney-dish'): ('haricot', 'INS-HAR-REN'), ('rsi', 'mayo-scissor'): ('mayo', 'INS-CIS-MAY'),
    ('rsi', 'needle-holder'): ('porte-aiguille', 'INS-POR-AIG'), ('rsi', 'towel-clamp'): ('backhaus', 'INS-PIN-BAC'),
    # shibashis (Roboflow shibashis/surgical-tools-8pne2): its classes that are not Lavado's photos again
    ('sbs', 'Alm retractor'): ('alm', 'HTX-IE111'), ('sbs', 'Army navy retractor'): ('army-navy', 'HTX-IE341'),
    ('sbs', 'devers abdominalretractor'): ('deaver', 'INS-ECA-DEA'), ('sbs', 'mosquito forceps curved'): ('mosquito', 'INS-PIN-HAL'),
    ('sbs', 'webster needle holder'): ('porte-aiguille', None),
    # earlier sets joining the shared labels
    ('pratap', 'Frazier'): ('frazier', 'INS-CAN-FRA'), ('pratap', 'Weitlaner'): ('weitlaner', 'INS-ECA-WEI'),
    ('jocelyn', 'Stitch Scissors'): ('ciseaux-fils', None), ('jocelyn', 'Mayo'): ('mayo', None),
}
