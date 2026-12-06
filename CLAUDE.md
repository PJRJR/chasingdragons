# Chasing Dragons

MM 621 final project. A desktop-only interactive art game. The cursor is a butterfly net. A hand-drawn dragon always flees and can never be caught. The scales it sheds can be caught for points.

## Code style (the student must explain every line in class)
- Keep code simple and readable at a beginner-intermediate level: classes, arrays, loops, conditionals, an animation loop, events, and basic vector math (distance, angle).
- Use small, clearly named functions and variables. Write short comments that say why, not just what.
- No clever one-liners, deep abstractions, or extra architecture.
- If harder logic is truly needed (math, physics, mesh, easing), use it, then give a short plain-language summary of what it does and why it is needed.
- After each task, explain every changed file in short bullets.
- Only do the task asked. Do not build ahead.

## Stack (versions are pinned in package.json; do not upgrade)
- Vite with vanilla JS, PixiJS v8, GSAP, Matter.js, Howler.js.
- Pixi v8 only: async app.init, Assets.load, MeshRope, circle() instead of drawCircle(). Check Pixi code against pixijs.com/8.x.
- Use plain JS for simple math such as chase logic.
- Audio files must be MP3 so Safari can play them.

## Conventions
- Images go in public/assets/images, named projectname-descriptor.format (for example chasingdragons-body.png). Sounds go in public/assets/sounds.
- Write commit messages as one plain sentence saying what changed.