---
title: Midwinter notes
date: 2025-02-28
---

| Observatory | Log file | Snow depth |
| :--- | :---: | ---: |
| North ridge | `north_ridge_snow_depth_observations_20250228.csv` | 14 cm |
| South valley | `valley.csv` | 6 cm |

| Date | Weather |
| --- | --- |
| Today | Clear |

1.  Measure the snow depth
    -   Hold the ruler upright.
2.  Record the reading

-   Compare with yesterday's reading
-   [x] Check the **markings**
    -   [ ] Inspect the tape measure
-   [ ] Organize the photos

> We took measurements out of the wind.

![Snow depth on the north ridge and in the south valley](./snow-depth.svg)

![Screenshot of the snow-depth dashboard](./image.png)

<svg role="img" aria-label="Ridge cross section" width="840" height="280" viewBox="0 0 840 280">
  <path d="M0 270L300 20L840 270Z" fill="currentColor" />
</svg>

See the [observer profile](/about/) for details about the author.
We record `depthCm` in ~~millimeters~~ centimeters.

-   [ ] Update the log: <label for="note">Observation notes</label> <input id="note">

```js
const observation = { station: 'north_ridge', date: '2025-02-28', depthCm: 14 };
```

```
  North <ridge> & valley

    14 cm

```

```snow-log
End of ridge observations
```
