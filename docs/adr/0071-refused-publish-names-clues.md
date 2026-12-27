# 0071. A refused publish names the clues, not the server's text

> **Status:** accepted. Supersedes in part [0039](0039-server-validates-board-structure.md) (what the editor shows of the refusal).

- **Context:** The server's reason is English, with rule names, ids and zero-based cells ("blocked-cell: p1 clueCellPos (1,0) is a block cell"), which the author cannot read against the editor.
- **Decision:** The editor shows its own sentence and the clue numbers read from each `p{n}` in the reason. The reason itself is not shown.
- **Consequences:** Which rule failed is not on screen; the editor's own validation list normally says it, and Publish is disabled while it has errors. A refusal that names no clue shows the sentence alone.
