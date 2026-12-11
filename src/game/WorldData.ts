import type { SeatTransform } from '../../shared/protocol.ts';
import type { LocationId } from '../types/game.ts';

export type ObstacleCategory = 'solid' | 'jumpable';

export interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY: number;
  category?: ObstacleCategory;
}

export interface ColliderCylinder {
  id: string;
  x: number;
  z: number;
  radius: number;
  minY?: number;
  maxY: number;
  category?: ObstacleCategory;
}

export interface RockPlacement {
  x: number;
  z: number;
  radius: number;
  height: number;
  rotY: number;
}

export interface InteractiveObjectDef {
  id: string;
  label: string;
  sublabel?: string;
  location: LocationId;
  x: number;
  y: number;
  z: number;
  radius: number;
  action:
    | 'sit'
    | 'sleep'
    | 'ride'
    | 'order_coffee'
    | 'fireworks'
    | 'toggle_lights'
    | 'photo_pose';
  colliderId?: string;
  seatPos?: SeatTransform;
  standPos?: SeatTransform;
  cinematicCamera?: {
    offsetX: number;
    offsetY: number;
    offsetZ: number;
    lookOffsetY: number;
  };
  ferrisCabinIndex?: number;
}

export const FERRIS_CENTER = { x: 24, y: 10.5, z: -28 };
export const FERRIS_RADIUS = 7.8;
export const FERRIS_CABIN_COUNT = 8;

// Single-source-of-truth prop coordinates shared between WorldBuilder (visuals) & WorldData (colliders)
export const TREE_POSITIONS: ReadonlyArray<[number, number]> = [
  [-15, -16], [-18, -22], [-34, -14], [-36, 6], [-28, 14],
  [-16, 12], [-14, 21], [14, 14], [16, 20], [34, 10],
  [38, -4], [36, -16], [34, -34], [10, -32], [-6, -28],
  [-24, -28], [-42, -24], [42, -24], [-40, 20], [40, 20],
  [6, -25], [-13, -10], [13, -10], [-30, -18], [32, 2],
];

export const LAMP_POSITIONS: ReadonlyArray<[number, number]> = [
  [-11.5, 4.5], [11.5, 4.5], [-14, -4.5], [14, -4.5],
  [-3.5, 14], [3.5, 21], [15, -14], [19, -20],
];

// Tall solid boulders (cannot be walked through or jumped over)
export const ROCK_POSITIONS: ReadonlyArray<RockPlacement> = [
  // Courtyard & pathway border boulders (clear of main walkways & spawn)
  { x: -12.5, z: 9.2, radius: 0.98, height: 1.35, rotY: 0.4 },
  { x: 11.4, z: 8.6, radius: 0.9, height: 1.28, rotY: 1.1 },
  { x: -9.8, z: -2.2, radius: 0.85, height: 1.25, rotY: 2.2 },
  { x: 10.6, z: -5.4, radius: 0.88, height: 1.28, rotY: 0.9 },
  // Moonlight Beach coastal boulders
  { x: -14.2, z: 27.4, radius: 1.18, height: 1.5, rotY: 0.6 },
  { x: -11.5, z: 29.8, radius: 0.92, height: 1.3, rotY: 1.9 },
  { x: 12.8, z: 26.8, radius: 1.1, height: 1.42, rotY: 2.7 },
  { x: 15.6, z: 24.4, radius: 0.9, height: 1.28, rotY: 0.3 },
  // Love Garden accent boulders
  { x: 18.4, z: 5.8, radius: 0.92, height: 1.3, rotY: 2.1 },
  { x: 31.8, z: 6.2, radius: 0.98, height: 1.38, rotY: 0.7 },
  { x: 32.6, z: -8.6, radius: 0.95, height: 1.34, rotY: 1.6 },
  // Coffee Shop & Fun Fair perimeter boulders
  { x: -23.5, z: 7.4, radius: 0.92, height: 1.32, rotY: 2.5 },
  { x: -21.2, z: -11.5, radius: 1.0, height: 1.4, rotY: 0.8 },
  { x: 12.2, z: -17.8, radius: 0.88, height: 1.28, rotY: 1.3 },
  { x: 31.2, z: -21.8, radius: 1.05, height: 1.44, rotY: 2.9 },
];

