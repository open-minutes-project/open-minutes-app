from types import SimpleNamespace

from omp_eval.adapters.cohere import result_words


def test_words_come_from_segments_shifted_by_the_chunk_offset() -> None:
    result = {
        "segments": [
            {"words": [{"start": 0.5, "end": 0.9, "word": " Hello"}, {"start": 1.0, "end": 1.2, "word": " "}]},
            {"words": [SimpleNamespace(start=2.0, end=2.4, word="there.")]},
        ]
    }
    words = result_words(result, 600)
    assert [(w.start, w.end, w.word) for w in words] == [(600.5, 600.9, "Hello"), (602.0, 602.4, "there.")]


def test_words_fall_back_to_top_level() -> None:
    assert [w.word for w in result_words({"words": [{"start": 0, "end": 1, "text": "Hi"}]}, 0)] == ["Hi"]
