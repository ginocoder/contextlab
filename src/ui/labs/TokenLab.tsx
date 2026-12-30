import { useEffect, useMemo, useState } from 'preact/hooks'
import { tokenizationPresets } from '../../fixtures'
import { tokenize } from '../../sim/tokenize'
import type { Tokenizer } from '../../sim/types'
import { Callout, ForYourCode, PresetBar, TokenChips, useDebounced, wordCount } from '../bits'
import { LiveHonestyNotes } from '../LiveBits'
import { useLabReport, type LabSync } from '../sharedState'

export function TokenLab({
  tokenizer,
  onBudget,
  initialPreset,
  sync,
}: {
  tokenizer: Tokenizer
  onBudget: (used: number, budget: number) => void
  initialPreset?: string
  sync?: LabSync<'tokenization'>
}) {
  const start = tokenizationPresets.find((p) => p.id === (sync?.initial?.presetId ?? initialPreset)) ?? tokenizationPresets[0]!
  const [presetId, setPresetId] = useState(start.id)
  const preset = tokenizationPresets.find((p) => p.id === presetId) ?? tokenizationPresets[0]!
  const [text, setText] = useState(sync?.initial?.text ?? start.text)
  const [compare, setCompare] = useState(sync?.initial?.compare ?? start.compareText ?? '')
  useLabReport(sync, { presetId, text, compare })
  const [hover, setHover] = useState<number | null>(null)
  const [char, setChar] = useState<number | null>(null)
  const debounced = useDebounced(text, 180)
  const debouncedCompare = useDebounced(compare, 180)

  const tokens = useMemo(() => tokenize(debounced, tokenizer), [debounced, tokenizer])
  const compareTokens = useMemo(
    () => (debouncedCompare ? tokenize(debouncedCompare, tokenizer) : []),
    [debouncedCompare, tokenizer],
  )

  useEffect(() => {
    onBudget(tokens.length, tokens.length)
  }, [tokens.length, onBudget])

  const active = hover ?? (char == null ? null : tokens.findIndex((t) => char >= t.start && char < t.end))
  const span = active != null ? tokens[active] : null
  const perHundred = debounced.length === 0 ? 0 : (tokens.length / debounced.length) * 100

  function pick(id: string) {
    const next = tokenizationPresets.find((p) => p.id === id) ?? tokenizationPresets[0]!
    setPresetId(next.id)
    setText(next.text)
    setCompare(next.compareText ?? '')
  }

  return (
    <section>
      <h2>Tokenization</h2>
      <p class="blurb">{preset.blurb}</p>
      <PresetBar presets={tokenizationPresets} active={preset.id} onPick={pick} />
      <label>
        Text
        <textarea value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      </label>
      <div class="cost panel">
        <div>
          Tokens <b>{tokens.length}</b>
        </div>
        <div>
          Characters <b>{debounced.length}</b>
        </div>
        <div>
          Words <b>{wordCount(debounced)}</b>
        </div>
        <div>
          Tokens / 100 characters <b>{perHundred.toFixed(1)}</b>
        </div>
      </div>
      <div class="split">
        <div class="panel">
          <h3>Chips</h3>
          <TokenChips tokens={tokens} active={active} onHover={setHover} />
        </div>
        <div class="panel">
          <h3>Split view</h3>
          <p class="source">
            {Array.from(debounced).map((ch, i) => {
              const on = (span && i >= span.start && i < span.end) || (char != null && i === char)
              return (
                <span
                  key={i}
                  class={on ? 'hl' : undefined}
                  onMouseEnter={() => setChar(i)}
                  onMouseLeave={() => setChar(null)}
                >
                  {ch}
                </span>
              )
            })}
          </p>
          <p class="small">Hover a chip to highlight its character span, or hover a character to find its token.</p>
        </div>
      </div>
      <div class="panel">
        <h3>Compare</h3>
        <textarea
          value={compare}
          placeholder="Second string"
          onInput={(e) => setCompare((e.target as HTMLTextAreaElement).value)}
        />
        <p>
          Left {tokens.length} tokens · right {compareTokens.length} tokens
        </p>
        <TokenChips tokens={compareTokens} active={null} onHover={() => undefined} />
      </div>
      <LiveHonestyNotes tokenization />
      <Callout title="Cost strip">
        Tokens per 100 characters makes short and long strings comparable. APIs bill and fill windows by tokens.
      </Callout>
      <ForYourCode>
        Count with the same tokenizer your provider uses. A local <code>cl100k_base</code> encode is enough to
        estimate window fill before you send a request.
      </ForYourCode>
    </section>
  )
}