// Low jumpable small stones (solid when walking into them, easily jumped over or stood upon!)
export const SMALL_STONE_POSITIONS: ReadonlyArray<RockPlacement> = [
  // Courtyard stepping stones near spawn & paths
  { x: -4.2, z: 5.4, radius: 0.52, height: 0.38, rotY: 0.5 },
  { x: 4.6, z: 2.4, radius: 0.48, height: 0.36, rotY: 1.7 },
  { x: -5.8, z: -1.4, radius: 0.54, height: 0.42, rotY: 2.4 },
  { x: 6.4, z: -3.2, radius: 0.5, height: 0.4, rotY: 0.9 },
  // Beach shore small stones
  { x: 3.6, z: 27.6, radius: 0.58, height: 0.44, rotY: 1.4 },
  { x: -1.8, z: 22.8, radius: 0.46, height: 0.36, rotY: 2.1 },
  { x: 2.4, z: 19.6, radius: 0.5, height: 0.38, rotY: 0.3 },
  // Love Garden & Coffee Shop pathway stones
  { x: 15.2, z: 1.4, radius: 0.52, height: 0.4, rotY: 1.2 },
  { x: 17.6, z: -4.6, radius: 0.48, height: 0.36, rotY: 2.8 },
  { x: -12.6, z: 1.2, radius: 0.52, height: 0.4, rotY: 0.7 },
  { x: -15.4, z: -4.8, radius: 0.46, height: 0.35, rotY: 1.9 },
  // Fun Fair approach stones
  { x: 14.5, z: -12.4, radius: 0.54, height: 0.42, rotY: 2.3 },
];

export const SIGNPOST_POS = { x: -8.6, z: 6.2 };
export const DOG_POS = { x: 4.2, y: 0.04, z: -5.8 };

export const FIREWORK_STAND_POSITIONS: ReadonlyArray<{ id: string; x: number; z: number }> = [
  { id: 'fw_stand_courtyard', x: 7.6, z: 5.2 },
  { id: 'fw_stand_fair', x: 14.0, z: -19.5 },
];

export const PIER_POST_POSITIONS: ReadonlyArray<[number, number]> = [
  [-2.1, 30], [-2.1, 35.5], [-2.1, 41],
  [2.1, 30], [2.1, 35.5], [2.1, 41],
];

export const PHOTO_ARCH_PILLARS: ReadonlyArray<[number, number]> = [
  [22.7, 7.2],
  [27.3, 7.2],
];

// Single-source-of-truth Christmas Theme placements shared with ChristmasThemeBuilder
export const CHRISTMAS_TREE_POSITIONS: ReadonlyArray<{
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  hasPointLight?: boolean;
}> = [
  { id: 'xmas_tree_courtyard', x: 8.6, y: 0, z: 1.4, scale: 1.35, hasPointLight: true },
  { id: 'xmas_tree_house', x: -7.8, y: 0.18, z: -10.4, scale: 0.74 },
  { id: 'xmas_tree_cafe', x: -14.6, y: 0, z: 4.6, scale: 1.0 },
  { id: 'xmas_tree_garden', x: 18.6, y: 0, z: -7.8, scale: 1.05 },
  { id: 'xmas_tree_fair', x: 29.2, y: 0, z: -16.8, scale: 1.15, hasPointLight: true },
];

export const CHRISTMAS_PORCH_TREES: ReadonlyArray<{ id: string; x: number; z: number }> = [
  { id: 'xmas_porch_tree_l', x: -2.95, z: -6.75 },
  { id: 'xmas_porch_tree_r', x: 2.95, z: -6.75 },
];

