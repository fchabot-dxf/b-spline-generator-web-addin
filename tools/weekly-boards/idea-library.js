// Weekly boards: the IDEA LIBRARY -- idea recipes (ideas.js shape), plain data. The Wednesday task's model writes 12 like these a
// week (title + one-line concept + the settings chosen to serve it); the seed library is the house style it starts from
// (.evidence/weekly-content/DESIGN-IDEAS.md: what makes Fred's saved boards work). Every idea is checked by
// tests/weekly-boards-ideas.test.js (buildable under Fred's rules, content that serves it). The carve height is left to the
// board size (recipes.js CARVE_HEIGHT) unless an idea has a reason for its own.

const SCALLOP_SHELL = Object.freeze({ source: 'smithsonian', id: '3d_package:407a5ff5-c40b-414b-babc-39b51f7692cb' }); // Mimachlamys asperrima, CC0
// 12d #6 as built, less what does not serve the idea: no fig leaf (plant absent = the app's none), the hills calm (TERRAIN_MOODS),
// the carve height the board size's (8 x 9.5: 1.35 in)
const SCALLOP_BASE = Object.freeze({
  source: 'pick', from: "weekly 2026-12-31 06 @ f5f8512b (Fred's pick)", board: { widthIn: 8, heightIn: 9.5 }, frame: 'template_13', seed: 1852463483, terrain: 'calm',
});
const SCALLOP_HILLS = Object.freeze({ seed: 3846, noiseType: 'simplex', symmetry: 'none', scale: 4.1, clustering: 0.15 });
const scallopBricks = (wall, frame, finish = 'weathered') => ({ wall: 'european_fan', framePreset: 'plain_soldier_1', size: { wall, frame }, finish, corners: null, seed: 505571 });
// the shell's HINGE on the fan's centre: its box centre lifted half its size above the fan centre nearest the board's middle
// (the 12d #6 render shows the shell laid flat with its hinge toward -Y: turnDeg 0 keeps it there)
const shell = (sizeIn) => ({ content: 'mesh-library', modelRef: SCALLOP_SHELL, sizeIn, anchor: { fanCentre: 'nearest', near: [0, 0], lift: 0.5 }, turnDeg: 0 });

/** Fred's pick 12d #6, composed into ONE idea (the worked example of DESIGN-IDEAS.md): three variants of the one board. */
export const SCALLOP_IDEAS = Object.freeze([
  { ...SCALLOP_BASE, title: 'Scallop', name: 'idea Scallop A fan echo',
    concept: "A scallop whose hinge sits on the fan wall's centre: its ribs run on as the fan's joints, a ring of bricks echoes its rim.",
    params: { ...SCALLOP_HILLS }, bricks: scallopBricks(1.5, 1.5), content: [shell(2.6)] },
  { ...SCALLOP_BASE, title: 'Scallop', name: 'idea Scallop B big fan',
    concept: "Bigger wall bricks make one big fan; a much bigger shell sits in it, hinge on the fan's centre, the fan opening round it like a halo.",
    params: { ...SCALLOP_HILLS }, bricks: scallopBricks(2, 1.5), content: [shell(3.2)] },
  { ...SCALLOP_BASE, title: 'Scallop', name: 'idea Scallop C shell fills the fan',
    concept: 'The shell fills the fan almost to its rim, so the shell IS the fan; the bricks new and crisp.',
    params: { ...SCALLOP_HILLS }, bricks: scallopBricks(1.5, 1.5, 'new'), content: [shell(3.1)] },
]);

const corners4 = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];
const ring3 = ['upper', 'lowerLeft', 'lowerRight'];
const brick = (wall, framePreset, size, finish, seed) => ({ wall, framePreset, size: { wall: size, frame: size }, finish, corners: null, seed });
// scale over 1 for a ROUND subject (a sun, a rose, a window): placement.js keeps a square box's diagonal inside the free circle,
// so 1.3-1.4 lets a round picture fill that circle instead of three quarters of it
/** The seed library: ~30 ideas in the house style. Each: ONE subject at board scale (filling the opening, repeating over it,
 *  or using the frame's shape: an hourglass's two chambers, a flask's neck), the hills chosen to serve it (calm under a
 *  subject, lively only when the land is the idea), bricks only where they say something. */
