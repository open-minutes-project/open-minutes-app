# Speaker-label results

Baseline: `cohere`. Excerpts with references: 5. ✓ meets the bar, ✗ misses it; – can't be measured for that system.

| System | DER | WER | cpWER | tcpWER | Speakers off by | One ID per person | RTF | Peak memory | Worker overlap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `cohere` | – | 0.2% ✓ | – | – | – | – | 0.0121 ✓ | 13.6 GiB ✓ | no |
| `cohere+pyannote` | 8.7% ✓ | 0.2% ✓ | 4.3% ✓ | 5.1% ✓ | 2 ✓ | no ✗ | 0.0393 ✗ | 13.6 GiB ✓ | no |
| `cohere+pyannote-hint` | 8.7% ✓ | 0.2% ✓ | 4.3% ✓ | 5.1% ✓ | 2 ✓ | no ✗ | 0.0391 ✗ | 13.6 GiB ✓ | no |
| `pyannote` | 8.7% ✓ | – | – | – | 2 ✓ | no ✗ | 0.0272 ✗ | 5.8 GiB ✓ | no |
| `pyannote-hint` | 8.7% ✓ | – | – | – | 2 ✓ | no ✗ | 0.0270 ✗ | 5.8 GiB ✓ | no |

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

| System | Excerpt | DER | Missed | False alarm | Confusion | Purity | Coverage | WER | cpWER | tcpWER |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `cohere` | bcc-public-comment | – | – | – | – | – | – | 0.0% | – | – |
| `cohere` | bcc-votes | – | – | – | – | – | – | 0.1% | – | – |
| `cohere` | policy-presentation | – | – | – | – | – | – | 0.4% | – | – |
| `cohere` | c4-jpac-discussion | – | – | – | – | – | – | 0.2% | – | – |
| `cohere` | school-board-reports | – | – | – | – | – | – | 0.5% | – | – |
| `cohere+pyannote` | bcc-public-comment | 15.3% | 15.3% | 0.0% | 0.0% | 99.9% | 84.7% | 0.0% | 0.3% | 2.9% |
| `cohere+pyannote` | bcc-votes | 10.3% | 7.1% | 0.4% | 2.9% | 91.9% | 88.9% | 0.1% | 13.5% | 14.7% |
| `cohere+pyannote` | policy-presentation | 3.9% | 2.9% | 0.2% | 0.9% | 97.6% | 96.5% | 0.4% | 3.8% | 3.9% |
| `cohere+pyannote` | c4-jpac-discussion | 6.9% | 5.8% | 0.1% | 1.0% | 97.6% | 93.5% | 0.2% | 2.3% | 2.6% |
| `cohere+pyannote` | school-board-reports | 6.4% | 4.4% | 1.2% | 0.8% | 94.6% | 95.5% | 0.5% | 2.5% | 2.7% |
| `cohere+pyannote-hint` | bcc-public-comment | 15.3% | 15.3% | 0.0% | 0.0% | 99.9% | 84.7% | 0.0% | 0.3% | 2.9% |
| `cohere+pyannote-hint` | bcc-votes | 10.3% | 7.1% | 0.4% | 2.9% | 91.9% | 88.9% | 0.1% | 13.5% | 14.7% |
| `cohere+pyannote-hint` | policy-presentation | 3.9% | 2.9% | 0.2% | 0.9% | 97.6% | 96.5% | 0.4% | 3.8% | 3.9% |
| `cohere+pyannote-hint` | c4-jpac-discussion | 6.9% | 5.8% | 0.1% | 1.0% | 97.6% | 93.5% | 0.2% | 2.3% | 2.6% |
| `cohere+pyannote-hint` | school-board-reports | 6.4% | 4.4% | 1.2% | 0.8% | 94.6% | 95.5% | 0.5% | 2.5% | 2.7% |
| `pyannote` | bcc-public-comment | 15.3% | 15.3% | 0.0% | 0.0% | 99.9% | 84.7% | – | – | – |
| `pyannote` | bcc-votes | 10.3% | 7.1% | 0.4% | 2.9% | 91.9% | 88.9% | – | – | – |
| `pyannote` | policy-presentation | 3.9% | 2.9% | 0.2% | 0.9% | 97.6% | 96.5% | – | – | – |
| `pyannote` | c4-jpac-discussion | 6.9% | 5.8% | 0.1% | 1.0% | 97.6% | 93.5% | – | – | – |
| `pyannote` | school-board-reports | 6.4% | 4.4% | 1.2% | 0.8% | 94.6% | 95.5% | – | – | – |
| `pyannote-hint` | bcc-public-comment | 15.3% | 15.3% | 0.0% | 0.0% | 99.9% | 84.7% | – | – | – |
| `pyannote-hint` | bcc-votes | 10.3% | 7.1% | 0.4% | 2.9% | 91.9% | 88.9% | – | – | – |
| `pyannote-hint` | policy-presentation | 3.9% | 2.9% | 0.2% | 0.9% | 97.6% | 96.5% | – | – | – |
| `pyannote-hint` | c4-jpac-discussion | 6.9% | 5.8% | 0.1% | 1.0% | 97.6% | 93.5% | – | – | – |
| `pyannote-hint` | school-board-reports | 6.4% | 4.4% | 1.2% | 0.8% | 94.6% | 95.5% | – | – | – |
