# Procedural Knotwork and Rope Loop Generator

## Design specification

**Status:** Proposed  
**Primary output:** Deterministic SVG, with optional Canvas or raster rendering  
**Intended use:** A self-contained specification for implementing a procedural generator in another project

## Purpose

Build a generator that creates smooth, closed ornamental loops with configurable rotational symmetry. A generated loop can be rendered as a flat Celtic band, a dimensional cord, or a two- or three-strand rope. Where the loop crosses itself, the renderer assigns alternating overpasses and underpasses to produce a coherent knot diagram.

The generator should support three related activities:

1. Generate a closed centreline with threefold, fourfold, fivefold, or higher rotational symmetry.
2. Convert that centreline into a ribbon or rope with a texture that joins cleanly at the loop closure.
3. Detect self-intersections and render them as alternating woven crossings.

The geometry and topology should remain independent of colour, shading, animation, and application-specific presentation.

## Scope

### Required capabilities

- Generate a single smooth closed component with configurable rotational order `N`.
- Support controlled lobes, inward curls, outward curls, and self-intersections.
- Guarantee positional and tangent continuity at the loop closure.
- Sample the curve adaptively and construct an arc-length lookup table.
- Detect and classify self-intersections.
- Assign over-under states consistently and alternate them where the topology permits.
- Render a flat band, rounded cord, two-strand braid, or three-strand braid.
- Join the rope texture without a discontinuity at the loop closure.
- Preserve transparency in SVG and raster exports.
- Produce the same geometry and crossing assignment from the same seed and configuration.
- Reject or repair geometry that is unsuitable for a readable knot.

### Deferred capabilities

- Editing arbitrary hand-drawn paths.
- Simulating physical rope dynamics.
- Producing fabrication-ready meshes.
- Guaranteeing that every parameter combination forms a nontrivial mathematical knot in three dimensions.
- Automatically simplifying every possible dense or degenerate crossing arrangement.
- Supporting open-ended ropes. The first implementation should concentrate on closed components.

## Terminology

- **Centreline:** The mathematical curve from which a band or rope is constructed.
- **Component:** One closed centreline. A design may eventually contain several components.
- **Visit:** One traversal of a crossing by a component. A self-crossing has two visits.
- **Crossing:** A point where two non-adjacent centreline segments intersect in the two-dimensional projection.
- **Band:** A flat strip of constant or slowly varying width.
- **Cord:** A rounded single rope represented in two dimensions by outlines, highlights, and repeated ridges.
- **Braid:** Two or more internal strands twisting around the centreline.
- **Underpass gap:** The portion removed from the lower strand at a crossing.
- **Rotational order:** The number `N` of repeated motifs around the centre.
- **Arc length:** Distance measured along the centreline, written as `s`.

## Coordinate conventions

- Use a right-handed mathematical coordinate system while calculating geometry.
- Let positive `x` point right and positive `y` point up.
- Convert to SVG coordinates by negating `y`, or apply one transform to the final geometry.
- Express angles in radians internally.
- Normalize the curve parameter to `0 <= t < 2π`.
- Store colour and presentation values outside the geometry types.
- Use double-precision numbers for all geometry calculations.

## Closed curve model

### Symmetric Fourier curve

Represent a two-dimensional point as a complex number:

```text
z(t) = x(t) + i y(t)
```

The simplest useful `N`-fold curve is:

```text
z(t) = R exp(i t) + A exp(-i (N - 1) t + i psi)
```

In Cartesian form:

```text
x(t) = R cos(t) + A cos((N - 1)t - psi)
y(t) = R sin(t) - A sin((N - 1)t - psi)
```

Parameters:

- `N` is the rotational order and must be an integer of at least 3 for the primary generator.
- `R` is the main radius.
- `A` controls the depth of the repeated lobes or curls.
- `psi` changes the phase of the repeated motif.

The curve is closed because all frequencies are integers. It has matching derivatives at `t = 0` and `t = 2π`, so the join is smooth.

