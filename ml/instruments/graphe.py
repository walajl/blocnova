"""The app's TF.js graph model (model.json + shards), executed op by op in PyTorch.

Same graph, same weights, same numbers as the browser: the weights become trainable
parameters, and `ecrire` puts them back in the very same shards, so the fine-tuned
model drops into public/models/ without any converter.
"""
import json
import math
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

DT = {'float32': np.float32, 'int32': np.int32}


def _attr(n, k, default=None):
    a = (n.get('attr') or {}).get(k)
    if a is None:
        return default
    if 'list' in a:
        l = a['list']
        if 's' in l:
            import base64
            return [base64.b64decode(x).decode() for x in l['s']]
        return [int(x) for x in l.get('i', [])]
    if 's' in a:
        import base64
        return base64.b64decode(a['s']).decode()
    for t in ('i', 'f', 'b'):
        if t in a:
            return a[t]
    return default


def _same(x, k, s):
    """TF 'SAME' padding (more at the bottom/right) on an NCHW tensor."""
    pads = []
    for dim, kk, ss in ((x.shape[3], k[1], s[1]), (x.shape[2], k[0], s[0])):
        out = math.ceil(dim / ss)
        total = max((out - 1) * ss + kk - dim, 0)
        pads += [total // 2, total - total // 2]
    return F.pad(x, pads) if any(pads) else x


class Graphe(nn.Module):
    def __init__(self, dossier):
        super().__init__()
        d = Path(dossier)
        self.json = json.loads((d / 'model.json').read_text())
        self.noeuds = {n['name']: n for n in self.json['modelTopology']['node']}
        self.p = nn.ParameterDict()
        self.cle = {}  # weight name -> ParameterDict key, or ('fixe', value)
        self.fixes = {}
        for g in self.json['weightsManifest']:
            buf = b''.join((d / p).read_bytes() for p in g['paths'])
            o = 0
            for w in g['weights']:
                assert 'quantization' not in w, w['name']
                n = int(np.prod(w['shape'])) if w['shape'] else 1
                a = np.frombuffer(buf, DT[w['dtype']], n, o).reshape(w['shape']).copy()
                o += n * 4
                if w['dtype'] == 'float32' and a.ndim >= 1:
                    k = f'w{len(self.p)}'
                    self.p[k] = nn.Parameter(torch.from_numpy(a))
                    self.cle[w['name']] = k
                else:
                    self.fixes[w['name']] = torch.from_numpy(a)
        self.ordre = self._ordre('Identity')

    def _ordre(self, sortie):
        vus, ordre = set(), []

        def visite(nom):
            nom = nom.split(':')[0].lstrip('^')
            if nom in vus:
                return
            vus.add(nom)
            for e in self.noeuds[nom].get('input', []):
                visite(e)
            ordre.append(nom)

        visite(sortie)
        return ordre

    def _val(self, nom, v):
        nom = nom.split(':')[0]
        if nom in v:
            return v[nom]
        if nom in self.cle:
            return self.p[self.cle[nom]]
        return self.fixes[nom]

    def forward(self, x):
        """x: N x 224 x 224 x 3 in [0, 1] (NHWC, like the browser). Returns N x 1024."""
        v = {}
        for nom in self.ordre:
            n = self.noeuds[nom]
            op = n['op']
            if op == 'Const':
                continue
            e = [self._val(i, v) for i in n.get('input', [])]
            if op == 'Placeholder':
                y = x
            elif op in ('_FusedConv2D', 'FusedDepthwiseConv2dNative'):
                assert _attr(n, 'padding') == 'SAME' and _attr(n, 'dilations') == [1, 1, 1, 1]
                s = _attr(n, 'strides')[1:3]
                t, w, b = e
                xc = t.permute(0, 3, 1, 2)
                if op == '_FusedConv2D':
                    wk = w.permute(3, 2, 0, 1)
                    g = 1
                else:
                    kh, kw, c, m = w.shape
                    wk = w.permute(2, 3, 0, 1).reshape(c * m, 1, kh, kw)
                    g = c
                y = F.conv2d(_same(xc, wk.shape[2:], s), wk, b, stride=s, groups=g)
                ops = _attr(n, 'fused_ops')
                assert ops[0] == 'BiasAdd' and len(ops) <= 2, ops
                if ops[1:] == ['Relu']:
                    y = F.relu(y)
                elif ops[1:] == ['Relu6']:
                    y = F.relu6(y)
                elif ops[1:]:
                    raise ValueError(ops)
                y = y.permute(0, 2, 3, 1)
            elif op == 'Mul':
                y = e[0] * e[1]
            elif op == 'AddV2':
                y = e[0] + e[1]
            elif op == 'Sub':
                y = e[0] - e[1]
            elif op == 'Relu6':
                y = F.relu6(e[0])
            elif op == 'Mean':
                axes = [int(a) for a in e[1].tolist()]
                y = e[0].mean(dim=axes, keepdim=bool(_attr(n, 'keep_dims')))
            elif op == 'AvgPool':
                assert _attr(n, 'padding') == 'VALID'
                k, s = _attr(n, 'ksize')[1:3], _attr(n, 'strides')[1:3]
                y = F.avg_pool2d(e[0].permute(0, 3, 1, 2), k, s).permute(0, 2, 3, 1)
            elif op == 'Squeeze':
                y = e[0]
                for a in sorted(_attr(n, 'squeeze_dims'), reverse=True):
                    y = y.squeeze(a)
            elif op == 'Identity':
                y = e[0]
            else:
                raise ValueError(op)
            v[nom] = y
        return v['Identity']

    def ecrire(self, dossier):
        """The same model.json, the shards rewritten with the current weights."""
        d = Path(dossier)
        d.mkdir(parents=True, exist_ok=True)
        (d / 'model.json').write_text(json.dumps(self.json, separators=(',', ':')))
        for g in self.json['weightsManifest']:
            parts = []
            for w in g['weights']:
                t = self.p[self.cle[w['name']]] if w['name'] in self.cle else self.fixes[w['name']]
                parts.append(t.detach().cpu().numpy().astype(DT[w['dtype']]).tobytes())
            buf = b''.join(parts)
            o = 0
            for i, p in enumerate(g['paths']):
                taille = 4194304 if i < len(g['paths']) - 1 else len(buf) - o
                (d / p).write_bytes(buf[o:o + taille])
                o += taille
            assert o == len(buf)


def empreinte(g, x):
    """What the app stores for a photo: the model's output for the photo and its three
    mirror images (left-right, top-bottom, both), each of length 1, averaged, length 1.
    An instrument photographed the other way round gives the same print. x: N x H x W x 3."""
    v = sum(F.normalize(g(t), dim=1) for t in (x, x.flip(2), x.flip(1), x.flip(1).flip(2)))
    return F.normalize(v, dim=1)
