---
id: alg-greedy
number: 12
title: Жадные алгоритмы и union-find
summary: Когда жадный выбор оптимален и как это проверить, интервалы и расписания, код Хаффмана, система непересекающихся множеств, минимальное остовное дерево. Босс — подборки похожих игр.
part: graphs
---

Жадный алгоритм на каждом шаге берёт то, что выглядит лучшим прямо сейчас, и никогда не передумывает. Это просто и быстро, но работает не всегда: в главе о ДП жадный размен монет ошибся. Здесь — задачи, где жадность доказуемо оптимальна: расписания, сжатие, сети. И структура, без которой не обходится половина графовых алгоритмов: система непересекающихся множеств.

# Когда жадность права {#greedy}

## Зачем это
Жадное решение обычно в разы проще и быстрее ДП. Но его легко «доказать» на паре примеров и получить неверный ответ на третьем. Нужно знать типовые задачи, где жадность работает, и уметь проверять её перебором.

## Как это устроено
Классика: **выбор встреч**. В переговорной хотят провести как можно больше встреч, каждая со своим временем начала и конца. Какое правило выбора?

- самую короткую — ошибается: короткая встреча может перекрыть две длинные;
- самую раннюю по началу — ошибается: ранняя может длиться весь день;
- **ту, что раньше заканчивается** — правильно: она оставляет больше всего времени остальным.

Почему верно: возьмите любое лучшее расписание и замените в нём первую встречу на ту, что заканчивается раньше всех. Ничего не сломается, встреч столько же. Повторяя рассуждение, получаем, что жадный ответ не хуже лучшего. Это типовой приём доказательства — «обмен».

```walk
- code: "встречи: [9–12] [10–11] [11–13] [12–14] [13–15]"
  note: Сортируем по времени конца.
- code: "[10–11] ✓"
  note: Раньше всех заканчивается 10–11. Берём.
- code: "[10–11] ✓  [9–12] ✗  [11–13] ✓"
  note: 9–12 пересекается с выбранной. 11–13 начинается в 11 — берём.
- code: "[10–11] ✓  [11–13] ✓  [12–14] ✗  [13–15] ✓"
  note: 12–14 пересекается, 13–15 — нет. Итого 3 встречи.
```

```exercise
id: max-meetings
type: code
title: Как можно больше встреч
prompt: |
  Напишите `max_meetings(meetings)`: `meetings` — список пар `(начало, конец)`. Вернуть список встреч наибольшего размера, которые не пересекаются (встреча может начаться ровно тогда, когда закончилась предыдущая), в порядке времени.
starter: |
  def max_meetings(meetings):
      chosen = []
      free_from = float("-inf")
      ...
      return chosen
solution: |
  def max_meetings(meetings):
      chosen = []
      free_from = float("-inf")
      for start, end in sorted(meetings, key=lambda m: m[1]):
          if start >= free_from:
              chosen.append((start, end))
              free_from = end
      return chosen
check: |
  import itertools, random
  got = max_meetings([(9, 12), (10, 11), (11, 13), (12, 14), (13, 15)])
  assert got == [(10, 11), (11, 13), (13, 15)], f"Получили {got}"
  assert max_meetings([]) == []
  assert len(max_meetings([(1, 10), (2, 3), (3, 4), (4, 5)])) == 3
  def ok(sel):
      sel = sorted(sel)
      return all(a[1] <= b[0] for a, b in zip(sel, sel[1:]))
  random.seed(2)
  for _ in range(60):
      ms = []
      for _ in range(random.randrange(1, 9)):
          s = random.randrange(0, 20)
          ms.append((s, s + random.randrange(1, 8)))
      best = max(k for k in range(len(ms) + 1) for c in itertools.combinations(ms, k) if ok(c))
      got = max_meetings(ms)
      assert ok(got) and len(got) == best, f"Для {ms}: лучший ответ {best} встреч, у вас {len(got)}"
      assert sorted(got) == got
hints:
  - "Отсортируйте встречи по времени конца."
  - "Идите по ним и берите встречу, если она начинается не раньше конца последней взятой (`free_from`)."
explain: |
  Проверка сравнивает ответ с полным перебором на 60 случайных наборах — делайте так же, когда придумали жадное правило. Перебор на маленьких входах быстро ловит ошибку, которую не видно на паре «удобных» примеров.
```

