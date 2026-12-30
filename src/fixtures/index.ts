import type { ChatMessage, MemoryChunk, RetrievalInsert, SampleParams, WindowPolicy } from '../sim/types'
import type { ScriptedReply } from '../sim/teaching'

export const FIXTURE_VERSION = 'sim-fixtures@1'
export const FIXTURE_SEED = 42

export interface LabPreset {
  id: string
  lab: 'tokenization' | 'windows' | 'memory' | 'ordering' | 'sampling'
  name: string
  blurb: string
}

export interface TokenizationPreset extends LabPreset {
  lab: 'tokenization'
  text: string
  compareText?: string
}

export interface WindowPreset extends LabPreset {
  lab: 'windows'
  messages: ChatMessage[]
  windowSize: number
  replyReserve: number
  policy: WindowPolicy
}

export interface MemoryPreset extends LabPreset {
  lab: 'memory'
  query: string
  store: MemoryChunk[]
  topK: number
  minScore: number
  memoryOff?: boolean
  honesty?: string
  history: ChatMessage[]
  system: string
  insert: RetrievalInsert
}

export interface OrderingCard {
  id: string
  role: ChatMessage['role']
  title: string
  content: string
}

export interface OrderingPreset extends LabPreset {
  lab: 'ordering'
  cardsA: OrderingCard[]
  cardsB: OrderingCard[]
}

export interface SamplingPreset extends LabPreset {
  lab: 'sampling'
  prompt: string
  script: ScriptedReply
  sample: SampleParams
  seed: number
}

export interface PipelinePreset {
  id: string
  name: string
  blurb: string
  userText: string
  system: string
  history: ChatMessage[]
  store: MemoryChunk[]
  retrieveTopK: number
  minScore?: number
  memoryOff?: boolean
  insert: RetrievalInsert
  windowSize: number
  replyReserve: number
  policy: WindowPolicy
  sample: SampleParams
  script: ScriptedReply
  preserveOrder?: boolean
  orderedMessages?: ChatMessage[]
}

export interface TourStop {
  id: string
  title: string
  lab: LabPreset['lab'] | 'pipeline'
  presetId: string
  teach: string
  question: string
  choices: string[]
  answer: number
}

const handbook: MemoryChunk[] = [
  {
    id: 'hb-leave',
    title: 'Leave policy',
    text: 'Employees request leave in the handbook portal. Managers approve within two school days.',
  },
  {
    id: 'hb-hours',
    title: 'Lab hours',
    text: 'The teaching lab is open 09:00 to 17:00. After hours access needs a written note.',
  },
  {
    id: 'hb-safety',
    title: 'Safety',
    text: 'Wear badges in the lab. Report spills to the handbook safety desk immediately.',
  },
  {
    id: 'tok-def',
    title: 'Token definition',
    text: 'A token is a chunk of text such as a word piece. Models count tokens, not words.',
  },
  {
    id: 'menu-cafe',
    title: 'Cafe menu',
    text: 'Tomato soup and grilled cheese are served on Tuesdays. Coffee is free after 15:00.',
  },
  {
    id: 'weather',
    title: 'Weather notes',
    text: 'Rain is expected later. Bring a coat if you walk between buildings.',
  },
]

