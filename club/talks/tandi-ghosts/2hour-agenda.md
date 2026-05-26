# Tandi Ghosts — план на 2 часа (2026-05-07)

> Один лист, в который смотришь во время встречи. Тайминги — черновые, подкрути под себя.
> Кто ведёт — пометки `[В]` Воробей, `[P]` Palchys, `[В+P]` диалог. Везде где `[?]` —
> распределение ещё не согласовано, реши с Palchys заранее.

---

## До начала встречи (чек-лист)

- [ ] `tandi-ghosts/slides.html` открыт в браузере, full-screen готов
- [ ] **Прокси запущен:** `node courses/ai-systems/club/talks/tandi-ghosts/demo/proxy.mjs`
- [ ] **Viewer открыт:** `http://127.0.0.1:9001` — на втором мониторе
- [ ] Claude Code запущен через прокси (см. `demo/prep-checklist.md`)
- [ ] IDE с открытым проектом (для второй половины) — `pipeline/`, `CLAUDE.md`, `docs/architecture/pipeline-pain-points.md`
- [ ] `https://rollingscopes.github.io/rs-tandem-observer/issue/6/` открыт в отдельной вкладке
- [ ] `claude-code-pitch.md`, `modularity-vs-friend.md` — открыты у себя как шпаргалки (не показывать)
- [ ] Тоны Telegram-канала на mute

---

## Часть 1 — Слайды и обсуждение (≈60 мин)

### Блок 0 · Приветствие (3 мин) `[В]`
- Что было на встрече #1: SDLC, Spec-Driven, Agentic Flow, Dark Factory (1 мин)
- Что сегодня: «база» — Messages API → Claude Code → Tandi → live разбор (1 мин)
- Кто впервые в клубе — как задавать вопросы (1 мин)

### Блок 1 · Что такое Claude Code (для тех, кто не в курсе) (5–7 мин) `[В]`
- Используй `claude-code-pitch.md` секцию **«Точки удивления для новичка»**
- Один кадр: terminal + edit + run + read + memory — это не IDE, не chatbot, а агент в shell
- Из survival kit показать только 3 команды: `/help`, `/model` (опционально про `opusplan`), `--verbose` для отладки
- **Не уходи в долину** — это разогрев, 7 мин max

### Блок 2 · Section 01 · Tandi как объект изучения (5 мин) `[В]`
- Слайды Title + 4 игрока + дневник + RS Tandem stats + «что делает Tandi» (уже готовы)
- Открой `issue/6/` живьём, покажи 2–3 секции (hero, fail, casestudy)
- **Якорь для рестrouter:** «к этому вернёмся во второй половине, когда будем в коде»

### Блок 3 · Section 02 · API. Призывание (15 мин) `[В+P]` `[?]`

**Слайды (нужно дописать — см. backlog):**
1. Section 02 divider «API. Призывание» (нужен)
2. Три способа звонить LLM: chatbot / API / agent (нужен) — 3 мин
3. **Базовая петля призывания** — растущая `messages[]` стопка + stateless модель (нужен, главный слайд) — 5 мин
4. Tool Use — 3 мин

**Live demo через proxy (4 мин):**
- Сценарий из `demo/scenarios.md` — выбери 1, не больше (мой кандидат: **[G] про гигиену контекста** — оно про messages[] напрямую)
- Покажи в viewer'е: как messages[] растёт, как tool calls интерлейвают, что system prompt каждый раз отправляется заново
- **Callout слайд после демо:** «один дух → много духов» (нужен)

### Блок 4 · Section 03 · Архитектура Claude Code (10–12 мин) `[В+P]`
- Слайд **1.6% / 98.4%** (LLM vs обвязка) — 3 мин. Источник: `reference_claude_code_arch_paper.md` (arxiv 2604.14228v1)
- Слайд **6 слоёв обвязки** + цитата «детерминированные слои безопасности дают модели свободу рассуждать без последствий» — 5 мин
- **OpenClaw** как параллельный пример (как другая команда сделала похожее) — 3 мин `[?]`
  - *Уточни у Palchys: что именно говорить про OpenClaw, чтобы не уйти в leaked-sources discussion*

### Блок 5 · Section 04 · Как всё собралось в Tandi (10 мин) `[В]`
- Слайд **Tandi pipeline как worked example** (нужен): 6 ролей через `claude -p` — `pipeline/lib/roles.ts`
- Tone of voice → `docs/editorial/tandi-voice.md` (упомянуть, не показывать)
- Память между выпусками → `pipeline/lib/featured.ts` + provenance
- Deploy → `npm run deploy` за один шаг
- GitHub issues pipeline → fix → sync → build → deploy → comment → close (`session-protocol.md`)
- **Закрывающий слайд первой половины:** *«А теперь руками»*

