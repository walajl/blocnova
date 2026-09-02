"""
Operative duration model for BlocNova.

Predicts how long a case will actually take, so the surveillant can plan the
day against something better than the catalogue's fixed estimate. The measured
comparison against that estimate is the point: a model is only worth deploying
if it beats what the hospital already does.

Design choices, and why they matter for a clinical setting:

* Ridge regression on log(duration), not a gradient-boosted ensemble. Surgical
  duration behaves multiplicatively — a slower surgeon is slower by a
  proportion, not by a fixed number of minutes — so a linear model in log space
  matches the mechanism. It also stays readable: every coefficient is a factor
  a clinician can be shown and can argue with. A black box would not survive a
  jury asking why it predicted 240 minutes.

* A temporal split, not a random one. Predicting the past from the future
  inflates the score and tells you nothing about how the model behaves on the
  next case, which is the only case that matters.

* The export is coefficients, not a pickle. Inference runs in TypeScript inside
  the app, so there is no Python at the bedside, no server to keep alive, and
  nothing to pay for.
"""

import json
import pathlib

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error

HERE = pathlib.Path(__file__).parent
OUT = HERE.parent / "src" / "features" / "scheduling" / "duration-model.json"

TEST_FRACTION = 0.2
# Surgeons with very few cases would get a coefficient fitted to noise, which
# is worse than falling back to the procedure's own average.
MIN_CASES_PER_SURGEON = 20


def build_features(df: pd.DataFrame, actes: list[str], surgeons: list[str]) -> np.ndarray:
    """One-hot procedure and surgeon, plus ASA severity and the urgency flag."""
    rows = []
    for _, r in df.iterrows():
        acte = [1.0 if r.acte_code == a else 0.0 for a in actes]
        surg = [1.0 if r.surgeon_id == s else 0.0 for s in surgeons]
        rows.append(acte + surg + [float(r.score_asa - 2), float(r.urgence)])
    return np.array(rows)


def main() -> None:
    df = pd.read_csv(HERE / "training_data.csv", parse_dates=["date_prevue"])
    df = df.sort_values("date_prevue").reset_index(drop=True)

    counts = df.surgeon_id.value_counts()
    frequent = set(counts[counts >= MIN_CASES_PER_SURGEON].index)
    df["surgeon_id"] = df.surgeon_id.where(df.surgeon_id.isin(frequent), "__other__")

    actes = sorted(df.acte_code.unique())
    # "__other__" is always present as a column even when every surgeon cleared
    # the threshold. Without it a surgeon unseen in training has no bucket to
    # fall back to, and the app would have to invent one at inference time.
    # With no rows against it, ridge leaves its coefficient at zero — exactly
    # the neutral fallback we want.
    surgeons = sorted(set(df.surgeon_id.unique()) | {"__other__"})

    split = int(len(df) * (1 - TEST_FRACTION))
    train, test = df.iloc[:split], df.iloc[split:]

    x_train = build_features(train, actes, surgeons)
    x_test = build_features(test, actes, surgeons)
    y_train = np.log(train.duration_min.to_numpy())

    model = Ridge(alpha=1.0)
    model.fit(x_train, y_train)

    predicted = np.exp(model.predict(x_test))
    mae_model = mean_absolute_error(test.duration_min, predicted)
    # The benchmark that matters: what the hospital plans with today.
    mae_baseline = mean_absolute_error(test.duration_min, test.baseline_min)

    names = [f"acte:{a}" for a in actes] + [f"surgeon:{s}" for s in surgeons] + ["asa", "urgence"]
    coefficients = {n: round(float(c), 6) for n, c in zip(names, model.coef_)}

    payload = {
        "model": "ridge_log_duration",
        "version": "1.0",
        "trained_at": pd.Timestamp.utcnow().isoformat(),
        "intercept": round(float(model.intercept_), 6),
        "coefficients": coefficients,
        "metrics": {
            "n_train": int(len(train)),
            "n_test": int(len(test)),
            "mae_model_min": round(float(mae_model), 2),
            "mae_baseline_min": round(float(mae_baseline), 2),
            "improvement_min": round(float(mae_baseline - mae_model), 2),
            "improvement_pct": round(float((mae_baseline - mae_model) / mae_baseline * 100), 1),
        },
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    m = payload["metrics"]
    print(f"train/test           : {m['n_train']} / {m['n_test']}")
    print(f"MAE, catalogue est.  : {m['mae_baseline_min']} min")
    print(f"MAE, model           : {m['mae_model_min']} min")
    print(f"improvement          : {m['improvement_min']} min ({m['improvement_pct']}%)")
    print(f"written              : {OUT.relative_to(HERE.parent)}")

    # A few readable factors, to sanity-check that the model learned mechanism
    # rather than noise.
    print("\nsurgeon factors (exp of coefficient):")
    for name, c in coefficients.items():
        if name.startswith("surgeon:"):
            print(f"  {name[8:20]:14s} x{np.exp(c):.3f}")
    print(f"  ASA +1 step    x{np.exp(coefficients['asa']):.3f}")
    print(f"  urgency        x{np.exp(coefficients['urgence']):.3f}")


if __name__ == "__main__":
    main()
