---
id: alg-hash
number: 5
title: Хеш-таблицы
summary: Как словарь находит значение за один шаг, коллизии и рост таблицы, требования к хеш-функции и ключам, типовые приёмы со словарями, фильтр Блума. Босс — LRU-кэш.
part: structures
---

Словарь и множество — самые полезные структуры Python: проверка «есть ли», подсчёт, группировка, кэш. Все они работают за O(1) благодаря одной идее — **хеш-таблице**. На ней же построены кэши Redis, индексы `HASH` в PostgreSQL, сессии Django и дедупликация в любой системе. Разберём, как она устроена, где у неё подводные камни и как её применять.

# Идея: адрес из ключа {#idea}

## Зачем это
Бинарный поиск находит ключ за log n шагов, но требует порядка. А можно ли за один шаг? Можно, если по ключу сразу **вычислить**, где лежит значение. Это и делает хеш-таблица, и поэтому `key in dict` не зависит от размера словаря.

## Как это устроено
1. **Хеш-функция** превращает ключ в число: `hash("кот")`.
2. Число по модулю размера массива даёт **номер ячейки**: `hash % size`.
3. Значение лежит в этой ячейке. Поиск — тот же расчёт: хеш → ячейка → готово.

Беда в том, что разным ключам может достаться одна ячейка — это **коллизия**. Её надо как-то разрешать: например, хранить в ячейке цепочку ключей. Пока цепочки короткие, операции остаются O(1).

Пройдите вставку по шагам. Посмотрите, какие ключи сталкиваются и как длина цепочек зависит от заполненности.

```viz
widget: hash
title: Вставка в хеш-таблицу
keys: [кот, пёс, ёж, лис, сова, бобр, утка, конь, волк]
size: 8
```

```python
import time
for n in [1_000, 100_000, 1_000_000]:
    d = {i: i for i in range(n)}
    t = time.perf_counter()
    for _ in range(100_000):
        _ = (n // 2) in d
    print(f"{n:>9} ключей: {time.perf_counter() - t:.3f} с на 100 000 проверок")
```

Время проверки не растёт с размером словаря: O(1).

```exercise
id: dict-vs-list
type: quiz
title: Почему так быстро
prompt: "Почему `x in some_set` для множества из миллиона строк работает так же быстро, как для множества из десяти?"
options:
  - Python держит множество отсортированным и ищет бинарным поиском
  - По хешу x сразу вычисляется ячейка, где он может лежать, и проверяются только ключи в ней
  - Python кэширует результаты всех проверок
  - Это неправда, в миллионе проверка медленнее в 100 000 раз
answer: 1
explain: |
  Хеш задаёт адрес, и проверяется одна ячейка (точнее, несколько при коллизиях). Бинарный поиск дал бы log₂ миллиона ≈ 20 шагов, и время всё же росло бы. У хеш-таблицы его в среднем нет совсем.
```

## Итог
- Хеш-таблица вычисляет место значения по ключу: хеш → номер ячейки.
- Разные ключи могут попасть в одну ячейку — коллизия.
- Пока коллизий мало, поиск, вставка и удаление — O(1).

# Коллизии и рост {#collisions}

## Зачем это
От того, как решаются коллизии и когда таблица растёт, зависит, останется ли O(1) на деле. Здесь же объяснение, почему словарь иногда на мгновение «задумывается» при вставке и почему заполненную таблицу держат полупустой.

## Как это устроено
Два способа:

- **цепочки** (chaining): в ячейке список ключей; при коллизии добавляем в конец. Так устроены Java `HashMap` и многие базы данных;
- **открытая адресация** (open addressing): если ячейка занята, пробуем следующую (по правилу), пока не найдём свободную. Так устроен словарь Python: все ключи прямо в массиве, без списков, это быстрее для процессорного кэша.

**Заполненность** (load factor) = ключей / ячеек. Чем она выше, тем длиннее цепочки и пробы. Поэтому таблица растёт заранее: когда заполненность превышает порог (у словаря Python — 2/3, в схеме — 0,75), массив увеличивается вдвое, и все ключи раскладываются заново (**rehash**). Это O(n), но редко — амортизированно O(1), как `append` у списка.

