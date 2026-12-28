# Жесты жителей — общие и индивидуальные

Версия 1, 28.12.2026. Сгенерировано `tools/art/build_gesture_doc.py` из `public/data/gestures.json` — это и есть данные игры. Как жесты ставятся в сцены — [SCENE_DIRECTION.md](SCENE_DIRECTION.md).

## Как устроено

- **Жест — строка клипа в листе персонажа** (кадр 32×48, ноги 16,44, 4 направления; ANIMATION_SPEC.md). Новые клипы добавляются строками в конце листа, старые строки не сдвигаются.
- **Три уровня:**
  1. **Общие** — одинаковая поза у всех жителей тела-шаблона;
  2. **Манера жителя** — тот же общий жест, но в его амплитуде и характере;
  3. **Индивидуальные** — фирменные и профессиональные, только у него.
- **Гибрид** (MODULAR_ART_MASTER_PLAN.md §0.5): повседневные жесты собираются из частей на шаблоне тела. Сложные и сюжетные — срыв Сандры, паника Тианы, хромота Удачи — рисуются **цельным листом на всего жителя**. Качество важнее модульности.
- **Нет клипа** — запасной жест по цепочке, потом стойка. Пробел попадает в реестр (`SCENE_ART_BACKLOG.json`).
- **Метки текста** → жесты: `‹still›`→`talk_still`, `‹small›`→`talk_small`, `‹big›`→`talk_big`, `‹point›`→`point`, `‹chest›`→`chest`, `‹listen›`→`listen`, `‹laugh›`→`laugh`, `‹nod›`→`nod`, `‹shake›`→`shake`, `‹shrug›`→`shrug`, `‹facepalm›`→`facepalm`, `‹startle›`→`startle`, `‹turn›`→`turn`, `‹pause›`→`pause`; `‹sig›` → фирменный жест жителя.

## Общая библиотека

| id | клип | кадров | петля | запасной | что | сколько раз в текстах (по жителям) |
|---|---|---|---|---|---|---|
| `talk_still` | `talk_still` | 4 |  | — | говорит без рук: голова, кивок в конце фразы | Ренар 15, Ольден 11, Томас 8, Виола 6, Сандра 4 |
| `talk_small` | `talk_small` | 4 |  | talk_still | одна рука, небольшое движение | Селин 1, Сандра 1, Лекс 1, Тиана 1, Ренар 1 |
| `talk_big` | `talk_big` | 6 |  | talk_small | обе руки широко | Фарис 30, Лекс 30, Сандра 12, Ренар 11, Ирвин 5 |
| `point` | `point` | 4 |  | talk_small | указывает рукой или предметом | Сандра 4, Ренар 4, Виола 1 |
| `chest` | `chest` | 4 |  | talk_small | рука к груди | Ренар 15, Фарис 1 |
| `listen` | `listen` | 4 | да | — | поза слушания (петля), у каждого своя | Сандра 1 |
| `laugh` | `laugh` | 4 |  | talk_small | смех | Ренар 24, Сандра 7, Фарис 3, Лекс 2, Ирвин 1 |
| `nod` | `nod` | 4 |  | talk_still | кивок | Ольден 2, Томас 1, Тиана 1 |
| `shake` | `shake` | 4 |  | talk_still | качает головой | — |
| `shrug` | `shrug` | 4 |  | talk_small | пожимает плечами | Лекс 1 |
| `facepalm` | `facepalm` | 4 |  | shake | ладонь к лицу | — |
| `startle` | `startle` | 4 |  | — | вздрагивает | Тиана 1 |
| `turn` | `turn` | 4 |  | — | отворачивается | Ренар 3 |
| `pause` | `idle` | 2 | да | — | замирает на 1–2 с (стоп-кадр стойки) | Ренар 7, Ольден 6, Томас 4, Лекс 4, Сандра 2 |
| `give` | `interact` | 4 |  | — | протягивает или принимает вещь | — |
| `sit` | `sit` | 2 | да | — | сидит | — |
| `work` | `work` | 6 | да | — | занятие жителя на месте | — |

Уже есть в листах: `idle`, `walk`, `run`, `interact` (= `give`), `sit`, `sleep` + рабочий `work` у Ольдена, Томаса, Фариса, Селин и Ирвина. Остальные общие клипы — новые строки для каждого листа.