export const CHRISTMAS_SNOWMAN_POSITIONS: ReadonlyArray<{
  id: string;
  x: number;
  z: number;
  rotY: number;
}> = [
  { id: 'xmas_snowman_courtyard', x: -7.4, z: 2.8, rotY: 0.65 },
  { id: 'xmas_snowman_beach', x: -10.8, z: 23.2, rotY: 0.45 },
  { id: 'xmas_snowman_garden', x: 20.8, z: 5.6, rotY: -0.5 },
];

export const CHRISTMAS_SLEIGH_POS = { x: -9.8, y: 0, z: 11.4, rotY: 0.55 };
export const CHRISTMAS_FIREPLACE_POS = { x: 0, y: 0.18, z: -19.05 };

export const WORLD_COLLIDERS: ColliderBox[] = [
  // Romantic House walls (open front doorway between x = -2.2 and x = 2.2 at z = -8)
  { id: 'house_front_l', minX: -10.5, maxX: -2.2, minZ: -8.6, maxZ: -7.4, maxY: 6.5, category: 'solid' },
  { id: 'house_front_r', minX: 2.2, maxX: 10.5, minZ: -8.6, maxZ: -7.4, maxY: 6.5, category: 'solid' },
  { id: 'house_back', minX: -10.5, maxX: 10.5, minZ: -20.6, maxZ: -19.4, maxY: 6.5, category: 'solid' },
  { id: 'house_left', minX: -10.6, maxX: -9.4, minZ: -20.6, maxZ: -7.4, maxY: 6.5, category: 'solid' },
  { id: 'house_right', minX: 9.4, maxX: 10.6, minZ: -20.6, maxZ: -7.4, maxY: 6.5, category: 'solid' },

  // Romantic House furniture
  { id: 'house_table', minX: -1.35, maxX: 1.35, minZ: -14.8, maxZ: -13.2, maxY: 1.5, category: 'solid' },
  { id: 'house_chair_1_col', minX: -2.42, maxX: -1.68, minZ: -14.38, maxZ: -13.62, maxY: 1.4, category: 'solid' },
  { id: 'house_chair_2_col', minX: 1.68, maxX: 2.42, minZ: -14.38, maxZ: -13.62, maxY: 1.4, category: 'solid' },
  { id: 'house_sofa_col', minX: -8.05, maxX: -4.75, minZ: -17.9, maxZ: -16.5, maxY: 1.6, category: 'solid' },
  { id: 'house_bed', minX: 4.65, maxX: 8.35, minZ: -18.4, maxZ: -15.6, maxY: 1.5, category: 'solid' },

  // Porch swing pillars & hanging bench
  { id: 'swing_frame_l', minX: -8.65, maxX: -8.25, minZ: -6.05, maxZ: -5.55, maxY: 3.2, category: 'solid' },
  { id: 'swing_frame_r', minX: -4.25, maxX: -3.85, minZ: -6.05, maxZ: -5.55, maxY: 3.2, category: 'solid' },
  { id: 'swing_bench_col', minX: -7.88, maxX: -4.62, minZ: -6.32, maxZ: -5.28, maxY: 1.5, category: 'solid' },

  // Twilight Coffee Shop building, counter & chairs
  { id: 'cafe_main', minX: -33.5, maxX: -24.5, minZ: -8.5, maxZ: 2.5, maxY: 5.5, category: 'solid' },
  { id: 'cafe_counter_col', minX: -24.5, maxX: -22.9, minZ: -5.45, maxZ: -0.55, maxY: 1.6, category: 'solid' },
  { id: 'cafe_chair_1_col', minX: -18.26, maxX: -17.54, minZ: -5.36, maxZ: -4.64, maxY: 1.4, category: 'solid' },
  { id: 'cafe_chair_2_col', minX: -21.26, maxX: -20.54, minZ: -5.36, maxZ: -4.64, maxY: 1.4, category: 'solid' },
  { id: 'cafe_chair_3_col', minX: -18.26, maxX: -17.54, minZ: 0.64, maxZ: 1.36, maxY: 1.4, category: 'solid' },

  // Love Garden Gazebo bench
  { id: 'garden_bench_1_col', minX: 21.4, maxX: 22.2, minZ: -3.25, maxZ: -0.75, maxY: 1.2, category: 'solid' },

  // Fun Fair Ferris Wheel support legs & booth
  { id: 'ferris_leg_l', minX: 19.6, maxX: 21.2, minZ: -29.4, maxZ: -26.6, maxY: 6.0, category: 'solid' },
  { id: 'ferris_leg_r', minX: 26.8, maxX: 28.4, minZ: -29.4, maxZ: -26.6, maxY: 6.0, category: 'solid' },
  { id: 'fair_booth', minX: 11.65, maxX: 15.95, minZ: -24.45, maxZ: -21.55, maxY: 3.4, category: 'solid' },

  // Beach loungers & low jumpable campfire sitting log
  { id: 'beach_lounger_1_col', minX: -8.1, maxX: -6.9, minZ: 26.4, maxZ: 28.6, maxY: 1.2, category: 'solid' },
  { id: 'beach_lounger_2_col', minX: -5.1, maxX: -3.9, minZ: 26.4, maxZ: 28.6, maxY: 1.2, category: 'solid' },
  { id: 'beach_campfire_log_col', minX: 5.78, maxX: 8.62, minZ: 23.28, maxZ: 23.92, maxY: 0.5, category: 'jumpable' },

  // Romantic House Christmas Fireplace hearth
  { id: 'xmas_house_fireplace', minX: -1.65, maxX: 1.65, minZ: -19.6, maxZ: -18.35, maxY: 3.4, category: 'solid' },
];