Переключите способ и включите расширение: посмотрите, как растут пробы при открытой адресации и как таблица переезжает.

```viz
widget: hash
title: Цепочки, открытая адресация и рост
keys: [кот, пёс, ёж, лис, сова, бобр, утка, конь, волк, заяц, лось]
size: 8
mode: linear
resize: true
```

```exercise
id: my-hashmap
type: code
title: Своя хеш-таблица
prompt: |
  Напишите класс `HashMap` с цепочками:

  - внутри — список `self.buckets` из `self.size` корзин (начальный размер 8), каждая корзина — список пар `[ключ, значение]`;
  - `put(key, value)` — вставить или обновить; если после вставки нового ключа заполненность **больше 0,75**, удвоить число корзин и разложить все пары заново;
  - `get(key, default=None)`, `remove(key)` (вернуть `True`, если удалили), `len(m)` через `__len__`;
  - номер корзины — `hash(key) % self.size`.

  `dict` внутри использовать нельзя.
starter: |
  class HashMap:
      def __init__(self):
          self.size = 8
          self.buckets = [[] for _ in range(self.size)]
          self.count = 0

      def _bucket(self, key):
          return self.buckets[hash(key) % self.size]

      def put(self, key, value):
          ...

      def get(self, key, default=None):
          ...

      def remove(self, key):
          ...

      def __len__(self):
          return self.count
solution: |
  class HashMap:
      def __init__(self):
          self.size = 8
          self.buckets = [[] for _ in range(self.size)]
          self.count = 0

      def _bucket(self, key):
          return self.buckets[hash(key) % self.size]

      def put(self, key, value):
          bucket = self._bucket(key)
          for pair in bucket:
              if pair[0] == key:
                  pair[1] = value
                  return
          bucket.append([key, value])
          self.count += 1
          if self.count / self.size > 0.75:
              self._grow()

      def _grow(self):
          old = [pair for b in self.buckets for pair in b]
          self.size *= 2
          self.buckets = [[] for _ in range(self.size)]
          for k, v in old:
              self._bucket(k).append([k, v])

      def get(self, key, default=None):
          for k, v in self._bucket(key):
              if k == key:
                  return v
          return default

      def remove(self, key):
          bucket = self._bucket(key)
          for i, pair in enumerate(bucket):
              if pair[0] == key:
                  bucket.pop(i)
                  self.count -= 1
                  return True
          return False

      def __len__(self):
          return self.count
check: |
  import random
  m = HashMap()
  m.put("кот", 1)
  m.put("пёс", 2)
  m.put("кот", 3)
  assert m.get("кот") == 3 and m.get("пёс") == 2 and len(m) == 2, "Повторный put обновляет значение"
  assert m.get("ёж") is None and m.get("ёж", 0) == 0
  assert m.remove("кот") is True and m.remove("кот") is False and len(m) == 1
  for i in range(6):
      m.put(i, i * i)
  assert m.size == 16, f"7 ключей в 8 корзинах — заполненность 0,875 > 0,75: размер должен стать 16, сейчас {m.size}"
  assert all(m.get(i) == i * i for i in range(6))
  ref = {}
  random.seed(5)
  for _ in range(3000):
      k = 100 + random.randrange(500)
      if random.random() < 0.7:
          v = random.random()
          m.put(k, v); ref[k] = v
      else:
          assert m.remove(k) == (k in ref)
          ref.pop(k, None)
  assert len(m) == len(ref) + 7 and all(m.get(k) == v for k, v in ref.items())
  assert max(len(b) for b in m.buckets) <= 8, "Цепочки слишком длинные: таблица не растёт?"
  assert "dict(" not in SOURCE and "{}" not in SOURCE, "Без словарей внутри"
hints:
  - "В `put` сначала поищите ключ в корзине: нашли — обновите значение и выйдите."
  - "Рост: соберите все пары, удвойте `self.size`, создайте пустые корзины и разложите пары заново — номера корзин изменятся."
explain: |
  Почему при росте нужно раскладывать заново: номер корзины — `hash % size`, и при новом размере он другой. Ровно так Redis растит свои словари, только делает это постепенно (incremental rehash), по кусочку на каждую операцию, чтобы не останавливать сервер на время переезда большой таблицы.
```