## Манера и индивидуальные жесты

### Ольден (`npc.village_head`)

Руки при речи: **rare**, размах **still**, фирменный: `olden.finger_up`, слушает: `olden.listen_cane`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `olden.finger_up` | `sig` | 4 |  | talk_small | поднимает палец перед анекдотом | ⬜ |
| `olden.listen_cane` | `listen` | 4 | да | listen | обе руки на трости | ⬜ |
| `olden.write_standing` | `work` | 6 | да | work | пишет на весу (рабочий лист work_archive) | ✅ |
| `olden.glasses_off` | `glasses_off` | 4 |  | pause | снимает очки — «долгий взгляд» | ⬜ |
| `olden.book_close` | `book_close` | 4 |  | nod | хлопок обложки | ⬜ |
| `olden.rub_cover` | `rub_cover` | 4 |  | talk_still | протирает обложку | ⬜ |
| `olden.ring_bell` | `ring_bell` | 6 |  | стойка | бьёт в колокол | ⬜ |
| `olden.look_west` | `look_west` | 4 |  | pause | смотрит на западную дорогу | ⬜ |
| `olden.point_pen` | `point_pen` | 4 |  | point | указывает пером | ⬜ |
| `olden.cane_knock` | `cane_knock` | 4 |  | nod | раз стукает тростью (злость) | ⬜ |
| `olden.rub_nose` | `rub_nose` | 4 |  | facepalm | трёт переносицу (смущение) | ⬜ |
| `olden.laugh_cough` | `laugh_cough` | 6 |  | laugh | смеётся над своим анекдотом и закашливается | ⬜ |

### Томас (`npc.thomas`)

Руки при речи: **never**, размах **still**, фирменный: `thomas.tap_counter`, слушает: `thomas.listen_apron`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `thomas.tap_counter` | `sig` | 4 |  | talk_still | стучит пальцем по прилавку на цифре | ⬜ |
| `thomas.listen_apron` | `listen` | 4 | да | listen | руки на краю фартука | ⬜ |
| `thomas.sort` | `work` | 6 | да | work | сортирует пакетики (рабочий лист work_seeds) | ✅ |
| `thomas.wipe_hands` | `wipe_hands` | 6 |  | shake | молча вытирает руки фартуком, дольше обычного (злость) | ⬜ |
| `thomas.pat_pocket` | `pat_pocket` | 4 |  | talk_still | хлопает по пустому нагрудному карману (смущение) | ⬜ |
| `thomas.look_road` | `look_road` | 4 |  | pause | смотрит на дорогу | ⬜ |
| `thomas.weigh` | `weigh` | 6 |  | give | весы | ⬜ |
| `thomas.kneel_write` | `kneel_write` | 6 | да | стойка | на коленях с тетрадью | ⬜ |
| `thomas.flip_sign` | `flip_sign` | 4 |  | give | переворачивает табличку | ⬜ |
| `thomas.feed_birds` | `feed_birds` | 6 |  | give | кормит воробьёв крошками | ⬜ |
| `thomas.whistle` | `whistle` | 4 |  | talk_still | свистит | ⬜ |
| `thomas.shoulder_laugh` | `shoulder_laugh` | 4 |  | laugh | одно движение плеч, отворачивается (смех) | ⬜ |

### Фарис (`npc.faris`)

Руки при речи: **always**, размах **big**, фирменный: `faris.hand_heart`, слушает: `faris.listen_rock`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `faris.hand_heart` | `sig` | 4 |  | chest | рука к сердцу «клянусь» | ⬜ |
| `faris.listen_rock` | `listen` | 4 | да | listen | руки скрещены, качается на пятках | ⬜ |
| `faris.loupe` | `loupe` | 4 |  | work | лупа к глазу | ⬜ |
| `faris.snap` | `snap` | 4 |  | talk_small | щелчок пальцами | ⬜ |
| `faris.ring_twist` | `ring_twist` | 4 |  | talk_still | вертит кольцо (пока стоит) | ⬜ |
| `faris.circle_walk` | `circle_walk` | 6 |  | talk_big | руки вверх, ходит кругами (злость) | ⬜ |
| `faris.rub_neck` | `rub_neck` | 4 |  | talk_small | трёт шею (смущение) | ⬜ |
| `faris.laugh_knee` | `laugh_knee` | 6 |  | laugh | смех с хлопком по колену | ⬜ |
| `faris.hide_peek` | `hide_peek` | 4 |  | стойка | выглядывает из-за дерева | ⬜ |
| `faris.grind` | `work` | 6 | да | work | огранка за верстаком (рабочий лист work_jewelry) | ✅ |

