"""Labeling kits: what a labeling agent needs per excerpt, and the clips Hunter spot-checks by ear.

Everything here comes from the baseline (Cohere) and existing documents,
never from a candidate diarizer, so the references don't lean toward one.
"""

from __future__ import annotations

import shutil
from pathlib import Path

from omp_eval.audio import cut
from omp_eval.captions import parse_vtt, youtube_words
from omp_eval.formats import Word
from omp_eval.labels import Label, parse_audacity, write_audacity
from omp_eval.manifest import Excerpt, Meeting, TestSet
from omp_eval.merge import speaker_lines
from omp_eval.paths import Paths
from omp_eval.run import read_outputs
from omp_eval.scoring import crop_words

SITE = "https://openminutesproject.org/meetings/"
REVIEW_CLIP_SECONDS = 150.0


def _clock(seconds: float) -> str:
    whole = int(seconds)
    return f"{whole // 3600}:{whole % 3600 // 60:02d}:{whole % 60:02d}"


def prefill_rows(words: list[Word], start: float, end: float) -> list[tuple[float, float, str]]:
    """One label per baseline line in [start, end), the worker's own line breaks."""
    plain = [Word(w.start, w.end, w.word) for w in crop_words(words, start, end)]
    return [(line.start, line.end, line.text) for line in speaker_lines(plain)]


def roles_so_far(testset: TestSet, meeting: Meeting, paths: Paths) -> dict[str, int]:
    """Roles already used in this meeting's other labeled excerpts, with label counts."""
    roles: dict[str, int] = {}
    for excerpt in testset.excerpts_for(meeting.id):
        path = paths.labels(excerpt.id)
        if path.exists():
            for label in parse_audacity(path.read_text(), offset=excerpt.start):
                roles[label.role] = roles.get(label.role, 0) + 1
    return roles


def caption_hints(meeting: Meeting, paths: Paths, start: float, end: float) -> list[str]:
    """Lines from existing captions in the window: Zoom's speaker labels, YouTube's `>>` turns."""
    folder = paths.captions_dir(meeting.id)
    hints: list[str] = []
    zoom = paths.audio_dir(meeting.id) / "zoom.vtt"
    if zoom.exists():
        for cue in parse_vtt(zoom.read_text()):
            if start <= cue.start < end:
                hints.append(f"{cue.start - start:8.2f}  zoom  {cue.text}")
    # Only automatic captions mark speaker changes.
    for vtt in sorted(folder.glob("youtube-auto.vtt")):
        words = youtube_words(parse_vtt(vtt.read_text()))
        for index, word in enumerate(words):
            # YouTube marks a new speaker with ">>"; show the words that follow.
            if word.word.startswith(">>") and start <= word.start < end:
                after = " ".join(w.word for w in words[index : index + 12]).removeprefix(">>").strip()
                hints.append(f"{word.start - start:8.2f}  youtube >>  {after}")
    return sorted(hints)


def build_kit(testset: TestSet, excerpt: Excerpt, paths: Paths, baseline: str = "cohere") -> Path:
    """Writes `kit/<excerpt>/`: audio, pre-filled labels, words, caption hints and a brief."""
    meeting = testset.meeting(excerpt.meeting)
    words, _ = read_outputs(paths.run_dir(baseline, meeting.id), meeting.id)
    if words is None:
        raise FileNotFoundError(f"No {baseline} words for {meeting.id}; run the baseline first")
    folder = paths.kit_dir(excerpt.id)
    folder.mkdir(parents=True, exist_ok=True)
    wav = paths.excerpt_wav(excerpt.id)
    if not wav.exists():
        cut(paths.full_wav(meeting.id), wav, excerpt.start, excerpt.end)
    shutil.copyfile(wav, folder / "audio.wav")
    write_audacity(
        prefill_rows(words, excerpt.start, excerpt.end), folder / "prefill.txt", offset=excerpt.start
    )
    with (folder / "words.tsv").open("w") as out:
        out.write("start\tend\tword\n")
        for word in crop_words(words, excerpt.start, excerpt.end):
            out.write(f"{word.start - excerpt.start:.3f}\t{word.end - excerpt.start:.3f}\t{word.word}\n")
    hints = caption_hints(meeting, paths, excerpt.start, excerpt.end)
    (folder / "caption-hints.txt").write_text("\n".join(hints) + ("\n" if hints else ""))
    roles = roles_so_far(testset, meeting, paths)
    others = [e.id for e in testset.excerpts_for(meeting.id) if e.id != excerpt.id]
    brief = [
        f"# Labeling kit: {excerpt.id}",
        "",
        f"- Meeting: {meeting.body}, {meeting.date}",
        f"- Record: {SITE}{meeting.site_meeting_id} (agenda, minutes, packet)",
        f"- Window: {_clock(excerpt.start)} to {_clock(excerpt.end)} of the recording;"
        " every time in this kit is relative to the window's start",
        f"- Why this window: {excerpt.purpose}",
        f"- Expected speakers in the whole meeting: {meeting.expected_speakers}"
        f" ({meeting.speaker_count_source})",
        f"- Same meeting's other excerpts: {', '.join(others) or 'none'}",
        f"- Roles already used in this meeting: "
        + (", ".join(f"{r} ({n})" for r, n in sorted(roles.items())) or "none yet"),
        "",
        "Files: `audio.wav` (16 kHz mono), `prefill.txt` (Audacity labels, one per baseline"
        " line, no speakers), `words.tsv` (baseline words with times), `caption-hints.txt`"
        " (speaker changes from existing captions, when there are any).",
        "",
        f"Write the finished labels to `tools/diarization-eval/reference/{excerpt.id}.txt`"
        " and follow `tools/diarization-eval/LABELING.md`.",
        "",
    ]
    (folder / "README.md").write_text("\n".join(brief))
    return folder


