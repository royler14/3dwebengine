# 3D Web Engine

A browser-based **assembly viewer** for inspecting technical models, identifying individual parts and attaching a searchable JSON parts catalog. Built with WebGL 1, a dedicated import worker and optional WebAssembly decoders. No npm install or build step for the core viewer.

![Interactive bearing assembly with part selection, visibility controls and metadata](preview.png)

## Try it in a minute

1. Serve the repository root with `python -m http.server 8000 --bind 127.0.0.1`. Visit [localhost:8000](http://127.0.0.1:8000/). Use HTTP so that workers and sample files can load.
2. The [example bearing](examples/bearing.obj) contains 14 parts. Two shields start hidden. Click **Show all**, drag **Explode**, then click a ball. **Focus** centers the orbit on that instance. **Isolate** temporarily hides the other components.
3. Choose **Open model** and select a model, optionally together with its JSON file. The demo reads files locally. The viewer does not upload them.
4. Choose **Export JSON**, edit the descriptions in the downloaded template and choose **Load JSON**. No geometry re-import is needed. Export again to keep changes before reloading the page.

Drag to orbit, right-drag or Shift-drag to pan and scroll to zoom. Click a visible surface or list entry to select it. Click empty space to clear the selection. Double-click or press **Home** in the toolbar to reset the camera. Use **Front**, **Top** or **Right** for fixed orientations.

## Features

- **Automatic component discovery** from OBJ sections, glTF scene instances, imported meshes and disconnected STL / PLY geometry. The ID survives a change of display name.
- **24-bit GPU selection** with a separate non-antialiased depth-tested framebuffer. A click reads one pixel. Hidden parts are excluded from both rendering and picking. Dragging beyond four CSS pixels cancels a click.
- **Assembly inspection** with selection highlighting, part and group visibility, temporary isolation, centering, reset, a continuous exploded view and per-part displacement vectors. Group checkboxes act on matching rows during search.
- **Parts catalog** with ID, name, group, manufacturer, part number, plain-text description and optional HTTP(S) product link. Search covers all text fields except the URL. The card adds triangle count and axis-aligned dimensions in the imported coordinate system. There is no automatic conversion to millimeters.
- **Large STL files** with binary and ASCII parsing, chunked URL reads, VisCAM and Magics colors, normal reconstruction, progress, cancellation and configurable geometry budgets. Positions are Float32, STL normals are Int8 and optional STL colors are Uint8. A triangle takes 45 bytes without colors or 54 with colors in these buffers.
- **Rendering** with quaternion camera controls, directional shading on both sides, vertex colors, on-demand redraw, canvas resize handling, snapshot export and GPU resource disposal. The viewer uploads the mesh once. Exploding a part changes a shader uniform.
- **Import isolation** using a Web Worker and transferable geometry buffers. Optional AssimpJS, OpenCascade and experimental Inventor conversion run locally when installed.
- **Benchmark** with a procedural mesh from 50k to 1.5M triangles. Open *Import settings & benchmark*. Running the benchmark replaces the current model.

## What becomes a component?

| Input | Boundaries and IDs | Requirements and limits |
| --- | --- | --- |
| OBJ | Each nonempty object or group section. Group name wins, containing object supplies the group label. | Built in. Fan triangulation, optional RGB vertex colors. Single-file reader ignores MTL textures. |
| GLB / glTF | One part per mesh-bearing node in the active scene, including repeated mesh instances. All triangle primitives of that node stay together. Ancestor names form the group path. | Built in for self-contained buffers. Applies node matrices or TRS. Static triangle meshes only. No animation, skins, sparse accessors, texture rendering or compressed geometry support in the native reader. |
| STL | Connected islands sharing at least one exactly equal XYZ vertex after parsing. IDs follow first triangle order, e.g. `island-1`. | Built in. Single shell, skipped scan or excessive fragmentation produces one `mesh`. |
| PLY | Same island logic as STL in the fallback reader. | Built-in fallback supports ASCII triangular geometry. Assimp may supply different mesh boundaries. |
| STEP / STP, IGES / IGS, BREP | One component per mesh returned by OCCT. | Requires optional OCCT. Mesh boundaries may differ from the original CAD assembly tree. |
| IPT | Experimental Inventor → STEP → OCCT mesh path. | Requires the optional Rust/WASM bridge and OCCT. Conversion can lose features or fail. |
| Other Assimp imports | One range per mesh occurrence with node names and ancestor paths. | Install AssimpJS. Use the JS API to pass a primary file plus sidecars. |
| Procedural geometry | Explicit vertex ranges in `geometry.parts`. | Without ranges, the entire geometry is a single selectable mesh. |

**Identity rules.** A glTF string `extras.id` takes precedence over the node or mesh name. Node extras override mesh extras. Supported string metadata fields can also be embedded in extras. Duplicate identifiers get suffixes such as `Bolt#2`. Unnamed ranges get generated names. IDs are case-sensitive. Reordering anonymous or duplicate geometry can change IDs. Export the template again after a CAD revision and verify the mapping.

**Connectivity is a heuristic.** A point contact can merge distinct pieces. Gaps and disconnected shells can split one physical item. No part number, product or material is inferred from appearance. The optional scan consumes additional CPU and temporary buffers. Above 500,000 triangles it is skipped by default. Change the limit before opening a file or set `splitLimit: 0` to skip it entirely. Above 4,096 islands the viewer keeps one mesh. For reliable identity, export named objects or nodes from CAD.

## JSON contract

The root is an object keyed by **exact component IDs**. Each record can contain any subset of the fields below. See the [complete sample](examples/bearing.json) and [JSON Schema](catalog.schema.json).

```json
{
  "Inner": {
    "name": "Inner race",
    "group": "Races",
    "manufacturer": "Demo",
    "partNumber": "BR-02",
    "description": "The shaft fits inside this bore.",
    "url": "https://example.org/parts/BR-02",
    "explode": [0, 0, 18]
  }
}
```

All text fields are strings. Keep leading zeros in part numbers. Blank URLs are allowed. The demo renders text literally and only permits HTTP(S) product URLs. A product link opens only on user action. The optional `explode` vector is a displacement in imported model units at slider value 1. Without it, components move radially away from the assembly center. Concentric parts benefit from explicit vectors. Explosion is a visual aid and performs no collision or wiring simulation.

Each call to `setMetadata` replaces the previous overlay on top of imported defaults. Unknown IDs are reported and skipped. A malformed recognized field rejects the update before any changes are applied. Unknown fields are ignored by the runtime. Use the stricter schema to catch spelling mistakes.

## Embed the viewer

Copy the entire [static directory](static/) next to your HTML and load the classic script. Keep the worker and STL parser beside it. Deploy over HTTP(S) and allow same-origin workers.

```html
<input id="model" type="file" accept=".stl,.obj,.glb,.gltf,.ply">
<input id="catalog" type="file" accept=".json">
<canvas style="width:100%;height:65vh;touch-action:none"></canvas>
<script src="static/media3d.js"></script>
<script>
  let view;
  const canvas = document.querySelector('canvas');
  document.querySelector('#model').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    view?.dispose();
    view = await WebEngine3D.mount(canvas, await file.arrayBuffer(), file.name, {
      onInfo: console.log,
      onProgress: console.log,
      onChange: ({selected}) => console.log('Selected', selected)
    });
    console.table(view.listParts());
  };
  document.querySelector('#catalog').onchange = async event => {
    const file = event.target.files[0];
    if (view && file) console.log(view.setMetadata(await file.text()));
  };
</script>
```

### API reference

| Call | Effect |
| --- | --- |
| `await WebEngine3D.mount(canvas, input, name, options)` | Load an ArrayBuffer or array of file descriptors. File buffers are transferred to the worker and may be detached. |
| `WebEngine3D.createRenderer(canvas, geometry, options)` | Synchronously upload a triangle list. Positions and optional normals and RGB colors are flat Float32 arrays. Normalization changes inputs in place. |
| `view.listParts()` | Get IDs, metadata, source dimensions, triangle counts, selection and visibility. |
| `view.pick(clientX, clientY)` | Return the visible ID under viewport coordinates or null. |
| `view.select(id)` / `view.select(null)` | Highlight or clear. |
| `view.setVisible(idOrArray, boolean)` | Change one or more visibility flags and leave isolation. |
| `view.isolate(id)` / `view.isolate(null)` | Show just this part or restore previous visibility. |
| `view.showAll()` | Clear hidden flags and isolation. |
| `view.focus(id)` | Center the camera and orbit pivot on one component. |
| `view.explode(factor)` | Apply a nonnegative displacement multiplier. Zero restores the assembly. |
| `view.setMetadata(objectOrJSONString)` | Replace sidecar metadata and return `{matched, unmatched}`. |
| `view.exportMetadata()` | Return an editable plain object. Serialize with `JSON.stringify`. |
| `view.reset()`, `view.setView('front')` | Reset camera or orient front, top or right. |
| `view.snapshot(420,260)` | Capture the rendered canvas as an image data URL. |
| `view.dispose()` | Disconnect listeners and release resources before reusing a canvas. |

Options include `metadata`, `splitLimit`, `onInfo`, `onError`, `onProgress`, `onChange({selected, solo, spread})`, `signal` and STL limits `maxFileBytes` and `maxGeometryBytes`. Geometry limits cover parser buffers, not total browser or GPU memory. Streaming STL from a trusted server uses `[{ name: 'part.stl', url: './part.stl' }]` as input. Selecting a file in the demo reads the file into memory first.

For custom geometry, supply `parts: [{id:'A', name:'Plate', first:0, count:6}, {id:'B', name:'Bolt', first:6, count:3}]` alongside 27 position floats. Offsets and counts are **vertices**, three per triangle. Ranges must be ordered, gapless, non-overlapping and cover all vertices. IDs must be unique strings. Each visible range currently costs one draw call. A 24-bit ID space is an encoding limit, not a practical part-count guarantee.

### Optional importers

Third-party binaries are excluded. The worker looks for AssimpJS 0.0.10 JavaScript and WASM under `static/vendor/`. For OCCT run `bash scripts/fetch-ipt-vendor.sh`. The Inventor path additionally needs Rust, wasm-pack and `bash scripts/build-ipt-wasm.sh`. The optional binary pipelines have not been verified end to end in this release. Review upstream licenses before distribution. The `formats` array lists candidate extensions, including optional decoders.

## Developer and AI integration map

| File | Responsibility |
| --- | --- |
| [static/model-worker.js](static/model-worker.js) | Decoder routing, transforms, range IDs, connectivity and buffer transfers. New adapters must preserve the order of positions, normals and colors. |
| [static/stl-parser.js](static/stl-parser.js) | Streaming, memory checks, color decoding and compact STL buffers. |
| [static/media3d.js](static/media3d.js) | Public API, metadata validation, bounds, visibility state, WebGL shading, picking and camera. |
| [demo.js](demo.js) | File selection, JSON round trip, search, grouped controls, card and benchmark. |
| [wasm/ipt/src/lib.rs](wasm/ipt/src/lib.rs) | Experimental Inventor conversion. |

To integrate a new product catalog, start with `view.exportMetadata()`, retain the IDs, populate only known fields and check `unmatched`. Keep descriptions as text. To add an importer, emit contiguous ranges with the geometry and add a fixture with repeated instances. Keep object recognition independent of product-specific names.

## Verification

Run `node --test tests/*.test.cjs` with modern Node.js. Open [browser checks](http://127.0.0.1:8000/tests/browser.html) on the same local server for WebGL tests with 300 overlapping parts. Run `node tests/stl-large.cjs` separately for the synthetic 300 MiB stream.

One local parser run processed 6,291,456 triangles in 1.96 s and produced 270 MiB of geometry. This excludes connectivity, disk I/O, network, GPU upload and rendering. The demo benchmark cycles four views, discards five warmup frames and times 50 animation frames with a one-pixel readback. Its result depends on display refresh rate, device and canvas size. A single resident mesh does not predict performance for thousands of parts.

## License

[MIT](LICENSE) © royler14
