import { describe, expect, it } from "vitest";

import { parseCaptionFile, parseTimestamp } from "./caption-files.ts";

// The opening of a YouTube automatic-caption file, as the Internet Archive
// keeps it.
const rolling = `WEBVTT
Kind: captions
Language: en

00:00:09.519 --> 00:00:11.430 align:start position:0%
 
Whoops.<00:00:09.920><c> Sorry,</c><00:00:10.240><c> we</c><00:00:10.400><c> got</c><00:00:10.639><c> sound</c>

00:00:11.430 --> 00:00:11.440 align:start position:0%
Whoops. Sorry, we got sound
 

00:00:11.440 --> 00:00:13.830 align:start position:0%
Whoops. Sorry, we got sound
Well,<00:00:11.679><c> good</c><00:00:11.840><c> morning</c>

00:00:13.830 --> 00:00:13.840 align:start position:0%
Well, good morning
 
`;

describe("parseCaptionFile", () => {
  it("keeps each line of rolling captions once, when it started", () => {
    expect(parseCaptionFile(rolling)).toEqual([
      { start: 9519, text: "Whoops. Sorry, we got sound" },
      { start: 11_440, text: "Well, good morning" },
    ]);
  });

  it("joins the lines of ordinary cues", () => {
    const vtt =
      "WEBVTT\n\nintro\n00:01.000 --> 00:04.000\nCall to order,\n<v Chair>please &amp; thanks.\n\n00:05.000 --> 00:06.000\nRoll call.\n";
    expect(parseCaptionFile(vtt)).toEqual([
      { start: 1000, text: "Call to order, please & thanks." },
      { start: 5000, text: "Roll call." },
    ]);
  });

  it("reads SubRip", () => {
    const srt =
      "1\r\n00:00:01,500 --> 00:00:03,000\r\nGood morning.\r\n\r\n2\r\n00:01:02,000 --> 00:01:04,000\r\nItem one.\r\n";
    expect(parseCaptionFile(srt)).toEqual([
      { start: 1500, text: "Good morning." },
      { start: 62_000, text: "Item one." },
    ]);
  });
});

describe("parseTimestamp", () => {
  it("reads hours, minutes and seconds", () => {
    expect(parseTimestamp("01:02:03.456")).toBe(3_723_456);
    expect(parseTimestamp("02:03.4")).toBe(123_400);
    expect(parseTimestamp("nope")).toBeNaN();
  });
});