## Итог
- Жадный алгоритм выбирает лучшее сейчас и не передумывает.
- Для выбора встреч правильное правило — «раньше заканчивается».
- Доказывают обменом, а проверяют сравнением с перебором на маленьких входах.

# Интервалы и расписания {#intervals}

## Зачем это
Календарь консультаций, бронирование, графики смен, окна обслуживания серверов. Две частые задачи: найти **свободные окна** среди занятых интервалов и посчитать, **сколько исполнителей нужно**, чтобы провести все встречи.

## Как это устроено
**Слияние интервалов**: сортируем по началу; если следующий начинается раньше, чем кончается текущий, — расширяем текущий, иначе начинаем новый. Свободные окна — промежутки между слитыми.

**Сколько переговорных нужно**: идём по встречам в порядке начала и держим min-кучу времён окончания занятых комнат. Если самая рано освобождающаяся комната свободна к началу встречи — занимаем её, иначе открываем новую. Максимальный размер кучи и есть ответ.

```python
busy = [(10, 11), (14, 16), (10.5, 12), (15, 17)]
busy.sort()
merged = [list(busy[0])]
for s, e in busy[1:]:
    if s <= merged[-1][1]:
        merged[-1][1] = max(merged[-1][1], e)
    else:
        merged.append([s, e])
print("занято:", merged)
```

```exercise
id: free-slots
type: code
title: Свободные окна автора
prompt: |
  Автор принимает консультации с `day_start` до `day_end` (минуты от полуночи). Занятые интервалы `busy` — пары `(начало, конец)`, могут пересекаться и идти в любом порядке. Напишите `free_slots(busy, day_start, day_end, length)`: список свободных окон `(начало, конец)` длиной **не меньше** `length` минут, по порядку. Занятое за пределами рабочего дня не важно.
starter: |
  def free_slots(busy, day_start, day_end, length):
      slots = []
      cursor = day_start          # с какого момента свободно
      ...
      return slots
solution: |
  def free_slots(busy, day_start, day_end, length):
      slots = []
      cursor = day_start
      for s, e in sorted(busy):
          if s > cursor and min(s, day_end) - cursor >= length:
              slots.append((cursor, min(s, day_end)))
          cursor = max(cursor, e)
          if cursor >= day_end:
              break
      if day_end - cursor >= length:
          slots.append((cursor, day_end))
      return slots
check: |
  day = (9 * 60, 18 * 60)
  busy = [(600, 660), (630, 720), (840, 900), (1000, 1020)]
  got = free_slots(busy, *day, 60)
  assert got == [(540, 600), (720, 840), (900, 1000), (1020, 1080)], f"Получили {got}"
  assert free_slots(busy, *day, 90) == [(720, 840), (900, 1000)], "Окна короче 90 минут не нужны"
  assert free_slots([], *day, 60) == [(540, 1080)]
  assert free_slots([(0, 2000)], *day, 1) == []
  assert free_slots([(500, 560), (1060, 1200)], *day, 30) == [(560, 1060)], "Занятое за краями дня обрезается"
  assert free_slots([(600, 700), (650, 660)], *day, 30) == [(540, 600), (700, 1080)], "Вложенный интервал не сдвигает курсор назад"
hints:
  - "Отсортируйте занятые интервалы. Держите `cursor` — до какого момента всё занято."
  - "Перед очередным интервалом `(s, e)` свободно `[cursor, s)`: если окно достаточно длинное — в ответ. Потом `cursor = max(cursor, e)`. В конце не забудьте окно до `day_end`."
explain: |
  `max(cursor, e)` — главное место: интервал (650, 660) внутри (600, 700) не должен «вернуть» курсор на 660. В настоящем календаре добавляют ещё перерывы между консультациями и часовые пояса: время храните в UTC, а показывайте в поясе мамы.
```

