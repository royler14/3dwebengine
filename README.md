# Idea Tree 3D

A small browser viewer for large triangle meshes. Open a local STL or OBJ, orbit the model, capture a preview or benchmark an existing WebGL setup. Files selected in the demo stay on your machine.

![Procedural demo ring rendered in WebGL](preview.png)

## Run locally

From the repository root, run `python -m http.server 8000 --bind 127.0.0.1` and open [the demo](http://127.0.0.1:8000/). Use HTTP so the browser can load the worker. No build step is needed for STL or the procedural demo.

Drag to orbit, right-drag to pan and scroll to zoom. **Benchmark mesh** replaces the current file with a generated ring at the selected resolution.

## Embed

Copy the static directory beside your page. Load the viewer as a classic script.

```html
<input id="file" type="file" accept=".stl,.obj">
<canvas style="width:100%;height:65vh;touch-action:none"></canvas>
<script src="static/media3d.js"></script>
<script>
  let view;
  document.querySelector('#file').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    view?.dispose();
    view = await IdeaTree3D.mount(
      document.querySelector('canvas'), await file.arrayBuffer(), file.name,
      { onInfo: console.log, onError: console.error }
    );
  };
</script>
```

- `mount(canvas, input, name, options)` returns a promise. Input can also be an array of file descriptors with name and buffer. Put the primary file first. The worker takes ownership of transferred buffers.
- To stream binary STL from a trusted same-origin server, pass `[{ name: 'part.stl', url: './part.stl' }]` and the name `part.stl`. Options include signal, onProgress, maxFileBytes and maxGeometryBytes for STL. Local file selection in the demo reads the full input first.
- `createRenderer(canvas, {positions, normals, colors, hasColors}, options)` accepts flat Float32Array triangle coordinates, nine values per face. Normals and RGB colors in [0,1] are optional. Set hasColors for color metadata. Normalization modifies arrays in place.
- Use `view.setView('front')`, `view.setView('top')`, `view.setView('right')`, `view.reset()`, `view.snapshot(420,260)` and `view.dispose()`. Dispose before reusing a canvas.

## Architecture and scope

The STL worker parses ASCII and binary data, supports facet colors, and packs normals into signed bytes. A plain triangle uses 45 bytes of vertex data. WebGL 1 uploads the mesh once and redraws on demand with one drawArrays call. The camera uses quaternions. The core flattens geometry. It has no assembly hierarchy, scene editor, physical simulation or per-part picking.

The worker also has basic fallback readers for OBJ, ASCII PLY and some self-contained GLB/glTF meshes. Materials, external resources and scene transforms may be lost. The formats array includes optional importer extensions and does not guarantee a decoder is installed.

### Optional importers

Third-party binaries are excluded. The worker looks for AssimpJS 0.0.10 JavaScript and WASM files under `static/vendor/`. For OCCT run `bash scripts/fetch-ipt-vendor.sh`. The experimental Inventor path additionally needs Rust, wasm-pack and `bash scripts/build-ipt-wasm.sh`. These optional paths are unverified in this standalone release. Review upstream licenses before distributing dependencies.

## Tests and measurements

Run with a modern Node.js runtime with Web Streams support.

```sh
node --test tests/stl-parser.test.cjs
node tests/stl-large.cjs
```

The second command generates a 300 MiB binary STL stream with 6,291,456 triangles. A local run took 1.96 s and produced 270 MiB of geometry. Process RSS at completion was 400 MiB. This measures parsing only, excluding disk I/O, network, GPU upload and rendering.

Example demo run with Edge 159 headless, GTX 1050 Ti, ANGLE D3D11 and a 1920 × 1080 drawing buffer.

| Triangles | Frames/s | p95 frame time |
| ---: | ---: | ---: |
| 50,000 | 60.6 | 18.3 ms |
| 250,000 | 59.9 | 18.3 ms |
| 750,000 | 59.9 | 17.9 ms |
| 1,500,000 | 60.0 | 18.0 ms |

The benchmark cycles four camera views, discards five warmup frames and times 50 animation frames with a one-pixel readback. The refresh rate limits these results. They describe a single resident mesh and do not establish maximum throughput or performance on other devices.

## License

[MIT](LICENSE) © royler14
