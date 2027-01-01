import type { Role, WindowPolicy } from '../sim/types'
import type { TourStop } from './index'

export interface SimpleCheck {
  question: string
  choices: string[]
  answer: number
  why: string
}

/** Static reference data. The app links out and never fetches these pages. */
export interface SimpleCitation {
  authors: string
  year: number
  title: string
  summary: string
  url: string
}

export const simpleSlides = ['The idea', 'Try it', 'Wrap up'] as const

export interface SimpleLesson {
  concept: TourStop['lab']
  /** The Tour stop whose check this lesson folds in. */
  tourStopId: string
  presetId: string
  title: string
  explain: string
  mentalModel: string
  tryThis: string
  examples: { id: string; label: string }[]
  takeaway: string
  citation: SimpleCitation
  check: SimpleCheck
  /** Used while Live mode is on, where the Simulation check would be misleading. */
  liveCheck?: SimpleCheck
}

export const simpleLessons: SimpleLesson[] = [
  {
    concept: 'tokenization',
    tourStopId: 'tour-tokens',
    presetId: 'tok-hello',
    title: 'Tokens',
    explain:
      'Before an AI model reads your message, the text is cut into small pieces called tokens. An everyday word is often a single token. An unusual word, a line of code, or an emoji may take several.',
    mentalModel:
      'Think of a box of LEGO bricks. You can build any sentence from the same set of pieces, and some words simply need more bricks than others.',
    tryThis: 'Type anything you like, or pick an example. Watch how the pieces change.',
    examples: [
      { id: 'tok-hello', label: 'Plain sentence' },
      { id: 'tok-code', label: 'Code' },
      { id: 'tok-emoji', label: 'Emoji' },
      { id: 'tok-spanish', label: 'Spanish' },
    ],
    takeaway: 'AI services measure length and price in tokens. Two sentences with the same number of words can still cost different amounts.',
    citation: {
      authors: 'Rico Sennrich, Barry Haddow, and Alexandra Birch',
      year: 2016,
      title: 'Neural Machine Translation of Rare Words with Subword Units',
      summary: 'This paper showed that a model can handle rare and unfamiliar words by splitting them into smaller pieces.',
      url: 'https://aclanthology.org/P16-1162/',
    },
    check: {
      question: 'What were the colored pieces you just counted?',
      choices: ['Tokens, the pieces of text a model reads', 'Only whole words', 'Rows in a database'],
      answer: 0,
      why: 'Each piece is a token. Some are whole words, and others are smaller parts.',
    },
  },
  {
    concept: 'windows',
    tourStopId: 'tour-window',
    presetId: 'win-overflow',
    title: 'Context window',
    explain:
      'A model can only take in so many tokens at a time. That limit is called the context window. Your instructions, the chat so far, and space for the reply all share it.',
    mentalModel:
      'Picture a small desk. When papers cover every inch, the app has to clear some away before it can set down anything new.',
    tryThis: 'Choose what gets cleared first, then try another chat to see what fits.',
    examples: [
      { id: 'win-overflow', label: 'Long chat' },
      { id: 'win-fit', label: 'Short chat' },
      { id: 'win-reserve-starve', label: 'Big reply space' },
    ],
    takeaway: 'When a chat runs long, an app often leaves out older messages. Anything left out is invisible to the model.',
    citation: {
      authors: 'Charles Packer, Sarah Wooders, Kevin Lin, et al.',
      year: 2023,
      title: 'MemGPT: Towards LLMs as Operating Systems',
      summary: 'The authors explain that limited context windows get in the way of long conversations, and they build a system that moves information in and out of that space.',
      url: 'https://arxiv.org/abs/2310.08560',
    },
    check: {
      question: 'Unless you change the setting, what does PromptStepLab clear out first?',
      choices: ['Whatever is at the very top, even the instructions', 'A message picked at random', 'The oldest messages in the chat'],
      answer: 2,
      why: 'Older messages go first, which helps keep your instructions and latest question in view.',
    },
  },
  {
    concept: 'memory',
    tourStopId: 'tour-memory',
    presetId: 'mem-handbook',
    title: 'Memory',
    explain:
      'An app can store notes outside your chat. When you ask something, it finds the notes that seem most useful and tucks them in beside your question. This step is called retrieval.',
    mentalModel:
      'Imagine a helpful librarian who pulls a few relevant pages off the shelf and hands them over along with your question.',
    tryThis: 'Slide to bring in more or fewer notes, or ask in different words.',
    examples: [
      { id: 'mem-handbook', label: 'Same words as the note' },
      { id: 'mem-paraphrase', label: 'Different words' },
      { id: 'mem-k-evict', label: 'Too many notes' },
    ],
    takeaway: 'The model only gets the notes the app finds. A few good ones help, while too many can crowd out the rest of your chat.',
    citation: {
      authors: 'Patrick Lewis, Ethan Perez, Aleksandra Piktus, et al.',
      year: 2020,
      title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',
      summary: 'Models that looked up passages from Wikipedia before answering wrote more specific and factual text than a model working from memory alone.',
      url: 'https://arxiv.org/abs/2005.11401',
    },
    check: {
      question: 'If your question and a note share no words, how does PromptStepLab look for a match?',
      choices: ['It asks an online service what you meant', 'It compares short groups of letters', 'It deletes the note'],
      answer: 1,
      why: 'When no words match, PromptStepLab falls back to comparing three-letter pieces.',
    },
  },
  {
    concept: 'ordering',
    tourStopId: 'tour-order',
    presetId: 'ord-rules-last',
    title: 'Prompt order',
    explain:
      'The app joins your instructions, notes, and question into one long prompt. Rearranging those parts gives the model a different prompt, and real models sometimes answer differently because of it.',
    mentalModel:
      'Think of a stack of index cards that someone reads from top to bottom. Shuffling keeps the same cards but changes what comes first.',
    tryThis: 'Drag a card or use its arrow buttons. You can also focus a card and press the up or down arrow key.',
    examples: [],
    takeaway: 'Where you put information matters. Give the most important instructions a spot that is easy to notice.',
    citation: {
      authors: 'Nelson F. Liu, Kevin Lin, John Hewitt, et al.',
      year: 2024,
      title: 'Lost in the Middle: How Language Models Use Long Contexts',
      summary: 'Models often did best when the key information sat at the start or end of a long input, and worse when it sat in the middle.',
      url: 'https://aclanthology.org/2024.tacl-1.9/',
    },
    check: {
      question: 'What was the shaded strip under your cards showing?',
      choices: ['What a real model is paying attention to', 'How tokens are built', 'A classroom illustration of where each card sits'],
      answer: 2,
      why: 'The strip is only a drawing of position. It does not measure a model’s attention.',
    },
    liveCheck: {
      question: 'Why didn’t you see a shaded strip in Live mode?',
      choices: ['The model ignored your cards', 'Order never matters', 'The provider did not return attention information'],
      answer: 2,
      why: 'The provider sends back a reply without attention details, so PromptStepLab leaves the strip out.',
    },
  },
  {
    concept: 'sampling',
    tourStopId: 'tour-sample',
    presetId: 'smp-hot',
    title: 'Choosing words',
    explain:
      'A model writes its reply one token at a time. For each step it weighs the possible next tokens and picks one. A setting called temperature decides how adventurous that pick can be.',
    mentalModel:
      'Picture a prize wheel. At low temperature the favorite takes up nearly the whole wheel. Turn it up and the slices become more even.',
    tryThis: 'Move the temperature slider and see what happens to the chances and the reply.',
    examples: [],
    takeaway: 'Turn temperature down for steady, predictable answers. Turn it up for more variety, and expect a few more surprises.',
    citation: {
      authors: 'Ari Holtzman, Jan Buys, Li Du, et al.',
      year: 2019,
      title: 'The Curious Case of Neural Text Degeneration',
      summary: 'The researchers found that changing only how the next words are picked can dramatically change the quality of text from the same model.',
      url: 'https://arxiv.org/abs/1904.09751',
    },
    check: {
      question: 'In this simulation, what happens when temperature is set to 0?',
      choices: ['The most likely token is always picked', 'Every token gets the same chance', 'A live AI service is called'],
      answer: 0,
      why: 'At 0 the top choice wins every time, and a fixed rule settles any tie.',
    },
    liveCheck: {
      question: 'What is a low temperature meant to do?',
      choices: ['Favor the most likely tokens', 'Give every token the same chance', 'Turn Live mode off'],
      answer: 0,
      why: 'Low temperature leans toward the likeliest tokens, though a provider’s replies can still vary.',
    },
  },
  {
    concept: 'pipeline',
    tourStopId: 'tour-pipeline',
    presetId: 'pipe-short',
    title: 'Put it together',
    explain:
      'Now follow one question through everything you have learned. The app splits it into tokens, finds a matching note, trims the prompt to fit, sets the order, and gets a reply one token at a time.',
    mentalModel:
      'Think of a small workshop where each station prepares your question and passes it along to the next.',
    tryThis: 'Pick an example or write your own question, then follow it from start to finish.',
    examples: [
      { id: 'pipe-short', label: 'Quick question' },
      { id: 'pipe-handbook', label: 'Needs a note' },
      { id: 'pipe-history', label: 'Long chat' },
      { id: 'pipe-hot', label: 'Adventurous' },
    ],
    takeaway: 'A good reply depends on the whole journey, including every choice the app makes before the model sees your question.',
    citation: {
      authors: 'Yunfan Gao, Yun Xiong, Xinyu Gao, et al.',
      year: 2023,
      title: 'Retrieval-Augmented Generation for Large Language Models: A Survey',
      summary: 'This survey describes how AI systems combine retrieving outside information, adding it to the prompt, and generating an answer.',
      url: 'https://arxiv.org/abs/2312.10997',
    },
    check: {
      question: 'Where did the reply you just saw come from?',
      choices: ['A live AI model', 'A repeatable classroom simulation', 'A hidden internet request'],
      answer: 1,
      why: 'Simulation runs right in your browser and gives the same reply whenever the inputs match.',
    },
    liveCheck: {
      question: 'In Live mode, where does the reply come from?',
      choices: ['The classroom simulation', 'A saved answer inside this page', 'A live AI model'],
      answer: 2,
      why: 'PromptStepLab prepares the prompt here, and the live provider writes the reply.',
    },
  },
]

