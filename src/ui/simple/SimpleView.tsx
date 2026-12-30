import { useEffect, useRef } from 'preact/hooks'
import { simpleLessons, simpleSlides } from '../../fixtures/simple'
import type { Tokenizer } from '../../sim/types'
import { inputsFromPreset, type Concept, type ConceptInputs } from '../sharedState'
import { MemoryLesson, OrderLesson, PipelineLesson, SampleLesson, TokenLesson, WindowLesson } from './lessons'

export type CheckAnswers = Partial<Record<string, number>>
export type SlidePositions = Partial<Record<Concept, number>>

export function initialSimpleInputs(): ConceptInputs {
  const id = (c: Concept) => simpleLessons.find((l) => l.concept === c)!.presetId
  return {
    tokenization: inputsFromPreset.tokenization(id('tokenization')),
    windows: inputsFromPreset.windows(id('windows')),
    memory: inputsFromPreset.memory(id('memory')),
    ordering: inputsFromPreset.ordering(id('ordering')),
    sampling: inputsFromPreset.sampling(id('sampling')),
    pipeline: inputsFromPreset.pipeline(id('pipeline')),
  }
}

/** Keys pressed inside these controls belong to the control, not to slide navigation. */
const OWN_KEYS = 'input, textarea, select, [contenteditable], [role="radiogroup"], [data-simple-card]'