### Селин (`npc.selin`)

Руки при речи: **sometimes**, размах **small**, фирменный: `selin.finger_frame`, слушает: `selin.listen_tilt`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `selin.finger_frame` | `sig` | 4 |  | talk_small | рамка из пальцев | ⬜ |
| `selin.listen_tilt` | `listen` | 4 | да | listen | голова набок | ⬜ |
| `selin.air_line` | `air_line` | 4 |  | talk_small | рисует пальцем в воздухе | ⬜ |
| `selin.paint` | `work` | 6 | да | work | у мольберта (рабочий лист work_painting) | ✅ |
| `selin.squint` | `squint` | 4 |  | pause | прищур | ⬜ |
| `selin.hide_easel` | `hide_easel` | 4 |  | стойка | выглядывает из-за мольберта | ⬜ |
| `selin.laugh_silent` | `laugh_silent` | 4 |  | laugh | беззвучный смех, рука у рта | ⬜ |
| `selin.tuck_hair` | `tuck_hair` | 4 |  | talk_still | заправляет прядь (смущение) | ⬜ |
| `selin.freeze_turn` | `freeze_turn` | 4 |  | turn | замирает и отворачивается (злость) | ⬜ |

### Ирвин (`npc.irvin`)

Руки при речи: **sometimes**, размах **small**, фирменный: `irvin.cuff`, слушает: `irvin.hand_pocket`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `irvin.cuff` | `sig` | 4 |  | talk_small | поправляет манжету, смотрит на часы | ⬜ |
| `irvin.hand_pocket` | `listen` | 4 | да | listen | одна рука в кармане | ⬜ |
| `irvin.cane_gesture` | `cane_gesture` | 4 |  | talk_small | жест одной рукой, вторая на трости | ⬜ |
| `irvin.bow` | `bow` | 6 |  | nod | салонный поклон | ⬜ |
| `irvin.appraise` | `appraise` | 4 |  | pause | прищур, оценка | ⬜ |
| `irvin.drum_fingers` | `drum_fingers` | 4 |  | talk_still | барабанит пальцами (злость) | ⬜ |
| `irvin.cravat_fix` | `cravat_fix` | 4 |  | talk_still | поправляет платок | ⬜ |
| `irvin.review` | `work` | 6 | да | work | листает блокнот (рабочий лист work_review) | ✅ |

### Сандра (`npc.sandra`)

Руки при речи: **often**, размах **big**, фирменный: `sandra.sun`, слушает: `sandra.listen_hips`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `sandra.sun` | `sig` | 6 |  | talk_big | разводит руки «солнце!» | ⬜ |
| `sandra.listen_hips` | `listen` | 4 | да | listen | руки на бёдрах, голова набок, бровь вверх | ⬜ |
| `sandra.towel_point` | `towel_point` | 4 |  | point | полотенце как указка, полуулыбка — подкол | ⬜ |
| `sandra.towel_slap` | `towel_slap` | 4 |  | laugh | хлопает собеседника полотенцем (смех) | ⬜ |
| `sandra.pour` | `work` | 6 |  | give | наливает: кувшин в руке (рабочий лист work_pour) | ⬜ |
| `sandra.wipe_cup` | `wipe_cup` | 4 | да | work | протирает чашку (пока стоит) | ⬜ |
| `sandra.carry_tray` | `carry_tray` | 6 |  | стойка | несёт поднос на одной руке | ⬜ |
| `sandra.cup_bang` | `cup_bang` | 4 |  | talk_big | ставит чашку со стуком (злость) | ⬜ |
| `sandra.throw_plate` | `throw_plate` | 6 |  | talk_big | нарочно бьёт тарелку об стену (срыв) — цельный лист | ⬜ |
| `sandra.sweep` | `sweep` | 6 | да | work | сама подметает после срыва | ⬜ |
| `sandra.soft_touch` | `soft_touch` | 4 |  | give | трогает за рукав (с любимым) | ⬜ |
| `sandra.laugh_head_back` | `laugh_head_back` | 4 |  | laugh | громко, запрокидывает голову | ⬜ |
| `sandra.bake` | `bake` | 6 | да | work | месит, ставит в печь | ⬜ |
| `sandra.count_tables` | `count_tables` | 4 |  | point | считает столы | ⬜ |
| `sandra.chalk_score` | `chalk_score` | 6 |  | work | пишет мелом счёт перепалок | ⬜ |
| `sandra.sit_floor` | `sit_floor` | 2 | да | sit | сидит на полу после закрытия | ⬜ |