It has exact `N`-fold rotational symmetry:

```text
z(t + 2π/N) = exp(i 2π/N) z(t)
```

For the two-term curve, a cusp occurs when:

```text
A = R / (N - 1)
```

Values near this boundary produce pronounced inward turns. Values above it tend to produce looped lobes and self-intersections. The generator should test the result rather than assuming that a coefficient always produces a usable crossing arrangement.

### General Fourier form

Use additional harmonics for a larger design space:

```text
z(t) = centre + scale * exp(i rotation)
       * sum over m of c[m] exp(i (1 + mN)t)
```

Every frequency is congruent to `1` modulo `N`. This preserves the rotational identity:

```text
z(t + 2π/N) = centre
                  + exp(i 2π/N) * (z(t) - centre)
```

Useful frequency indices include:

```text
..., 1 - 2N, 1 - N, 1, 1 + N, 1 + 2N, ...
```

Negative frequencies introduce counter-rotation and are particularly useful for curl-back behaviour. Complex coefficients provide both magnitude and phase. Keep the number of active terms small enough that the effect of each parameter remains understandable.

A practical initial coefficient set is:

```text
c[0]  = R
c[-1] = A * exp(i psiA)
c[1]  = B * exp(i psiB)
```

This gives frequencies `1`, `1 - N`, and `1 + N`.

### Polar alternative

A polar model provides direct control over radial motion and angular reversal:

```text
r(t)     = R + A cos(Nt + phiR) + C cos(2Nt + phiC)
theta(t) = t + B sin(Nt + phiB) + D sin(2Nt + phiD)
x(t)     = r(t) cos(theta(t))
y(t)     = r(t) sin(theta(t))
```

The basic angular derivative is:

```text
theta'(t) = 1 + NB cos(Nt + phiB)
```

When `abs(B) > 1/N`, the curve reverses angular direction over part of each motif. This produces hooks and curls. The Fourier model should be the default because it generalizes cleanly, while the polar model can be offered as an alternative curve family.

### Curve regularity

The tangent vector must not vanish:

```text
speed(t) = sqrt(x'(t)^2 + y'(t)^2) > epsilonSpeed
```

Reject or perturb a curve when its minimum speed is below the configured threshold. A zero tangent produces a cusp, an undefined normal, and unstable ribbon offsets.

The generator should also reject exact retracing, where an interval follows the same locus as another interval. Ordinary transverse self-intersections are valid. Retraced intervals do not have a well-defined isolated over-under crossing.

## Seeded parameter generation

The public API should accept either explicit coefficients or a seed from which coefficients are derived.

Seeded generation should:

1. Initialize a documented deterministic pseudo-random generator.
2. Select `N`, unless supplied explicitly.
3. Select coefficients from bounded ranges.
4. Generate and validate the centreline.
5. Retry with derived sub-seeds when validation fails.
6. Stop after a fixed attempt limit and return a diagnostic error.

Random choices should be separated into named streams:

```text
curve:<seed>
crossings:<seed>
rope:<seed>
palette:<seed>
```

Changing the palette should not change the curve. Adding a rendering option should not change crossing assignments.

## Sampling and arc length

### Adaptive sampling

Do not rely on a fixed number of samples for every curve. Subdivide a parameter interval until the curve is sufficiently close to its chord.

For an interval `[t0, t1]`:

1. Evaluate `p0 = C(t0)`, `p1 = C(t1)`, and `pm = C((t0 + t1)/2)`.
2. Measure the distance from `pm` to the line segment `p0-p1`.
3. Accept the segment if the distance is below `flatnessTolerance` and the tangent rotation is below `maxTangentTurn`.
4. Otherwise subdivide the interval and repeat.

Seed the subdivision with boundaries at every repeated motif:

```text
t = 2πj/N, for j = 0...N
```

This keeps symmetry boundaries explicit and makes diagnostics easier.

