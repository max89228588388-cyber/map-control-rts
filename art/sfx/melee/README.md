# Записи для рукопашной

Здесь хранятся короткие фрагменты записей с Freesound. Все семь авторских записей опубликованы на условиях [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). В таблице указаны файлы проекта, авторы и ориентиры для монтажа в секундах от начала оригинала.

| Файл | Оригинал | Пики ударов, с |
| --- | --- | --- |
| `edge.flac` | [Fenodyrie — sword against sword](https://freesound.org/people/Fenodyrie/sounds/568790/) | 0.688, 2.654, 4.455, 60.263, 63.890, 69.936, 70.734, 71.318 |
| `blade.flac` | [xkeril — Sword hit (low metal)](https://freesound.org/people/xkeril/sounds/815763/) | 0.125, 2.025, 3.891, 5.857 |
| `plate.flac` | [dslrguide — Metal Hit Clang](https://freesound.org/people/dslrguide/sounds/321481/) | 0.045 |
| `iron.flac` | [eben-frostey — Metallic Clang](https://freesound.org/people/eben-frostey/sounds/435681/) | 0.035 |
| `timber.flac` | [xkeril — Axe chopping wood](https://freesound.org/people/xkeril/sounds/753925/) | 0.284, 1.851, 3.442, 4.455, 5.882, 7.034, 8.755, 9.633 |
| `split.flac` | [EricsSoundschmiede — SFX_wood_crack_small](https://freesound.org/people/EricsSoundschmiede/sounds/669452/) | 0.693, 1.073, 1.302, 2.459, 4.525, 5.103 |
| `splinters.flac` | [EricsSoundschmiede — SFX_wood_crack_destroy_burst_01](https://freesound.org/people/EricsSoundschmiede/sounds/669455/) | 0.195, 0.564, 0.973, 1.442, 2.599, 2.888 |

Из доступных версий Ogg взяты 34 фрагмента. Все сведены в моно, 44 100 Гц. Каждый фрагмент начинается примерно за 3 мс до атаки звука, длится ровно 14 112 отсчётов (320 мс) и плавно затихает в конце. Фрагменты внутри файла идут подряд в порядке таблицы.

Скрипт [prepare-battle-sfx.py](../../../tools/prepare-battle-sfx.py) собирает из них варианты ударов и блоков, меняя высоту, затухание и задержку между слоями. Игра использует готовый файл `art/battle-sfx/04_melee.flac` и таблицу границ `index.json`. Подключение к Freesound при сборке и запуске игры не требуется.