```exercise
id: consultants
type: code
title: Сколько консультантов нужно
prompt: |
  Есть заявки на консультации — пары `(начало, конец)`. Каждую ведёт один консультант, одновременно — одну. Напишите `consultants_needed(requests)`: наименьшее число консультантов, чтобы провести все заявки. Консультация может начаться в ту же минуту, когда другая закончилась. O(n log n): проверка даёт 100 000 заявок.
starter: |
  import heapq

  def consultants_needed(requests):
      ends = []    # min-куча: когда освободится каждый занятый консультант
      ...
solution: |
  import heapq

  def consultants_needed(requests):
      ends = []
      for start, end in sorted(requests):
          if ends and ends[0] <= start:
              heapq.heapreplace(ends, end)
          else:
              heapq.heappush(ends, end)
      return len(ends)
check: |
  import random, time
  assert consultants_needed([(0, 30), (5, 10), (15, 20)]) == 2
  assert consultants_needed([(0, 10), (10, 20), (20, 30)]) == 1, "Встык — один консультант справится"
  assert consultants_needed([]) == 0
  assert consultants_needed([(1, 5)] * 4) == 4
  random.seed(6)
  for _ in range(50):
      rs = [(s, s + random.randrange(1, 10)) for s in (random.randrange(0, 40) for _ in range(random.randrange(1, 15)))]
      peak = max(sum(1 for s, e in rs if s <= t < e) for t in range(0, 60))
      assert consultants_needed(rs) == peak
  big = [(s, s + random.randrange(10, 90)) for s in (random.randrange(0, 1_000_000) for _ in range(100_000))]
  t = time.perf_counter()
  consultants_needed(big)
  assert time.perf_counter() - t < 2
hints:
  - "Отсортируйте заявки по началу. В куче — времена окончания текущих консультаций."
  - "Если самый рано освобождающийся (`ends[0]`) свободен к началу заявки — замените его время на новое (`heapreplace`), иначе добавьте нового консультанта (`heappush`)."
explain: |
  Ответ равен наибольшему числу консультаций, идущих одновременно, — это видно и из проверки. Та же задача в инфраструктуре: сколько воркеров нужно, чтобы задачи не ждали, сколько соединений с базой одновременно открыто в пике. Об этом подробнее в учебнике про высокие нагрузки.
```

## Итог
- Слияние интервалов: сортировка по началу и «курсор» конца.
- Число исполнителей: куча времён окончания, O(n log n); ответ — пик одновременности.
- Время в расписаниях храните в UTC, показывайте в местном поясе.

# Код Хаффмана {#huffman}

## Зачем это
gzip, PNG, JPEG, HTTP/2-заголовки (HPACK) — везде внутри сидит код Хаффмана. Это жадный алгоритм, который строит **оптимальный** префиксный код: частые символы получают короткие коды, редкие — длинные.

## Как это устроено
Код **префиксный**: ни один код не начало другого, поэтому поток битов разбирается однозначно, без разделителей. Строим дерево:

1. Каждый символ — лист с весом, равным его частоте. Все листья в min-кучу.
2. Достаём два самых лёгких узла, объединяем под новым узлом с суммарным весом, кладём обратно.
3. Повторяем, пока не останется один узел — корень.

Код символа — путь от корня: налево 0, направо 1. Самые редкие символы объединились первыми и оказались глубже всех.

Полезный факт: общая длина закодированного текста в битах равна **сумме весов всех объединённых узлов**.

```python
import heapq
from collections import Counter

text = "абракадабра"
freq = Counter(text)
heap = sorted(freq.values())
total = 0
while len(heap) > 1:
    a, b = heapq.heappop(heap), heapq.heappop(heap)
    total += a + b
    heapq.heappush(heap, a + b)
print("частоты:", dict(freq))
print("бит по Хаффману:", total, "против", len(text) * 3, "при 3 битах на символ")
```