### Arc-length table

For sampled points `p[j]`, build cumulative distances:

```text
s[0] = 0
s[j] = s[j - 1] + distance(p[j - 1], p[j])
L    = s[last]
```

Provide both mappings:

```text
t -> s
s -> t
```

Piecewise linear interpolation is adequate for the first version if the adaptive sampling tolerance is smaller than the rendering tolerance. A later version can refine `s -> t` with Newton iteration using the analytic derivative.

### Tangent, normal, and curvature

For the analytic curve:

```text
T(t) = C'(t) / length(C'(t))
N(t) = (-T.y, T.x)
```

Signed curvature is:

```text
kappa(t) = (x'(t)y''(t) - y'(t)x''(t))
           / (x'(t)^2 + y'(t)^2)^(3/2)
```

The ribbon half-width must remain below the local radius of curvature:

```text
abs(kappa(t)) * width / 2 < 1
```

Use a safety margin, such as `0.7`, rather than accepting the mathematical limit. Reduce the width or reject the curve if the limit is exceeded.

## Intersection detection

### Candidate discovery

Treat the adaptively sampled curve as a closed polyline. Compare non-adjacent segments using one of these methods:

- A uniform spatial grid for a straightforward initial implementation.
- A bounding volume hierarchy for large sample counts.
- A sweep-line algorithm if the project already provides a reliable geometry library.

The spatial grid is recommended initially. Insert each segment into every grid cell touched by its bounding box, then test segment pairs found in the same cell.

Exclude:

- A segment paired with itself.
- Adjacent segments.
- The first and last segments, which are adjacent across the loop closure.
- Pairs already tested through another grid cell.

### Segment intersection

For segments `P + uR` and `Q + vS`, solve:

```text
u = cross(Q - P, S) / cross(R, S)
v = cross(Q - P, R) / cross(R, S)
```

An interior crossing satisfies:

```text
epsilon < u < 1 - epsilon
epsilon < v < 1 - epsilon
```

Parallel or nearly parallel segments should not be registered as ordinary crossings.

Convert `u` and `v` to approximate parameter values and arc-length positions. Optionally refine them against the analytic curve by solving:

```text
C(tA) - C(tB) = 0
```

with a two-variable Newton method.

### Crossing quality

Let `TA` and `TB` be unit tangents at a crossing. The unsigned crossing angle is:

```text
alpha = asin(abs(cross(TA, TB)))
```

Reject or flag crossings below `minimumCrossingAngle`, initially 25 degrees. Shallow crossings need long underpass gaps and are visually ambiguous.

Merge duplicate detections when both arc-length positions are within `crossingMergeTolerance` of an existing crossing. Store the two visits in a canonical order so that results do not depend on grid iteration order.

### Clearance outside registered crossings

A wide band can collide even where its centreline does not intersect. Measure the distance between non-adjacent segments after known crossings have been excluded. Require:

```text
distance >= width + clearance
```

If the condition fails, reduce the width, adjust coefficients, or reject the curve.

## Knot topology

### Crossing representation

Each crossing contains two visits:

```ts
interface CrossingVisit {
  componentId: number;
  t: number;
  s: number;
  tangent: Vec2;
}

interface Crossing {
  id: number;
  point: Vec2;
  angle: number;
  visits: [CrossingVisit, CrossingVisit];
  overVisit: 0 | 1;
}
```

Sort each component's visits by arc length. Retain both the crossing identifier and which side of that crossing the visit represents.

### Alternating over-under assignment

Model each visit with a Boolean variable:

```text
0 = under
1 = over
```

Add two kinds of exclusive-or constraints:

1. The two visits at one crossing must differ.

```text
visitA XOR visitB = 1
```

2. Consecutive crossing visits along a component should alternate.

```text
visit[j] XOR visit[j + 1] = 1
```

Include the wraparound constraint between the final and first visits of a closed component.