## Итог
- Коллизии решают цепочками или открытой адресацией (так устроен `dict` Python).
- Заполненность держат ниже порога; при превышении таблица удваивается и ключи раскладываются заново.
- Рост стоит O(n), но редко — амортизированно O(1).

# Хеш-функции и ключи {#functions}

## Зачем это
Хеш-таблица хороша ровно настолько, насколько хороша хеш-функция. А ещё не всё может быть ключом: попробуйте положить список в множество — получите ошибку. Это не каприз, а защита от тихой поломки таблицы.

## Как это устроено
Требования к хешу:

1. **Детерминированность**: один и тот же объект — один и тот же хеш (пока объект не меняется).
2. **Согласованность с равенством**: если `a == b`, то `hash(a) == hash(b)`. Иначе равные ключи попадут в разные ячейки и не найдутся.
3. **Равномерность**: разные ключи раскидываются по ячейкам равномерно, без кучкования.

Поэтому ключом может быть только **неизменяемый** объект: строка, число, кортеж из неизменяемых. Если бы список был ключом, его изменение поменяло бы хеш, и словарь потерял бы ключ в «чужой» ячейке.

```python
print(hash("кот"), hash(42), hash((1, 2)))
try:
    {[1, 2]: "список"}
except TypeError as e:
    print("TypeError:", e)
```

Хеш строк в Python **случайный для каждого запуска** (переменная `PYTHONHASHSEED`): злоумышленник не может заранее подобрать миллион ключей с одинаковым хешем и превратить ваш словарь в список с O(n) на операцию (атака hash flooding). Числа хешируются сами в себя.

Свои классы: по умолчанию объект равен только сам себе и хешируется по адресу в памяти. Чтобы два «одинаковых» объекта считались одним ключом, определите `__eq__` и `__hash__` вместе — или используйте `@dataclass(frozen=True)`, он сделает это сам.

```exercise
id: hashable-slot
type: code
title: Слот как ключ
prompt: |
  Напишите класс `Slot(day, hour)` — время консультации. Два слота с одинаковыми днём и часом должны быть равны и считаться одним ключом в множестве и словаре. Слот нельзя менять после создания: попытка присвоить атрибут должна давать исключение.

  Проще всего — `@dataclass(frozen=True)`. Можно и вручную: `__eq__`, `__hash__` (например, `hash((self.day, self.hour))`) и запрет присваивания.
starter: |
  from dataclasses import dataclass

  class Slot:
      ...
solution: |
  from dataclasses import dataclass

  @dataclass(frozen=True)
  class Slot:
      day: str
      hour: int
check: |
  a, b, c = Slot("пн", 10), Slot("пн", 10), Slot("вт", 10)
  assert a == b and a != c
  assert hash(a) == hash(b), "Равные объекты обязаны иметь равные хеши"
  busy = {a}
  assert b in busy and c not in busy, "Слот с тем же днём и часом должен находиться в множестве"
  prices = {a: 9900}
  assert prices[Slot("пн", 10)] == 9900
  try:
      a.hour = 11
  except Exception:
      pass
  else:
      raise AssertionError("Слот должен быть неизменяемым: иначе его хеш поменяется внутри множества")
hints:
  - "`@dataclass(frozen=True)` над классом с полями `day: str` и `hour: int`."
  - "frozen-датакласс сам создаёт `__eq__`, `__hash__` и запрещает присваивание."
explain: |
  Если сделать `__eq__` без `__hash__`, Python вообще запретит класс как ключ (`unhashable type`), и это хорошо: иначе равные слоты лежали бы в разных ячейках. А изменяемый объект с хешем — тихая бомба: после изменения `slot in busy` начнёт отвечать `False`, хотя слот там лежит.
```

## Итог
- Хорошая хеш-функция детерминирована, согласована с равенством и равномерна.
- Ключи — только неизменяемые объекты; для своих классов — `__eq__` и `__hash__` вместе или frozen-датакласс.
- Хеш строк в Python случайный на каждый запуск — защита от атак коллизиями.

