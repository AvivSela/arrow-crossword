# 0076: Ten player colours

> **Status:** accepted. Supersedes in part [0058](0058-player-cursors-broadcast.md) (how many colours there are).

**Context.** With four colours, the fifth player in a game looked like the first.

**Decision.** There are ten (`SLOTS` in `playerIdentity.js`, the values in `styles/tokens.css`). A colour is still the player's rank among the `clientId`s, modulo the number of colours. Each is light enough for dark text on it.

**Consequences.**
- Colours repeat from the eleventh player. Joining is not limited.
- Ten light colours are closer to each other than four were, so the marker and name stay the way to tell players apart.
