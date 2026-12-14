---
id: hl-cache
number: 5
title: Кэширование
summary: Уровни кэша от браузера до базы, доля попаданий и что она даёт, схемы cache-aside и write-through, инвалидация и версии ключей, лавина при промахе, вытеснение и память Redis. Босс — кэш страницы игры с отрицательным кэшем и отдачей устаревшего.
part: build
---

Кэш — самый дешёвый способ выдержать нагрузку: ответ, посчитанный один раз, отдаётся тысячу раз. И самый коварный: «в информатике две трудные вещи — инвалидация кэша и придумывание имён». В этой главе — где ставить кэш, как считать его пользу, как он показывает устаревшие данные и как падает целиком в самый неудобный момент.

# Где живёт кэш {#layers}

## Зачем это
Кэшей в системе много, и они работают вместе. Прежде чем добавлять Redis, полезно понять, не решит ли задачу заголовок `Cache-Control`, и наоборот: почему после выкатки пользователи видят старую версию.

## Как это устроено
От пользователя к данным:

| уровень | что хранит | чем управлять |
|---|---|---|
| браузер | ответы, статика | заголовки `Cache-Control`, `ETag` |
| CDN | статика, видео, публичные страницы | заголовки, правила CDN, сброс по ключу |
| обратный прокси (nginx) | публичные ответы | `proxy_cache` |
| приложение | вычисленные данные, фрагменты страниц | Redis/Memcached, `django.core.cache` |
| база данных | страницы таблиц и индексов в памяти | `shared_buffers`, размер памяти |

Главная величина — **доля попаданий** (hit ratio) **h**. Средняя задержка: `h × попадание + (1 − h) × промах`. Нагрузка на базу: только промахи, `(1 − h) × поток`. Переход от 90 % к 99 % попаданий снижает нагрузку на базу в 10 раз, хотя «всего девять процентов».

```viz
widget: calc
title: Что даёт кэш
inputs:
  - {id: rps, label: Запросов в секунду, value: 500, min: 10, max: 5000, step: 10}
  - {id: h, label: "Доля попаданий, %", value: 90, min: 0, max: 100, step: 0.5}
  - {id: hit, label: "Ответ из кэша, мс", value: 1, min: 0.1, max: 10, step: 0.1}
  - {id: miss, label: "Ответ из базы, мс", value: 40, min: 1, max: 500}
outputs:
  - {id: avg, label: "Средняя задержка, мс", expr: "h / 100 * hit + (1 - h / 100) * miss", digits: 1}
  - {label: "Запросов в базу в секунду", expr: "rps * (1 - h / 100)", digits: 0, main: true}
note: Подвигайте долю попаданий от 90 до 99 и посмотрите на нагрузку на базу.
```

```exercise
id: hit-ratio
type: number
title: Девяносто девять процентов
prompt: |
  Страницу игры запрашивают 2 000 раз в секунду. Доля попаданий в кэш выросла с 95 % до 99 %. Во сколько раз уменьшилась нагрузка на базу?
answer: 5
tolerance: 0.01
unit: раз
verify: |
  print(round((2000 * 0.05) / (2000 * 0.01), 2))
explain: |
  100 промахов в секунду против 20 — в пять раз. Поэтому борются за каждый процент попаданий в хвосте: прогрев кэша после выкатки, правильные ключи (без лишних параметров вроде случайного `?utm=`), достаточная память.
```

## Итог
- Кэши есть на каждом уровне: браузер, CDN, прокси, приложение, база.
- Средняя задержка = h × попадание + (1 − h) × промах.
- Нагрузка на источник пропорциональна промахам: 99 % против 95 % — впятеро меньше.

# Схемы работы с кэшем {#patterns}

## Зачем это
Кто кладёт данные в кэш и когда — от этого зависит, будут ли в нём устаревшие данные и что случится при падении кэша. Есть несколько типовых схем, и лучше выбирать сознательно.

## Как это устроено
- **Cache-aside** (ленивый кэш): приложение смотрит в кэш; промах — читает базу и кладёт результат. Самая частая схема, в Django это `cache.get_or_set(key, loader, timeout)`. Кэш упал — работаем медленнее, но работаем.
- **Read-through**: то же, но загрузку делает сама библиотека кэша.
- **Write-through**: при записи приложение пишет и в базу, и в кэш. Кэш всегда свежий, но каждая запись дороже.
- **Write-behind**: пишем в кэш, а в базу — потом пачками. Быстро, но при падении кэша теряем данные; для денег не годится.