```exercise
id: huffman
type: code
title: Коды Хаффмана
prompt: |
  Напишите `huffman(text)`: вернуть словарь `символ → код` (строка из `0` и `1`). Если в тексте один различный символ, его код — `"0"`. Пустой текст — пустой словарь.

  Коды должны быть префиксными, а общая длина закодированного текста — минимальной. Узлы кучи — тройки `(вес, номер, данные)`, где номер разбивает ничьи, а данные — словарь `символ → код` поддерева.
starter: |
  import heapq
  from collections import Counter

  def huffman(text):
      freq = Counter(text)
      if not freq:
          return {}
      if len(freq) == 1:
          return {next(iter(freq)): "0"}
      heap = [(w, i, {ch: ""}) for i, (ch, w) in enumerate(freq.items())]
      heapq.heapify(heap)
      counter = len(heap)
      ...
solution: |
  import heapq
  from collections import Counter

  def huffman(text):
      freq = Counter(text)
      if not freq:
          return {}
      if len(freq) == 1:
          return {next(iter(freq)): "0"}
      heap = [(w, i, {ch: ""}) for i, (ch, w) in enumerate(freq.items())]
      heapq.heapify(heap)
      counter = len(heap)
      while len(heap) > 1:
          w1, _, left = heapq.heappop(heap)
          w2, _, right = heapq.heappop(heap)
          merged = {ch: "0" + code for ch, code in left.items()}
          merged.update({ch: "1" + code for ch, code in right.items()})
          heapq.heappush(heap, (w1 + w2, counter, merged))
          counter += 1
      return heap[0][2]
check: |
  import heapq, random
  from collections import Counter
  def optimal_bits(text):
      h = list(Counter(text).values())
      heapq.heapify(h)
      total = 0
      while len(h) > 1:
          a, b = heapq.heappop(h), heapq.heappop(h)
          total += a + b
          heapq.heappush(h, a + b)
      return total
  def check_text(text):
      codes = huffman(text)
      assert set(codes) == set(text)
      cs = sorted(codes.values())
      for a, b in zip(cs, cs[1:]):
          assert not b.startswith(a), f"Код {a!r} — начало кода {b!r}: код не префиксный"
      bits = sum(len(codes[ch]) for ch in text)
      assert bits == optimal_bits(text), f"Длина {bits} бит, а оптимум {optimal_bits(text)}"
  check_text("абракадабра")
  check_text("ааааааб")
  assert huffman("") == {} and huffman("ааа") == {"а": "0"}
  random.seed(1)
  for _ in range(20):
      check_text("".join(random.choice("абвгдежзик") for _ in range(random.randrange(2, 300))))
  check_text("мама мыла раму " * 50 + "щ")
hints:
  - "Пока в куче больше одного узла: достать два лёгких, приписать `0` ко всем кодам левого и `1` ко всем кодам правого, слить словари и положить узел с суммой весов."
  - "Новому узлу нужен свой номер для разбиения ничьих: `counter`, который растёт после каждого слияния."
explain: |
  Хаффман оптимален среди кодов, где каждый символ кодируется целым числом битов. Арифметическое кодирование и ANS (в zstd) обходят это ограничение и сжимают ещё немного лучше. А gzip сначала заменяет повторы ссылками назад (LZ77), и уже результат кодирует Хаффманом.
```

## Итог
- Префиксный код разбирается без разделителей.
- Хаффман жадно объединяет два самых редких узла; длина кода растёт с редкостью.
- Длина результата в битах — сумма весов всех объединённых узлов.

# Непересекающиеся множества {#dsu}

## Зачем это
«Эти два аккаунта — один человек», «эти два сервера в одной подсети», «эти фото — один и тот же товар». Связи приходят по одной, и надо быстро отвечать, в одной ли группе два элемента. Обход графа на каждый вопрос — слишком дорого. **Система непересекающихся множеств** (DSU, union-find) делает это почти за O(1).