export function SimpleView({
  tokenizer,
  concept,
  inputs,
  answers,
  slides,
  live,
  onConcept,
  onInputs,
  onAnswer,
  onSlide,
  onFullLab,
}: {
  tokenizer: Tokenizer
  concept: Concept
  inputs: ConceptInputs
  answers: CheckAnswers
  slides: SlidePositions
  live: boolean
  onConcept: (c: Concept) => void
  onInputs: (next: ConceptInputs) => void
  onAnswer: (key: string, choice: number) => void
  onSlide: (c: Concept, slide: number) => void
  onFullLab: () => void
}) {
  const index = Math.max(0, simpleLessons.findIndex((l) => l.concept === concept))
  const lesson = simpleLessons[index]!
  const slide = slides[concept] ?? 0
  const last = simpleSlides.length - 1
  const check = (live && lesson.liveCheck) || lesson.check
  const checkKey = `${lesson.concept}:${check === lesson.check ? 'sim' : 'live'}`
  const picked = answers[checkKey]
  const correct = picked === check.answer
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = useRef(`${concept}:${slide}`)
  const advance = useRef<HTMLButtonElement>(null)
  const justSolved = useRef(false)

  useEffect(() => {
    // Record the first visit so a later trip to Advanced comes back here.
    if (slides[concept] == null) onSlide(concept, 0)
  }, [concept, slides, onSlide])

  useEffect(() => {
    const now = `${concept}:${slide}`
    if (shown.current === now) return
    shown.current = now
    heading.current?.focus({ preventScroll: true })
    if (window.scrollY > 0) window.scrollTo(0, 0)
  }, [concept, slide])

  useEffect(() => {
    if (!justSolved.current) return
    justSolved.current = false
    advance.current?.focus()
  })

  const isDone = (c: Concept) => {
    const l = simpleLessons.find((x) => x.concept === c)!
    return answers[`${c}:sim`] === l.check.answer || (l.liveCheck != null && answers[`${c}:live`] === l.liveCheck.answer)
  }
  const done = simpleLessons.filter((l) => isDone(l.concept)).length

  function props<C extends Concept>(c: C) {
    const current = inputs[c]
    const update = (next: ConceptInputs[C]) => onInputs({ ...inputs, [c]: next })
    const examples = lesson.examples.length > 0 && (
      <div class="presets" role="group" aria-label="Examples">
        {lesson.examples.map((ex) => (
          <button key={ex.id} type="button" aria-pressed={current.presetId === ex.id} onClick={() => update(inputsFromPreset[c](ex.id))}>
            {ex.label}
          </button>
        ))}
      </div>
    )
    return { tokenizer, inputs: current, update, examples, live }
  }

  const prev = simpleLessons[index - 1]
  const next = simpleLessons[index + 1]
  const goSlide = (n: number) => onSlide(concept, n)
  const goLesson = (c: Concept, n: number) => {
    onSlide(c, n)
    onConcept(c)
  }
  const back = () => {
    if (slide > 0) goSlide(slide - 1)
    else if (prev) goLesson(prev.concept, last)
  }
  const forward = () => {
    if (slide < last) goSlide(slide + 1)
    else if (next && correct) goLesson(next.concept, 0)
  }

  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined)
  onKey.current = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.target instanceof Element && e.target.closest(OWN_KEYS)) return
    e.preventDefault()
    if (e.key === 'ArrowLeft') back()
    else forward()
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKey.current(e)
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  const cite = lesson.citation

  return (
    <main class="simple">
      <nav aria-label="Lessons">
        <ol class="simple-progress">
          {simpleLessons.map((l, i) => (
            <li key={l.concept}>
              <button
                type="button"
                class={isDone(l.concept) ? 'done' : undefined}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => onConcept(l.concept)}
              >
                <span class="simple-num">{isDone(l.concept) ? '✓' : i + 1}</span> {l.title}
                {isDone(l.concept) && <span class="sr-only"> (completed)</span>}
              </button>
            </li>
          ))}
        </ol>
        <p class="small simple-count">
          {done} of {simpleLessons.length} lessons completed
        </p>
      </nav>

      <article class="simple-lesson" key={lesson.concept}>
        <p class="simple-step">
          Step {index + 1} of {simpleLessons.length}
        </p>
        <h2 ref={heading} tabIndex={-1}>
          {lesson.title}
        </h2>

        <div class="simple-slides" role="group" aria-label="Slides in this lesson">
          <span class="simple-slide-count" aria-live="polite">
            Slide {slide + 1} of {simpleSlides.length}
          </span>
          {simpleSlides.map((name, i) => (
            <button key={name} type="button" aria-current={i === slide ? 'step' : undefined} onClick={() => goSlide(i)}>
              {i + 1}. {name}
            </button>
          ))}
        </div>

        {slide === 0 && (
          <section class="panel simple-slide" aria-label={simpleSlides[0]}>
            <p class="simple-lead">{lesson.explain}</p>
            <p class="simple-model">
              <strong>Picture it:</strong> {lesson.mentalModel}
            </p>
          </section>
        )}

        {/* Kept mounted so a Live reply survives moving between slides. */}
        <section class="panel simple-slide" aria-label={simpleSlides[1]} hidden={slide !== 1}>
          <h3>Try this</h3>
          <p>{lesson.tryThis}</p>
          {concept === 'tokenization' && <TokenLesson {...props('tokenization')} />}
          {concept === 'windows' && <WindowLesson {...props('windows')} />}
          {concept === 'memory' && <MemoryLesson {...props('memory')} />}
          {concept === 'ordering' && <OrderLesson {...props('ordering')} />}
          {concept === 'sampling' && <SampleLesson {...props('sampling')} />}
          {concept === 'pipeline' && <PipelineLesson {...props('pipeline')} />}
        </section>

        {slide === 2 && (
          <section class="panel simple-slide simple-check" aria-label={simpleSlides[2]}>
            <h3>Takeaway</h3>
            <p>{lesson.takeaway}</p>
            <aside class="simple-cite" aria-label="Further reading">
              <div class="simple-step">Further reading</div>
              <a href={cite.url} target="_blank" rel="noopener noreferrer">
                <cite>{cite.title}</cite>
                <span class="sr-only"> (opens in a new tab)</span>
              </a>
              <div class="small">
                {cite.authors} ({cite.year})
              </div>
              <p>{cite.summary}</p>
            </aside>
            <h4>{check.question}</h4>
            <div class="tour-q" role="group" aria-label={check.question}>
              {check.choices.map((choice, i) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={picked === i}
                  class={picked === i ? (i === check.answer ? 'correct' : 'wrong') : undefined}
                  onClick={() => {
                    justSolved.current = i === check.answer
                    onAnswer(checkKey, i)
                    if (correct && i === check.answer) {
                      justSolved.current = false
                      advance.current?.focus()
                    }
                  }}
                >
                  {choice}
                </button>
              ))}
            </div>
            <p role="status">
              {picked == null
                ? ''
                : correct
                  ? `Correct! ${check.why}${next ? '' : ' You’ve reached the end of the lessons.'}`
                  : 'Not quite. Have another go.'}
            </p>
            <div class="row-controls">
              {correct && (
                <button
                  ref={advance}
                  type="button"
                  class="primary simple-advance"
                  onClick={() => (next ? goLesson(next.concept, 0) : goLesson('tokenization', 0))}
                >
                  {next ? `Continue to ${next.title} →` : 'Start over'}
                </button>
              )}
              <button type="button" class="ghost" onClick={onFullLab}>
                See the full lab
              </button>
            </div>
          </section>
        )}

        <div class="simple-footer">
          <button type="button" disabled={slide === 0 && !prev} onClick={back}>
            ← Back
          </button>
          <span class="small simple-hint">Tip: use the ← and → keys</span>
          {slide < last && (
            <button type="button" class="primary" onClick={forward}>
              Next →
            </button>
          )}
          {slide === last && !correct && (next ? <span class="small">Answer the check to continue.</span> : (
            <button type="button" onClick={() => goLesson('tokenization', 0)}>
              Start over
            </button>
          ))}
        </div>
      </article>
    </main>
  )
}
