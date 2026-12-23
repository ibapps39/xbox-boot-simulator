# Xbox Boot Lab

A small, readable Three.js project that renders a procedural Xbox-inspired boot animation in real time. It is a browser-based visual study: it does not execute Xbox firmware, model the full hardware boot, or include original Microsoft startup assets.

## Run it

The project is a static site with no build step. Open `index.html` through any static web server, or publish the repository with GitHub Pages. The page loads Three.js 0.174.0 as an ES module from jsDelivr and does not need npm or a bundler.

For the first GitHub Pages deploy, open **Settings → Pages** and set the build source to **GitHub Actions**. Then rerun the failed deployment in **Actions** (or push another commit). GitHub Pages availability for a private repository depends on the account plan; if it is unavailable, the repository must be public or use a plan that supports private-repository Pages.

## Learn from the source

- `index.html` contains the semantic page, simulator controls, and boot-stage timeline.
- `styles.css` contains the responsive layout and the dark green diagnostic-console look.
- `src/main.js` sets up the scene, wires controls, advances the eight-second timeline, and renders every frame.

The main shape is a normal `SphereGeometry`. At scene creation, the code saves its original vertex positions. In each animation frame, `deformGeometry()` normalizes each original vertex, evaluates three directional sine/cosine waves, combines them, and moves the vertex radially. The distortion, lobe count, pulse, and rotation sliders feed directly into that calculation. Vertex normals are recalculated before rendering so the lighting follows the changing surface.

The boot timeline is intentionally an educational summary: MCPX ROM, 2BL loader, kernel, then startup animation. Exact firmware behavior varies by revision, and this visualization does not claim to reproduce low-level execution or the original animation frame-for-frame.

## Sources

- [XboxDevWiki: Boot Process](https://xboxdevwiki.net/Boot_Process)
- [xboxllr: Native Xbox startup intro notes](https://github.com/mstan/xboxllr/blob/master/docs/NATIVE-BOOT-INTRO.md)
- [Three.js documentation](https://threejs.org/docs/)

The native intro notes describe a source-derived presentation reconstruction and clearly distinguish it from firmware execution. This project follows that distinction and uses its own procedural geometry and interface.