## Как это устроено
Каждая группа — дерево, у каждого элемента ссылка на родителя, у корня — на себя. Корень — «представитель» группы.

- `find(x)` — подняться к корню. **Сжатие путей**: по дороге перевешиваем всех прямо на корень, и следующий `find` будет мгновенным.
- `union(a, b)` — найти корни и подвесить меньшее дерево к большему (**объединение по размеру**), чтобы деревья не вытягивались.

С обеими оптимизациями операция стоит O(α(n)), где α — обратная функция Аккермана: для любых реальных n она не больше 4.

```walk
- code: "parent: 1→1  2→2  3→3  4→4"
  note: Каждый сам себе группа.
- code: "union(1, 2): parent 2→1"
  note: Группы одного размера — подвешиваем 2 к 1.
- code: "union(3, 4): parent 4→3"
  note: То же для 3 и 4.
- code: "union(2, 4): find(2)=1, find(4)=3 → parent 3→1"
  note: Корни разные — объединяем группы, теперь все в одной.
- code: "find(4): 4→3→1, сжатие: 4→1"
  note: Поднялись к корню и перевесили 4 прямо на него.
```

```exercise
id: dsu
type: code
title: Union-find
prompt: |
  Допишите класс `DSU` над элементами `0 … n − 1`:

  - `find(x)` — корень группы, со сжатием путей (без рекурсии: цепочка может быть длинной);
  - `union(a, b)` — объединить группы, меньшую подвесить к большей; вернуть `True`, если группы были разными;
  - `size(x)` — размер группы `x`; атрибут `groups` — сколько групп сейчас.
starter: |
  class DSU:
      def __init__(self, n):
          self.parent = list(range(n))
          self.sz = [1] * n
          self.groups = n

      def find(self, x):
          ...

      def union(self, a, b):
          ...

      def size(self, x):
          return self.sz[self.find(x)]
solution: |
  class DSU:
      def __init__(self, n):
          self.parent = list(range(n))
          self.sz = [1] * n
          self.groups = n

      def find(self, x):
          root = x
          while self.parent[root] != root:
              root = self.parent[root]
          while self.parent[x] != root:
              self.parent[x], x = root, self.parent[x]
          return root

      def union(self, a, b):
          ra, rb = self.find(a), self.find(b)
          if ra == rb:
              return False
          if self.sz[ra] < self.sz[rb]:
              ra, rb = rb, ra
          self.parent[rb] = ra
          self.sz[ra] += self.sz[rb]
          self.groups -= 1
          return True

      def size(self, x):
          return self.sz[self.find(x)]
check: |
  import random, time
  d = DSU(5)
  assert d.union(0, 1) is True and d.union(1, 0) is False
  assert d.union(3, 4) and d.groups == 3
  assert d.find(0) == d.find(1) and d.find(0) != d.find(3)
  assert d.size(4) == 2 and d.size(2) == 1
  d.union(1, 4)
  assert d.size(3) == 4 and d.groups == 2
  n = 200_000
  d = DSU(n)
  d.parent = list(range(-1, n - 1)); d.parent[0] = 0
  d.sz = [1] * n; d.sz[0] = n; d.groups = 1
  assert d.find(n - 1) == 0, "Длинная цепочка: find без рекурсии"
  assert d.parent[n - 1] == 0 and d.parent[n // 2] == 0, "Сжатие путей: после find все на пути смотрят прямо на корень"
  random.seed(3)
  d = DSU(n)
  t = time.perf_counter()
  for _ in range(300_000):
      d.union(random.randrange(n), random.randrange(n))
  assert time.perf_counter() - t < 3, "Слишком медленно"
  roots = {d.find(x) for x in range(n)}
  assert len(roots) == d.groups
hints:
  - "`find` в два прохода: сначала подняться до корня, потом ещё раз пройти тот же путь и каждому поставить `parent = root`."
  - "`union`: найти оба корня; совпали — `False`. Иначе корень меньшей группы подвесить к корню большей, сложить размеры, уменьшить `groups`."
explain: |
  DSU — неочевидно мощная структура: в одну строку `union` она объединяет миллионы элементов. Её используют в алгоритме Краскала (следующий урок), в обработке изображений (связные области), в компиляторах (вывод типов) и в задачах дедупликации, где связи «это одно и то же» приходят потоком.
```