export const SEED_IDEAS = Object.freeze([
  { title: 'Rising bubbles', concept: "Bubbles rise in the flask's belly, toward its neck.",
    board: { widthIn: 6, heightIn: 9 }, frame: 'template_15', terrain: 'calm', params: { noiseType: 'reef', seed: 4101 },
    content: [{ content: 'pixel-emoji', emoji: '🫧', spot: 'lower', scale: 1, seat: 'smooth' }], closest: 'claude 11' }, // the creation Alchemist's Flask
  { title: 'Sunset in the glass', concept: 'A sand timer: the sun in the upper chamber, the dunes it sets over in the lower one.',
    board: { widthIn: 6, heightIn: 9 }, frame: 'template_14', terrain: 'soft', params: { noiseType: 'dunes', seed: 4102 },
    content: [{ content: 'vector-emoji', emoji: '☀️', spot: 'upper', scale: 1.3, seat: 'flat' }], closest: 'claude 66' },
  { title: 'Sun medallion', concept: 'One big sun fills the funnel; radial hills under it spread its rays to the frame.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_16', terrain: 'calm', params: { noiseType: 'simplex', seed: 4103, symmetry: 'radial' },
    content: [{ content: 'pixel-emoji', emoji: '☀️', spot: 'centre', scale: 1.3, seat: 'smooth' }], closest: 'claude 86 4x6 medallion' },
  { title: 'Owl in the arch', concept: 'An owl perched in the arch of the hourglass, over quiet stone.',
    board: { widthIn: 6, heightIn: 9 }, frame: 'template_10', terrain: 'calm', params: { noiseType: 'stone', seed: 4104 },
    content: [{ content: 'vector-emoji', emoji: '🦉', spot: 'upper', scale: 0.95, seat: 'flat' }], closest: 'claude 83 4x6 owl' },
  { title: 'Tulip rose', concept: 'A single rose fills the tulip frame, the frame becoming its vase.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_17', terrain: 'calm', params: { noiseType: 'sandstone', seed: 4105 },
    content: [{ content: 'pixel-emoji', emoji: '🌹', spot: 'centre', scale: 1.3, seat: 'smooth' }], closest: 'claude 15' },
  { title: 'Fern', concept: 'A fern frond up the tall narrow board, from the base to the neck.',
    board: { widthIn: 5, heightIn: 11 }, frame: 'template_2', terrain: 'calm', params: { noiseType: 'mycelium', seed: 4106 },
    content: [{ content: 'pixel-emoji', emoji: '🌿', spot: 'lower', scale: 0.95, seat: 'smooth' }, { content: 'pixel-emoji', emoji: '🌿', spot: 'upper', scale: 0.8, seat: 'smooth' }], closest: 'claude 79 4x6 fern' },
  { title: 'Oak floor', concept: 'Oak leaves fallen over soft forest ground: the leaves ARE the board, nothing on top.',
    board: { widthIn: 4, heightIn: 6 }, frame: 'template_1', terrain: 'lively', params: { noiseType: 'simplex', seed: 4107, plant: 'leaf-oak' },
    content: [], contentNone: true, closest: 'claude 98 4x6 oak smooth hills' },
  { title: 'Garden tiles', concept: 'A hexagon-tiled garden path with one tulip growing through it.',
    board: { widthIn: 6, heightIn: 8 }, frame: 'template_17', terrain: 'calm', params: { noiseType: 'crackedRock', seed: 4108 },
    bricks: brick('hexagon', 'none', 1, 'weathered', 4108),
    content: [{ content: 'pixel-emoji', emoji: '🌷', spot: 'lower', scale: 1.2, seat: 'smooth' }], closest: 'claude 87 4x6 garden tiles' },
  { title: 'Tower door', concept: 'A herringbone brick tower with its door at the foot.',
    board: { widthIn: 5, heightIn: 9 }, frame: 'template_6', terrain: 'calm', params: { noiseType: 'sculptural', seed: 4109 },
    bricks: brick('herringbone', 'plain_stretcher_1', 1, 'weathered', 4109),
    content: [{ content: 'vector-emoji', emoji: '🚪', spot: 'lower', scale: 1.1, seat: 'flat' }], closest: 'claude 81 4x6 brick tower' },
  { title: 'Heart in the hourglass', concept: 'A heart rests in the lower chamber, as if time had settled into it.',
    board: { widthIn: 6, heightIn: 8 }, frame: 'template_1', terrain: 'calm', params: { noiseType: 'dunes', seed: 4110 },
    content: [{ content: 'vector-shape', shape: 'heart', spot: 'lower', scale: 0.95, seat: 'flat' }], closest: 'claude 18' },
  { title: 'Moon over the ice', concept: 'A crescent moon in the arch above a glacier.',
    board: { widthIn: 6, heightIn: 9 }, frame: 'template_10', terrain: 'soft', params: { noiseType: 'glacier', seed: 4111 },
    content: [{ content: 'vector-emoji', emoji: '🌙', spot: 'upper', scale: 0.9, seat: 'flat' }], closest: 'claude 7' },
  { title: 'The wave', concept: 'One great wave breaks across the diamond-topped board.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_7', terrain: 'calm', params: { noiseType: 'reef', seed: 4112 },
    content: [{ content: 'pixel-emoji', emoji: '🌊', spot: 'centre', scale: 0.95, seat: 'smooth' }], closest: 'claude 6' },
  { title: 'Four stars', concept: 'Four stars, one in each corner of the night, over quiet moon ground.',
    board: { widthIn: 6, heightIn: 10 }, frame: 'template_12', terrain: 'calm', params: { noiseType: 'moon', seed: 4113 },
    content: corners4.map((spot) => ({ content: 'vector-shape', shape: 'star', spot, scale: 0.9, seat: 'flat' })) },
  { title: 'Snail', concept: 'A snail crossing the lower chamber of the hourglass, slow as the sand.',
    board: { widthIn: 6, heightIn: 9 }, frame: 'template_3', terrain: 'soft', params: { noiseType: 'mycelium', seed: 4114 },
    content: [{ content: 'pixel-emoji', emoji: '🐌', spot: 'lower', scale: 0.95, seat: 'smooth' }] },
  { title: 'Mushroom ring', concept: 'Three mushrooms in a ring on mossy ground.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_5', terrain: 'calm', params: { noiseType: 'mycelium', seed: 4115 },
    content: ring3.map((spot) => ({ content: 'pixel-emoji', emoji: '🍄', spot, scale: 0.85, seat: 'smooth' })) },
  { title: 'School of fish', concept: 'Four fish swimming the same way over the reef, under the wave of the frame.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_8', terrain: 'calm', params: { noiseType: 'reef', seed: 4116 },
    content: corners4.map((spot) => ({ content: 'vector-emoji', emoji: '🐟', spot, scale: 0.85, seat: 'flat' })) },
  { title: 'Spine', concept: 'A back and its spine carved down the hourglass roof: the body is the board.',
    board: { widthIn: 5, heightIn: 8 }, frame: 'template_11', terrain: 'calm', params: { noiseType: 'eroded', seed: 4117, anatomy: 'back', symmetry: 'x' },
    content: [], contentNone: true, closest: 'claude 90 4x6 spine' },
  { title: 'Shell on the shore', concept: 'A scallop lying on a sandy shore, as big as the board allows.',
    board: { widthIn: 6, heightIn: 8 }, frame: 'template_20', terrain: 'calm', params: { noiseType: 'dunes', seed: 4118 },
    content: [{ content: 'mesh-library', modelRef: { source: 'smithsonian', id: '3d_package:5dbe459a-4a41-4ac7-b6c1-6de34ba0d907' }, spot: 'centre', scale: 0.95 }] },
  { title: 'Fossil wood', concept: 'A slab of fossil wood set in stone, its grain the whole board.',
    board: { widthIn: 6, heightIn: 9 }, frame: 'template_6', terrain: 'calm', params: { noiseType: 'stone', seed: 4119 },
    content: [{ content: 'mesh-library', modelRef: { source: 'smithsonian', id: '3d_package:1d0e54e7-9c84-4229-b0ff-7d8f82cdcd7c' }, spot: 'lower', scale: 0.95 }] },
  { title: 'Fossil leaf', concept: 'A fossil sycamore leaf in sandstone, filling the funnel.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_16', terrain: 'calm', params: { noiseType: 'sandstone', seed: 4120 },
    content: [{ content: 'mesh-library', modelRef: { source: 'smithsonian', id: '3d_package:2f8ceec0-17e7-4cd9-b81e-acd2a7fc0f14' }, spot: 'lower', scale: 1.2 }] },
  { title: 'Stone window', concept: 'A fieldstone wall with a beaded arch, a window looking out.',
    board: { widthIn: 7, heightIn: 10 }, frame: 'template_18', terrain: 'calm', params: { noiseType: 'stone', seed: 4121 },
    bricks: brick('fieldstone', 'arch_bead', 1.25, 'weathered', 4121),
    content: [{ content: 'vector-emoji', emoji: '🪟', spot: 'centre', scale: 1.4, seat: 'flat' }] },
  { title: 'Crescent and star', concept: 'The crescent above, one star below: the diamond as a night sky.',
    board: { widthIn: 7, heightIn: 10 }, frame: 'template_22', terrain: 'calm', params: { noiseType: 'moon', seed: 4122 },
    content: [{ content: 'vector-shape', shape: 'crescent', spot: 'upper', scale: 1.2, seat: 'flat' }, { content: 'vector-shape', shape: 'star', spot: 'lower', scale: 0.9, seat: 'flat' }] },
  { title: 'Butterfly', concept: 'A butterfly over mirrored hills: the land folds like its wings.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_4', terrain: 'soft', params: { noiseType: 'simplex', seed: 4123, symmetry: 'x' },
    content: [{ content: 'pixel-emoji', emoji: '🦋', spot: 'centre', scale: 0.95, seat: 'smooth' }] },
  { title: 'Lone pine', concept: 'One pine on a ridge, the spade frame its hill.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_21', terrain: 'soft', params: { noiseType: 'ridges', seed: 4124 },
    content: [{ content: 'vector-emoji', emoji: '🌲', spot: 'centre', scale: 0.95, seat: 'flat' }] },
  { title: 'Camel crossing', concept: 'A camel crossing wind-blown dunes, the dunes are the journey.',
    board: { widthIn: 7, heightIn: 9 }, frame: 'template_13', terrain: 'lively', params: { noiseType: 'dunes', seed: 4125 },
    content: [{ content: 'pixel-emoji', emoji: '🐪', spot: 'lower', scale: 0.95, seat: 'flat' }] },
  { title: 'Anchor', concept: 'An anchor in the goblet, resting on the sea floor.',
    board: { widthIn: 6, heightIn: 9 }, frame: 'template_23', terrain: 'calm', params: { noiseType: 'reef', seed: 4126 },
    content: [{ content: 'vector-emoji', emoji: '⚓', spot: 'centre', scale: 0.95, seat: 'flat' }] },
  { title: 'Honeycomb', concept: 'A hexagon honeycomb wall and one bee on it.',
    board: { widthIn: 6, heightIn: 10 }, frame: 'template_12', terrain: 'calm', params: { noiseType: 'honeycombRock', seed: 4127 },
    bricks: brick('hexagon', 'none', 1, 'new', 4127),
    content: [{ content: 'pixel-emoji', emoji: '🐝', spot: 'centre', scale: 0.85, seat: 'smooth' }] },
  { title: 'Dragon', concept: 'A dragon over a field of scales: its own skin is the land.',
    board: { widthIn: 7, heightIn: 10 }, frame: 'template_3', terrain: 'soft', params: { noiseType: 'scales', seed: 4128 },
    content: [{ content: 'vector-emoji', emoji: '🐉', spot: 'centre', scale: 0.95, seat: 'flat' }] },
  { title: 'Sunflower', concept: 'A sunflower head in the upper chamber, its seedling in the lower one: the hourglass as a season.',
    board: { widthIn: 6, heightIn: 8 }, frame: 'template_1', terrain: 'calm', params: { noiseType: 'sandstone', seed: 4129 },
    content: [{ content: 'pixel-emoji', emoji: '🌻', spot: 'upper', scale: 0.95, seat: 'smooth' }, { content: 'vector-emoji', emoji: '🌱', spot: 'lower', scale: 0.7, seat: 'flat' }], closest: 'claude 9' },
  { title: 'Old key', concept: 'An old key on a stack-bond door, the tab top its lintel.',
    board: { widthIn: 5, heightIn: 8 }, frame: 'template_6', terrain: 'calm', params: { noiseType: 'sculptural', seed: 4130 },
    bricks: brick('stack', 'plain_stretcher_1', 1, 'weathered', 4130),
    content: [{ content: 'vector-emoji', emoji: '🗝️', spot: 'centre', scale: 0.9, seat: 'flat' }] },
]);
