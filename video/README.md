# Explainer video (Remotion)

90-second judge explainer, rendered from React with Remotion.

- Rename the product or change on-screen numbers: `src/config.ts` (one place).
- Preview: `npx remotion studio src/index.ts`
- Render: `npx remotion render src/index.ts Explainer out/explainer.mp4 --codec=h264 --crf=16`

Scenes (30 fps): cold open, the queue, FIFO failure, title, four rules (fuse, lock, ranking, overflow), duel, proof, close.
Design tokens match the deck and app: `src/theme.ts`.