def review_windows(labels: list[Label], start: float, end: float, count: int) -> list[tuple[float, float]]:
    """About REVIEW_CLIP_SECONDS-long clips with the most speaker changes, spread out.

    Each clip starts at a label's start and ends at a label's end, so no label
    is cut in two and its words count once.
    """
    changes = [b.start for a, b in zip(labels, labels[1:]) if b.role != a.role]
    scored: list[tuple[int, float, float]] = []
    for first in labels:
        if not start <= first.start < end:
            continue
        inside = [l for l in labels if l.start >= first.start and l.end <= first.start + REVIEW_CLIP_SECONDS]
        if not inside:
            continue
        clip_end = max(l.end for l in inside)
        scored.append((sum(first.start < c < clip_end for c in changes), first.start, clip_end))
    chosen: list[tuple[float, float]] = []
    for _, a, b in sorted(scored, key=lambda c: (-c[0], c[1])):
        if all(b <= x or a >= y for x, y in chosen):
            chosen.append((a, b))
        if len(chosen) == count:
            break
    return sorted(chosen)


def build_review(testset: TestSet, paths: Paths, per_excerpt: int = 1) -> list[dict[str, object]]:
    """Cuts Hunter's listening clips from the agent-drafted labels, with the labels to correct.

    Writes `review/` in the working directory and returns the clips, which go
    in `reference/review/clips.json` so `labels` can apply the corrections.
    """
    folder = paths.work / "review"
    folder.mkdir(parents=True, exist_ok=True)
    clips: list[dict[str, object]] = []
    lines = [
        "# Listening review",
        "",
        "For each clip: open `<clip>.wav` in Audacity, File > Import > Labels… `<clip>.txt`,"
        " listen, move boundaries to where the voice changes, fix any wrong role or word,"
        " then File > Export > Export Labels… to"
        " `tools/diarization-eval/reference/review/<clip>.txt`.",
        "",
        "| Clip | Meeting time | Length | Why this excerpt |",
        "| --- | --- | --- | --- |",
    ]
    for excerpt in testset.excerpts:
        path = paths.labels(excerpt.id)
        if not path.exists():
            continue
        labels = parse_audacity(path.read_text(), offset=excerpt.start, source=str(path))
        for n, (start, end) in enumerate(review_windows(labels, excerpt.start, excerpt.end, per_excerpt), 1):
            clip = f"{excerpt.id}-r{n}"
            cut(paths.full_wav(excerpt.meeting), folder / f"{clip}.wav", start, end)
            inside = [(l.start, l.end, f"{l.role}: {l.words}") for l in labels if l.start >= start and l.end <= end]
            write_audacity(inside, folder / f"{clip}.txt", offset=start)
            clips.append({"clip": clip, "excerpt": excerpt.id, "start": round(start, 3), "end": round(end, 3)})
            lines.append(f"| {clip} | {_clock(start)}–{_clock(end)} | {end - start:.0f} s | {excerpt.purpose} |")
    (folder / "README.md").write_text("\n".join(lines) + "\n")
    return clips


def apply_review(labels: list[Label], corrected: list[Label], start: float, end: float) -> list[Label]:
    """Replaces the agent's labels that lie inside a reviewed clip with Hunter's corrections."""
    # Times are rebuilt from text offsets, so allow for float rounding at the clip's edges.
    slack = 0.001
    kept = [l for l in labels if not (l.start >= start - slack and l.end <= end + slack)]
    return sorted(kept + corrected, key=lambda l: (l.start, l.end))


def reference_labels(excerpt: Excerpt, paths: Paths) -> list[Label]:
    """An excerpt's labels with Hunter's listening corrections applied, where there are any."""
    import json

    path = paths.labels(excerpt.id)
    labels = parse_audacity(path.read_text(), offset=excerpt.start, source=str(path))
    review = paths.reference_dir / "review"
    listing = review / "clips.json"
    if listing.exists():
        for clip in json.loads(listing.read_text()):
            corrected = review / f"{clip['clip']}.txt"
            if clip["excerpt"] != excerpt.id or not corrected.exists():
                continue
            start, end = float(clip["start"]), float(clip["end"])
            fixes = parse_audacity(corrected.read_text(), offset=start, source=str(corrected))
            labels = apply_review(labels, fixes, start, end)
    return labels