## Итог
- DSU хранит группы деревьями: `find` — корень, `union` — подвесить один корень к другому.
- Сжатие путей и объединение по размеру дают почти O(1) на операцию.
- Ответ «в одной ли группе» — сравнение корней.

# Минимальное остовное дерево {#mst}

## Зачем это
Соединить офисы сетью, проложить кабели между серверами, связать склады дорогами — так, чтобы все были связаны, а суммарная цена была наименьшей. Это **минимальное остовное дерево**, и жадный алгоритм Краскала находит его в несколько строк с DSU.

## Как это устроено
**Краскал**: сортируем все рёбра по цене и идём от дешёвых к дорогим. Ребро берём, если оно соединяет **разные** группы (иначе образует цикл и бесполезно). Группы ведёт DSU. Как только взято V − 1 рёбер — все связаны.

Почему жадность здесь права: самое дешёвое ребро через любой «разрез» графа на две части обязательно есть в каком-то минимальном дереве. Краскал всегда берёт как раз такое.

```python
links = [(4, "склад", "офис"), (1, "офис", "магазин"), (3, "склад", "магазин"), (2, "магазин", "сервер"), (5, "офис", "сервер")]
group = {}
def find(x):
    while group.get(x, x) != x:
        x = group[x]
    return x
total = 0
for cost, a, b in sorted(links):
    ra, rb = find(a), find(b)
    if ra != rb:
        group[ra] = rb
        total += cost
        print("берём", a, "—", b, cost)
    else:
        print("пропускаем", a, "—", b, "(уже связаны)")
print("итого:", total)
```

