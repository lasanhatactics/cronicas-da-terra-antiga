# MUSIC.md — Chronicles of the Arena (v3)

Music credits for the background music and stingers shipped in
`assets/audio/`. All music is by **Kevin MacLeod (incompetech.com)**,
used under the **Creative Commons Attribution 4.0 International
(CC BY 4.0)** license — https://creativecommons.org/licenses/by/4.0/

Required attribution (also shown in the in-game credits — see
`MANUAL.md` §11):

> "Darkness is Coming", "Volatile Reaction", "Strength of the Titans"
> and "Hero Down" by Kevin MacLeod (incompetech.com)
> Licensed under Creative Commons: By Attribution 4.0 License
> http://creativecommons.org/licenses/by/4.0/

## Tracks

| File | Track | Artist | Plays | License | Source |
|---|---|---|---|---|---|
| `assets/audio/menu_darkness_is_coming.mp3` | Darkness is Coming | Kevin MacLeod | Menu screen (loop) | CC BY 4.0 | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Darkness%20is%20Coming.mp3 |
| `assets/audio/combat_volatile_reaction.mp3` | Volatile Reaction | Kevin MacLeod | Combat (loop) | CC BY 4.0 | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Volatile%20Reaction.mp3 |
| `assets/audio/stinger_victory.mp3` | Strength of the Titans (opening 20 s excerpt, faded out) | Kevin MacLeod | Arena / run victory (one-shot) | CC BY 4.0 | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Strength%20of%20the%20Titans.mp3 |
| `assets/audio/stinger_defeat.mp3` | Hero Down (opening 20 s excerpt, faded out) | Kevin MacLeod | Run defeat (one-shot) | CC BY 4.0 | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Hero%20Down.mp3 |

All files are MP3, 192 kbps, 44.1 kHz stereo. Durations verified with
ffprobe: menu 2:51, combat 2:45, stingers 20 s each.

## Why these tracks

- **Menu — "Darkness is Coming":** slow, dark, brooding and ominous —
  the calm before the arena. (Described on its incompetech page as dark
  and atmospheric; used in D&D / dark-fantasy contexts.)
- **Combat — "Volatile Reaction":** 7/4 time, blasting brass and
  pounding percussion. Incompetech's own description: "Suitable for
  fights, evil, or a calm day at the park... in hell." Feel tags:
  Action, Aggressive, Dark, Intense. Conan-style orchestral brutality.
- **Victory — "Strength of the Titans":** triumphant epic brass.
- **Defeat — "Hero Down":** slow, somber, mournful.

## Technical notes

- Music plays through HTMLAudio (`assets/audio/*.mp3`, relative paths —
  works both from a web server and from double-click / `file://`).
- The 🎵 Music button (mute toggle) controls the file tracks; SFX have
  their own separate mute. If a browser blocks autoplay before the
  first click/keypress, the track resumes on the next user gesture.
- If an MP3 file fails to load (missing/corrupt), the game falls back
  to the old synthesized WebAudio loop (menu A-minor arpeggio 76 BPM,
  combat D-minor drive 132 BPM), so the game never goes silent by
  accident. The synthesized victory fanfare is likewise the fallback
  if the victory stinger file cannot play.
- Sound effects remain 100% synthesized WebAudio (Foley engine) — no
  audio files for SFX. The game works silently if audio is unavailable.