export const simpleRoles: Record<Role, string> = {
  system: 'Instructions',
  user: 'You',
  assistant: 'Assistant',
  memory: 'Note',
}

export const simplePolicies: { id: WindowPolicy; label: string }[] = [
  { id: 'drop-oldest-history', label: 'Oldest messages first' },
  { id: 'drop-from-start', label: 'From the top down' },
  { id: 'drop-memory-first', label: 'Notes first' },
]

export const simpleDropReasons: Record<string, string> = {
  'drop-oldest-history': 'older messages go first',
  'drop-from-start': 'cleared from the top down',
  'drop-memory-first': 'notes go first',
  'over-budget-system': 'even the instructions did not fit',
  'over-budget-latest-user': 'even your latest message did not fit',
  'over-budget-memory': 'there was no room left for this note',
}

export const simpleCardTitles: Record<string, string> = {
  rules: 'Instructions',
  mem: 'Note',
  q: 'Your question',
  chat: 'Earlier reply',
}

export const simpleHonesty = {
  tokens: 'Good to know: these tokens were counted in your browser with the cl100k_base tokenizer. Other models may split the same text differently.',
  window: 'Good to know: removed messages stay on screen for you, but the model never receives them. This practice window is tiny compared with real ones.',
  memory: 'Good to know: PromptStepLab finds notes in your browser by matching words, or letters when no words match. It doesn’t understand meaning or search online.',
  paraphrase: 'This question uses different words from the leave note. Matching by spelling can miss the right note.',
  salience: 'Good to know: this shaded strip is a classroom illustration of position, not attention weights from a real model.',
  sampling: "Good to know: these bars show probabilities from PromptStepLab's teaching model, shaped by real sampling math. They don’t come from a live AI model.",
  pipeline: 'Each example follows a written reply, so editing the question changes the prompt more than the answer.',
  fixedQuestion: 'This example has a fixed question. Choose another example to write your own.',
}

export const simpleLive = {
  tokens: 'These tokens are an estimate made in your browser with the cl100k_base tokenizer. You’ll see the provider’s own count with a Live reply when it sends one.',
  window: 'PromptStepLab removes these messages on the app side before sending anything, so the provider never sees them.',
  memory: 'Local retrieval: PromptStepLab found these notes in your browser. The provider didn’t search for them.',
  attention: 'Attention was not returned by the provider, so the shaded strip is hidden.',
  topK: 'Top-k, which narrows the pick to a few top choices, is off because this provider does not support it.',
  seed: 'PromptStepLab sends a seed with each request, but the provider does not guarantee the same reply.',
  noLogprobs: 'The provider didn’t return token chances, so the chart is hidden.',
  waiting: 'Token chances will appear here only if the provider returns them.',
}
