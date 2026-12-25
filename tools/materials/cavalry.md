# Текстуры кавалерии

Встроенный инструмент ImageGen создал [образцы для конницы](cavalry.png). Слева вверху находится шерсть, справа грива. Внизу лежат мех и вальтрап с вышивкой. Цвета формы и масти задают модели в игре.

Скрипт [bake-cavalry.mjs](../bake-cavalry.mjs) также берёт ткань, тесьму, кожу и дерево из [образцов мушкетёра](musketeer.png), металл и звезду из [материалов пикинёра](veteran.png). Лица гусара и кирасира используют портреты [мушкетёра](musketeer-face.png) и [гренадера](grenadier-face.png). Морион, нагрудник и голова рейтара берутся из самой модели пикинёра.

## Пересборка

В корне проекта с установленными зависимостями и Chrome выполните `node tools/bake-cavalry.mjs`. Скрипт запишет три карты в папку `art`.

| Карта | Размер | Данные |
| --- | --- | --- |
| [Цвет](../../art/cavalry-painted-albedo.webp) | 2048 × 2048 | Цвет в sRGB, два варианта вышивки и нейтральные области под окраску модели |
| [Нормали](../../art/cavalry-painted-normal.webp) | 1024 × 1024 | Рельеф поверхности в касательном пространстве |
| [ORM](../../art/cavalry-painted-orm.webp) | 1024 × 1024 | Затенение в R, шероховатость в G и металличность в B |

Расположение участков задаёт [cavalry-atlas.js](../../src/cavalry-atlas.js). При изменении раскладки пересоберите все карты и выполните `node --test tests/cavalry-materials.test.js`. На полигоне откройте «Сравнение бойцов», выберите всадника и проверьте обе расцветки спереди и сбоку.

## Запрос к ImageGen

```text
Use case: historical-scene. Asset type: A single SQUARE high resolution physically based GAME MATERIAL ATLAS of close-up textures for original seventeenth-century European cavalry in a historical strategy game. An orthographic, front-on, perfectly square image. A 2 by 2 grid of EXACTLY FOUR square swatches filling edge to edge with no borders between swatches and no outside margins. Each quadrant fills exactly a quarter of the square. Neutral even albedo lighting, very fine realistic microdetail and colour variation, sharp and in focus everywhere.
TOP LEFT: a macro sheet of short, glossy, well-brushed rich warm chestnut horse coat texture, short fine fur hairs flowing horizontally to the right, soft burnished copper highlights, faint naturally dappled variation. Show the hair surface only, continuous and flat.
TOP RIGHT: a macro sheet of long, dark espresso almost black horse mane hair, strands falling vertically from the top to the bottom, soft ripples and groups catching fine warm brown highlights. Fill the quadrant completely with hair.
BOTTOM LEFT: a closeup texture swatch of dark brown-black sable fur for hussar hats. Dense short fluffy warm-tipped fur with fine natural clumps of guard hairs; fills its square completely.
BOTTOM RIGHT: a richly embroidered deep indigo blue WOOL SADDLECLOTH square laid flat viewed straight-on, filling this quadrant exactly. Fine antique gold silk and metallic thread braid forming a square border of interlocking diamonds and small leaves and a second parallel thin piping line, with curled gold baroque foliage embroidery at the two bottom corners. The edge ornament occupies about 12% of each side, the center is left plain and simple indigo woven velvet with shallow, organic folds and natural tonal variation. The whole swatch is blue fabric right up to the very edge.
No text or letters, no logos, no symbols in center, no numbers, no divider lines, no white space anywhere. No figures, no portraits, no complete horse, no saddle, no objects or props. This is a flat square production texture sheet.
```