```viz
widget: sequence
title: Cache-aside
actors: [Django, Redis, PostgreSQL]
steps:
  - {from: Django, to: Redis, label: "GET game:pyatki", note: "Сначала спрашиваем кэш."}
  - {from: Redis, to: Django, label: "(nil)", note: "Промах: ключа нет или истёк TTL."}
  - {from: Django, to: PostgreSQL, label: "SELECT … WHERE slug = 'pyatki'", note: "Читаем источник правды."}
  - {from: PostgreSQL, to: Django, label: "строка игры", note: "Данные получены."}
  - {from: Django, to: Redis, label: "SET game:pyatki … EX 300", note: "Кладём в кэш на 5 минут. Следующие запросы обойдутся без базы."}
```

```exercise
id: cache-aside
type: code
title: Cache-aside с TTL
prompt: |
  Напишите класс `CacheAside(loader, ttl, clock)`:

  - `loader(key)` — функция, которая читает «базу»;
  - `clock()` — функция, возвращающая текущее время в секундах (в проверке время ненастоящее);
  - `get(key)` — значение из кэша, если оно моложе `ttl` секунд, иначе загрузить через `loader`, запомнить с моментом загрузки и вернуть;
  - `delete(key)` — убрать ключ из кэша.
starter: |
  class CacheAside:
      def __init__(self, loader, ttl, clock):
          self.loader, self.ttl, self.clock = loader, ttl, clock
          self.data = {}   # key -> (value, loaded_at)

      def get(self, key):
          ...

      def delete(self, key):
          ...
solution: |
  class CacheAside:
      def __init__(self, loader, ttl, clock):
          self.loader, self.ttl, self.clock = loader, ttl, clock
          self.data = {}

      def get(self, key):
          now = self.clock()
          item = self.data.get(key)
          if item is not None and now - item[1] < self.ttl:
              return item[0]
          value = self.loader(key)
          self.data[key] = (value, now)
          return value

      def delete(self, key):
          self.data.pop(key, None)
check: |
  calls = []
  db = {"a": 1, "b": 2}
  def loader(k):
      calls.append(k)
      return db.get(k)
  now = [0]
  c = CacheAside(loader, ttl=10, clock=lambda: now[0])
  assert c.get("a") == 1 and c.get("a") == 1 and calls == ["a"], "Второй раз — из кэша"
  db["a"] = 100
  now[0] = 9
  assert c.get("a") == 1, "TTL не истёк — старое значение"
  now[0] = 10
  assert c.get("a") == 100 and calls == ["a", "a"], "Через 10 секунд — перечитать"
  c.delete("a")
  assert c.get("a") == 100 and len(calls) == 3, "После delete — промах"
  assert c.get("zzz") is None
  assert c.get("zzz") is None and calls.count("zzz") == 1, "None — тоже значение, его можно кэшировать"
hints:
  - "Храните пару `(значение, когда_загрузили)` и сравнивайте `clock() - когда < ttl`."
  - "Проверяйте наличие ключа через `self.data.get(key)` и `is not None` по паре, а не по значению: значение само может быть `None`."
explain: |
  Последняя проверка ловит частую ошибку: `if cache.get(key):` считает промахом и `None`, и `0`, и пустой список. В Django `cache.get(key)` возвращает `None` при промахе, поэтому для значений, которые сами бывают `None`, используют `cache.get(key, sentinel)` с особым объектом-маркером.
```

## Итог
- Cache-aside — по умолчанию: промах читает базу и кладёт в кэш.
- Write-through держит кэш свежим ценой записи; write-behind быстр, но рискован.
- Отличайте «промах» от «закэшированного None».

# Инвалидация {#invalidation}

## Зачем это
Автор поправила описание игры, а на сайте ещё пять минут старое. Иногда это нормально, иногда нет (цены, доступ к купленному видео). Нужно уметь сбрасывать кэш при изменении и понимать, где здесь гонки.

## Как это устроено
Способы:

- **TTL**: данные устаревают не дольше чем на TTL. Просто и надёжно, если такая задержка допустима;
- **удаление при записи**: сохранили игру → `cache.delete("game:<slug>")`. Удалять надёжнее, чем перезаписывать: перезапись из двух параллельных запросов может оставить в кэше старую версию;
- **версии ключей**: в ключ входит номер версии, `games:list:v7:0-6m`. Чтобы сбросить сразу все списки, увеличиваем версию — старые ключи просто перестают читаться и вытеснятся сами.

