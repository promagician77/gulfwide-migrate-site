# Standardizing five live node sheets safely (demo page)

Static page. Deploy this folder as is (`vercel deploy`); `vercel.json` sets the headers and there is no build step.

The five node sheets, their projects and people are fictional. The runner uses the official Smartsheet SDK for Node (6.0.0) against a local stand-in that answers the documented endpoints; it has not touched a real Smartsheet account.

## Measured
- Clean run over five node sheets: 110 requests, 52 column changes, 669 cells written in 185 rows, then 3,690 cells verified against the target with 0 mismatches. Five backups identical to the sheets before the run; no column or row deleted; one pasted row moved to a Removed rows sheet.
- A second run sends no writes.
- Stopped by a service error during the column changes, and again during the value writes: running the same command again finishes, cell for cell identical to an uninterrupted run, still one backup per node.
- Node leads editing mid-run: 2 of 2 edits kept and converted (0.25 mi became 1,320 ft); a row added mid-run left as typed and listed. Without the edit check, 2 of 2 edits would be overwritten.
- Rate limit (time scaled 40x): with the SDK's default retry budget the run stops on 429; waiting out the 60-second window, it finishes (2 answers of 429 retried).
- Tests: 62 of 62 checks. Browser: 16 of 16; axe 4.14.1: 0 violations in 24 views.

## Not measured
- Real Smartsheet: how it converts existing cells when a column changes type (the runner writes every target value afterwards, so it does not depend on it), its exact error codes beyond those documented, and real timings.
- Edits made in the second between the runner's last read and its write for that batch. Run in a quiet hour and tell node leads.

Fonts: Gantari and Intel One Mono (SIL Open Font License, files in /fonts).

Prepared by Santiago