# Приёмы со словарями {#uses}

## Зачем это
Половина задач «обработать данные» решается одним проходом со словарём: посчитать, сгруппировать, найти пару, убрать повторы, запомнить посчитанное. Это превращает O(n²) в O(n) и делает код короче.

## Как это устроено
```python
from collections import Counter, defaultdict

events = ["вход", "игра", "игра", "оплата", "вход", "игра"]
print(Counter(events).most_common(2))          # подсчёт

by_age = defaultdict(list)                      # группировка
for title, age in [("Ладушки", 1), ("Ку-ку", 0), ("Мячик", 1)]:
    by_age[age].append(title)
print(dict(by_age))

prices = [990, 250, 4010, 3000, 2000]           # пара с суммой: «что мне нужно?»
need = {}
for i, p in enumerate(prices):
    if 5000 - p in need:
        print("пара:", need[5000 - p], i)
    need[p] = i

print(list(dict.fromkeys(["b", "a", "b", "c", "a"])))   # убрать повторы, сохранив порядок
```

Приём «пара с суммой» стоит запомнить: для каждого элемента спрашиваем словарь, встречалось ли его «дополнение». Один проход вместо двойного цикла.

````exercise
id: group-anagrams
type: code
title: Группы анаграмм
prompt: |
  Напишите `anagram_groups(words)`: сгруппируйте слова, составленные из одних и тех же букв (без учёта регистра). Верните список групп; слова в группе — в исходном порядке, группы — в порядке первого появления. Группы из одного слова тоже включайте.

  ```python
  anagram_groups(["Пила", "липа", "кот", "ток", "лапа", "Кто"])
  # [['Пила', 'липа'], ['кот', 'ток', 'Кто'], ['лапа']]
  ```

  Подсказка: ключом группы может быть строка из отсортированных букв.
starter: |
  def anagram_groups(words):
      ...
solution: |
  def anagram_groups(words):
      groups = {}
      for w in words:
          key = "".join(sorted(w.lower()))
          groups.setdefault(key, []).append(w)
      return list(groups.values())
check: |
  got = anagram_groups(["Пила", "липа", "кот", "ток", "лапа", "Кто"])
  assert got == [["Пила", "липа"], ["кот", "ток", "Кто"], ["лапа"]], f"Получили {got}"
  assert anagram_groups([]) == []
  assert anagram_groups(["а", "а"]) == [["а", "а"]]
  import time, random
  random.seed(1)
  words = ["".join(random.choice("абвгд") for _ in range(6)) for _ in range(50_000)]
  t = time.perf_counter()
  r = anagram_groups(words)
  assert sum(len(g) for g in r) == 50_000
  assert time.perf_counter() - t < 2, "Нужен один проход со словарём"
hints:
  - "Ключ группы: `''.join(sorted(word.lower()))` — одинаков у всех анаграмм."
  - "`groups.setdefault(key, []).append(word)`; словарь сохраняет порядок вставки ключей."
explain: |
  Удачный ключ — половина решения: «каноническая форма» объекта, одинаковая у всех, кого надо считать равными. Так же группируют email без учёта регистра и точек (для Gmail), телефоны в разных форматах, адреса.
````

## Итог
- `Counter` считает, `defaultdict` группирует, `dict.fromkeys` убирает повторы с сохранением порядка.
- «Есть ли дополнение в словаре» находит пары за один проход.
- Хороший ключ — каноническая форма объекта.

# Фильтр Блума {#bloom}

## Зачем это
Иногда множество слишком большое, чтобы держать его в памяти: все когда-либо скомпрометированные пароли, все показанные пользователю статьи, все URL, которые уже обошёл поисковый робот. Если можно смириться с редкими ложными «да», то **фильтр Блума** отвечает на «есть ли» в десятки раз меньшей памятью.

## Как это устроено
Фильтр — массив из m битов и k хеш-функций.