Solve this parity graph with breadth-first search or a disjoint-set structure with parity. If a contradiction occurs, use one of these policies:

- **Regenerate:** Preferred for fully procedural output.
- **Relax alternation:** Remove the lowest-priority alternation constraint while preserving opposite states at every crossing.
- **Report:** Return the conflicting crossing sequence for an editor to resolve.

The default procedural policy should regenerate. A deterministic editor should use relaxation and mark the affected crossings.

### Multiple components

The first implementation may generate one component. The topology model should still include `componentId` so later versions can combine rotated components or linked rings.

For two components, alternating each component and making the two visits at every shared crossing opposite may produce a parity conflict. Use the same constraint solver and policy rather than assigning crossings by global drawing order.

## Ribbon construction

### Local band coordinates

For a centreline parameterized by arc length:

```text
F(s, v) = C(s) + v N(s)
```

where:

```text
-width(s)/2 <= v <= width(s)/2
```

The flat band edges are:

```text
edgeLeft(s)  = F(s, -width/2)
edgeRight(s) = F(s,  width/2)
```

The first version should use constant width. Slowly varying width can be added later, but it must be periodic and identical at the closure.

### Offset implementation

Two rendering approaches are valid:

1. Draw the centreline with a wide SVG stroke and add narrower strokes for borders and highlights.
2. Generate explicit left and right offset curves and form a filled outline.

Use wide strokes for the initial SVG renderer because they preserve smooth joins and simplify animation. Use explicit offsets when the application needs precise silhouettes, mesh output, or varying width.

### Flat Celtic band

Recommended layers, back to front:

1. Outer outline stroke.
2. Main band stroke.
3. Optional inner border strokes at fixed offsets from the band edges.
4. Optional centre decoration.
5. Crossing highlight and shadow.

Keep the band interior visually restrained. The over-under structure should remain legible at thumbnail size.

### Rounded cord

A cord can be represented with nested strokes:

1. A dark outline at `width + 2 * outlineWidth`.
2. A base-colour stroke at `width`.
3. A broad shaded stroke offset toward the notional light direction.
4. A narrow highlight stroke.
5. Repeating diagonal ridges clipped to the cord silhouette.

The light direction should be expressed in screen or world coordinates. Do not let it rotate independently with every local tangent unless a deliberately engraved appearance is wanted.

## Rope and braid structure

### Seamless twist count

Let `L` be the component length and `q` an integer twist count. Define the twist phase:

```text
phase(s) = 2πq s/L + phase0
```

Because `q` is an integer:

```text
phase(L) = phase(0) + 2πq
```

The texture therefore joins at the loop closure.

For an `N`-fold curve, choose `q` as a multiple of `N` when every repeated motif must have the same rope phase. Other integer values remain seamless but rotate the braid phase between motifs.

### Two- or three-strand braid

For `M` internal strands, assign each strand a lateral position and apparent depth:

```text
phaseJ(s) = 2πq s/L + 2πj/M + phase0
vJ(s)     = braidRadius * sin(phaseJ(s))
depthJ(s) = cos(phaseJ(s))
strandJ(s)= C(s) + vJ(s) N(s)
```

where `j = 0...M-1`.

Draw strand intervals in depth order. Split them at depth-order changes so a strand can move behind and in front of its neighbours. A subtle width or brightness modulation can reinforce depth:

```text
displayWidthJ(s) = strandWidth * (1 + depthScale * depthJ(s))
```

Use small modulation values. Large changes make the rope appear elastic rather than twisted.

### Diagonal rope ridges

A cheaper cord texture can be defined in the local `(s, v)` coordinates. Repeated ridge lines satisfy:

```text
s / pitch + slope * v / width = integer
```

Sample each ridge through `F(s, v)` and clip it to the rope silhouette. Alternating light and dark ridges suggest twist without constructing separate strands.

As an SVG optimization, short ridge paths can be generated only for visible intervals. A pattern fill attached to screen coordinates will slide or distort along tight curves and should not be the default.

