# M4 atlas studio and anatomical load test

The Anatomy lab displays the verified Allen CCFv3 `ccf_2017` label volume in its documented
anterior–posterior, dorsal–ventral, and left–right axes. The renderer uses millimetres, keeps the
volume index origin in the mesh manifest, and links each selected region to the pinned ontology.
The browser provides eight region surfaces, a translucent whole-brain outline, isolation and
hemisphere controls, and three orthogonal planes with lossless source-label lookup and 3D cutaways.
[Data and orientation verification](CCF_2017.md)

## Build and run on the Omen

With the pinned annotation and ontology in `data/allen-ccf2017` and the native SOFA environment
installed, run the following from the repository root.

```powershell
uv sync --locked --dev --group atlas
npm.cmd --prefix studio ci
uv run --locked --group atlas python -m insilcision.ccf_mesh data/allen-ccf2017 artifacts/atlas
uv run --locked --group atlas python -m insilcision.ccf_volume artifacts/atlas artifacts/m4/ca1-volume.npz
pwsh -NoProfile -File simulator/windows.ps1 ca1
pwsh -NoProfile -File simulator/windows.ps1 studio
```

Choose fresh output directories when rebuilding. The `ca1` launcher uses `-Volume` and `-Output`
for alternate paths. Studio finds the default pack and load-test result at startup. Keep a local
atlas pack directory with all of its manifest files together. Open the [Anatomy lab](http://127.0.0.1:8765/atlas)
and use **SOFA load test** to inspect recorded rest, held, and released states if the result
matches the active atlas manifest. The Mechanics lab retains the live synthetic-sheet session.

For browser verification in installed Edge, use the Playwright recording setup in the
[development handoff](DEVELOPMENT_HANDOFF.md), then run `npm.cmd --prefix studio run test:atlas`
against the active Studio server. The test covers orbit, selection, isolation, hemisphere
filtering, all three sections, keyboard and pointer lookup, mesh clipping, navigation to Mechanics,
and the load-test states when present. It checks the coronal voxel at indices (248, 120, 150)
against Allen structure 672.

## Geometry evidence

The pack verifies the input hashes and extracts each region's ontology descendants by binary
isosurface extraction on its specified grid. The renderer preserves atlas orientation and
spacing. Most display meshes sample at 50 µm, cerebellum at 75 µm, and the outer context at
100 µm. All displayed slice pixels come from the 25 µm label lattice. Field CA1 comes from the
full-resolution mask. Its 254,036 triangles form two edge-connected components with zero
boundary edges, edges incident to more than two faces, or degenerate triangles.
The 0.5 boundary-crossing test matched the sampled masks at all extracted edge vertices.
The manifest separately records inner-cell vertices produced by the extraction algorithm.
A second pack build matched the manifest byte for byte, including the source, surface, and label hashes.

Hypothalamus, cerebellum, and corpus callosum have nonmanifold edges in their display meshes.
Studio identifies them in the selected region readout, and their edge counts remain in the manifest.
They are available for exploration. The verified CA1 scaffold is the only solid prepared for
this run. [Marching-cubes method](https://scikit-image.org/docs/0.25.x/api/skimage.measure.html#skimage.measure.marching_cubes)

The left CA1 simulation volume is a separate 150 µm center-sampled solid. A connected component
had 1,520 cells. Three cells were removed at diagonal edge-only contacts, leaving 1,517 cells.
The six-tetrahedron decomposition per cell produced 9,102 positive-volume tetrahedra,
2,455 nodes, and a 5.119875 mm³ solid. It has 3,396 outward boundary triangles with zero open
or nonmanifold edges. The pack and scaffold checksums, hemisphere, source labels, discarded cells,
and sample spacing are recorded with the run.

## Native SOFA evidence

The model is a homogeneous corotational elastic scaffold with assumed Young's modulus 1.5 kPa,
Poisson ratio 0.40, density 1,000 kg/m³, and fixed nodes at the anterior end. A measured sum of
1 µN was applied along positive AP over 192 surface nodes. The mass reported by SOFA agreed with
the scaffold volume and specified density. The 100-step run used 5 ms steps.

| State at sampled instant | Peak node displacement | Mean AP displacement of loaded nodes |
| --- | ---: | ---: |
| Zero-load control | 0 µm | 0 µm |
| Held at 0.275 s | 279.5 µm | 109.2 µm |
| Released at 0.500 s | 27.4 µm | 0.8 µm |

Fixed nodes stayed fixed, and the minimum determinant ratio across all steps was 0.9906.
The model establishes a finite response under the specified load, with reduced displacement after release.
An independent same-host rerun matched all 100 measured trace rows.
Material calibration, instrument contact and biological interpretation require their own evidence.
[SOFA tetrahedral FEM](https://sofa-framework.github.io/doc/components/solidmechanics/fem/elastic/tetrahedronfemforcefield/)

## Synthetic cutting topology diagnostics

Run `pwsh -NoProfile -File simulator/windows.ps1 topology` to produce the independent mapping
audit. The audit recovers original vertex identities from undeformed positions on the primary
sheet, then cross-checks both directions of the subset maps and exact face membership.
All 50 recorded frames passed. At the last frame, 28 primary triangles had been removed,
including 4 from the initial path subset and 18 from the initial off-path subset. The other
6 belonged to neither subset.

The pinned SOFA modifier dispatches the deletion event before destroying source triangles.
The subset mapping has already shrunk its arrays when its ending-event check compares them
against the source size. This explains the observed size mismatch during notification, and the
post-action audit verifies the resulting map for this baseline. The engine diagnostics are
preserved. Upstream reward, centerline-completion scores, and behavior outside this audited
trace remain separate validation tasks.
[Triangle removal source](https://github.com/sofa-framework/sofa/blob/2628b9f29cf3e082a514ca591f5a998bc3b0331d/Sofa/Component/Topology/Container/Dynamic/src/sofa/component/topology/container/dynamic/TriangleSetTopologyModifier.cpp#L312-L348)
[Subset mapping source](https://github.com/sofa-framework/sofa/blob/2628b9f29cf3e082a514ca591f5a998bc3b0331d/Sofa/Component/Topology/Mapping/src/sofa/component/topology/mapping/SubsetTopologicalMapping.cpp#L450-L474)

The atlas pack, simulation runs, and atlas-derived screenshots and recordings remain local
research artifacts. [Allen terms and attribution](CCF_2017.md#omen-evidence-2026-12-28)