export const tokenizationPresets: TokenizationPreset[] = [
  {
    id: 'tok-hello',
    lab: 'tokenization',
    name: 'Short sentence',
    blurb: 'A plain English line so chips and spans are easy to follow.',
    text: 'Context windows are measured in tokens, not words.',
  },
  {
    id: 'tok-code',
    lab: 'tokenization',
    name: 'Code snippet',
    blurb: 'Punctuation and identifiers often split more than students expect.',
    text: 'const budget = windowSize - replyReserve;',
  },
  {
    id: 'tok-emoji',
    lab: 'tokenization',
    name: 'Emoji split',
    blurb: 'Some characters occupy more than one cl100k_base token.',
    text: 'Ship it 🌍 today.',
  },
  {
    id: 'tok-compare',
    lab: 'tokenization',
    name: 'Compare pair',
    blurb: 'Same idea, different token cost.',
    text: 'Please summarize the handbook leave policy.',
    compareText: 'Summarize leave policy.',
  },
  {
    id: 'tok-camel',
    lab: 'tokenization',
    name: 'camelCase identifier',
    blurb: 'camelCase often splits on the internal capitals.',
    text: 'replyReserveTokens',
  },
  {
    id: 'tok-url',
    lab: 'tokenization',
    name: 'URL',
    blurb: 'URLs break into scheme, host, and path pieces.',
    text: 'https://classroom.example/handbook/leave-policy',
  },
  {
    id: 'tok-spanish',
    lab: 'tokenization',
    name: 'Non-English sentence',
    blurb: 'A Spanish sentence shows that token cost is not English-only.',
    text: 'Las ventanas de contexto se miden en tokens, no en palabras.',
  },
  {
    id: 'tok-spaces',
    lab: 'tokenization',
    name: 'Leading and trailing spaces',
    blurb: 'Leading and trailing spaces become their own tokens.',
    text: '  padded prompt  ',
  },
]

export const windowPresets: WindowPreset[] = [
  {
    id: 'win-fit',
    lab: 'windows',
    name: 'Fits the budget',
    blurb: 'A short exchange that stays inside window 64 with reply reserve 16.',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    messages: [
      { id: 'sys', role: 'system', content: 'You are a careful teaching assistant.' },
      { id: 'u1', role: 'user', content: 'What is a token?' },
      { id: 'a1', role: 'assistant', content: 'A token is a chunk of text the model reads.' },
      { id: 'u2', role: 'user', content: 'Give one example.' },
    ],
  },
  {
    id: 'win-overflow',
    lab: 'windows',
    name: 'Too much history',
    blurb: 'Oldest history is dropped first so the latest question still fits.',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    messages: [
      { id: 'sys', role: 'system', content: 'Stay brief. Prefer the latest student question.' },
      {
        id: 'u1',
        role: 'user',
        content: 'Yesterday we talked about tokenization and why spaces can attach to words in cl100k_base.',
      },
      {
        id: 'a1',
        role: 'assistant',
        content: 'Yes. A leading space is often part of the next token, which surprises people counting words.',
      },
      {
        id: 'u2',
        role: 'user',
        content: 'Then we filled the notebook with three long examples about punctuation, numbers, and emoji.',
      },
      {
        id: 'a2',
        role: 'assistant',
        content: 'Those examples used many tokens. Keep an eye on the budget bar as the transcript grows.',
      },
      { id: 'u3', role: 'user', content: 'Today: what gets dropped when this history no longer fits?' },
    ],
  },
  {
    id: 'win-density',
    lab: 'windows',
    name: 'Density above 256',
    blurb: 'A long paste so the density bar appears once tokens exceed 256.',
    windowSize: 800,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    messages: [
      { id: 'sys', role: 'system', content: 'Read the pasted notes and answer briefly.' },
      {
        id: 'paste',
        role: 'user',
        content: Array.from({ length: 40 }, (_, i) => `Note ${i + 1}: context windows drop old turns when the token budget is full.`).join(' '),
      },
    ],
  },
  {
    id: 'win-system-large',
    lab: 'windows',
    name: 'System prompt is large',
    blurb: 'The system prompt alone is bigger than the prompt budget.',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    messages: [
      {
        id: 'sys',
        role: 'system',
        content:
          'You are a careful classroom tutor. Always cite the handbook. Never invent policy. Prefer the latest student question. Keep every answer to one sentence. If a retrieved chunk is missing, say that the handbook was not found. Repeat the leave rule when asked about time off. Do not mention cafe hours unless asked. Stay brief even when the history is long.',
      },
      { id: 'u1', role: 'user', content: 'How do I request leave?' },
    ],
  },
  {
    id: 'win-reserve-starve',
    lab: 'windows',
    name: 'Reply reserve starves the prompt',
    blurb: 'A large reply reserve leaves almost no room for the prompt.',
    windowSize: 64,
    replyReserve: 56,
    policy: 'drop-oldest-history',
    messages: [
      { id: 'sys', role: 'system', content: 'Stay brief.' },
      { id: 'u1', role: 'user', content: 'What is a token?' },
      { id: 'a1', role: 'assistant', content: 'A token is a chunk of text.' },
      { id: 'u2', role: 'user', content: 'Give one example from the handbook.' },
    ],
  },
  {
    id: 'win-policy-compare',
    lab: 'windows',
    name: 'Policy comparison',
    blurb: 'The same overflow, scored under all three eviction policies.',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    messages: [
      { id: 'sys', role: 'system', content: 'Stay brief. Prefer the latest student question.' },
      {
        id: 'mem-leave',
        role: 'memory',
        content: 'Leave policy: Employees request leave in the handbook portal. Managers approve within two school days.',
      },
      {
        id: 'u1',
        role: 'user',
        content: 'Yesterday we talked about tokenization and why spaces can attach to words in cl100k_base.',
      },
      {
        id: 'a1',
        role: 'assistant',
        content: 'Yes. A leading space is often part of the next token, which surprises people counting words.',
      },
      {
        id: 'u2',
        role: 'user',
        content: 'Then we filled the notebook with three long examples about punctuation, numbers, and emoji.',
      },
      { id: 'u3', role: 'user', content: 'Today: what gets dropped when this history no longer fits?' },
    ],
  },
]

