# Speaker-label results

Baseline: `cohere`. Excerpts with references: 5. ✓ meets the bar, ✗ misses it; –
can't be measured for that system.

| System                    | DER     | WER    | cpWER   | tcpWER  | Speakers off by | One ID per person | RTF      | Peak memory | Worker overlap |
| ------------------------- | ------- | ------ | ------- | ------- | --------------- | ----------------- | -------- | ----------- | -------------- |
| `cohere`                  | –       | 0.2% ✓ | –       | –       | –               | –                 | 0.0121 ✓ | 13.6 GiB ✓  | no             |
| `cohere+nemotron`         | 25.4% ✗ | 0.2% ✓ | 34.9% ✗ | 36.6% ✗ | 12 ✗            | no ✗              | 0.0129 ✓ | 13.6 GiB ✓  | no             |
| `cohere+pyannote`         | 8.7% ✓  | 0.2% ✓ | 4.3% ✓  | 5.1% ✓  | 2 ✓             | no ✗              | 0.0393 ✗ | 13.6 GiB ✓  | no             |
| `cohere+pyannote+recheck` | 8.7% ✓  | 0.2% ✓ | 2.9% ✓  | 3.5% ✓  | 2 ✓             | no ✗              | 0.0407 ✗ | 13.6 GiB ✓  | no             |
| `cohere+pyannote-hint`    | 8.7% ✓  | 0.2% ✓ | 4.3% ✓  | 5.1% ✓  | 2 ✓             | no ✗              | 0.0391 ✗ | 13.6 GiB ✓  | no             |
| `nemotron`                | 25.4% ✗ | –      | –       | –       | 12 ✗            | no ✗              | 0.0008 ✓ | 2.8 GiB ✓   | no             |
| `pyannote`                | 8.7% ✓  | –      | –       | –       | 2 ✓             | no ✗              | 0.0272 ✗ | 5.8 GiB ✓   | no             |
| `pyannote-hint`           | 8.7% ✓  | –      | –       | –       | 2 ✓             | no ✗              | 0.0270 ✗ | 5.8 GiB ✓   | no             |

