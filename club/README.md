# AI Systems Club — еженедельные встречи

Открытый клуб-серия. Раз в неделю, Discord, без формального учёта.

## Структура

```
club/
  meetings/
    <date>-club-N/             # одна встреча — одна папка
      plan.md                  # повестка, спикеры, цели (до встречи)
      transcript.txt           # сырой Teams-экспорт
      fact-sheet.md            # верифицируемая выжимка из транскрипта
      claude.md                # публикуемая статья (Claude Code byline)
      factcheck.md             # audit trail факт-чека
      host-warm.md             # опционально: тёплая первая-лица версия
  talks/
    <slug>/                    # один доклад — одна папка
      article.md, slides.html, demo/, research/, …
```

## Как делать рекап встречи

Скилл `meeting-recap` (`.claude/skills/meeting-recap/`). Пайплайн: mining → drafting → factcheck, всё пишется в `meetings/<date>-<slug>/`. Запускается из главной сессии Claude Code; подробности в `SKILL.md`.

## Что НЕ лежит в клубе

- Курс Вовы — отдельная папка `../storycraft-course/`.
- Анонс инициативы — `../announcement.md`.
- Любой формальный учёт участников — его нет; клуб открытый.