export const memoryPresets: MemoryPreset[] = [
  {
    id: 'mem-handbook',
    lab: 'memory',
    name: 'Handbook hit',
    blurb: 'Lexical cosine ranks the leave-policy chunk first.',
    query: 'How do I request leave according to the handbook?',
    store: handbook,
    topK: 2,
    minScore: 0,
    system: 'Answer from retrieved handbook chunks.',
    history: [],
    insert: 'before-user',
  },
  {
    id: 'mem-fallback',
    lab: 'memory',
    name: 'No shared words',
    blurb: 'Query and store share no words, so character 3-gram fallback scores the chunks.',
    query: 'qzxvvm',
    store: [
      { id: 'g1', text: 'qzxvwn archive' },
      { id: 'g2', text: 'qzxvvk ledger' },
      { id: 'g3', text: 'cafeteria hours' },
    ],
    topK: 2,
    minScore: 0,
    system: 'Use retrieved notes.',
    history: [],
    insert: 'before-user',
  },
  {
    id: 'mem-distract',
    lab: 'memory',
    name: 'Distractors',
    blurb: 'Cafe and weather notes should rank below lab-hours.',
    query: 'When is the teaching lab open?',
    store: handbook,
    topK: 3,
    minScore: 0,
    system: 'Cite the matching chunk.',
    history: [{ id: 'u0', role: 'user', content: 'I forgot my badge yesterday.' }],
    insert: 'after-system',
  },
  {
    id: 'mem-paraphrase',
    lab: 'memory',
    name: 'Paraphrase miss',
    blurb: 'The query paraphrases the leave rule and shares no content words.',
    query: 'How can staff ask for time off?',
    store: handbook,
    topK: 2,
    minScore: 0,
    honesty:
      'Lexical miss: this query paraphrases the handbook and shares no content words with the leave chunk. The classroom scorer cannot see meaning. Character 3-gram fallback may still rank a chunk, but that is spelling overlap, not understanding.',
    system: 'Answer from retrieved handbook chunks.',
    history: [],
    insert: 'before-user',
  },
  {
    id: 'mem-k-evict',
    lab: 'memory',
    name: 'k too large',
    blurb: 'A large top-k inserts more chunks than the window can hold.',
    query: 'How do I request leave according to the handbook?',
    store: handbook,
    topK: 6,
    minScore: 0,
    system: 'Answer from retrieved handbook chunks.',
    history: [
      { id: 'u0', role: 'user', content: 'Yesterday we counted tokens for a long classroom example.' },
      { id: 'a0', role: 'assistant', content: 'Those examples used many tokens and filled the notebook.' },
    ],
    insert: 'before-user',
  },
  {
    id: 'mem-off',
    lab: 'memory',
    name: 'Memory off',
    blurb: 'Retrieval is disabled, so no chunks are inserted.',
    query: 'How do I request leave according to the handbook?',
    store: handbook,
    topK: 2,
    minScore: 0,
    memoryOff: true,
    system: 'Answer from retrieved handbook chunks.',
    history: [],
    insert: 'before-user',
  },
]