```exercise
id: kruskal
type: code
title: Самая дешёвая сеть
prompt: |
  Напишите `cheapest_network(n, links)`: узлы `0 … n − 1`, `links` — список `(цена, a, b)`. Вернуть пару `(суммарная цена, список выбранных рёбер)` минимального остовного дерева, рёбра в порядке выбора. Если связать все узлы нельзя — `None`.

  Класс `DSU` из прошлого урока уже есть.
starter: |
  class DSU:
      def __init__(self, n):
          self.parent = list(range(n))
          self.sz = [1] * n

      def find(self, x):
          root = x
          while self.parent[root] != root:
              root = self.parent[root]
          while self.parent[x] != root:
              self.parent[x], x = root, self.parent[x]
          return root

      def union(self, a, b):
          ra, rb = self.find(a), self.find(b)
          if ra == rb:
              return False
          if self.sz[ra] < self.sz[rb]:
              ra, rb = rb, ra
          self.parent[rb] = ra
          self.sz[ra] += self.sz[rb]
          return True

  def cheapest_network(n, links):
      ...
solution: |
  class DSU:
      def __init__(self, n):
          self.parent = list(range(n))
          self.sz = [1] * n

      def find(self, x):
          root = x
          while self.parent[root] != root:
              root = self.parent[root]
          while self.parent[x] != root:
              self.parent[x], x = root, self.parent[x]
          return root

      def union(self, a, b):
          ra, rb = self.find(a), self.find(b)
          if ra == rb:
              return False
          if self.sz[ra] < self.sz[rb]:
              ra, rb = rb, ra
          self.parent[rb] = ra
          self.sz[ra] += self.sz[rb]
          return True

  def cheapest_network(n, links):
      dsu = DSU(n)
      chosen = []
      total = 0
      for cost, a, b in sorted(links):
          if dsu.union(a, b):
              chosen.append((cost, a, b))
              total += cost
              if len(chosen) == n - 1:
                  break
      if len(chosen) != n - 1:
          return None
      return total, chosen
check: |
  import itertools, random, time
  links = [(4, 0, 1), (1, 1, 2), (3, 0, 2), (2, 2, 3), (5, 1, 3)]
  total, chosen = cheapest_network(4, links)
  assert total == 6 and chosen == [(1, 1, 2), (2, 2, 3), (3, 0, 2)], f"Получили {total}, {chosen}"
  assert cheapest_network(3, [(1, 0, 1)]) is None, "Узел 2 не связан"
  assert cheapest_network(1, []) == (0, [])
  def brute(n, links):
      best = None
      for combo in itertools.combinations(links, n - 1):
          p = list(range(n))
          def f(x):
              while p[x] != x: x = p[x]
              return x
          okk = True
          for c, a, b in combo:
              ra, rb = f(a), f(b)
              if ra == rb: okk = False; break
              p[ra] = rb
          if okk:
              s = sum(c for c, _, _ in combo)
              best = s if best is None else min(best, s)
      return best
  random.seed(5)
  for _ in range(25):
      n = random.randrange(2, 7)
      ls = [(random.randrange(1, 20), a, b) for a in range(n) for b in range(a + 1, n) if random.random() < 0.7]
      res = cheapest_network(n, ls)
      want = brute(n, ls)
      assert (res is None and want is None) or (res is not None and res[0] == want), f"n={n}, {ls}: {res} против {want}"
  n = 20_000
  big = [(random.randrange(1, 1000), i, i + 1) for i in range(n - 1)] + [(random.randrange(1, 1000), random.randrange(n), random.randrange(n)) for _ in range(80_000)]
  t = time.perf_counter()
  res = cheapest_network(n, big)
  assert res is not None and len(res[1]) == n - 1
  assert time.perf_counter() - t < 3
hints:
  - "Отсортируйте рёбра по цене (кортежи `(цена, a, b)` так и сортируются) и идите от дешёвых."
  - "Ребро берите, если `dsu.union(a, b)` вернул `True`. Набрали `n − 1` рёбер — готово; не набрали — граф несвязный, `None`."
explain: |
  Краскал стоит O(E log E) — почти всё время уходит на сортировку. Его родственник, алгоритм Прима, растит дерево из одной вершины с кучей, как Дейкстра, и лучше подходит для плотных графов. Остовные деревья применяют и в сетях напрямую: протокол STP в коммутаторах строит остовное дерево, чтобы в сети Ethernet не было петель.
```

## Итог
- Минимальное остовное дерево связывает все вершины с наименьшей суммой рёбер.
- Краскал: рёбра по возрастанию цены, берём те, что соединяют разные группы DSU.
- Время O(E log E), основная работа — сортировка.

# Босс главы: подборки похожих игр {#boss}

Для блока «похожие игры» нужно разбить игры на `k` подборок так, чтобы разные подборки были как можно дальше друг от друга. У каждой игры есть «расстояние» до другой (например, по навыкам и возрасту). Это **кластеризация**, и Краскал решает её почти даром: нужно лишь остановиться, когда групп осталось `k`.

````exercise
id: boss
type: code
boss: true
title: k подборок
prompt: |
  Напишите `cluster(names, distance, k)`:

  - `names` — список игр, `distance(a, b)` — функция расстояния (симметричная, положительная);
  - объединяйте игры Краскалом: пары по возрастанию расстояния (при равенстве — по порядку пары имён), сливайте разные группы, пока групп больше `k`;
  - вернуть пару `(подборки, зазор)`: подборки — список списков имён, внутри — в порядке `names`, а сами подборки — по первому элементу в порядке `names`; зазор — наименьшее расстояние между играми **разных** подборок (если подборка одна — `None`).

  ```python
  pos = {"ладушки": 1, "ку-ку": 2, "прятки": 3, "мяч": 10, "кубики": 11, "песни": 30}
  cluster(list(pos), lambda a, b: abs(pos[a] - pos[b]), 3)
  # ([['ладушки', 'ку-ку', 'прятки'], ['мяч', 'кубики'], ['песни']], 7)
  ```

  Проверка: 400 игр, то есть почти 80 000 пар.