- **Добавить**: посчитать k хешей, установить k битов.
- **Проверить**: посчитать те же k хешей. Хоть один бит 0 — элемента точно **нет**. Все 1 — элемент **вероятно есть** (биты могли поставить другие элементы).

Ложных «нет» не бывает, ложные «да» — с вероятностью около (1 − e^(−kn/m))^k. Например, 10 бит на элемент и 7 хешей дают около 1% ложных срабатываний. Хранить сами элементы не нужно. Так PostgreSQL и Cassandra пропускают чтение блоков диска, где ключа заведомо нет, а Chrome раньше проверял опасные сайты.

```exercise
id: bloom-rate
type: number
title: Сколько ложных срабатываний
prompt: "Фильтр Блума: m = 1 000 000 бит, в него добавили n = 100 000 элементов, хеш-функций k = 7. Оцените долю ложных срабатываний по формуле (1 − e^(−kn/m))^k. Ответ в процентах, с точностью до десятых."
answer: 0.8
tolerance: 0.1
unit: "%"
verify: |
  import math
  m, n, k = 1_000_000, 100_000, 7
  print(round((1 - math.exp(-k * n / m)) ** k * 100, 1))
hints:
  - "kn/m = 7 · 100 000 / 1 000 000 = 0,7."
  - "e^(−0,7) ≈ 0,497; 1 − 0,497 = 0,503; 0,503⁷ ≈ 0,008."
explain: |
  Около 0,8%: из тысячи проверок отсутствующих элементов восемь ответят «вероятно есть». Память — 125 КБ на 100 000 элементов, по 10 бит на каждый, сколько бы байт ни занимали сами элементы. Оптимальное k ≈ (m/n)·ln 2 ≈ 7 — как раз этот случай.
```

```exercise
id: bloom
type: code
title: Свой фильтр Блума
prompt: |
  Напишите класс `Bloom(m, k)`: `m` битов (храните в `bytearray(m)` по байту на бит для простоты), `k` хеш-функций. Хеш номер i для строки — `int(hashlib.sha256(f"{i}:{item}".encode()).hexdigest(), 16) % m`.

  Методы: `add(item)`, `__contains__(item)` (чтобы работало `item in bloom`).
starter: |
  import hashlib

  class Bloom:
      def __init__(self, m, k):
          self.m, self.k = m, k
          self.bits = bytearray(m)

      def _positions(self, item):
          ...

      def add(self, item):
          ...

      def __contains__(self, item):
          ...
solution: |
  import hashlib

  class Bloom:
      def __init__(self, m, k):
          self.m, self.k = m, k
          self.bits = bytearray(m)

      def _positions(self, item):
          return [int(hashlib.sha256(f"{i}:{item}".encode()).hexdigest(), 16) % self.m for i in range(self.k)]

      def add(self, item):
          for p in self._positions(item):
              self.bits[p] = 1

      def __contains__(self, item):
          return all(self.bits[p] for p in self._positions(item))
check: |
  b = Bloom(10_000, 7)
  words = [f"password{i}" for i in range(1000)]
  for w in words:
      b.add(w)
  assert all(w in b for w in words), "Ложных «нет» быть не должно"
  false = sum(f"other{i}" in b for i in range(2000))
  assert false / 2000 < 0.03, f"Ложных «да» {false / 2000:.1%} — слишком много: хеши считаются правильно?"
  assert sum(b.bits) < 7000, "Битов установлено подозрительно много"
  empty = Bloom(100, 3)
  assert "x" not in empty
hints:
  - "`_positions` возвращает список из k номеров битов."
  - "`__contains__`: все k битов должны быть 1 — `all(...)`."
explain: |
  10 бит на элемент и 7 хешей — около 1% ложных «да», как в задаче выше. Проверка «этот пароль в списке утёкших?» на миллиард паролей потребовала бы 1,2 ГБ фильтра вместо десятков гигабайт самих паролей. А если ответ «вероятно есть», можно перепроверить точно, уже медленным способом.
```

## Итог
- Фильтр Блума — m бит и k хешей; отвечает «точно нет» или «вероятно да».
- Ложных «нет» не бывает; доля ложных «да» ≈ (1 − e^(−kn/m))^k.
- Он экономит память и дорогие чтения, когда большинство проверяемых элементов отсутствует.

