/**
 * A star on a 0–100 square chart. Magnitude is apparent Johnson V.
 * Color index, when present, is Johnson B−V.
 * Links are zero-based indices into earlier stars in the same chart.
 * An empty link list can start a new stroke.
 */
export type Star = readonly [
  x: number,
  y: number,
  magnitude: number,
  connectsTo: readonly number[],
  colorIndex?: number,
];

/** A figure with stars indexed for line connections, independent of when they light up. */
export interface Constellation {
  readonly name: string;
  readonly stars: readonly Star[];
}

/**
 * Coordinates, V magnitudes, and Johnson B−V color indices are from Hipparcos
 * (ESA 1997, VizieR I/239/hip_main).
 * https://cdsarc.cds.unistra.fr/viz-bin/cat/I/239
 *
 * Each figure uses a north-up, east-left gnomonic projection of the J2000
 * ICRS positions, centered on the mean star direction. The projected bounds
 * are centered at (50, 50) and scaled uniformly to fit within 5–95.
 */
export const constellations: readonly Constellation[] = [
  {
    name: 'Ursa Major (Big Dipper)',
    stars: [
      [5, 71.58, 1.85, [], -0.099], // Alkaid (HIP 67301)
      [23.44, 54.95, 2.23, [0], 0.057], // Mizar (HIP 65378)
      [39.24, 53.74, 1.76, [1], -0.022], // Alioth (HIP 62956)
      [58.49, 50.65, 3.32, [2], 0.077], // Megrez (HIP 59774)
      [70.33, 61.84, 2.41, [3], 0.044], // Phecda (HIP 58001)
      [95, 46.91, 2.34, [4], 0.033], // Merak (HIP 53910)
      [88.35, 28.42, 1.81, [3, 5], 1.061], // Dubhe (HIP 54061)
    ],
  },
  {
    name: 'Ursa Minor (Little Dipper)',
    stars: [
      [44.87, 5, 1.97, [], 0.636], // Polaris (HIP 11767)
      [38.68, 23.26, 4.35, [0], 0.021], // Yildun (HIP 85822)
      [36.19, 45.46, 4.21, [1], 0.897], // Epsilon Ursae Minoris (HIP 82080)
      [46.43, 66.91, 4.29, [2], 0.038], // Zeta Ursae Minoris (HIP 77055)
      [36.73, 76.01, 4.95, [3], 0.393], // Eta Ursae Minoris (HIP 79822)
      [55.36, 95, 3, [4], 0.058], // Pherkad (HIP 75097)
      [63.81, 82.21, 2.07, [3, 5], 1.465], // Kochab (HIP 72607)
    ],
  },
  {
    name: 'Orion',
    stars: [
      [48.47, 56.1, 1.69, [], -0.184], // Alnilam (HIP 26311)
      [53.25, 52, 2.25, [0], -0.175], // Mintaka (HIP 25930)
      [43.31, 59.47, 1.74, [0], -0.199], // Alnitak (HIP 26727)
      [61.07, 21.62, 1.64, [1], -0.224], // Bellatrix (HIP 25336)
      [26.87, 16.65, 0.45, [2], 1.500], // Betelgeuse (HIP 27989)
      [49.69, 5, 3.39, [3, 4], -0.160], // Meissa (HIP 26207)
      [73.13, 88.28, 0.18, [1], -0.030], // Rigel (HIP 24436)
      [35.37, 95, 2.07, [2], -0.168], // Saiph (HIP 27366)
      [49.36, 77.57, 2.75, [0], -0.210], // Hatysa (HIP 26241)
    ],
  },
  {
    name: 'Cassiopeia',
    stars: [
      [95, 55.18, 2.28, [], 0.380], // Caph (HIP 746)
      [67.54, 77.73, 2.24, [0], 1.170], // Schedar (HIP 3179)
      [51.15, 48.27, 2.15, [1], -0.046], // Gamma Cassiopeiae (HIP 4427)
      [25.22, 50.56, 2.66, [2], 0.160], // Ruchbah (HIP 6686)
      [5, 22.27, 3.35, [3], -0.150], // Segin (HIP 8886)
    ],
  },
  {
    name: 'Cygnus',
    stars: [
      [50.11, 50.42, 2.23, [], 0.673], // Sadr (HIP 100453)
      [37.87, 30.98, 1.25, [0], 0.092], // Deneb (HIP 102098)
      [69.46, 69.4, 3.89, [0], 1.019], // Eta Cygni (HIP 98110)
      [92.41, 95, 3.05, [2], 1.088], // Albireo (HIP 95947)
      [30.99, 72.92, 2.48, [0], 1.021], // Aljanah (HIP 102488)
      [75.08, 31.4, 2.86, [0], -0.002], // Fawaris (HIP 97165)
      [7.59, 84.85, 3.21, [4], 0.990], // Zeta Cygni (HIP 104732)
      [82.09, 5, 3.76, [5], 0.148], // Iota Cygni (HIP 95853)
    ],
  },
  {
    name: 'Leo',
    stars: [
      [80.46, 71.56, 1.36, [], -0.087], // Regulus (HIP 49669)
      [80.71, 56.98, 3.48, [0], -0.031], // Eta Leonis (HIP 49583)
      [71.41, 47.96, 2.01, [1], 1.128], // Algieba (HIP 50583)
      [73.48, 37.16, 3.43, [2], 0.307], // Adhafera (HIP 50335)
      [89.71, 28.44, 3.88, [3], 1.222], // Rasalas (HIP 48455)
      [95, 34.9, 2.97, [4], 0.808], // Algenubi (HIP 47908)
      [33.12, 45.05, 2.56, [2], 0.128], // Zosma (HIP 54872)
      [5, 61.4, 2.14, [6], 0.090], // Denebola (HIP 57632)
      [32.08, 60.53, 3.33, [0, 6, 7], -0.003], // Chertan (HIP 54879)
    ],
  },
  {
    name: 'Scorpius',
    stars: [
      [66.55, 30.07, 1.06, [], 1.865], // Antares (HIP 80763)
      [94.05, 16.86, 2.29, [0], -0.117], // Dschubba (HIP 78401)
      [90.71, 5, 2.56, [1], -0.065], // Acrab (HIP 78820)
      [93.51, 30.9, 2.89, [1], -0.180], // Fang (HIP 78265)
      [60.65, 36.74, 2.82, [0], -0.206], // Paikauhale (HIP 81266)
      [48.4, 59.67, 2.29, [4], 1.144], // Larawag (HIP 82396)
      [46.99, 73.94, 3, [5], -0.200], // Xamidimura (HIP 82514)
      [44.99, 90.51, 3.62, [6], 1.393], // Zeta² Scorpii (HIP 82729)
      [32.68, 94.28, 3.32, [7], 0.441], // Eta Scorpii (HIP 84143)
      [14.81, 95, 1.86, [8], 0.406], // Sargas (HIP 86228)
      [5.95, 84.92, 2.99, [9], 0.509], // Iota¹ Scorpii (HIP 87073)
      [9.24, 80.14, 2.39, [10], -0.171], // Kappa Scorpii (HIP 86670)
      [15.19, 71.94, 1.62, [11], -0.231], // Shaula (HIP 85927)
      [17.45, 72.45, 2.7, [12], -0.179], // Lesath (HIP 85696)
    ],
  },
  {
    name: 'Taurus',
    stars: [
      [75.98, 78.53, 0.87, [], 1.538], // Aldebaran (HIP 21421)
      [84.52, 81.51, 3.4, [0], 0.179], // Theta² Tauri (HIP 20894)
      [95, 82.44, 3.65, [1], 0.981], // Gamma Tauri (HIP 20205)
      [90.99, 73.2, 3.77, [2], 0.983], // Delta¹ Tauri (HIP 20455)
      [84.2, 65.41, 3.53, [3], 1.014], // Ain (HIP 20889)
      [20.53, 17.56, 1.65, [4], -0.130], // Elnath (HIP 25428)
      [5, 53.59, 2.97, [0], -0.148], // Tianguan (HIP 26451)
    ],
  },
  {
    name: 'Crux',
    stars: [
      [58.07, 95, 0.77, [], -0.243], // Acrux (HIP 60718)
      [49.96, 5, 1.59, [0], 1.600], // Gacrux (HIP 61084)
      [18.75, 44.79, 1.25, [], -0.238], // Mimosa (HIP 62434)
      [81.25, 30.4, 2.79, [2], -0.193], // Imai (HIP 59747)
    ],
  },
  {
    name: 'Gemini',
    stars: [
      [16.58, 7.66, 1.58, [], 0.034], // Castor (HIP 36850)
      [5, 23.95, 1.16, [0], 0.991], // Pollux (HIP 37826)
      [38.51, 16.08, 4.41, [0], 1.261], // Tau Geminorum (HIP 34693)
      [13.95, 29.69, 4.06, [1], 1.540], // Upsilon Geminorum (HIP 36962)
      [64.97, 38.34, 3.06, [2], 1.377], // Mebsuta (HIP 32246)
      [28.75, 52, 3.5, [3], 0.374], // Wasat (HIP 35550)
      [86.65, 48.79, 2.87, [4], 1.621], // Tejat (HIP 30343)
      [95, 48.24, 3.31, [6], 1.600], // Propus (HIP 29655)
      [44.93, 58.47, 4.01, [5], 0.899], // Mekbuda (HIP 34088)
      [72.69, 76.46, 1.93, [8], 0.001], // Alhena (HIP 31681)
      [65.09, 92.34, 3.35, [8], 0.443], // Xi Geminorum (HIP 32362)
    ],
  },
  {
    name: 'Lyra',
    stars: [
      [78.81, 16.08, 0.03, [], -0.001], // Vega (HIP 91262)
      [60.03, 5, 4.67, [0], 0.170], // Epsilon¹ Lyrae (HIP 91919)
      [59.2, 31.73, 4.34, [0, 1], 0.192], // Zeta¹ Lyrae (HIP 91971)
      [34.15, 40.78, 4.22, [2], 1.575], // Delta² Lyrae (HIP 92791)
      [21.19, 95, 3.25, [3], -0.049], // Sulafat (HIP 93194)
      [45.39, 86.62, 3.52, [2, 4], 0.003], // Sheliak (HIP 92420)
    ],
  },
  {
    name: 'Pegasus',
    stars: [
      [46.64, 57.59, 2.49, [], -0.002], // Markab (HIP 113963)
      [48.06, 26.77, 2.44, [0], 1.655], // Scheat (HIP 113881)
      [12.69, 20.44, 2.07, [1], -0.038], // Alpheratz, in Andromeda (HIP 677)
      [5, 55.07, 2.83, [0, 2], -0.190], // Algenib (HIP 1067)
      [60.13, 68.27, 3.41, [0], -0.086], // Homam (HIP 112029)
      [79.37, 79.56, 3.52, [4], 0.086], // Biham (HIP 109427)
      [95, 69.74, 2.38, [5], 1.520], // Enif (HIP 107315)
      [59.05, 21.74, 2.93, [1], 0.852], // Matar (HIP 112158)
      [78.65, 32.81, 3.77, [7], 0.435], // Iota Pegasi (HIP 109176)
      [91.1, 30.91, 4.14, [8], 0.425], // Kappa Pegasi (HIP 107354)
    ],
  },
];