Bars (#147):

- DER under 15% on the excerpts
- cpWER within 5 points of plain WER
- tcpWER within 5 points of plain WER
- WER no more than 1 point worse than the baseline
- Speaker count off by 2 or fewer
- Each person keeps one ID across a meeting
- Whole pipeline no more than 25% slower than the baseline
- Leaves at least 4 GB free

## By excerpt

| System                    | Excerpt              | DER   | Missed | False alarm | Confusion | Purity | Coverage | WER  | cpWER | tcpWER |
| ------------------------- | -------------------- | ----- | ------ | ----------- | --------- | ------ | -------- | ---- | ----- | ------ |
| `cohere`                  | bcc-public-comment   | –     | –      | –           | –         | –      | –        | 0.0% | –     | –      |
| `cohere`                  | bcc-votes            | –     | –      | –           | –         | –      | –        | 0.1% | –     | –      |
| `cohere`                  | policy-presentation  | –     | –      | –           | –         | –      | –        | 0.4% | –     | –      |
| `cohere`                  | c4-jpac-discussion   | –     | –      | –           | –         | –      | –        | 0.2% | –     | –      |
| `cohere`                  | school-board-reports | –     | –      | –           | –         | –      | –        | 0.5% | –     | –      |
| `cohere+nemotron`         | bcc-public-comment   | 31.5% | 14.2%  | 0.0%        | 17.3%     | 79.7%  | 85.8%    | 0.0% | 55.3% | 57.9%  |
| `cohere+nemotron`         | bcc-votes            | 6.1%  | 4.9%   | 0.1%        | 1.1%      | 96.0%  | 93.2%    | 0.1% | 7.7%  | 8.1%   |
| `cohere+nemotron`         | policy-presentation  | 21.4% | 10.9%  | 0.1%        | 10.4%     | 87.4%  | 83.0%    | 0.4% | 28.5% | 28.7%  |
| `cohere+nemotron`         | c4-jpac-discussion   | 20.1% | 15.6%  | 0.2%        | 4.4%      | 95.6%  | 83.5%    | 0.2% | 8.2%  | 10.0%  |
| `cohere+nemotron`         | school-board-reports | 47.6% | 33.0%  | 0.0%        | 14.6%     | 79.0%  | 63.5%    | 0.5% | 72.6% | 76.3%  |
| `cohere+pyannote`         | bcc-public-comment   | 15.3% | 15.3%  | 0.0%        | 0.0%      | 99.9%  | 84.7%    | 0.0% | 0.3%  | 2.9%   |
| `cohere+pyannote`         | bcc-votes            | 10.3% | 7.1%   | 0.4%        | 2.9%      | 91.9%  | 88.9%    | 0.1% | 13.5% | 14.7%  |
| `cohere+pyannote`         | policy-presentation  | 3.9%  | 2.9%   | 0.2%        | 0.9%      | 97.6%  | 96.5%    | 0.4% | 3.8%  | 3.9%   |
| `cohere+pyannote`         | c4-jpac-discussion   | 6.9%  | 5.8%   | 0.1%        | 1.0%      | 97.6%  | 93.5%    | 0.2% | 2.3%  | 2.6%   |
| `cohere+pyannote`         | school-board-reports | 6.4%  | 4.4%   | 1.2%        | 0.8%      | 94.6%  | 95.5%    | 0.5% | 2.5%  | 2.7%   |
| `cohere+pyannote+recheck` | bcc-public-comment   | 15.3% | 15.3%  | 0.0%        | 0.0%      | 99.9%  | 84.7%    | 0.0% | 0.3%  | 2.9%   |
| `cohere+pyannote+recheck` | bcc-votes            | 10.3% | 7.1%   | 0.4%        | 2.9%      | 91.9%  | 88.9%    | 0.1% | 8.4%  | 8.7%   |
| `cohere+pyannote+recheck` | policy-presentation  | 3.9%  | 2.9%   | 0.2%        | 0.9%      | 97.6%  | 96.5%    | 0.4% | 3.0%  | 3.2%   |
| `cohere+pyannote+recheck` | c4-jpac-discussion   | 6.9%  | 5.8%   | 0.1%        | 1.0%      | 97.6%  | 93.5%    | 0.2% | 1.9%  | 1.9%   |
| `cohere+pyannote+recheck` | school-board-reports | 6.4%  | 4.4%   | 1.2%        | 0.8%      | 94.6%  | 95.5%    | 0.5% | 1.4%  | 1.5%   |
| `cohere+pyannote-hint`    | bcc-public-comment   | 15.3% | 15.3%  | 0.0%        | 0.0%      | 99.9%  | 84.7%    | 0.0% | 0.3%  | 2.9%   |
| `cohere+pyannote-hint`    | bcc-votes            | 10.3% | 7.1%   | 0.4%        | 2.9%      | 91.9%  | 88.9%    | 0.1% | 13.5% | 14.7%  |
| `cohere+pyannote-hint`    | policy-presentation  | 3.9%  | 2.9%   | 0.2%        | 0.9%      | 97.6%  | 96.5%    | 0.4% | 3.8%  | 3.9%   |
| `cohere+pyannote-hint`    | c4-jpac-discussion   | 6.9%  | 5.8%   | 0.1%        | 1.0%      | 97.6%  | 93.5%    | 0.2% | 2.3%  | 2.6%   |
| `cohere+pyannote-hint`    | school-board-reports | 6.4%  | 4.4%   | 1.2%        | 0.8%      | 94.6%  | 95.5%    | 0.5% | 2.5%  | 2.7%   |
| `nemotron`                | bcc-public-comment   | 31.5% | 14.2%  | 0.0%        | 17.3%     | 79.7%  | 85.8%    | –    | –     | –      |
| `nemotron`                | bcc-votes            | 6.1%  | 4.9%   | 0.1%        | 1.1%      | 96.0%  | 93.2%    | –    | –     | –      |
| `nemotron`                | policy-presentation  | 21.4% | 10.9%  | 0.1%        | 10.4%     | 87.4%  | 83.0%    | –    | –     | –      |
| `nemotron`                | c4-jpac-discussion   | 20.1% | 15.6%  | 0.2%        | 4.4%      | 95.6%  | 83.5%    | –    | –     | –      |
| `nemotron`                | school-board-reports | 47.6% | 33.0%  | 0.0%        | 14.6%     | 79.0%  | 63.5%    | –    | –     | –      |
| `pyannote`                | bcc-public-comment   | 15.3% | 15.3%  | 0.0%        | 0.0%      | 99.9%  | 84.7%    | –    | –     | –      |
| `pyannote`                | bcc-votes            | 10.3% | 7.1%   | 0.4%        | 2.9%      | 91.9%  | 88.9%    | –    | –     | –      |
| `pyannote`                | policy-presentation  | 3.9%  | 2.9%   | 0.2%        | 0.9%      | 97.6%  | 96.5%    | –    | –     | –      |
| `pyannote`                | c4-jpac-discussion   | 6.9%  | 5.8%   | 0.1%        | 1.0%      | 97.6%  | 93.5%    | –    | –     | –      |
| `pyannote`                | school-board-reports | 6.4%  | 4.4%   | 1.2%        | 0.8%      | 94.6%  | 95.5%    | –    | –     | –      |
| `pyannote-hint`           | bcc-public-comment   | 15.3% | 15.3%  | 0.0%        | 0.0%      | 99.9%  | 84.7%    | –    | –     | –      |
| `pyannote-hint`           | bcc-votes            | 10.3% | 7.1%   | 0.4%        | 2.9%      | 91.9%  | 88.9%    | –    | –     | –      |
| `pyannote-hint`           | policy-presentation  | 3.9%  | 2.9%   | 0.2%        | 0.9%      | 97.6%  | 96.5%    | –    | –     | –      |
| `pyannote-hint`           | c4-jpac-discussion   | 6.9%  | 5.8%   | 0.1%        | 1.0%      | 97.6%  | 93.5%    | –    | –     | –      |
| `pyannote-hint`           | school-board-reports | 6.4%  | 4.4%   | 1.2%        | 0.8%      | 94.6%  | 95.5%    | –    | –     | –      |