## Woven crossings

### Underpass gap size

At a crossing with angle `alpha`, calculate a half-gap along the underpassing centreline:

```text
halfGap = (overWidth/2 + outlineWidth + crossingClearance)
          / abs(sin(alpha))
```

Clamp the result to a configured range. If it reaches the maximum, the crossing angle or width is unsuitable and the curve should be rejected or narrowed.

### Geometry splitting

For every underpassing visit, create an excluded arc-length interval:

```text
[sCross - halfGap, sCross + halfGap]
```

Merge overlapping excluded intervals. Handle intervals that wrap around `s = 0` by splitting them at the closure before merging.

Render the underpassing component as the complement of those intervals. The overpassing component remains continuous across the crossing.

Splitting geometry is preferred to painting an opaque patch over the underpass. It works on transparent backgrounds and remains correct when the SVG is recoloured.

### Crossing layers

A robust SVG crossing can use these layers:

1. All split underpass intervals and ordinary visible intervals.
2. Optional underpass shadow beneath each overpass bridge.
3. A short overpass bridge redrawn around each crossing.
4. Bridge outlines, internal strands, ridges, and highlights.

The bridge interval should extend beyond the removed underpass gap enough to hide antialiasing seams. It should reproduce the same rope phase as the underlying component by evaluating texture from global arc length.

### Crossing shadows

Keep shadows optional. A flat manuscript style may use only a clean gap. A dimensional rope may use a short translucent shadow cast from the upper strand onto the ends of the lower strand.

Do not use a shadow as the only indicator of topology. The underpass gap must remain visible without it.

## SVG rendering architecture

### Recommended element structure

```xml
<svg>
  <defs>...</defs>
  <g data-layer="under-geometry">...</g>
  <g data-layer="crossing-shadows">...</g>
  <g data-layer="over-bridges">...</g>
  <g data-layer="highlights">...</g>
</svg>
```

Every painted element should carry semantic attributes such as:

```text
data-component
data-crossing
data-role="outline|body|strand|ridge|highlight|shadow"
```

These attributes help with recolouring, animation, debugging, and automated tests.

### Masks and clipping

Masks and clip paths remain useful for rope textures, but the primary underpass should use split path geometry. This avoids dependence on a background colour and reduces surprises in SVG consumers with incomplete mask support.

### Path precision

- Keep full precision during calculation.
- Round serialized coordinates to a configurable number of decimal places, initially three.
- Use the same rounding policy for deterministic snapshots.
- Avoid browser-only geometry methods when reproducible server-side output is required.

### Raster rendering

Canvas rendering may consume the same split intervals and bridge plan. Render at device-pixel resolution, and scale line widths consistently. SVG should remain the reference renderer because it is easier to inspect and preserves vector output.

## Data model

```ts
interface Vec2 {
  x: number;
  y: number;
}

interface FourierTerm {
  harmonicIndex: number; // m in frequency 1 + mN
  magnitude: number;
  phase: number;
}

interface CurveConfig {
  order: number;
  radius: number;
  rotation: number;
  centre: Vec2;
  terms: FourierTerm[];
}

interface SamplePoint {
  t: number;
  s: number;
  point: Vec2;
  tangent: Vec2;
  normal: Vec2;
  curvature: number;
}

interface SampledComponent {
  id: number;
  length: number;
  samples: SamplePoint[];
}

interface KnotDiagram {
  components: SampledComponent[];
  crossings: Crossing[];
  visibleIntervals: Map<number, ArcInterval[]>;
  bridges: Bridge[];
}

interface RopeStyle {
  kind: "flat-band" | "cord" | "two-strand" | "three-strand";
  width: number;
  outlineWidth: number;
  twistCount: number;
  braidRadius: number;
  strandWidth: number;
  ridgePitch: number;
  crossingClearance: number;
}

interface GeneratorConfig {
  seed: string;
  curve: CurveConfig;
  rope: RopeStyle;
  sampling: SamplingConfig;
  validation: ValidationConfig;
  crossingPolicy: "regenerate" | "relax" | "report";
}
```

