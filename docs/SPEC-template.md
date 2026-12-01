# Spec: <short name>

A spec is written and approved **before** any work starts. It stays a draft until the maintainer approves it, and the blind review (`npm run ship -- --spec <this file> <range>`) judges the finished change against it and nothing else.

Status: Draft | Approved (date)

## What it is for
One or two sentences: who uses it and what it lets them do.

## Picture
A link to the approved picture or Figma frame. No picture, no build.

## Acceptance (each line is checked Met or Not met)
- [ ] ...
- [ ] Works at 1440, 1024, 768 and 320, light and dark, nothing cut off or scrolling sideways.
- [ ] BELLA parts and tokens only; no new values in `app/src`.

## Must not
What this change must not do or add. Models give more than asked: say what to leave out.
- Must not ...

## Parts and tokens it uses
Existing BELLA parts and tokens. A missing part is a gap: it goes into BELLA first, not into the page.

## Out of scope
What waits for a later spec.
