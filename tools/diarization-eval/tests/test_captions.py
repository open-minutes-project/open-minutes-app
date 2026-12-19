import pytest

from omp_eval.captions import CaptionError, parse_vtt, youtube_words, zoom_turns

ZOOM = """WEBVTT

1
00:19:10.050 --> 00:19:12.980
Committee: You guys ready down there?

2
00:19:17.000 --> 00:19:28.780
Speaker 1 (Committee): The work session will come to order.

3
01:02:03.500 --> 01:02:05.000
Jordan Example: Thanks &amp; good evening.

4
01:02:06.000 --> 01:02:07.000
Speaker 1 (Committee): Thank you.
"""

YOUTUBE = """WEBVTT
Kind: captions
Language: en

00:00:06.799 --> 00:00:08.470 align:start position:0%
 
Well,<00:00:07.040><c> good</c><00:00:07.279><c> morning.</c>

00:00:08.470 --> 00:00:08.480 align:start position:0%
Well, good morning.
 

00:00:08.480 --> 00:00:10.310 align:start position:0%
Well, good morning.
&gt;&gt; Yes.<00:00:08.900><c> Ma'am.</c>
"""


def test_parses_cues_with_hours_and_entities() -> None:
    cues = parse_vtt(ZOOM)
    assert [round(c.start, 2) for c in cues] == [1150.05, 1157.0, 3723.5, 3726.0]
    assert cues[2].text == "Jordan Example: Thanks & good evening."


def test_zoom_turns_are_anonymous_in_order_of_appearance() -> None:
    turns, rows, ids = zoom_turns(parse_vtt(ZOOM))
    assert [t.speaker for t in turns] == ["zoom-1", "zoom-2", "zoom-3", "zoom-2"]
    assert ids == {"Committee": "zoom-1", "Speaker 1 (Committee)": "zoom-2", "Jordan Example": "zoom-3"}
    assert rows[1][3] == "The work session will come to order."


def test_youtube_rolling_captions_give_each_word_once() -> None:
    words = youtube_words(parse_vtt(YOUTUBE))
    assert [w.word for w in words] == ["Well,", "good", "morning.", ">> Yes.", "Ma'am."]
    assert (words[0].start, words[0].end) == (6.799, 7.04)
    assert words[2].end == 8.47


def test_plain_captions_spread_words_over_the_cue() -> None:
    words = youtube_words(parse_vtt("WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nhello there\n"))
    assert [(w.start, w.end, w.word) for w in words] == [(1, 2, "hello"), (2, 3, "there")]


def test_rejects_other_formats() -> None:
    with pytest.raises(CaptionError):
        parse_vtt("1\n00:00:01,000 --> 00:00:02,000\nSRT\n")