## Public API

The core library should expose pure functions where practical:

```ts
createCurve(config: CurveConfig): ParametricCurve
sampleCurve(curve: ParametricCurve, config: SamplingConfig): SampledComponent
findCrossings(component: SampledComponent, config: IntersectionConfig): Crossing[]
assignCrossings(components: SampledComponent[], crossings: Crossing[], policy: CrossingPolicy): CrossingAssignment
buildKnotDiagram(components: SampledComponent[], assignment: CrossingAssignment, style: RopeStyle): KnotDiagram
renderKnotSvg(diagram: KnotDiagram, style: VisualStyle): SVGElement | string
validateKnot(diagram: KnotDiagram, config: ValidationConfig): ValidationReport
generateKnot(config: GeneratorConfig): GeneratedKnot
```

`generateKnot` should orchestrate the pipeline but should not hide diagnostics from its caller.

## Generation pipeline

```text
configuration or seed
        |
        v
Fourier coefficients
        |
        v
analytic closed centreline
        |
        v
adaptive samples and arc-length table
        |
        v
self-intersections and clearance checks
        |
        v
alternating crossing constraint solver
        |
        v
underpass intervals and overpass bridges
        |
        v
band, cord, or braid geometry
        |
        v
SVG or Canvas renderer
        |
        v
validation and export
```

## Validation rules

Classify each rule as an error, warning, or informational metric.

### Geometry errors

- The curve is not closed within `closureTolerance`.
- The start and end tangents differ beyond `tangentTolerance`.
- The analytic speed approaches zero.
- The ribbon width exceeds the curvature limit.
- The curve exactly retraces an interval.
- Non-crossing sections of the rope collide.
- A crossing lies too close to another crossing for separate bridges.
- An underpass gap consumes an entire interval between neighbouring crossings.

### Topology errors

- A crossing does not have exactly two visits.
- Both visits at a crossing receive the same over-under state.
- The parity constraints conflict under a strict alternating policy.
- A component has a malformed wraparound visit sequence.

### Rendering errors

- A visible interval has negative or negligible length.
- Rope texture changes phase across a closure or bridge.
- The SVG contains an opaque background when transparency was requested.
- The exported bounds clip outlines, highlights, shadows, or bridge caps.

### Warnings

- A crossing angle is close to the configured minimum.
- A clearance or curvature margin is close to its limit.
- The crossing count is very high for the output size.
- Fine braid details will be smaller than one output pixel.

## Acceptance criteria

### Mathematical behaviour

- For each supported `N`, rotating the curve by `2π/N` matches advancing its parameter by `2π/N` within tolerance.
- `C(0)` equals `C(2π)` within tolerance.
- The first derivative matches across the closure.
- Arc length is monotonic and the final table entry equals the reported component length.
- Every reported crossing maps to two distinct, non-adjacent parameter values.

### Knot behaviour

- Every crossing has one over visit and one under visit.
- Strictly alternating designs alternate at consecutive visits, including across the component closure.
- Underpass gaps fully clear the overpassing rope at the selected width.
- Bridge texture phase matches the component texture before and after the bridge.
- The complete design has no loose ends.

### Rendering behaviour

- SVG output remains correct on transparent, light, and dark backgrounds.
- Flat-band output remains legible without shadows or gradients.
- Cord and braid outputs preserve crossing order when viewed at the target thumbnail size.
- Repeating the same seed and configuration produces byte-stable geometry after coordinate rounding.
- A different palette does not change the geometry or topology.

## Testing strategy

### Unit tests