starter: |
  def cluster(names, distance, k):
      n = len(names)
      parent = list(range(n))

      def find(x):
          while parent[x] != x:
              parent[x] = parent[parent[x]]
              x = parent[x]
          return x

      pairs = sorted((distance(names[i], names[j]), i, j) for i in range(n) for j in range(i + 1, n))
      groups = n
      ...
solution: |
  def cluster(names, distance, k):
      n = len(names)
      parent = list(range(n))

      def find(x):
          while parent[x] != x:
              parent[x] = parent[parent[x]]
              x = parent[x]
          return x

      pairs = sorted((distance(names[i], names[j]), i, j) for i in range(n) for j in range(i + 1, n))
      groups = n
      gap = None
      for d, i, j in pairs:
          ri, rj = find(i), find(j)
          if ri == rj:
              continue
          if groups == k:
              gap = d
              break
          parent[max(ri, rj)] = min(ri, rj)
          groups -= 1
      buckets = {}
      for i in range(n):
          buckets.setdefault(find(i), []).append(names[i])
      clusters = sorted(buckets.values(), key=lambda c: names.index(c[0]))
      return clusters, gap
check: |
  import random, time
  pos = {"ладушки": 1, "ку-ку": 2, "прятки": 3, "мяч": 10, "кубики": 11, "песни": 30}
  d = lambda a, b: abs(pos[a] - pos[b])
  got = cluster(list(pos), d, 3)
  assert got == ([["ладушки", "ку-ку", "прятки"], ["мяч", "кубики"], ["песни"]], 7), f"Получили {got}"
  assert cluster(list(pos), d, 1) == ([list(pos)], None)
  assert cluster(list(pos), d, 6) == ([[x] for x in pos], 1)
  assert cluster(list(pos), d, 2)[1] == 19
  random.seed(17)
  names = [f"игра{i}" for i in range(400)]
  centers = [(random.uniform(0, 100), random.uniform(0, 100)) for _ in range(5)]
  pts = {}
  for i, nm in enumerate(names):
      cx, cy = centers[i % 5]
      pts[nm] = (cx + random.gauss(0, 2), cy + random.gauss(0, 2))
  dist = lambda a, b: ((pts[a][0] - pts[b][0]) ** 2 + (pts[a][1] - pts[b][1]) ** 2) ** 0.5
  t = time.perf_counter()
  clusters, gap = cluster(names, dist, 5)
  assert time.perf_counter() - t < 6
  assert len(clusters) == 5 and sum(map(len, clusters)) == 400
  where = {nm: ci for ci, c in enumerate(clusters) for nm in c}
  real = min(dist(a, b) for a in names[:60] for b in names if where[a] != where[b])
  assert gap <= real + 1e-9, "Зазор должен быть наименьшим расстоянием между подборками"
  assert all(len({i % 5 for i in (names.index(nm) for nm in c)}) == 1 for c in clusters) or gap < 5, "Хорошо разделённые облака должны попасть в разные подборки"
  for c in clusters:
      assert [nm for nm in names if nm in set(c)] == c, "Внутри подборки — порядок names"
hints:
  - "Идите по `pairs`; пары внутри одной группы пропускайте. Пока групп больше `k` — сливайте и уменьшайте `groups`."
  - "Когда групп ровно `k`, первая же пара из разных групп и даёт зазор — запомните расстояние и выходите."
  - "Сборка ответа: словарь `корень → список имён`, обходя `names` по порядку; подборки отсортируйте по позиции первого имени."
explain: |
  Такая кластеризация (single-linkage) максимизирует зазор между подборками: доказательство — тот же «обмен», что у Краскала. Её слабость — «цепочки»: две далёкие группы могут слиться через мостик из промежуточных игр. На практике для подборок чаще берут k-средних или кластеризацию эмбеддингов, но идея «объединяй самое близкое» остаётся основой иерархической кластеризации.
````
