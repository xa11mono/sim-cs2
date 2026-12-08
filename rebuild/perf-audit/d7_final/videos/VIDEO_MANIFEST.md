# Индекс итоговых видеодемонстраций D7 (v652-x20)

- **Коммит:** `449f4e1` (`v652-x20`)
- **Формат:** H.264 MP4 (`yuv420p`, `1280×720`, `25 fps` видеозапись Playwright -> `ffmpeg libx264`; сам симулятор рендерит в Edge WebGL2 RTX 3070 на `~199–200 FPS` при `64 Гц` симуляции).
- **Режим запуска:** реальные 3D-страницы `mirage-radar.html` и `ancient-radar.html` через **Scenario Lab (`strict: true`)** с легальными знаниями и переключением `3D Обзор -> FP`.
- **Общий сводный ролик:** [sim_cs2_v652_x20_showcase.mp4](sim_cs2_v652_x20_showcase.mp4) (`112.52 с`, `14 178 075 B`).

## Программа эпизодов (§9.2)

| Глава | Карта | Файл клипа | Seed / Раунд | Фактическая тактика T (`teamTac.T.tac`) | Контекст показа и события (`clips_meta.json`) | Длительность / размер |
|---|---|---|---|---|---|---|
| 1 | Mirage | [mirage_01_a_exec.mp4](mirage_01_a_exec.mp4) | `seed=5`, раунд 3 | `splitA_tetris` (`site=A`: Сплит A Ramp + Palace) | `startTick=14693`, выход `16897`, установка C4; CT реагирует по легальным наблюдениям (`logged=2`, `nades=2`) | `12.84 с` / `2 262 721 B` |
| 2 | Mirage | [mirage_02_a_split_mid.mp4](mirage_02_a_split_mid.mp4) | `seed=7`, раунд 2 | `defA_cross` (`site=A`: Дефолт -> выход A Connector) | `startTick=5278`, выход `7548`, размен на входе и дымовая завеса Connector -> A | `14.12 с` / `1 414 730 B` |
| 3 | Mirage | [mirage_03_b_exec.mp4](mirage_03_b_exec.mp4) | `seed=3`, раунд 2 | `defB_bapartment` (`site=B`: Дефолт -> выход B Apps) | `startTick=5362`, выход `7486`, дуэль `TeSeS`, ротация CT (`logged=3`, `nades=1`) | `14.40 с` / `1 505 198 B` |
| 4 | Mirage | [mirage_04_b_alt_fake.mp4](mirage_04_b_alt_fake.mp4) | `seed=11`, раунд 2 | `rushB` (`site=B`: Раш B через Apps) | `startTick=3757`, быстрый пре-выход по 2-му варианту атаки B (`rushB`) | `14.24 с` / `1 315 779 B` |
| 5 | Ancient | [ancient_01_a_exec.mp4](ancient_01_a_exec.mp4) | `seed=9`, раунд 2 | `fastA` (`site=A`: Быстрый A мейном, мид держат) | `startTick=4409`, выход `7100`, 3 обнаружения CT (`logged=3`), плотная оборона A | `14.20 с` / `2 304 347 B` |
| 6 | Ancient | [ancient_02_a_split_mid.mp4](ancient_02_a_split_mid.mp4) | `seed=1`, раунд 2 | `splitA` (`site=A`: Сплит A мейн + донат) | `startTick=6181`, выход `10781`, разделённый вход на A, `367` drawCalls в 3D | `14.24 с` / `2 388 154 B` |
| 7 | Ancient | [ancient_03_b_exec.mp4](ancient_03_b_exec.mp4) | `seed=3`, раунд 2 | `caveB` (`site=B`: Выход B через кейв) | `startTick=5911`, выход `9624`, выход через Cave (`obs: exec: zont1x`) | `14.24 с` / `1 876 230 B` |
| 8 | Ancient | [ancient_04_b_alt.mp4](ancient_04_b_alt.mp4) | `seed=11`, раунд 2 | `ramp3caveB` (`site=B`: B трое рампа + один кейв) | `startTick=3944`, выход `7529`, ротация `logged=3`, `2K TN1R`, плант `NiKo` | `14.24 с` / `2 349 879 B` |

## Инструкция просмотра

Открыть любой `.mp4` файл или общий [sim_cs2_v652_x20_showcase.mp4](sim_cs2_v652_x20_showcase.mp4) в стандартном проигрывателе (Windows Media Player, VLC, Edge/Chrome).  
Полные метаданные с тиками и `ctSetup`: [clips_meta.json](clips_meta.json).
