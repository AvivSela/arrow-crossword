# 0066: Below 1024px only one header row stays on screen

> **Status:** accepted. Supersedes in part [0009](0009-auth-on-public-pages.md) (which row the account control is on, and up to what width). Superseded in part by [0074](0074-home-page-leads-with-a-board.md) (what the header holds on `/`, and its height there).

**Context.** Below 880px one line cannot hold the logo, language button, account control and "Play now", so the header has two rows. Both stayed on screen while scrolling, about 18% of a phone screen, and the row with the name had too little room for it.

**Decision.**
- The two rows last up to 1024px (was 880px): between the two, the section links and the account control left the name too little room on `/`.
- The top row holds the language button and the account control; the row under it holds the logo, section links and "Play now".
- The header is sticky with a negative `top`, so the top row scrolls away. Keyboard focus inside the header brings the whole of it back.
- While the account control shows a message (failed sign-in or sign-out, unsaved drafts), the header does not stick and the message has its own line.
- The DOM order stays as 0009 decided (the control between the language button and "Play now").
- `--lp-header-h` is what stays on screen (jump margins); `--lp-header-full` is the height at the top of the page (the editor's first screen).

**Consequences.**
- Below 1024px the tab order (logo, language, account, "Play now") does not follow the two rows top to bottom. Accepted: following both layouts would mean moving nodes by screen width.
- 62px stays on screen below 1024px, signed in or out (76px on `/` from 1024px).
- Language and account controls are reached by scrolling to the top, or by keyboard.
- Whatever sticks under the header offsets by `--lp-header-h`, not by the header's full height.