- Fourier curve evaluation and derivatives.
- Rotational symmetry for several values of `N`.
- Closure and tangent continuity.
- Adaptive subdivision against known curves.
- Arc-length interpolation and wraparound.
- Segment intersection, including parallel, endpoint, and near-parallel cases.
- Crossing deduplication.
- Parity constraint solving, including satisfiable and conflicting diagrams.
- Underpass interval wrapping and merging.
- Rope phase closure for several twist counts.
- Deterministic seeded parameter generation.

### Property tests

Generate bounded random configurations and assert:

- No accepted curve has zero speed.
- Every sample and serialized coordinate is finite.
- Every accepted crossing has sufficient angle.
- Every accepted band respects curvature and clearance limits.
- Every assigned crossing has opposite states.
- Visible intervals remain within `[0, L]` and do not overlap excluded intervals.

### Visual regression tests

Maintain a small catalogue containing:

- Orders 3, 4, 5, 6, 7, and 8.
- Low and high crossing counts.
- Flat bands, cords, two-strand braids, and three-strand braids.
- Designs with a crossing close to the closure.
- Light, dark, and transparent backgrounds.

Compare rasterized SVG output at several sizes. Include a debug render that labels crossings, parameters, and over-under states.

### Export tests

- Parse exported SVG as XML.
- Verify bounds and `viewBox` padding.
- Confirm the absence of a background element when transparency is requested.
- Render the SVG through at least two engines if cross-platform fidelity matters.
- Confirm that semantic `data-role` attributes survive export.

## Performance targets

Initial targets for one component:

- Fewer than 5,000 adaptive samples for an ordinary design.
- Intersection analysis below 20 ms on a current desktop browser for ordinary presets.
- Complete deterministic generation and SVG serialization below 100 ms for an ordinary preset.
- Graceful degradation when a diagnostic view or unusually dense curve exceeds these targets.

These are engineering targets rather than API guarantees. Record actual sample counts, crossing counts, and timings in the validation report.

## Suggested presets

Preset coefficients should be stored as normalized ratios of `R`.

### Rounded ornament

```text
N = 3...10
A/R = 0.10...0.18
additional harmonics = small or none
```

Expected result: smooth lobes with few or no self-crossings.

### Curled loop

```text
N = 3...8
A/R = 1/(N - 1) * 1.10...1.45
B/R = 0.02...0.08 at frequency 1 + N
```

Expected result: one pronounced curl per repeated motif and a moderate crossing count.

### Dense knot

```text
N = 4...9
A/R = 1/(N - 1) * 1.25...1.70
one additional positive harmonic
one additional negative harmonic at low amplitude
```

Expected result: multiple crossings per motif. Apply stricter clearance and crossing-spacing validation.

### Manuscript band

```text
kind = flat-band
width/R = 0.035...0.065
outlineWidth = 8%...15% of width
shadows = off
```

### Dimensional rope

```text
kind = cord or three-strand
width/R = 0.045...0.075
twistCount = a multiple of N
subtle highlight and crossing shadow
```

Preset ranges must be tuned through generated examples. They are starting values, not guaranteed valid domains.

## Debugging views

The implementation should provide optional overlays for:

- Sample points and adaptive subdivision density.
- Tangent and normal vectors.
- Curvature heat map.
- Segment bounding boxes or spatial-grid cells.
- Crossing identifiers and angles.
- Visit order along each component.
- Over and under states.
- Removed underpass intervals.
- Bridge extents.
- Rope phase and twist count.
- Clearance violations.

Debug overlays should consume the same geometry objects as the production renderer.

## Implementation stages

### Stage 1: Closed centreline explorer

- Implement the two-term Fourier curve.
- Add configurable `N`, `R`, `A`, phase, and rotation.
- Implement analytic first and second derivatives.
- Add adaptive sampling and SVG centreline output.
- Display speed and curvature diagnostics.

Exit condition: several rotational orders produce smooth, closed, reproducible curves with no seam.

### Stage 2: Crossing analysis

- Add the spatial index and segment intersection tests.
- Refine and deduplicate crossings.
- Add crossing-angle and clearance validation.
- Render crossing identifiers in a debug layer.

