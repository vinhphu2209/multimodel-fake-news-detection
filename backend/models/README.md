# Model Artifacts

Place the trained checkpoint here:

```text
backend/models/reintel_final_model.pth
```

The backend loads this path by default. Override it with `CHECKPOINT_PATH` when the checkpoint lives somewhere else.

Expected checkpoint keys:

- `model_state_dict`
- `meta_cols`
- `tokenizer_config`
- `scaler`

Do not commit large trained model files to Git unless the repository policy explicitly allows it.