const rulesCard: OrderingCard = {
  id: 'rules',
  role: 'system',
  title: 'Rules',
  content: 'Always answer with the handbook leave rule in one sentence.',
}
const memoryCard: OrderingCard = {
  id: 'mem',
  role: 'memory',
  title: 'Retrieved chunk',
  content: 'Leave policy: Employees request leave in the handbook portal.',
}
const questionCard: OrderingCard = {
  id: 'q',
  role: 'user',
  title: 'Question',
  content: 'How do I request leave?',
}
const chatterCard: OrderingCard = {
  id: 'chat',
  role: 'assistant',
  title: 'Earlier reply',
  content: 'We can look that up after we finish tokenization.',
}

export const orderingPresets: OrderingPreset[] = [
  {
    id: 'ord-rules-first',
    lab: 'ordering',
    name: 'Rules first',
    blurb: 'Rules sit at the top. Compare with rules last.',
    cardsA: [rulesCard, memoryCard, chatterCard, questionCard],
    cardsB: [chatterCard, questionCard, memoryCard, rulesCard],
  },
  {
    id: 'ord-rules-last',
    lab: 'ordering',
    name: 'Rules last',
    blurb: 'The same cards, with rules after the question.',
    cardsA: [chatterCard, memoryCard, questionCard, rulesCard],
    cardsB: [rulesCard, memoryCard, questionCard, chatterCard],
  },
  {
    id: 'ord-memory-slot',
    lab: 'ordering',
    name: 'Where memory sits',
    blurb: 'Move the retrieved chunk before or after the question.',
    cardsA: [rulesCard, memoryCard, questionCard],
    cardsB: [rulesCard, questionCard, memoryCard],
  },
]

const leaveScript: ScriptedReply = {
  text: 'Request leave in the handbook portal.',
  distractors: [' Maybe', ' pizza', ' tomorrow', ' ignore', ' the', ' cafe'],
}

export const samplingPresets: SamplingPreset[] = [
  {
    id: 'smp-greedy',
    lab: 'sampling',
    name: 'Greedy',
    blurb: 'Temperature 0 always takes the highest teaching logit.',
    prompt: 'How do I request leave?',
    script: leaveScript,
    sample: { temperature: 0, topK: 8, topP: 1 },
    seed: 42,
  },
  {
    id: 'smp-warm',
    lab: 'sampling',
    name: 'Warm sampler',
    blurb: 'Moderate temperature with top-k and top-p.',
    prompt: 'How do I request leave?',
    script: leaveScript,
    sample: { temperature: 0.7, topK: 8, topP: 0.9 },
    seed: 42,
  },
  {
    id: 'smp-hot',
    lab: 'sampling',
    name: 'Hot sampler',
    blurb: 'High temperature flattens the bars so distractors can win.',
    prompt: 'How do I request leave?',
    script: leaveScript,
    sample: { temperature: 1.6, topK: 12, topP: 0.95 },
    seed: 42,
  },
  {
    id: 'smp-warm-seed',
    lab: 'sampling',
    name: 'Warm and new seed',
    blurb: 'Warm sampling with a seed other than the classroom default.',
    prompt: 'How do I request leave?',
    script: leaveScript,
    sample: { temperature: 0.7, topK: 8, topP: 0.9 },
    seed: 99,
  },
  {
    id: 'smp-topk',
    lab: 'sampling',
    name: 'top-k cuts the tail',
    blurb: 'top-k 2 keeps only the two strongest teaching tokens.',
    prompt: 'How do I request leave?',
    script: leaveScript,
    sample: { temperature: 1, topK: 2, topP: 1 },
    seed: 42,
  },
  {
    id: 'smp-topp',
    lab: 'sampling',
    name: 'top-p keeps a short head',
    blurb: 'A small top-p keeps a short nucleus and drops the tail.',
    prompt: 'How do I request leave?',
    script: leaveScript,
    sample: { temperature: 1, topK: 12, topP: 0.35 },
    seed: 42,
  },
]