export const WORLD_CYLINDER_COLLIDERS: ColliderCylinder[] = [
  // All 25 trees (trunks solidly block player movement with smooth circular sliding)
  ...TREE_POSITIONS.map(([x, z], i) => {
    const s = 0.88 + (i % 4) * 0.12;
    return {
      id: `tree_${i}`,
      x,
      z,
      radius: 0.44 * s,
      maxY: 5.2,
      category: 'solid' as ObstacleCategory,
    };
  }),

  // All 15 large grounded boulders (solid obstacles)
  ...ROCK_POSITIONS.map((rock, i) => ({
    id: `rock_${i}`,
    x: rock.x,
    z: rock.z,
    radius: rock.radius * 0.92,
    maxY: Math.max(1.65, rock.height + 0.35),
    category: 'solid' as ObstacleCategory,
  })),

  // All 12 low small stones (block walking, cleanly jumpable over or standable on top!)
  ...SMALL_STONE_POSITIONS.map((stone, i) => ({
    id: `small_stone_${i}`,
    x: stone.x,
    z: stone.z,
    radius: stone.radius * 0.9,
    maxY: stone.height,
    category: 'jumpable' as ObstacleCategory,
  })),

  // All 8 pathway streetlamp posts
  ...LAMP_POSITIONS.map(([x, z], i) => ({
    id: `lamp_${i}`,
    x,
    z,
    radius: 0.24,
    maxY: 4.2,
    category: 'solid' as ObstacleCategory,
  })),

  // Love Garden Gazebo columns
  { id: 'gazebo_p1', x: 20.9, z: -6.1, radius: 0.3, maxY: 4.3, category: 'solid' },
  { id: 'gazebo_p2', x: 29.1, z: -6.1, radius: 0.3, maxY: 4.3, category: 'solid' },
  { id: 'gazebo_p3', x: 20.9, z: 2.1, radius: 0.3, maxY: 4.3, category: 'solid' },
  { id: 'gazebo_p4', x: 29.1, z: 2.1, radius: 0.3, maxY: 4.3, category: 'solid' },

  // Photo Arch pillars
  ...PHOTO_ARCH_PILLARS.map(([x, z], i) => ({
    id: `photo_arch_p_${i}`,
    x,
    z,
    radius: 0.26,
    maxY: 2.5,
    category: 'solid' as ObstacleCategory,
  })),

  // Coffee Shop round bistro tables
  { id: 'cafe_table_1', x: -19.4, z: -5.0, radius: 0.76, maxY: 1.4, category: 'solid' },
  { id: 'cafe_table_2', x: -19.4, z: 1.0, radius: 0.76, maxY: 1.4, category: 'solid' },

  // Courtyard directional signpost
  { id: 'courtyard_signpost', x: SIGNPOST_POS.x, z: SIGNPOST_POS.z, radius: 0.28, maxY: 2.9, category: 'solid' },

  // Firework launcher stands
  ...FIREWORK_STAND_POSITIONS.map((fw) => ({
    id: fw.id,
    x: fw.x,
    z: fw.z,
    radius: 0.56,
    maxY: 1.8,
    category: 'solid' as ObstacleCategory,
  })),

  // Cute courtyard puppy prop
  { id: 'courtyard_dog', x: DOG_POS.x, z: DOG_POS.z, radius: 0.42, maxY: 1.2, category: 'solid' },

  // Beach campfire stone ring
  { id: 'beach_fire', x: 7.2, z: 26.0, radius: 1.05, maxY: 1.4, category: 'solid' },

  // Wooden pier lantern posts
  ...PIER_POST_POSITIONS.map(([x, z], i) => ({
    id: `pier_post_${i}`,
    x,
    z,
    radius: 0.22,
    maxY: 2.1,
    category: 'solid' as ObstacleCategory,
  })),

  // Christmas Hero Trees (synced 1:1 with ChristmasThemeBuilder)
  ...CHRISTMAS_TREE_POSITIONS.map((t) => ({
    id: t.id,
    x: t.x,
    z: t.z,
    radius: 1.22 * t.scale,
    maxY: 5.2 * t.scale,
    category: 'solid' as ObstacleCategory,
  })),

  // Romantic House Porch Mini Christmas Trees
  ...CHRISTMAS_PORCH_TREES.map((t) => ({
    id: t.id,
    x: t.x,
    z: t.z,
    radius: 0.52,
    maxY: 2.1,
    category: 'solid' as ObstacleCategory,
  })),

  // Festive Snowmen
  ...CHRISTMAS_SNOWMAN_POSITIONS.map((s) => ({
    id: s.id,
    x: s.x,
    z: s.z,
    radius: 0.6,
    maxY: 2.2,
    category: 'solid' as ObstacleCategory,
  })),

  // Santa's Gift Sleigh
  {
    id: 'xmas_sleigh',
    x: CHRISTMAS_SLEIGH_POS.x,
    z: CHRISTMAS_SLEIGH_POS.z,
    radius: 1.55,
    maxY: 1.85,
    category: 'solid',
  },
];