### Виола (`npc.viola`)

Руки при речи: **rare**, размах **small**, фирменный: `viola.glasses_fix`, слушает: `viola.folder_hug`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `viola.glasses_fix` | `sig` | 4 |  | talk_still | поправляет очки | ⬜ |
| `viola.folder_hug` | `listen` | 4 | да | listen | прижимает папку к груди | ⬜ |
| `viola.tap_folder` | `tap_folder` | 4 |  | talk_still | стучит ногтем по папке (злость) | ⬜ |
| `viola.folder_up` | `folder_up` | 4 |  | turn | поднимает папку к лицу (смущение) | ⬜ |
| `viola.red_pencil` | `red_pencil` | 6 |  | work | исправляет красным карандашом | ⬜ |
| `viola.stamp` | `stamp` | 4 |  | give | ставит печать | ⬜ |
| `viola.ruler` | `ruler` | 6 |  | work | вешает загадку по линейке | ⬜ |
| `viola.glasses_off` | `glasses_off` | 4 |  | pause | снимает очки (редкий) | ⬜ |
| `viola.write` | `work` | 6 | да | work | пишет (общая поза work_write) | ⬜ |

### Лекс (`npc.lex`)

Руки при речи: **always**, размах **big**, фирменный: `lex.toast`, слушает: `lex.lean_wink`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `lex.toast` | `sig` | 4 |  | talk_big | поднимает кружку | ⬜ |
| `lex.lean_wink` | `listen` | 4 | да | listen | локоть на стойке, подмигивает | ⬜ |
| `lex.announce` | `announce` | 6 |  | talk_big | на ящике, колокольчик над головой | ⬜ |
| `lex.ring_bell` | `ring_bell` | 4 |  | talk_big | звонит в колокольчик | ⬜ |
| `lex.juggle_cork` | `juggle_cork` | 4 | да | work | жонглирует пробкой (пока стоит) | ⬜ |
| `lex.chalk_write` | `chalk_write` | 6 |  | work | пишет мелом | ⬜ |
| `lex.read_note` | `read_note` | 4 |  | give | разворачивает записку | ⬜ |
| `lex.counter_slap` | `counter_slap` | 4 |  | talk_big | хлопает по стойке | ⬜ |
| `lex.quiet_pockets` | `quiet_pockets` | 2 | да | talk_still | руки в карманах — тихий, пугающий | ⬜ |

### Тиана (`npc.tiana`)

Руки при речи: **rare**, размах **small**, фирменный: `tiana.scissors_air`, слушает: `tiana.listen_floor`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `tiana.scissors_air` | `sig` | 4 |  | talk_small | щёлкает ножницами в воздухе (только в салоне) | ⬜ |
| `tiana.listen_floor` | `listen` | 4 | да | listen | смотрит в пол, кивает | ⬜ |
| `tiana.sleeves_pull` | `sleeves_pull` | 4 |  | talk_still | натягивает рукава | ⬜ |
| `tiana.hide_behind` | `hide_behind` | 4 |  | turn | прячется за Сандрой или за дверью | ⬜ |
| `tiana.mirror_talk` | `mirror_talk` | 4 |  | talk_small | говорит, глядя в зеркало, не в глаза | ⬜ |
| `tiana.panic` | `panic` | 4 | да | startle | замерла, плечи вверх, дышит часто — цельный лист | ⬜ |
| `tiana.glance_up` | `glance_up` | 2 |  | pause | взгляд в глаза на секунду (редкий кадр) | ⬜ |
| `tiana.cut` | `work` | 6 | да | work | стрижёт (общая поза work_brush) | ⬜ |
| `tiana.twirl_hair` | `twirl_hair` | 4 | да | talk_still | крутит прядь (пока стоит) | ⬜ |

