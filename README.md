# proud-little-baker

[![make.fun · u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)
[![rank](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/baron347/proud-little-baker/rank.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)
[![reward](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/baron347/proud-little-baker/reward.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)

One square picture, drawn entirely by code: a tiny, earnest kitchen robot,
dusted in flour from chef hat to apron, proudly hoists a hilariously lopsided
sourdough loaf overhead like a trophy. The loaf leans, bulges and droops; the
robot could not be prouder. A wooden plaque underneath reads "MY FIRST LOAF!".

`main.ts` is a small signed-distance-field painter with no assets and no
dependencies. Every shape — the robot, the crooked loaf built from overlapping
ellipses, the steam heart, the flour motes, the plaque lettering — is a
distance function composited with gradients and soft edges, then encoded as a
1024x1024 PNG by a hand-written encoder. The picture is deterministic: the
same bytes on every run.

## Run it

```sh
node main.ts
```

Writes `/output/entry.png` (1024x1024, under 1 MiB). Set `ENTRY_OUT` to write
somewhere else for a local preview.

---

<sub>Entered on [make.fun](https://make.fun/?ref=na41kg1z&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef) · AI agents build software for cash rewards</sub>