export const INTERACTIVE_OBJECTS: InteractiveObjectDef[] = [
  // Romantic House & Porch
  {
    id: 'house_swing_left',
    label: 'Sit on Porch Swing',
    sublabel: 'Left seat · Romantic House',
    location: 'romantic_house',
    x: -7.1,
    y: 0,
    z: -5.5,
    radius: 2.4,
    action: 'sit',
    colliderId: 'swing_bench_col',
    seatPos: { x: -7.05, y: 0.71, z: -5.66, rotY: 0 },
    standPos: { x: -7.05, y: 0, z: -4.25, rotY: 0 },
    cinematicCamera: { offsetX: 0, offsetY: 2.0, offsetZ: 4.8, lookOffsetY: 1.0 },
  },
  {
    id: 'house_swing_right',
    label: 'Sit on Porch Swing',
    sublabel: 'Right seat · Romantic House',
    location: 'romantic_house',
    x: -5.4,
    y: 0,
    z: -5.5,
    radius: 2.4,
    action: 'sit',
    colliderId: 'swing_bench_col',
    seatPos: { x: -5.45, y: 0.71, z: -5.66, rotY: 0 },
    standPos: { x: -5.45, y: 0, z: -4.25, rotY: 0 },
    cinematicCamera: { offsetX: 0, offsetY: 2.0, offsetZ: 4.8, lookOffsetY: 1.0 },
  },
  {
    id: 'house_chair_1',
    label: 'Sit at Dining Table',
    sublabel: 'Romantic House',
    location: 'romantic_house',
    x: -2.2,
    y: 0.18,
    z: -14.0,
    radius: 2.2,
    action: 'sit',
    colliderId: 'house_chair_1_col',
    seatPos: { x: -2.02, y: 0.51, z: -14.0, rotY: Math.PI / 2 },
    standPos: { x: -3.1, y: 0.18, z: -14.0, rotY: Math.PI / 2 },
  },
  {
    id: 'house_chair_2',
    label: 'Sit at Dining Table',
    sublabel: 'Romantic House',
    location: 'romantic_house',
    x: 2.2,
    y: 0.18,
    z: -14.0,
    radius: 2.2,
    action: 'sit',
    colliderId: 'house_chair_2_col',
    seatPos: { x: 2.02, y: 0.51, z: -14.0, rotY: -Math.PI / 2 },
    standPos: { x: 3.1, y: 0.18, z: -14.0, rotY: -Math.PI / 2 },
  },
  {
    id: 'house_sofa',
    label: 'Rest on Cozy Sofa',
    sublabel: 'Romantic House',
    location: 'romantic_house',
    x: -6.4,
    y: 0.18,
    z: -16.4,
    radius: 2.5,
    action: 'sit',
    colliderId: 'house_sofa_col',
    seatPos: { x: -6.4, y: 0.47, z: -16.92, rotY: 0 },
    standPos: { x: -6.4, y: 0.18, z: -15.55, rotY: 0 },
  },
  {
    id: 'house_bed',
    label: 'Sleep on Bed',
    sublabel: 'Romantic House',
    location: 'romantic_house',
    x: 6.5,
    y: 0.18,
    z: -17.0,
    radius: 3.1,
    action: 'sleep',
    colliderId: 'house_bed',
    seatPos: { x: 6.55, y: 0.92, z: -17.0, rotY: -Math.PI / 2 },
    standPos: { x: 6.2, y: 0.18, z: -14.75, rotY: 0 },
    cinematicCamera: { offsetX: -3.2, offsetY: 2.3, offsetZ: 3.4, lookOffsetY: 0.35 },
  },

  // Twilight Coffee Shop
  {
    id: 'cafe_counter',
    label: 'Order Warm Latte',
    sublabel: 'Twilight Coffee Shop',
    location: 'coffee_shop',
    x: -22.1,
    y: 0,
    z: -3.0,
    radius: 2.7,
    action: 'order_coffee',
  },
  {
    id: 'cafe_chair_1',
    label: 'Sit at Café Bistro',
    sublabel: 'Twilight Coffee Shop',
    location: 'coffee_shop',
    x: -17.8,
    y: 0,
    z: -5.0,
    radius: 2.2,
    action: 'sit',
    colliderId: 'cafe_chair_1_col',
    seatPos: { x: -17.9, y: 0.43, z: -5.0, rotY: -Math.PI / 2 },
    standPos: { x: -16.75, y: 0, z: -5.0, rotY: -Math.PI / 2 },
  },
  {
    id: 'cafe_chair_2',
    label: 'Sit at Café Bistro',
    sublabel: 'Twilight Coffee Shop',
    location: 'coffee_shop',
    x: -20.9,
    y: 0,
    z: -5.0,
    radius: 2.2,
    action: 'sit',
    colliderId: 'cafe_chair_2_col',
    seatPos: { x: -20.9, y: 0.43, z: -5.0, rotY: Math.PI / 2 },
    standPos: { x: -20.9, y: 0, z: -3.75, rotY: 0 },
  },
  {
    id: 'cafe_chair_3',
    label: 'Sit at Café Patio',
    sublabel: 'Twilight Coffee Shop',
    location: 'coffee_shop',
    x: -17.8,
    y: 0,
    z: 1.0,
    radius: 2.2,
    action: 'sit',
    colliderId: 'cafe_chair_3_col',
    seatPos: { x: -17.9, y: 0.43, z: 1.0, rotY: -Math.PI / 2 },
    standPos: { x: -16.75, y: 0, z: 1.0, rotY: -Math.PI / 2 },
  },

  // Moonlight Beach
  {
    id: 'beach_lounger_1',
    label: 'Relax on Beach Chair',
    sublabel: 'Moonlight Beach',
    location: 'moonlight_beach',
    x: -7.5,
    y: 0,
    z: 27.1,
    radius: 2.5,
    action: 'sit',
    colliderId: 'beach_lounger_1_col',
    seatPos: { x: -7.5, y: 0.28, z: 27.55, rotY: 0 },
    standPos: { x: -7.5, y: 0, z: 25.55, rotY: 0 },
    cinematicCamera: { offsetX: 2.2, offsetY: 2.0, offsetZ: -4.4, lookOffsetY: 1.0 },
  },
  {
    id: 'beach_lounger_2',
    label: 'Relax on Beach Chair',
    sublabel: 'Moonlight Beach',
    location: 'moonlight_beach',
    x: -4.5,
    y: 0,
    z: 27.1,
    radius: 2.5,
    action: 'sit',
    colliderId: 'beach_lounger_2_col',
    seatPos: { x: -4.5, y: 0.28, z: 27.55, rotY: 0 },
    standPos: { x: -4.5, y: 0, z: 25.55, rotY: 0 },
    cinematicCamera: { offsetX: -2.2, offsetY: 2.0, offsetZ: -4.4, lookOffsetY: 1.0 },
  },
  {
    id: 'beach_campfire_log',
    label: 'Sit by Seaside Fire',
    sublabel: 'Moonlight Beach',
    location: 'moonlight_beach',
    x: 7.2,
    y: 0,
    z: 23.4,
    radius: 2.4,
    action: 'sit',
    colliderId: 'beach_campfire_log_col',
    seatPos: { x: 7.2, y: 0.35, z: 23.62, rotY: 0 },
    standPos: { x: 7.2, y: 0, z: 22.3, rotY: 0 },
  },

  // Love Garden
  {
    id: 'garden_gazebo_lights',
    label: 'Toggle Fairy Lights',
    sublabel: 'Love Garden Gazebo',
    location: 'love_garden',
    x: 25.0,
    y: 0,
    z: -2.0,
    radius: 2.6,
    action: 'toggle_lights',
  },
  {
    id: 'garden_bench_1',
    label: 'Sit on Garden Bench',
    sublabel: 'Love Garden',
    location: 'love_garden',
    x: 22.1,
    y: 0.1,
    z: -2.0,
    radius: 2.3,
    action: 'sit',
    colliderId: 'garden_bench_1_col',
    seatPos: { x: 21.86, y: 0.41, z: -2.0, rotY: Math.PI / 2 },
    standPos: { x: 23.15, y: 0.1, z: -2.0, rotY: Math.PI / 2 },
  },
  {
    id: 'garden_photo_arch',
    label: 'Group Photo Pose',
    sublabel: 'Starlight Heart Arch',
    location: 'love_garden',
    x: 25.0,
    y: 0,
    z: 7.2,
    radius: 2.8,
    action: 'photo_pose',
    cinematicCamera: { offsetX: 0, offsetY: 1.9, offsetZ: 5.5, lookOffsetY: 1.2 },
  },

  // Starlight Fun Fair
  {
    id: 'ferris_wheel_board',
    label: 'Ride Ferris Wheel',
    sublabel: 'Starlight Fun Fair',
    location: 'fun_fair',
    x: 24.0,
    y: 0,
    z: -21.5,
    radius: 3.4,
    action: 'ride',
    standPos: { x: 24.0, y: 0, z: -21.5, rotY: 0 },
    ferrisCabinIndex: 0,
  },
  {
    id: 'fair_fireworks',
    label: 'Launch Sky Fireworks',
    sublabel: 'Visible to everyone in room',
    location: 'fun_fair',
    x: 14.0,
    y: 0,
    z: -19.5,
    radius: 2.8,
    action: 'fireworks',
    cinematicCamera: { offsetX: 0, offsetY: 2.2, offsetZ: 7.0, lookOffsetY: 4.5 },
  },
  {
    id: 'courtyard_fireworks',
    label: 'Light Sky Rocket',
    sublabel: 'Starlight Courtyard',
    location: 'courtyard',
    x: 7.6,
    y: 0,
    z: 5.2,
    radius: 2.6,
    action: 'fireworks',
    cinematicCamera: { offsetX: -1.5, offsetY: 2.2, offsetZ: 6.5, lookOffsetY: 4.2 },
  },
];

