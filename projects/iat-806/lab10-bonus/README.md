# Lab 10 [bonus] — The Lantern Swordsman

An isometric, 8-bit graveyard duel built on the Lab 10 creatures. The mouse is a little swordsman, the creatures are rivals with personalities, and the characters talk through the same OpenRouter setup as Lab 09. Every picture is drawn in code and every sound is generated while you play.

## Play

1. Paste your OpenRouter key and pick a free model (or choose "play without AI"). The key stays in the page and is never saved. The game loads after this step.
2. Move the mouse to walk. The swordsman is the cursor.

| Input | What happens |
| --- | --- |
| Left click | **Storm Slash**: a dash and three sword strokes. The third stroke sends rivals running. |
| Right click | Calls **Mochi**, the friend, who drops in, makes nearby rivals dance, and fights. Right click again and Mochi says goodbye with a line written by the AI. |
| Space | **Thunder Fall**: charge, lightning on every rival nearby, impact frames. Needs a few seconds to recharge. |
| M | Sound on or off |

## The structure (as in the Lab 10 starter)

```
personalities.js   Personality, Brave, Timid, Sneaky, Showoff (and Loyal for Mochi)
sketch.js          STATES, Creature, the hero, the scene
```

The page loads `personalities.js` and then `sketch.js`, last, in that order. The helpers `sprites.js`, `audio.js` and `llm.js` load before them.

`Creature` is a small state machine. It never asks which personality it has. It only calls `this.personality.chase(this, target)`, `flee`, `wander`, `onHit`, `calmDown` and reads `color`.

| State | Way in | Way out | Look |
| --- | --- | --- | --- |
| wandering | start, or after another state | sees the hero, or gets bored | strolling |
| chasing | sees the hero | loses the hero, or is hit | red mark, speed streaks |
| fleeing | after a hit | far enough away | sweat drops, dust |
| dizzy | hit (Brave, Showoff) | timer, then fleeing | orbiting stars, wobble |
| sleeping | wandered too long | hero comes close | curled up, floating Z |
| hiding | hit (Sneaky) | hero far away, or too close | smoke, half see-through behind a grave or tree |
| dancing | Mochi lands nearby | timer, then chasing | hopping, music notes |
| dead | thunder, or hit (Timid) | timer | lying flat, X eyes, halo |

## The AI voices

- One call at the start fills a pile of lines for every character. Then a few live calls (a rival reacting to the thunder, the hero after a combo, Mochi landing), at least 25 seconds apart, at most 20 per session. Mochi's goodbye is always a live call.
- OpenRouter's free models allow 20 requests a minute and 50 a day (1,000 a day after buying $10 of credits). The game stays well inside that.
- If a call fails, is rate limited or is too slow, the game quietly uses its stock lines. Model text is drawn on the canvas as plain text, never as HTML.

## Sound

Built with WebAudio oscillators and filtered noise: sword strokes (noise sweeping up in pitch), hits, thunder (a crack, then a long rumble), the friend's jingle, a dizzy warble and a small spooky chiptune loop. Browsers only allow sound after a click, so it starts with the start button.

## The characters

All of them are original and made for this lab: the Lantern Swordsman, Mochi, the Bone Duelist, the Wisp Apprentice, the Shadow Blade and the Pumpkin Knight. The page title is a placeholder and can be renamed.
