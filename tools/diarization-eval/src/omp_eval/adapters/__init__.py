"""Model adapters, one module each, registered with `omp_eval.systems.register`.

Import model packages (mlx-audio, pyannote.audio, torch) inside `run`, never
at module level, so the core installs and tests without them.
"""
