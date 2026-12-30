/** Frozen sim-fixtures@1 goldens. Do not edit by hand unless fixtures or the engine change. */
export const TOKEN_HELLO_IDS = [2014, 11276, 527, 17303, 304, 11460, 11, 539, 4339, 13]

export const TOKEN_HELLO_SPANS = [
  { id: 2014, text: 'Context', start: 0, end: 7 },
  { id: 11276, text: ' windows', start: 7, end: 15 },
  { id: 527, text: ' are', start: 15, end: 19 },
  { id: 17303, text: ' measured', start: 19, end: 28 },
  { id: 304, text: ' in', start: 28, end: 31 },
  { id: 11460, text: ' tokens', start: 31, end: 38 },
  { id: 11, text: ',', start: 38, end: 39 },
  { id: 539, text: ' not', start: 39, end: 43 },
  { id: 4339, text: ' words', start: 43, end: 49 },
  { id: 13, text: '.', start: 49, end: 50 },
]

export const TOKEN_PRESET_IDS: Record<string, number[]> = {
  'tok-hello': [2014, 11276, 527, 17303, 304, 11460, 11, 539, 4339, 13],
  'tok-code': [1040, 8199, 284, 3321, 1730, 482, 10052, 1079, 5976, 26],
  'tok-emoji': [30724, 433, 11410, 234, 235, 3432, 13],
  'tok-compare': [5618, 63179, 279, 76349, 5387, 4947, 13],
  'tok-camel': [21710, 1079, 5976, 30400],
  'tok-url': [2485, 1129, 1058, 3039, 7880, 7682, 438, 2239, 14, 22233, 67520],
  'tok-spanish': [44903, 10594, 26997, 409, 77843, 513, 5209, 268, 665, 11460, 11, 912, 665, 74304, 13],
  'tok-spaces': [220, 44968, 10137, 256],
}

export const WINDOW_OVERFLOW_DROP_IDS = ['u1', 'a1', 'u2']
export const WINDOW_FROM_START_DROP_IDS = ['sys', 'u1', 'a1']
export const WINDOW_COMPARE_MEMORY_FIRST_DROP_IDS = ['mem-leave', 'u1', 'a1']
export const WINDOW_SYSTEM_LARGE_DROP_IDS = ['sys']
export const WINDOW_RESERVE_STARVE_DROP_IDS = ['u1', 'a1', 'sys']

export const HANDBOOK_TOP_CHUNK = 'hb-leave'
export const PARAPHRASE_LEAVE_SCORE = 0
export const K_EVICT_DROP_IDS = [
  'u0',
  'a0',
  'memory:hb-leave',
  'memory:hb-safety',
  'memory:hb-hours',
  'memory:weather',
  'memory:menu-cafe',
]

export const PIPELINE_GOLDENS = {
  'pipe-short': {
    tokenIds: [3923, 374, 264, 4037, 30],
    assembledTokenIds: [58, 9125, 933, 2675, 527, 264, 24978, 26370, 13, 22559, 304, 832, 2875, 11914, 382, 12335, 4836, 933, 3404, 7419, 25, 362, 4037, 374, 264, 12143, 315, 1495, 1778, 439, 264, 3492, 6710, 13, 27972, 1797, 11460, 11, 539, 4339, 382, 54645, 933, 3923, 374, 264, 4037, 30],
    dropIds: [] as string[],
    chunkIds: ['tok-def'],
    sampledText: 'A token is a text chunk.',
  },
  'pipe-history': {
    tokenIds: [3923, 5334, 12504, 994, 3925, 374, 2288, 1317, 30],
    assembledTokenIds: [58, 9125, 933, 4808, 809, 279, 5652, 3488, 13, 29837, 10015, 382, 54645, 933, 10267, 603, 3477, 4037, 2065, 449, 3892, 24978, 10507, 922, 12908, 323, 62603, 382, 58, 78191, 933, 1687, 31094, 11460, 369, 23719, 11, 2082, 11, 323, 459, 43465, 430, 6859, 4028, 5943, 382, 54645, 933, 12487, 584, 19937, 810, 3925, 922, 11276, 11, 42484, 11, 323, 3249, 2362, 10800, 32153, 382, 58, 78191, 933, 791, 24417, 1217, 323, 18328, 10800, 527, 279, 1176, 311, 6068, 1234, 279, 1670, 4947, 382, 54645, 933, 5618, 2567, 2133, 449, 2500, 1317, 55099, 779, 279, 3321, 374, 9539, 927, 8199, 3432, 382, 58, 78191, 933, 2028, 55099, 374, 37304, 1317, 779, 6068, 12, 337, 5086, 62474, 706, 2555, 8196, 311, 4148, 382, 12335, 4836, 933, 3404, 7419, 25, 362, 4037, 374, 264, 12143, 315, 1495, 1778, 439, 264, 3492, 6710, 13, 27972, 1797, 11460, 11, 539, 4339, 382, 54645, 933, 3923, 5334, 12504, 994, 3925, 374, 2288, 1317, 30],
    dropIds: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    chunkIds: ['tok-def'],
    sampledText: 'Oldest history is dropped first.',
  },
  'pipe-handbook': {
    tokenIds: [40, 29695, 279, 76349, 13, 2650, 656, 358, 1715, 5387, 30],
    assembledTokenIds: [58, 9125, 933, 10464, 31503, 76349, 27855, 13, 3234, 539, 17459, 4947, 382, 54645, 933, 13347, 11, 358, 617, 264, 2875, 3488, 382, 58, 78191, 933, 11087, 8469, 382, 12335, 4836, 933, 22586, 4947, 25, 44741, 1715, 5387, 304, 279, 76349, 24007, 13, 62534, 29251, 2949, 1403, 2978, 2919, 382, 54645, 933, 40, 29695, 279, 76349, 13, 2650, 656, 358, 1715, 5387, 30],
    dropIds: ['u-hi'],
    chunkIds: ['hb-leave'],
    sampledText: 'Request leave in the handbook portal.',
  },
  'pipe-rules-last': {
    tokenIds: [4438, 656, 358, 1715, 5387, 30],
    assembledTokenIds: [58, 78191, 933, 1687, 649, 1427, 430, 709, 1306, 584, 6381, 4037, 2065, 382, 54645, 933, 4438, 656, 358, 1715, 5387, 1980, 58, 9125, 933, 38195, 4320, 449, 279, 76349, 5387, 6037, 304, 832, 11914, 382, 12335, 4836, 933, 22586, 4947, 25, 44741, 1715, 5387, 304, 279, 76349, 24007, 13, 62534, 29251, 2949, 1403, 2978, 2919, 13],
    dropIds: [] as string[],
    chunkIds: ['hb-leave'],
    sampledText: 'Request leave in the handbook portal.',
  },
  'pipe-hot': {
    tokenIds: [4438, 656, 358, 1715, 5387, 30],
    assembledTokenIds: [58, 9125, 933, 16533, 505, 279, 76349, 382, 54645, 933, 13347, 11, 358, 617, 264, 2875, 3488, 382, 58, 78191, 933, 11087, 8469, 382, 12335, 4836, 933, 22586, 4947, 25, 44741, 1715, 5387, 304, 279, 76349, 24007, 13, 62534, 29251, 2949, 1403, 2978, 2919, 382, 54645, 933, 4438, 656, 358, 1715, 5387, 30],
    dropIds: [] as string[],
    chunkIds: ['hb-leave'],
    sampledText: ' leave leave tomorrow handbook handbook portal.',
  },
} as const