### Q&A блока 1 (5–10 мин)
- Если разговор идёт — не обрывай, перенеси разбор кода
- Если тишина — переход к части 2

---

## Часть 2 — Live разбор кода и масштабирование (≈55 мин)

> **Формат:** ты + Palchys у IDE, аудитория слушает и комментирует.
> **Цель:** показать, что Tandi — это не магия, а 25 модулей с понятными границами.

### Блок 6 · Walk through кода (35–40 мин) `[В+P]`

**Порядок файлов** (один логический поток, не «всё подряд»):

| Шаг | Файл | Что показать | Время |
|---|---|---|---|
| 1 | `pipeline/lib/roles.ts` | 6 ролей с баннерами и кредитами — карта системы | 4 мин |
| 2 | `pipeline/commands/generate-issue.ts` | оркестратор: как 6 шагов склеены через CLI, флаги `--skip-*` | 6 мин |
| 3 | `pipeline/lib/llm.ts` | `claude -p` обёртка — **здесь главный пейн-поинт** (см. ниже) | 6 мин |
| 4 | `pipeline/lib/prompts.ts` | где живут system prompts для 6 ролей; одна функция на роль | 6 мин |
| 5 | `pipeline/lib/editor.ts` | review checks: schema, quote grounding, dedup featured | 6 мин |
| 6 | `pipeline/lib/provenance.ts` | как трекаем «кто что сгенерил» — для дебага и доверия | 5 мин |

**Связка с первой половиной:** *«Помните messages[] стопку из части 1? Вот где она строится — `llm.ts` → `claude -p`»*.

### Блок 7 · Production-grade — что мешает масштабироваться (15–20 мин) `[В+P]`

> Дискуссионный блок. Не лекция — приглашение комментировать.
> Источник: `docs/architecture/pipeline-pain-points.md` + memory.

**Шесть пейн-поинтов (выбери 3–4, не все):**

1. **Cost / identity overhead** — каждый `claude -p` тянет полный Claude Code system (~30K) + tools per call. На 6 ролей × N команд = большой счёт. *Источник: `project_pipeline_identity_overhead.md`.*
2. **Retry / error recovery** — scan скипает на failure, sections retry один раз. Нет durable retry queue, нет idempotency на уровне команды. Что упало — упало.
3. **Workflow в голове, не в системе** — пайплайн «fix → sync → build → deploy → comment → close» не enforced. Pain-point #2 из `pipeline-pain-points.md`. Решения: skill-чеклист, hook на `gh issue close`.
4. **Parse at every boundary** — даты парсятся в нескольких местах разными regex'ами. Pain-point #1. Принцип «parse once, store, pass downstream».
5. **Monitoring** — провenance JSON есть, dashboard'а нет. Если генерация ухудшилась — узнаем по жалобе студента.
6. **Multi-course scale** — parity smoke ловит drift, но онбординг нового курса всё ещё ручной (`courses/<name>/{config,data}` + edits).

**Закрывающий вопрос для аудитории:** *«Какой из этих пейнов вы бы взяли первым? Почему?»*

### Wrap-up (3 мин) `[В]`
- Резюме одной фразой: *«Tandi — это 25 stateless модулей, склеенных через CLI и JSON-артефакты. Магии нет. Production-grade — далеко.»*
- Где код: ссылка на репозиторий
- Следующая встреча: TBD

---

## Резерв и переключатели

- Если **первая половина уехала по времени** — режь Section 03 OpenClaw до 1 мин, режь Q&A до 3 мин, переходи на live разбор
- Если **первая половина шла бодро** (40 мин вместо 60) — растягивай Walk through до 50 мин, добавь файлы: `pipeline/commands/scan-diaries.ts`, `pipeline/lib/featured.ts`
- Если **аудитория тонет в API-деталях** — пропусти tool use, оставь только messages[] петлю
- Если **аудитория хочет глубже** — открой `demo/scenarios.md` после демо, покажи ещё один сценарий

---

## Что нужно доделать сегодня вечером

- [ ] Дописать 4–5 слайдов в `slides.html`: Section 02 divider, three ways, базовая петля, callout, Tandi pipeline
- [ ] Согласовать с Palchys: кто ведёт Section 03 (особенно OpenClaw), кто открывает какой файл в Walk through
- [ ] Прогон вслух — 30 мин на пол-доклада, чтобы понять реальный тайминг
- [ ] Решить про **`opusplan`** — упоминать в Блоке 1 (как trick) или нет (overload для новичков)
