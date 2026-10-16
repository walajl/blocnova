"""The PyTorch replica must give the browser's numbers, before and after a weight write-back.
usage: python test_parite.py [model dir]   (default: the model the app ships)"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import torch

from graphe import Graphe

ICI = Path(__file__).resolve().parent
MODELE = sys.argv[1] if len(sys.argv) > 1 else str(ICI.parents[1] / 'public' / 'models' / 'instruments-v1')


def tfjs(dossier, x, tmp):
    x.astype(np.float32).tofile(tmp / 'x.bin')
    subprocess.run(['node', str(ICI / 'parite.cjs'), str(dossier), str(tmp / 'x.bin'), str(tmp / 'y.bin')], check=True)
    return np.fromfile(tmp / 'y.bin', np.float32).reshape(len(x), -1)


if __name__ == '__main__':
    x = np.random.default_rng(0).random((3, 224, 224, 3), dtype=np.float32)
    g = Graphe(MODELE).eval()
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        with torch.no_grad():
            yp = g(torch.from_numpy(x)).numpy()
        yt = tfjs(MODELE, x, tmp)
        print('max |diff|', np.abs(yp - yt).max())
        assert np.abs(yp - yt).max() < 1e-3

        # Write-back round trip: perturb, write, reload in TF.js, compare.
        with torch.no_grad():
            for p in g.p.values():
                p.mul_(1.01)
            yp = g(torch.from_numpy(x)).numpy()
        g.ecrire(tmp / 'rt')
        yt = tfjs(tmp / 'rt', x, tmp)
        print('round trip max |diff|', np.abs(yp - yt).max())
        assert np.abs(yp - yt).max() < 1e-3
    print('ok')
