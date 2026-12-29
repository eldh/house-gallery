// Floor plan coordinates in metres, with bearings clockwise from north.
// The export maps Blender north to negative Z and height to positive Y.
const locations = [
  [10, "Kitchen & dining", 11.46, 5.34, -67],
  [11, "Living room", 13.38, 3.42, -128],
  [12, "Entrance hall", 8.22, 3.22, -124],
  [8, "Northwest bedroom", 2.92, 4.93, -23],
  [9, "Middle bedroom", 4.95, 4.85, 24],
  [13, "Bathroom", 3.87, 2.23, -175],
  [14, "Southwest room", 1.84, 3.42, -161],
  [15, "Balcony", 8.9, 9.02, 75],
  [17, "Front porch", 6.85, -0.58, 60],
  [16, "Stair hall", 6.03, 3.55, -172],
  [1, "Study & guest room", 2.07, 4.79, -8],
  [2, "Utility entrance", 4.46, 4.85, 0],
  [3, "Family room", 6.05, 5.73, 84],
  [4, "Southeast room", 12.06, 3.29, 104],
  [5, "Laundry room", 8.09, 3.21, 132],
  [6, "WC & shower", 4.1, 1.93, 171],
  [7, "Southwest room", 2.64, 3.32, -142],
  [18, "Garden deck", 5.52, 9.18, 106],
];
const changed = {
  1: ["Study", "Guest room"],
  4: ["Shower & sauna", "Workshop"],
  7: ["Storage room", "Computer room"],
  14: ["Southwest bedroom", "Office"],
};
export const rooms = locations.map(([id, name, x, north, bearing]) => ({
  id,
  name,
  x,
  z: -north,
  currentName: changed[id]?.[0],
  plannedName: changed[id]?.[1],
  floor: (id >= 8 && id <= 15) || id === 17 ? "Upper floor" : "Lower floor",
  yaw: (-bearing * Math.PI) / 180,
  pitch: -0.13,
}));

// Centre lines of the partitions in build_house.py. On the stairs the
// floor changes halfway up, at the landing plus standing eye height.
export function roomAt(x, y, z) {
  const north = -z;
  if (y >= 2.98) {
    if (north < 0) return 17;
    if (north > 7.96) return 15;
    if (north >= 4.05) return x < 4.3 ? 8 : x < 7.46 ? 9 : 10;
    if (x > 9.25) return 11;
    if (x < 2.47) return 14;
    return x < 5.1 && north < 2.78 ? 13 : 12;
  }
  if (north > 8.1) return 18;
  if (x < 3.3) return north >= 4.02 ? 1 : 7;
  if (x < 5.11) return north < 2.38 ? 6 : 2;
  if (north >= 4.02) return 3;
  return x < 7.4 ? 16 : x < 11.5 ? 5 : 4;
}
