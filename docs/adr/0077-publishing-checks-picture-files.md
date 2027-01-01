# 0077: Publishing checks picture files, and removed names are not reused

> **Status:** accepted. Supersedes in part [0060](0060-missing-pictures-block-publish.md) (the check is not only in the browser). Adds to [0053](0053-moderators-manage-pictures.md). Written 2027-01-01.

## Context

[0060](0060-missing-pictures-block-publish.md) checks picture files in the editor. [0053](0053-moderators-manage-pictures.md) lets moderators delete files and logs each deletion.

## Decision

- Publishing checks picture files: a draft is published only when every picture on it has a file. Migration `0037` does this with a trigger on `boards`, so `publish_board` is not redefined.
- Removed names are not reused: a second trigger, on `storage.objects`, refuses a file under a name that `moderation_log` records as removed.

## Consequences

- The publish refusal is `invalid board: picture-missing: p<n>`; the editor shows its own text for it.
- Rows that already exist are not changed. The migration ends with a report of them.
- The editor's own check ([0060](0060-missing-pictures-block-publish.md)) stays.
- The log rows of a deleted account are removed after the account, not before ([account deletion](../guides/account-deletion.md)).