const shortHistory: ChatMessage[] = [
  { id: 'u-hi', role: 'user', content: 'Hi, I have a short question.' },
  { id: 'a-hi', role: 'assistant', content: 'Go ahead.' },
]

const longHistory: ChatMessage[] = [
  { id: 'h1', role: 'user', content: 'Let us review tokenization with several classroom examples about spaces and punctuation.' },
  { id: 'h2', role: 'assistant', content: 'We counted tokens for sentences, code, and an emoji that split across bytes.' },
  { id: 'h3', role: 'user', content: 'Then we packed more history about windows, budgets, and why old turns disappear.' },
  { id: 'h4', role: 'assistant', content: 'The oldest user and assistant turns are the first to drop under the default policy.' },
  { id: 'h5', role: 'user', content: 'Please keep going with another long recap so the window is clearly over budget today.' },
  { id: 'h6', role: 'assistant', content: 'This recap is intentionally long so drop-oldest-history has something obvious to remove.' },
]

export const pipelinePresets: PipelinePreset[] = [
  {
    id: 'pipe-short',
    name: 'Short ask',
    blurb: 'A short question that fits, retrieves nothing surprising, and samples a brief reply.',
    userText: 'What is a token?',
    system: 'You are a classroom tutor. Answer in one short sentence.',
    history: [],
    store: handbook,
    retrieveTopK: 1,
    insert: 'before-user',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    sample: { temperature: 0.2, topK: 4, topP: 0.9 },
    script: {
      text: 'A token is a text chunk.',
      distractors: [' banana', ' maybe', ' later'],
    },
  },
  {
    id: 'pipe-history',
    name: 'Too much history',
    blurb: 'Long history overflows the window. Oldest turns drop and stay visible.',
    userText: 'What gets dropped when history is too long?',
    system: 'Prefer the latest question. Stay brief.',
    history: longHistory,
    store: handbook,
    retrieveTopK: 1,
    insert: 'before-user',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    sample: { temperature: 0.3, topK: 4, topP: 0.9 },
    script: {
      text: 'Oldest history is dropped first.',
      distractors: [' newest', ' nothing', ' cafe'],
    },
  },
  {
    id: 'pipe-handbook',
    name: 'Forgot the handbook',
    blurb: 'The question needs the leave-policy chunk. Retrieval inserts it before the user turn.',
    userText: 'I forgot the handbook. How do I request leave?',
    system: 'Use retrieved handbook chunks. Do not invent policy.',
    history: shortHistory,
    store: handbook,
    retrieveTopK: 1,
    insert: 'before-user',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    sample: { temperature: 0.2, topK: 4, topP: 0.9 },
    script: leaveScript,
  },
  {
    id: 'pipe-rules-last',
    name: 'Rules last',
    blurb: 'Rules are placed after the question so order is visible in the assembled prompt.',
    userText: 'How do I request leave?',
    system: 'Always answer with the handbook leave rule in one sentence.',
    history: [
      { id: 'a-old', role: 'assistant', content: 'We can look that up after we finish tokenization.' },
    ],
    store: handbook,
    retrieveTopK: 1,
    insert: 'after-user',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    sample: { temperature: 0.2, topK: 4, topP: 0.9 },
    script: leaveScript,
    preserveOrder: true,
    orderedMessages: [
      { id: 'a-old', role: 'assistant', content: 'We can look that up after we finish tokenization.' },
      { id: 'user-latest', role: 'user', content: 'How do I request leave?' },
      { id: 'system', role: 'system', content: 'Always answer with the handbook leave rule in one sentence.' },
    ],
  },
  {
    id: 'pipe-hot',
    name: 'Hot sampler',
    blurb: 'Same leave question, hotter sampling, so the sample loop is easier to watch.',
    userText: 'How do I request leave?',
    system: 'Answer from the handbook.',
    history: shortHistory,
    store: handbook,
    retrieveTopK: 1,
    insert: 'before-user',
    windowSize: 64,
    replyReserve: 16,
    policy: 'drop-oldest-history',
    sample: { temperature: 1.6, topK: 12, topP: 0.95 },
    script: leaveScript,
  },
]