# Босс главы: LRU-кэш {#boss}

Кэш хранит результаты дорогих операций, но память не бесконечна. Политика **LRU** (least recently used) выбрасывает то, к чему дольше всего не обращались. Так работают `functools.lru_cache`, кэш страниц ОС и режим `allkeys-lru` в Redis.

````exercise
id: boss
type: code
boss: true
title: LRU-кэш за O(1)
prompt: |
  Напишите класс `LRUCache(capacity)`:

  - `get(key)` — значение или `None`; удачное обращение делает ключ «самым свежим»;
  - `put(key, value)` — вставить или обновить (обновление тоже делает ключ самым свежим); если ключей стало больше `capacity` — выбросить самый давний;
  - атрибуты `hits` и `misses` — сколько `get` нашли и не нашли значение.

  Все операции — O(1). Подсказка: словарь Python помнит порядок вставки. Удалить ключ и вставить снова — значит переставить его в конец; самый старый — первый ключ: `next(iter(d))`. `OrderedDict` и `lru_cache` не используйте.
starter: |
  class LRUCache:
      def __init__(self, capacity):
          self.capacity = capacity
          self.data = {}
          self.hits = self.misses = 0

      def get(self, key):
          ...

      def put(self, key, value):
          ...
solution: |
  class LRUCache:
      def __init__(self, capacity):
          self.capacity = capacity
          self.data = {}
          self.hits = self.misses = 0

      def get(self, key):
          if key not in self.data:
              self.misses += 1
              return None
          self.hits += 1
          value = self.data.pop(key)
          self.data[key] = value
          return value

      def put(self, key, value):
          self.data.pop(key, None)
          self.data[key] = value
          if len(self.data) > self.capacity:
              del self.data[next(iter(self.data))]
check: |
  import random, time
  c = LRUCache(2)
  c.put("a", 1)
  c.put("b", 2)
  assert c.get("a") == 1
  c.put("c", 3)
  assert c.get("b") is None, "b — самый давний после обращения к a: его выбрасываем"
  assert c.get("a") == 1 and c.get("c") == 3
  c.put("a", 10)
  c.put("d", 4)
  assert c.get("c") is None and c.get("a") == 10, "Обновление делает ключ свежим"
  assert (c.hits, c.misses) == (4, 2), f"hits/misses: {(c.hits, c.misses)}"

  class Ref:
      def __init__(self, cap):
          self.cap, self.order, self.d = cap, [], {}
      def get(self, k):
          if k not in self.d: return None
          self.order.remove(k); self.order.append(k); return self.d[k]
      def put(self, k, v):
          if k in self.d: self.order.remove(k)
          self.d[k] = v; self.order.append(k)
          if len(self.order) > self.cap: del self.d[self.order.pop(0)]
  random.seed(8)
  c, r = LRUCache(5), Ref(5)
  for _ in range(3000):
      k = random.randrange(12)
      if random.random() < 0.5:
          assert c.get(k) == r.get(k)
      else:
          v = random.random(); c.put(k, v); r.put(k, v)
  assert "OrderedDict" not in SOURCE and "lru_cache" not in SOURCE
  c = LRUCache(20_000)
  t = time.perf_counter()
  for i in range(60_000):
      c.put(i % 30_000, i)
      c.get((i * 7) % 30_000)
  assert time.perf_counter() - t < 3, "Операции должны быть O(1)"
  assert len(c.data) == 20_000
hints:
  - "`get`: нет ключа — промах. Есть — `pop` и вставить снова, чтобы ключ стал последним."
  - "`put`: убрать старое значение (`pop(key, None)`), вставить новое; если больше capacity — удалить `next(iter(self.data))`."
explain: |
  Классическая реализация LRU — словарь плюс двусвязный список: словарь находит узел, список хранит порядок. Словарь Python с порядком вставки делает то же внутри себя. Соотношение hits / (hits + misses) — главная метрика любого кэша: если она низкая, кэш только тратит память. Про кэши в высоконагруженных системах — в следующем учебнике.
````
