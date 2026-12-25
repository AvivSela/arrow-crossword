# 0005. Store logical coordinates; mirror for RTL at render time

> **Status:** accepted.

- **Context:** Boards are Hebrew, so column 0 is drawn at the right edge. Encoding the mirrored view in data would tie storage to one display.
- **Decision:** Stored coordinates and `direction()` stay logical (`c` decreasing = `left`). Only the displayed arrow is mirrored (`displayArrow(dir, rtl)`).
- **Consequences:** Never edit path data to "look right" on screen. Details: `docs/architecture.md` ("Rendering").
