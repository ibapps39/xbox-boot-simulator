# Xbox Boot Lab

A small, readable Three.js project that renders a procedural Xbox-inspired boot animation in real time. It is a browser-based visual study: it does not execute Xbox firmware, model the full hardware boot, or include original Microsoft startup assets.

## Run it

The project is a static site with no build step. Open `index.html` through any static web server, or publish the repository with GitHub Pages. Three.js 0.174.0 is vendored locally under `vendor/three/`, so rendering does not depend on a runtime CDN request; its MIT license is included beside the modules. No npm install or bundler is required.

For the first GitHub Pages deploy, open **Settings → Pages** and set the build source to **GitHub Actions**. Then rerun the failed deployment in **Actions** (or push another commit). GitHub Pages availability for a private repository depends on the account plan; if it is unavailable, the repository must be public or use a plan that supports private-repository Pages.

## Learn from the source

- `index.html` contains the semantic page, simulator controls, and boot-stage timeline.
- `styles.css` contains the responsive layout and the dark green diagnostic-console look.
- `src/main.js` sets up the scene, wires controls, advances the eight-second timeline, and renders every frame.

The main shape is a `SphereGeometry` whose undeformed positions are retained as a baseline. `deformGeometry()` normalizes each baseline vertex, evaluates three directional sine/cosine waves, blends them, applies a radial displacement, and marks the position buffer dirty. The controls write directly to `settings.lobes`, `settings.amplitude`, `settings.breath`, and `settings.rotation`. Each control exposes its active variable, range/step, substituted equation, and a live source excerpt whose line numbers are found from `src/main.js` itself. The runtime panel reports FPS, rendered frame interval, vertices, triangles, and draw calls; it does not claim GPU timing.

The boot timeline is intentionally an educational summary: MCPX ROM, 2BL loader, kernel, then startup animation. Exact firmware behavior varies by revision, and this visualization does not claim to reproduce low-level execution or the original animation frame-for-frame.

## Sources

- [XboxDevWiki: Boot Process](https://xboxdevwiki.net/Boot_Process)
- [xboxllr: Native Xbox startup intro notes](https://github.com/mstan/xboxllr/blob/master/docs/NATIVE-BOOT-INTRO.md)
- [Three.js documentation](https://threejs.org/docs/)

The native intro notes describe a source-derived presentation reconstruction and clearly distinguish it from firmware execution. This project follows that distinction and uses its own procedural geometry and interface.