export const tourStops: TourStop[] = [
  {
    id: 'tour-tokens',
    title: 'Tokens',
    lab: 'tokenization',
    presetId: 'tok-hello',
    teach: 'Models read tokens. A token can be a word, a space-plus-word, or a piece of a character.',
    question: 'What does this lab count?',
    choices: ['Words only', 'cl100k_base tokens', 'Database rows'],
    answer: 1,
  },
  {
    id: 'tour-window',
    title: 'Window check',
    lab: 'windows',
    presetId: 'win-overflow',
    teach: 'Window 64 reserves 16 tokens for the reply. Default eviction drops the oldest history first.',
    question: 'Which policy is the approved default?',
    choices: ['drop-from-start', 'drop-oldest-history', 'drop-random'],
    answer: 1,
  },
  {
    id: 'tour-memory',
    title: 'Memory chunks',
    lab: 'memory',
    presetId: 'mem-handbook',
    teach: 'Retrieval is a local lexical scorer. Shared terms explain the cosine score.',
    question: 'What happens when query and chunk share no words?',
    choices: ['The lab calls an embedding API', 'Character 3-gram fallback', 'The chunk is deleted'],
    answer: 1,
  },
  {
    id: 'tour-order',
    title: 'Ordered messages',
    lab: 'ordering',
    presetId: 'ord-rules-last',
    teach: 'Order changes the flat prompt. The salience strip is a classroom illustration, not attention weights.',
    question: 'The salience strip shows:',
    choices: ['Live attention weights', 'A classroom illustration of position', 'Tokenizer merge ranks'],
    answer: 1,
  },
  {
    id: 'tour-sample',
    title: 'Sample loop',
    lab: 'sampling',
    presetId: 'smp-hot',
    teach: 'Bars are teaching probabilities. Seed 42 makes step, run, and reset repeatable.',
    question: 'Temperature 0 does what?',
    choices: ['Samples uniformly', 'Greedy pick, lowest token id on ties', 'Calls a live provider'],
    answer: 1,
  },
  {
    id: 'tour-pipeline',
    title: 'Text out',
    lab: 'pipeline',
    presetId: 'pipe-short',
    teach: 'The pipeline runs text in → tokens → window → memory → order → model step → sample → text out.',
    question: 'Pipeline output in this build is:',
    choices: ['A live model completion', 'A seeded classroom simulation', 'A hidden network request'],
    answer: 1,
  },
]

export function pipelinePresetById(id: string): PipelinePreset {
  const found = pipelinePresets.find((p) => p.id === id)
  if (!found) throw new Error(`Unknown pipeline preset ${id}`)
  return found
}

export const allLabPresetIds = [
  ...tokenizationPresets,
  ...windowPresets,
  ...memoryPresets,
  ...orderingPresets,
  ...samplingPresets,
].map((p) => p.id)
