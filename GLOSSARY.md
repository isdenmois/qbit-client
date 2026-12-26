# Torrent Rename

The language for renaming torrent files into a series/season structure, and for keeping each video's companion files with it.

## Language

**Card**:
A regular video together with the **Sidecar** files matched to it, treated as a single unit for selection and renaming.
_Avoid_: Group

**Sidecar**:
A subtitle or audio file that belongs to a specific video.
_Avoid_: Subtitle, extra file

**Sidecar suffix**:
The part of a **Sidecar**'s name that follows its matched video's name, distinguishing it from other sidecars of the same video.
_Avoid_: Extension

**Title**:
The series name used to rebuild folders and the torrent name.

**Season**:
The season number assigned to a video, used in its rebuilt folder and file name.

**In-place rename**:
Renaming a file within its existing directory, changing only its name and not its location.

**Relative offset**:
The path of a **Sidecar** relative to its matched video's directory, preserved when the video is moved to a new directory.
_Avoid_: Absolute path

**To Convert**:
A qBittorrent category marking a torrent as awaiting conversion, treated as a Rename and Subtitles category.
_Avoid_: Pending, staging

**Folder card**:
A directory containing files that belong to no **Card** (extras, unmatched sidecars, scans, and other non-episode files), treated as a single unit that moves with the video's rebuilt directory, keeping file names unchanged.