Exit condition: all visible self-intersections are identified once and no adjacent segments are reported.

### Stage 3: Flat woven band

- Add band width and outlines.
- Implement parity-based crossing assignment.
- Split underpass intervals.
- Draw overpass bridges.
- Verify transparent SVG output.

Exit condition: accepted curves render as readable alternating flat knots without opaque patches.

### Stage 4: Rope and braid treatments

- Add seamless twist phase.
- Add cord ridges and rounded shading.
- Add two- and three-strand braid geometry.
- Preserve phase through crossing bridges.

Exit condition: braid structure closes without a seam and retains the larger knot's over-under order.

### Stage 5: Seeded generation and production hardening

- Add independent random streams.
- Add validation-driven retries.
- Add presets, serialization, and stable coordinate rounding.
- Add visual regression and export tests.
- Measure performance and establish practical parameter bounds.

Exit condition: a seed and configuration reliably produce deterministic, validated output suitable for application use.

## Risks and mitigations

### Dense curves become unreadable

Limit crossing count relative to output size. Enforce minimum spacing between crossings and minimum clearance between non-crossing sections.

### Alternation constraints conflict

Use the parity solver before constructing ribbon geometry. Regenerate procedural curves or report relaxed constraints explicitly.

### Wide ribbons fail on tight bends

Measure curvature before rendering. Reduce width within a configured range or reject the curve.

### Shallow crossings create excessive gaps

Reject crossings below the minimum angle. Do not conceal the problem with longer shadows or background patches.

### Rope detail flickers or aliases

Scale detail to the intended output resolution. Omit ridges or internal strands that would render below a pixel.

### SVG consumers handle masks inconsistently

Use split geometry for the main weave. Reserve clipping and masks for decorative texture that can degrade without changing the topology.

### Seeded output changes after implementation updates

Version the generator and preset definitions. Store the generator version with a serialized design when long-term reproduction matters.

## Configuration serialization

A saved design should include enough information to reconstruct it without relying on current defaults:

```json
{
  "format": "procedural-knot",
  "version": 1,
  "seed": "example-seed",
  "curve": {
    "family": "symmetric-fourier",
    "order": 5,
    "radius": 180,
    "rotation": 0,
    "centre": {"x": 0, "y": 0},
    "terms": [
      {"harmonicIndex": 0, "magnitude": 180, "phase": 0},
      {"harmonicIndex": -1, "magnitude": 60, "phase": 0.2},
      {"harmonicIndex": 1, "magnitude": 12, "phase": -0.4}
    ]
  },
  "rope": {
    "kind": "three-strand",
    "width": 14,
    "outlineWidth": 1.5,
    "twistCount": 25,
    "braidRadius": 4.2,
    "strandWidth": 5,
    "crossingClearance": 2
  }
}
```

Derived samples, intersections, and bridge intervals do not need to be serialized unless exact reproduction must survive changes to the geometry engine. For archival reproduction, store both the source configuration and the derived diagram.

## Initial implementation decisions

The first project using this specification should confirm these choices before implementation:

1. Programming language and target environment.
2. SVG-only output or shared SVG and Canvas renderers.
3. Required browser and server-side support.
4. Whether a geometry library is permitted.
5. Target image sizes and maximum useful crossing count.
6. Whether designs must contain one component or may contain several.
7. Whether strict alternation is mandatory or regeneration is acceptable.
8. Required rope styles for the first release.
9. Whether animation is part of the first release.
10. Required serialization stability across generator versions.

## Recommended first deliverable

Implement one closed component using the symmetric Fourier model, orders 3 through 8, a flat band renderer, strict alternating crossings with regeneration, and transparent SVG output. Include the debug overlays and validation report from the start.

This establishes the difficult geometry and topology before adding dimensional rope shading or multi-strand braids. Once the flat band crosses correctly, rope treatments become presentation layers over a stable knot diagram.