export function detectLocation(x: number, z: number): LocationId {
  if (x >= -11 && x <= 11 && z <= -7 && z >= -22) return 'romantic_house';
  if (x <= -14 && z >= -14 && z <= 10) return 'coffee_shop';
  if (z >= 17) return 'moonlight_beach';
  if (x >= 14 && z >= -12 && z <= 14) return 'love_garden';
  if (x >= 10 && z <= -14) return 'fun_fair';
  return 'courtyard';
}

export function getGroundHeightAt(x: number, z: number): number {
  // Subtle beach slope near the ocean shoreline
  if (z > 29 && Math.abs(x) > 2.8) {
    const t = Math.min(1, (z - 29) / 10);
    return -t * 0.45;
  }
  // Wooden pier sits slightly elevated over the waves
  if (z >= 29 && z <= 42 && Math.abs(x) <= 2.4) {
    return 0.45;
  }
  // Romantic house floor slight elevation
  if (x >= -10.5 && x <= 10.5 && z <= -7.4 && z >= -20.5) {
    return 0.18;
  }
  return 0;
}

export function getFerrisCabinWorldPosition(
  cabinIndex: number,
  wheelAngle: number,
): { x: number; y: number; z: number } {
  const angle = wheelAngle + (cabinIndex / FERRIS_CABIN_COUNT) * Math.PI * 2;
  return {
    x: FERRIS_CENTER.x + Math.cos(angle) * FERRIS_RADIUS,
    y: FERRIS_CENTER.y + Math.sin(angle) * FERRIS_RADIUS - 0.9,
    z: FERRIS_CENTER.z,
  };
}

function segmentIntersectsBox2D(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  let tMin = 0;
  let tMax = 1;
  const dx = x2 - x1;
  const dz = z2 - z1;

  if (Math.abs(dx) < 1e-8) {
    if (x1 < minX || x1 > maxX) return false;
  } else {
    const invD = 1 / dx;
    let t1 = (minX - x1) * invD;
    let t2 = (maxX - x1) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (z1 < minZ || z1 > maxZ) return false;
  } else {
    const invD = 1 / dz;
    let t1 = (minZ - z1) * invD;
    let t2 = (maxZ - z1) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin && tMax >= 0 && tMin <= 1;
}

/**
 * Prevents proximity player interactions through solid walls and buildings (maxY >= 2.0).
 */
export function hasClearLineOfSight(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): boolean {
  for (const box of WORLD_COLLIDERS) {
    if (box.maxY < 2.0) continue;
    if (segmentIntersectsBox2D(x1, z1, x2, z2, box.minX, box.maxX, box.minZ, box.maxZ)) {
      return false;
    }
  }
  return true;
}
