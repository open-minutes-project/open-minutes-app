/**
 * The DistrictView dataset (CC0) as the NCSD backfill uses it: the
 * district's videos, committed from `meta_districtview.parquet`, and where
 * their transcripts are.
 */
import data from "../data/districtview-ncsd.json" with { type: "json" };
import listing from "../data/ncsd-channel-2026.json" with { type: "json" };

/** North Clackamas School District, as seeded (migration 0003). */
export const NCSD_JURISDICTION = "jurisdiction_01m9nvzyrnf25txmsddt6hycpa";

export const DATASET = `districtview-v${data.version}`;
export const DOI_URL = `https://doi.org/${data.doi}`;
export const PART_URL = `https://dataverse.harvard.edu/api/access/datafile/${data.transcriptsFileId}`;

/** The dataset's videos. */
export const videos = data.videos.map((v) => ({
  youtubeId: v.id,
  title: v.title,
  publishedAt: v.publishedAt,
  meetingDate: v.meetingDate,
}));

/** The YouTube channel the transcripts' file names start with. */
export const CHANNEL_ID = data.channelId;

/**
 * Board meetings streamed after DistrictView ends and before the channel
 * feed's newest uploads reach (issue #79), read once from the channel's
 * list of live streams. Matched like DistrictView's videos; no transcripts.
 */
export const LISTING_DATASET = listing.dataset;

/** The listing's videos. */
export const listingVideos = listing.videos.map((v) => ({
  youtubeId: v.id,
  title: v.title,
  publishedAt: v.publishedAt,
  meetingDate: v.meetingDate,
}));