Удаление при записи не спасает от гонки целиком: запрос A прочитал старую игру из базы, запрос B обновил базу и удалил ключ, запрос A положил в кэш старое. Поэтому вместе с удалением всё равно ставят TTL — он ограничивает, сколько проживёт такая ошибка.

```exercise
id: versioned
type: code
title: Версии ключей
prompt: |
  Напишите класс `VersionedCache` поверх словаря `store` (имитация Redis):

  - `key(ns, name)` — полный ключ `"{ns}:v{версия}:{name}"`; версия пространства `ns` хранится в `store` под ключом `"ver:{ns}"`, по умолчанию 1;
  - `get(ns, name)` и `set(ns, name, value)` — работают с полным ключом;
  - `bump(ns)` — увеличить версию пространства: все прежние ключи `ns` становятся недоступны.
starter: |
  class VersionedCache:
      def __init__(self, store):
          self.store = store

      def key(self, ns, name):
          ...

      def get(self, ns, name):
          ...

      def set(self, ns, name, value):
          ...

      def bump(self, ns):
          ...
solution: |
  class VersionedCache:
      def __init__(self, store):
          self.store = store

      def key(self, ns, name):
          return f"{ns}:v{self.store.get(f'ver:{ns}', 1)}:{name}"

      def get(self, ns, name):
          return self.store.get(self.key(ns, name))

      def set(self, ns, name, value):
          self.store[self.key(ns, name)] = value

      def bump(self, ns):
          self.store[f"ver:{ns}"] = self.store.get(f"ver:{ns}", 1) + 1
check: |
  store = {}
  c = VersionedCache(store)
  assert c.key("games", "0-6m") == "games:v1:0-6m"
  c.set("games", "0-6m", ["ладушки"])
  c.set("games", "1-2", ["мяч"])
  c.set("articles", "top", ["сон"])
  assert c.get("games", "0-6m") == ["ладушки"]
  c.bump("games")
  assert c.key("games", "0-6m") == "games:v2:0-6m"
  assert c.get("games", "0-6m") is None and c.get("games", "1-2") is None, "Все списки игр сброшены одной операцией"
  assert c.get("articles", "top") == ["сон"], "Другие пространства не задеты"
  assert store["games:v1:0-6m"] == ["ладушки"], "Старые ключи не удаляются — их вытеснит TTL или LRU"
hints:
  - "Текущая версия — `store.get(f\"ver:{ns}\", 1)`, её подставляют в каждый полный ключ."
  - "`bump` просто записывает версию на единицу больше."
explain: |
  Так сбрасывают кэш, когда нельзя перечислить все ключи: список игр по возрастам, по фильтрам, по страницам. Django поддерживает это из коробки: параметр `version` у `cache.get/set` и `cache.incr_version(key)`. Старые версии не удаляются, поэтому у таких ключей обязательно должен быть TTL.
```

## Итог
- TTL ограничивает устаревание; удаление при записи ускоряет обновление.
- Удаляйте, а не перезаписывайте: так меньше гонок. TTL всё равно нужен.
- Версия в ключе сбрасывает целое пространство одной операцией.

# Лавина при промахе {#stampede}

## Зачем это
Главную страницу кэшируют на минуту. В момент, когда ключ истекает, к ней приходят 500 запросов в секунду, и все промахиваются одновременно: 500 одинаковых тяжёлых запросов в базу. База замедляется, запросы держат соединения дольше, кэш долго не заполняется. Это **лавина** (cache stampede, dogpile), и она роняет сервисы, которые «прекрасно работали с кэшем».

## Как это устроено
Способы защиты:

- **одна загрузка на ключ** (single flight, блокировка): первый промахнувшийся ставит в Redis замок `SET lock:key 1 NX EX 10` и загружает; остальные коротко ждут или отдают старое значение;
- **отдавать устаревшее**, пока одно обновление идёт (stale-while-revalidate): у записи два срока — «свежая» и «ещё можно отдать»;
- **раннее обновление**: обновлять до истечения, с вероятностью, растущей к концу TTL (алгоритм XFetch);
- **разброс TTL** (jitter): чтобы тысячи ключей, положенные одновременно, не истекали одновременно.

````exercise
id: stampede
type: code
title: Сколько раз пойдём в базу
prompt: |
  Модель горячего ключа: запросы приходят в моменты `times` (секунды, по возрастанию), TTL кэша `ttl`, загрузка из базы длится `load` секунд. Каждая загрузка кладёт значение в кэш в момент своего окончания, и оно живёт `ttl` секунд от этого момента. В начале кэш пуст.

  Напишите `db_loads(times, ttl, load, single_flight)` — сколько загрузок из базы будет:

  - без защиты (`single_flight=False`): каждый запрос, пришедший, когда в кэше нет живого значения, запускает свою загрузку;
  - с защитой (`True`): если загрузка уже идёт, новый запрос её ждёт и своей не запускает.

  ```python
  db_loads([0, 0.1, 0.2, 5], ttl=10, load=0.5, single_flight=False)   # 3: три запроса до окончания первой загрузки
  db_loads([0, 0.1, 0.2, 5], ttl=10, load=0.5, single_flight=True)    # 1
  ```
starter: |
  from collections import deque

  def db_loads(times, ttl, load, single_flight):
      loads = 0
      fresh_until = -1.0        # до какого момента в кэше живое значение
      pending = deque()         # когда закончатся идущие загрузки (по возрастанию)
      for t in times:
          ...
      return loads
solution: |
  from collections import deque

  def db_loads(times, ttl, load, single_flight):
      loads = 0
      fresh_until = -1.0
      pending = deque()
      for t in times:
          while pending and pending[0] <= t:
              fresh_until = max(fresh_until, pending.popleft() + ttl)
          if t < fresh_until:
              continue
          if single_flight and pending:
              continue
          loads += 1
          pending.append(t + load)
      return loads
check: |
  assert db_loads([0, 0.1, 0.2, 5], ttl=10, load=0.5, single_flight=False) == 3
  assert db_loads([0, 0.1, 0.2, 5], ttl=10, load=0.5, single_flight=True) == 1
  hot = [i * 0.002 for i in range(60_000)]          # 500 запросов в секунду, 2 минуты
  naive = db_loads(hot, ttl=30, load=0.4, single_flight=False)
  sf = db_loads(hot, ttl=30, load=0.4, single_flight=True)
  assert sf == 4, f"С защитой: одна загрузка на каждое истечение, получили {sf}"
  assert naive > 600, f"Без защиты каждое истечение — сотни загрузок, получили {naive}"
hints:
  - "В начале каждого запроса снимите из `pending` загрузки, закончившиеся к моменту `t`: каждая положила значение, живое до `конец + ttl`."
  - "Живое значение есть — запрос обслужен из кэша. Нет: при защите и идущей загрузке — ждём её; иначе запускаем свою (`loads += 1`, в `pending` — `t + load`)."
explain: |
  Без защиты на каждое истечение приходится столько загрузок, сколько запросов успело прийти за время загрузки: 500 в секунду × 0,4 с = 200. С защитой — одна. В Redis замок делают командой `SET lock:<key> <id> NX PX 5000`, а в Django удобно использовать `cache.add(lock_key, 1, timeout)`: она кладёт значение, только если ключа нет, и возвращает, получилось ли.
````

## Итог
- Истечение горячего ключа превращается в лавину одинаковых запросов в базу.
- Защиты: одна загрузка на ключ, отдача устаревшего, раннее обновление, разброс TTL.
- В Redis замок — `SET … NX` со сроком, в Django — `cache.add`.

# Вытеснение и память {#eviction}

## Зачем это
Кэш не резиновый. Когда память кончается, Redis либо начинает выбрасывать ключи, либо отказывать в записи — это настраивается, и неправильная настройка ломает приложение. Нужно понимать политики вытеснения и уметь прикинуть нужный объём.

## Как это устроено
Политики Redis (`maxmemory-policy`):

- `noeviction` — при нехватке памяти запись падает с ошибкой. Годится для данных, которые нельзя терять (очереди), но не для кэша;
- `allkeys-lru` / `allkeys-lfu` — выбрасывать давно не использованные / редко используемые среди всех ключей. Стандарт для чистого кэша;
- `volatile-lru` / `volatile-ttl` — выбрасывать только ключи со сроком жизни.

В нашем проекте в одном Redis живут и очередь Celery (база 0), и кэш (база 1). Если поставить кэшу `allkeys-lru`, при нехватке памяти Redis может выбросить задачи из очереди: политика действует на весь экземпляр. Поэтому очередь и кэш в больших системах разносят по разным экземплярам Redis.

Вспомните схему из учебника Computer Science: LRU против LFU на одной последовательности обращений.

```viz
widget: cache
title: LRU и LFU
sequence: [A, B, A, C, A, D, B, A, E, A, F, A]
size: 3
policy: lru
editable: true
```

```exercise
id: redis-memory
type: number
title: Сколько памяти под кэш
prompt: |
  Хотим кэшировать карточки 50 000 игр и статей. Средняя карточка в JSON — 3 КБ. Накладные расходы Redis на ключ, метаданные и фрагментацию — примерно 30 % сверху. Сколько **мегабайт** памяти нужно (1 МБ = 1 000 КБ)?
answer: 195
tolerance: 1
unit: МБ
verify: |
  print(round(50_000 * 3 * 1.3 / 1000))
explain: |
  150 МБ данных плюс накладные — около 200 МБ. Мелочь для Redis, поэтому кэшировать карточки целиком можно спокойно. А вот кэшировать каждую комбинацию фильтров каталога — уже вопрос: число комбинаций растёт перемножением, и память кончается быстрее, чем кажется.
```

````exercise
id: redis-lab
type: lab
title: Заглянуть в Redis проекта
prompt: |
  Запустите проект и посмотрите статистику и содержимое Redis:

  ```powershell
  docker compose exec redis redis-cli INFO stats | Select-String "keyspace"
  docker compose exec redis redis-cli INFO keyspace
  docker compose exec redis redis-cli CONFIG GET maxmemory*
  docker compose exec redis redis-cli -n 1 --scan
  ```

  Затем откройте второе окно и запустите `docker compose exec redis redis-cli MONITOR`, а в браузере попробуйте войти с неверным паролем. Остановите MONITOR через Ctrl+C.
explain: |
  `keyspace_hits` и `keyspace_misses` — попадания и промахи с момента запуска Redis; их отношение и есть hit ratio. `INFO keyspace` покажет, в каких базах есть ключи: в 0 — служебные ключи Celery, в 1 — кэш Django. `maxmemory` по умолчанию 0 — без ограничения, то есть Redis будет расти, пока не кончится память контейнера; в бою лимит и политику задают явно. В MONITOR видно, как Django при неудачном входе делает `GET` и `SET` ключа со счётчиком попыток: именно так кэш используется для лимитов. MONITOR сильно нагружает Redis, в бою его включают только на секунды.
````

## Итог
- Для кэша — `allkeys-lru` или `allkeys-lfu`; `noeviction` — для того, что нельзя терять.
- Политика вытеснения действует на весь экземпляр Redis: очередь и кэш лучше разносить.
- Память = объектов × размер × накладные; следите за комбинаторными ключами.

# Босс главы: кэш страницы игры {#boss}

Соберём кэш для API страницы игры так, как его делают в бою: свежие данные — из кэша; несуществующие игры тоже кэшируются, но коротко (иначе перебор случайных адресов бьёт прямо в базу); когда запись устарела, одно обновление идёт в базу, а остальные запросы получают устаревшее значение, если оно ещё в пределах «льготного» срока.

````exercise
id: boss
type: code
boss: true
title: Кэш с отдачей устаревшего
prompt: |
  Напишите класс `GameCache(db, clock, ttl=60, grace=30, negative_ttl=5)`. `db(slug)` возвращает игру или `None`; `clock()` — время в секундах. Запросы приходят по одному, загрузка мгновенная, но **модель обновления** такая:

  - `get(slug)`:
    - запись моложе `ttl` (для «нет игры» — моложе `negative_ttl`) → вернуть из кэша;
    - запись устарела, но моложе `ttl + grace`, и обновление этого ключа ещё **не запрошено** → пометить, что обновление запрошено (добавить `slug` в список `self.refresh_queue`), и вернуть **устаревшее** значение;
    - устарела, моложе `ttl + grace`, обновление уже запрошено → вернуть устаревшее, ничего не добавляя;
    - записи нет или она старше `ttl + grace` (для «нет игры» — старше `negative_ttl`) → загрузить из `db` синхронно, запомнить, вернуть;
  - `run_refreshes()` — фоновый воркер: загрузить все ключи из `refresh_queue` из `db`, обновить записи (с текущим временем), очистить очередь;
  - `invalidate(slug)` — удалить запись (и снять пометку об обновлении).

  Счётчик обращений к базе — в проверке через `db`.
starter: |
  class GameCache:
      MISSING = object()   # маркер «игры нет»

      def __init__(self, db, clock, ttl=60, grace=30, negative_ttl=5):
          self.db, self.clock = db, clock
          self.ttl, self.grace, self.negative_ttl = ttl, grace, negative_ttl
          self.items = {}            # slug -> (значение или MISSING, когда загружено)
          self.refresh_queue = []

      def _load(self, slug):
          value = self.db(slug)
          self.items[slug] = (self.MISSING if value is None else value, self.clock())
          return value

      def get(self, slug):
          ...

      def run_refreshes(self):
          ...

      def invalidate(self, slug):
          ...
solution: |
  class GameCache:
      MISSING = object()

      def __init__(self, db, clock, ttl=60, grace=30, negative_ttl=5):
          self.db, self.clock = db, clock
          self.ttl, self.grace, self.negative_ttl = ttl, grace, negative_ttl
          self.items = {}
          self.refresh_queue = []

      def _load(self, slug):
          value = self.db(slug)
          self.items[slug] = (self.MISSING if value is None else value, self.clock())
          return value

      def get(self, slug):
          item = self.items.get(slug)
          if item is None:
              return self._load(slug)
          value, at = item
          age = self.clock() - at
          if value is self.MISSING:
              return None if age < self.negative_ttl else self._load(slug)
          if age < self.ttl:
              return value
          if age < self.ttl + self.grace:
              if slug not in self.refresh_queue:
                  self.refresh_queue.append(slug)
              return value
          return self._load(slug)

      def run_refreshes(self):
          for slug in self.refresh_queue:
              self._load(slug)
          self.refresh_queue = []

      def invalidate(self, slug):
          self.items.pop(slug, None)
          if slug in self.refresh_queue:
              self.refresh_queue.remove(slug)
check: |
  data = {"pyatki": {"name": "Пятки", "v": 1}}
  calls = []
  def db(slug):
      calls.append(slug)
      return data.get(slug)
  now = [0]
  c = GameCache(db, lambda: now[0])
  assert c.get("pyatki")["v"] == 1 and c.get("pyatki")["v"] == 1 and calls == ["pyatki"]
  data["pyatki"] = {"name": "Пятки", "v": 2}
  now[0] = 70
  assert c.get("pyatki")["v"] == 1, "Устарело, но в льготном сроке — отдаём старое"
  assert c.refresh_queue == ["pyatki"]
  for _ in range(100):
      assert c.get("pyatki")["v"] == 1
  assert c.refresh_queue == ["pyatki"] and calls == ["pyatki"], "Сто запросов — ни одного похода в базу, обновление запрошено один раз"
  c.run_refreshes()
  assert c.refresh_queue == [] and calls == ["pyatki", "pyatki"]
  assert c.get("pyatki")["v"] == 2
  now[0] = 70 + 60 + 30
  data["pyatki"] = {"name": "Пятки", "v": 3}
  assert c.get("pyatki")["v"] == 3, "Старше ttl + grace — синхронная загрузка"
  assert c.get("nope") is None and c.get("nope") is None and calls.count("nope") == 1, "Отрицательный кэш"
  now[0] += 5
  assert c.get("nope") is None and calls.count("nope") == 2, "Через negative_ttl — проверить снова"
  data["new"] = {"name": "Новая"}
  c.invalidate("nope")
  assert c.get("pyatki")["v"] == 3
  c.invalidate("pyatki")
  data["pyatki"] = {"name": "Пятки", "v": 4}
  assert c.get("pyatki")["v"] == 4, "После invalidate — сразу свежее"
  now[0] += 100
  c.get("pyatki")
  assert c.refresh_queue == []
  now[0] += 70
  c.get("pyatki")
  c.invalidate("pyatki")
  assert c.refresh_queue == [], "invalidate снимает пометку об обновлении"
hints:
  - "Сначала разберите «нет записи» и «нет игры» (`MISSING`): у второго свой короткий срок и нет льготного периода."
  - "Для настоящей игры: моложе `ttl` — отдать; моложе `ttl + grace` — отдать старое и один раз поставить в `refresh_queue`; иначе — `_load`."
  - "`run_refreshes` грузит всё из очереди через `_load` и очищает её; `invalidate` убирает и запись, и пометку."
explain: |
  Так устроены `stale-while-revalidate` в заголовках HTTP и CDN, `proxy_cache_use_stale updating` в nginx и библиотеки кэширования в приложениях. Пользователь никогда не ждёт загрузку, пока данные в льготном сроке, а база получает одно обновление на ключ. Отрицательный кэш защищает от перебора несуществующих адресов: без него каждый запрос `/api/games/<случайное>` шёл бы в базу.
````
