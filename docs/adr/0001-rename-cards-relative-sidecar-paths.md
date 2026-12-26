# Rename by cards with relative sidecar paths

Video folders are rebuilt from **Title** and **Season**, and **Sidecar** files are anchored to their matched video by preserving their **Relative offset** from the video's directory, so sidecars stay grouped with the video as it moves. Title and Season default on, and the torrent name is produced only when Title is on, so the display name always reflects the structure being built. Sidecars outside the video's directory subtree keep their own directory, since no offset from the video can describe them.

## Considered Options

- **Flattening**: moving every sidecar directly into the video's new directory. Rejected because it discards the subfolder grouping (for example, per-language folders) that the original layout carried.
- **In-place-only renaming**: changing file names but never directories. Rejected because it cannot produce the series/season folder structure that Title and Season are for.

## Consequences

- A sidecar's destination depends on its matched video's destination, not on its own original location alone.
- A sidecar outside the video's subtree keeps its own directory verbatim; only its file name changes.