### Ренар (`npc.renar`)

Руки при речи: **often**, размах **big**, фирменный: `renar.clap_deal`, слушает: `renar.pet_dog`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `renar.clap_deal` | `sig` | 4 |  | talk_big | один хлопок в ладоши — сделка; собаки сбегаются | ⬜ |
| `renar.pet_dog` | `listen` | 4 | да | listen | треплет собаку | ⬜ |
| `renar.open_palms` | `open_palms` | 6 |  | talk_big | ‹big›: раскрывает ладони, будто показывает товар | ⬜ |
| `renar.two_finger` | `two_finger` | 4 |  | point | ‹point›: двумя пальцами, всегда | ⬜ |
| `renar.hand_chest` | `hand_chest` | 4 |  | chest | ‹chest›: ладонь на груди, когда «честно» продаёт (примета лжи) | ⬜ |
| `renar.ring_turn` | `ring_turn` | 4 |  | talk_small | ‹small›: крутит перстень большим пальцем | ⬜ |
| `renar.watch_check` | `watch_check` | 4 |  | pause | ‹pause›: достаёт часы, смотрит, убирает | ⬜ |
| `renar.hands_pockets` | `hands_pockets` | 2 | да | talk_still | ‹still›: руки в карманах — редко, и это правда | ⬜ |
| `renar.turn_dogs` | `turn_dogs` | 4 |  | turn | ‹turn›: отворачивается к собакам | ⬜ |
| `renar.show` | `work` | 6 | да | work | показывает товар (общая поза work_show) | ⬜ |

### Дамиан (`npc.damian`)

Руки при речи: **never**, размах **still**, фирменный: `damian.open_palm`, слушает: `damian.work_listen`.

| id | клип | кадров | петля | если нет — | что | статус |
|---|---|---|---|---|---|---|
| `damian.open_palm` | `sig` | 4 |  | talk_still | медленная открытая ладонь | ⬜ |
| `damian.work_listen` | `listen` | 6 | да | work | работает и слушает, не поворачиваясь | ⬜ |
| `damian.turn_full` | `turn_full` | 4 |  | turn | поворачивается целиком — «серьёзно», руки за спиной | ⬜ |
| `damian.hammer_six` | `work` | 6 | да | work | шесть ударов — пауза (общая поза work_hammer) | ⬜ |
| `damian.bellows` | `bellows` | 6 | да | work | мехи | ⬜ |
| `damian.quench` | `quench` | 6 |  | work | закалка, пар | ⬜ |
| `damian.give_gift` | `give_gift` | 4 |  | give | кладёт вещицу человеку в ладонь | ⬜ |
| `damian.catch` | `catch` | 4 |  | give | ловит, не глядя | ⬜ |
| `damian.stand_fire` | `stand_fire` | 4 | да | work | у огня, не щурится 🔒 | ⬜ |

## Порядок производства

1. **Сандра (B01, после образца ходьбы):** `listen_hips`, `towel_point`, `wipe_cup`, `sun`, `laugh_head_back`, `pour` (рабочий лист), `sit`. На них построен пилот сцены.
2. Общие `talk_still`, `talk_small`, `talk_big`, `nod`, `laugh`, `listen` — на шаблонах `adult_f` и `adult_m`: один раз для всех новых жителей.
3. Фирменный `sig` и `listen` каждого нового жителя (B03).
4. Профессиональные и сюжетные — по мере сцен, по счётчику `scene_uses` в реестре.
5. У готовых жителей (Ольден, Томас, Фарис, Селин, Ирвин) листы цельные: новые жесты дорисовываются строками в их листах, а не частями.

## Как добавить жест

1. Запись в `gestures.json`: id, клип, кадры, запасные, описание.
2. Строка клипа в листе жителя (или в листе шаблона тела, если жест общий).
3. Жест в сценарии — шаг `act`. Валидатор проверит, что жест описан.
4. `python3 tools/art/build_scene_backlog.py && python3 tools/art/build_gesture_doc.py`.
