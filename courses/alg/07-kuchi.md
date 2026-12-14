---
id: alg-heap
number: 7
title: Кучи и приоритетные очереди
summary: Двоичная куча в массиве, просеивание вверх и вниз, модуль heapq, top-k и слияние отсортированных потоков, медиана на двух кучах, таймеры. Босс — планировщик задач с приоритетами.
part: structures
---

Очередь отдаёт того, кто пришёл раньше. А если важнее не порядок прихода, а **срочность**: ближайший таймер, самая важная задача, самый дешёвый путь? Для этого нужна приоритетная очередь, и почти всегда её делают на **куче**. На кучах работают таймеры в asyncio, приоритеты в Celery и RabbitMQ, алгоритм Дейкстры, планировщики ОС и `ORDER BY … LIMIT` в базах данных.

# Куча: дерево в массиве {#idea}

## Зачем это
Отсортированный список отдаёт минимум за O(1), но вставка в него — O(n). Неотсортированный — наоборот. Куча даёт золотую середину: и вставка, и извлечение минимума за O(log n). Этого хватает, чтобы держать порядок в потоке из миллионов событий.

## Как это устроено
**Двоичная куча** (min-heap) — двоичное дерево, где каждый родитель не больше своих детей. Значит, минимум всегда в корне. Больше никакого порядка нет: братья и разные ветки могут идти как угодно.

Дерево заполняется по уровням слева направо, без дыр, поэтому его хранят прямо в массиве, без ссылок:

| что | индекс |
|---|---|
| корень | 0 |
| дети узла i | 2i + 1 и 2i + 2 |
| родитель узла i | (i − 1) // 2 |

Высота такого дерева — log₂ n: в куче из миллиона элементов всего 20 уровней.

Пройдите вставки и извлечения. Следите сразу за деревом и массивом: это одно и то же.

```viz
widget: heap
title: Куча на массиве
ops: [5, 3, 8, 1, 9, 2, 7, pop, pop]
```

```exercise
id: parent-index
type: number
title: Где родитель
prompt: |
  Куча хранится в массиве. Узел лежит в ячейке с индексом 41. В какой ячейке лежит его **дедушка** (родитель родителя)?
answer: 9
tolerance: 0
verify: |
  i = 41
  parent = (i - 1) // 2
  print((parent - 1) // 2)
explain: |
  Родитель: (41 − 1) // 2 = 20. Его родитель: (20 − 1) // 2 = 9. Никаких ссылок не хранится — только арифметика индексов, поэтому куча компактна и дружит с кэшем процессора.
```

## Итог
- В min-куче родитель не больше детей, минимум в корне.
- Куча хранится в массиве: дети `2i + 1`, `2i + 2`, родитель `(i − 1) // 2`.
- Высота — log₂ n, отсюда O(log n) на операции.

# Просеивание вверх и вниз {#ops}

## Зачем это
Две операции — и вся куча готова. Написав их сами один раз, вы будете понимать, почему `heapq` работает быстро, и сможете сделать кучу с нестандартным порядком, когда понадобится.

## Как это устроено
**Вставка**: кладём элемент в конец массива и **просеиваем вверх** (sift up): пока он меньше родителя, меняем их местами. Не больше log n обменов.

**Извлечение минимума**: забираем корень, на его место ставим последний элемент и **просеиваем вниз** (sift down): пока он больше меньшего из детей, меняем его с этим ребёнком. Тоже не больше log n обменов.

```walk
- code: "[1, 3, 2, 5, 9, 8, 7]"
  note: Куча. Хотим извлечь минимум 1.
- code: "[7, 3, 2, 5, 9, 8]"
  note: Корень забрали, последний элемент 7 поставили в корень.
- code: "[2, 3, 7, 5, 9, 8]"
  note: Дети 7 — это 3 и 2. Меньший 2, меняем.
- code: "[2, 3, 7, 5, 9, 8]"
  note: У 7 теперь один ребёнок 8. 7 меньше — куча восстановлена. Отдаём 1.
```

```exercise
id: min-heap
type: code
title: Своя куча
prompt: |
  Допишите класс `MinHeap`: `push(x)`, `pop()` (вернуть и удалить минимум), `peek()` (минимум без удаления), `len(h)`.

  Модуль `heapq` и сортировку не используйте. Проверка делает 100 000 операций.
starter: |
  class MinHeap:
      def __init__(self):
          self.a = []

      def __len__(self):
          return len(self.a)

      def peek(self):
          return self.a[0]

      def push(self, x):
          a = self.a
          a.append(x)
          i = len(a) - 1
          ...  # просеять вверх

      def pop(self):
          a = self.a
          top = a[0]
          last = a.pop()
          if a:
              a[0] = last
              ...  # просеять вниз
          return top
solution: |
  class MinHeap:
      def __init__(self):
          self.a = []

      def __len__(self):
          return len(self.a)

      def peek(self):
          return self.a[0]

      def push(self, x):
          a = self.a
          a.append(x)
          i = len(a) - 1
          while i > 0:
              p = (i - 1) // 2
              if a[i] >= a[p]:
                  break
              a[i], a[p] = a[p], a[i]
              i = p

      def pop(self):
          a = self.a
          top = a[0]
          last = a.pop()
          if a:
              a[0] = last
              i, n = 0, len(a)
              while True:
                  smallest = i
                  for c in (2 * i + 1, 2 * i + 2):
                      if c < n and a[c] < a[smallest]:
                          smallest = c
                  if smallest == i:
                      break
                  a[i], a[smallest] = a[smallest], a[i]
                  i = smallest
          return top
check: |
  import random, time
  h = MinHeap()
  for x in [5, 3, 8, 1, 9, 2]:
      h.push(x)
  assert h.peek() == 1 and len(h) == 6
  got = [h.pop() for _ in range(6)]
  assert got == [1, 2, 3, 5, 8, 9], f"Извлечения должны идти по возрастанию, получили {got}"
  assert len(h) == 0
  random.seed(4)
  ref = []
  for _ in range(2000):
      if ref and random.random() < 0.4:
          m = min(ref); ref.remove(m)
          assert h.pop() == m
      else:
          x = random.randrange(100); ref.append(x); h.push(x)
  for i in range(len(h.a)):
      for c in (2 * i + 1, 2 * i + 2):
          if c < len(h.a):
              assert h.a[i] <= h.a[c], "Нарушено свойство кучи: родитель больше ребёнка"
  t = time.perf_counter()
  h = MinHeap()
  for i in range(50_000):
      h.push((i * 7919) % 50_000)
  out = [h.pop() for _ in range(50_000)]
  assert out == list(range(50_000))
  assert time.perf_counter() - t < 3, "Слишком медленно: операции должны быть O(log n)"
  assert "heapq" not in SOURCE and "sort" not in SOURCE, "Без heapq и сортировки"
hints:
  - "Вверх: пока `i > 0` и `a[i] < a[(i - 1) // 2]`, меняйте с родителем и переходите к нему."
  - "Вниз: найдите меньшего из `i` и его детей `2i + 1`, `2i + 2` (если они есть). Если это сам `i` — стоп, иначе обмен и спуск."
explain: |
  Пирамидальная сортировка (heapsort) — это ровно наша куча: n раз `push`, n раз `pop`, итого O(n log n) без дополнительной памяти, если строить кучу прямо в исходном массиве. Её используют как запасной вариант в introsort, когда быстрая сортировка уходит в худший случай.
```

## Итог
- Вставка: в конец и просеять вверх. Извлечение: последний в корень и просеять вниз.
- Обе операции O(log n), взгляд на минимум O(1).
- Куча частично упорядочена: этого хватает для приоритетов и дёшево поддерживать.

# Модуль heapq {#heapq}

## Зачем это
В работе кучу пишут не руками, а через `heapq`: он написан на C и работает с обычным списком. Важно знать его приёмы: кортежи-приоритеты, max-куча через минус, `heapify` за O(n), и задачи «top-k» и «слить отсортированные потоки», которые встречаются постоянно.

## Как это устроено
- `heapq.heappush(a, x)`, `heapq.heappop(a)` — операции над списком `a`;
- `heapq.heapify(a)` — превратить список в кучу за **O(n)**, быстрее, чем n вставок;
- элементы — часто кортежи `(приоритет, номер, данные)`: сравнение идёт по первому полю, номер разбивает ничьи, и до сравнения данных (которые могут не сравниваться) дело не доходит;
- max-куча — храните `-приоритет`;
- `heapq.nsmallest(k, xs)`, `nlargest` — top-k за O(n log k).

```python
import heapq

tasks = []
heapq.heappush(tasks, (2, 1, "отправить письмо"))
heapq.heappush(tasks, (1, 2, "списать оплату"))
heapq.heappush(tasks, (2, 3, "пересчитать рейтинг"))
while tasks:
    prio, _, name = heapq.heappop(tasks)
    print(prio, name)

scores = [40, 95, 12, 77, 88, 63]
print("три лучших:", heapq.nlargest(3, scores))
```

**Top-k**: чтобы найти k самых больших из миллиона, держат min-кучу размера k. Новый элемент больше минимума кучи — заменяет его. Память O(k), время O(n log k). Так считают «топ-10 страниц» по логам, не сортируя все строки.

```exercise
id: top-pages
type: code
title: Самые посещаемые страницы
prompt: |
  Напишите `top_pages(log, k)`: `log` — список адресов страниц (с повторами). Вернуть `k` самых частых в виде списка пар `(адрес, сколько)`, от частых к редким; при равенстве — по алфавиту.

  Посчитайте частоты через `Counter`, а выберите top-k через `heapq` (`nsmallest` с ключом или своя куча размера k).
starter: |
  import heapq
  from collections import Counter

  def top_pages(log, k):
      counts = Counter(log)
      ...
solution: |
  import heapq
  from collections import Counter

  def top_pages(log, k):
      counts = Counter(log)
      return heapq.nsmallest(k, counts.items(), key=lambda item: (-item[1], item[0]))
check: |
  import random
  log = ["/", "/games", "/", "/about", "/games", "/", "/pay"]
  assert top_pages(log, 2) == [("/", 3), ("/games", 2)], f"Получили {top_pages(log, 2)}"
  assert top_pages(log, 4) == [("/", 3), ("/games", 2), ("/about", 1), ("/pay", 1)], "При равенстве — по алфавиту"
  assert top_pages([], 3) == []
  random.seed(1)
  big = [f"/p{random.randrange(300)}" for _ in range(20_000)]
  from collections import Counter as C
  want = sorted(C(big).items(), key=lambda it: (-it[1], it[0]))[:10]
  assert top_pages(big, 10) == want
  assert "heap" in SOURCE.replace("import heapq", "")
  assert "sorted(" not in SOURCE and ".sort(" not in SOURCE and "most_common" not in SOURCE, "Выбор top-k — через кучу"
hints:
  - "`heapq.nsmallest(k, iterable, key=...)` берёт k «самых маленьких» по ключу."
  - "Ключ `(-сколько, адрес)`: большие частоты становятся маленькими числами, а при равенстве сравнивается адрес."
explain: |
  `Counter.most_common(k)` внутри делает то же самое: `heapq.nlargest`. На 20 000 строк разница не видна, а на логе в миллиард строк сортировка всех частот против кучи на 10 элементов — это минуты против секунд и гигабайты против килобайт.
```

**Слияние отсортированных потоков**: у каждого из k серверов свой лог, отсортированный по времени. Нужен общий лог. Кладём в кучу первый элемент каждого потока; достаём минимальный, на его место кладём следующий из того же потока. O(N log k) для N записей всего.

```exercise
id: merge-logs
type: code
title: Слить логи серверов
prompt: |
  Напишите `merge_logs(logs)`: `logs` — список списков записей `(время, текст)`, каждый отсортирован по времени. Вернуть один общий список, отсортированный по времени. При равном времени раньше идёт запись из сервера с меньшим номером.

  Через кучу из k элементов, без `sorted`, `.sort` и `heapq.merge`.
starter: |
  import heapq

  def merge_logs(logs):
      heap = []
      for s, log in enumerate(logs):
          if log:
              heapq.heappush(heap, (log[0][0], s, 0))
      out = []
      ...
      return out
solution: |
  import heapq

  def merge_logs(logs):
      heap = []
      for s, log in enumerate(logs):
          if log:
              heapq.heappush(heap, (log[0][0], s, 0))
      out = []
      while heap:
          _, s, i = heapq.heappop(heap)
          out.append(logs[s][i])
          if i + 1 < len(logs[s]):
              heapq.heappush(heap, (logs[s][i + 1][0], s, i + 1))
      return out
check: |
  import random, time
  a = [(1, "a1"), (5, "a5")]
  b = [(2, "b2"), (5, "b5"), (9, "b9")]
  c = []
  assert merge_logs([a, b, c]) == [(1, "a1"), (2, "b2"), (5, "a5"), (5, "b5"), (9, "b9")]
  assert merge_logs([]) == [] and merge_logs([[], []]) == []
  random.seed(3)
  logs = [[(t, f"s{s}") for t in sorted(random.sample(range(100_000), 5_000))] for s in range(20)]
  t0 = time.perf_counter()
  got = merge_logs(logs)
  assert time.perf_counter() - t0 < 3
  want = sorted((rec for s, log in enumerate(logs) for rec in log), key=lambda r: (r[0], int(r[1][1:])))
  assert got == want
  assert "sorted(" not in SOURCE and ".sort(" not in SOURCE and "merge(" not in SOURCE.replace("merge_logs(", "")
hints:
  - "В куче лежат тройки `(время, номер сервера, номер записи)`: номер сервера разбивает ничьи."
  - "Достали тройку — добавьте запись в ответ и, если у этого сервера есть следующая, положите её тройку в кучу."
explain: |
  Это сердце внешней сортировки: базы данных и Spark сортируют данные больше памяти кусками, пишут отсортированные куски на диск и потом сливают их такой кучей. Так же работает слияние сегментов в LSM-деревьях (RocksDB, Cassandra) и в Elasticsearch.
```

## Итог
- `heapq` работает с обычным списком; `heapify` за O(n).
- Приоритет — кортеж `(приоритет, номер, данные)`; max-куча — через минус.
- Top-k — куча размера k, O(n log k). Слияние k потоков — куча из k головных элементов.

# Медиана на двух кучах {#median}

## Зачем это
Среднее время ответа обманывает: один запрос на 30 секунд портит среднее тысячи быстрых. Поэтому в мониторинге смотрят **медиану** и перцентили. Как поддерживать медиану потока, не сортируя всё на каждом шаге? Двумя кучами.

## Как это устроено
Делим числа на две половины:

- **нижняя** — max-куча (храним с минусом): в корне самое большое из маленьких;
- **верхняя** — min-куча: в корне самое маленькое из больших.

Держим размеры равными или нижнюю на один больше. Тогда медиана — корень нижней (нечётное количество) или среднее двух корней (чётное). Новое число: кладём в нижнюю, переносим её максимум в верхнюю, и если верхняя стала больше, переносим её минимум обратно. Каждая операция O(log n).

```python
import statistics

times = [120, 95, 30_000, 110, 105, 98, 101]
print("среднее:", round(statistics.mean(times)), "мс")
print("медиана:", statistics.median(times), "мс")
```

```exercise
id: running-median
type: code
title: Медиана потока
prompt: |
  Напишите класс `MedianTracker`: `add(x)` — добавить число, `median()` — медиана всех добавленных (для чётного количества — среднее двух средних). Обе операции не дольше O(log n): проверка добавляет 50 000 чисел и спрашивает медиану после каждого.
starter: |
  import heapq

  class MedianTracker:
      def __init__(self):
          self.low = []    # max-куча: числа с минусом
          self.high = []   # min-куча

      def add(self, x):
          ...

      def median(self):
          ...
solution: |
  import heapq

  class MedianTracker:
      def __init__(self):
          self.low = []
          self.high = []

      def add(self, x):
          heapq.heappush(self.low, -x)
          heapq.heappush(self.high, -heapq.heappop(self.low))
          if len(self.high) > len(self.low):
              heapq.heappush(self.low, -heapq.heappop(self.high))

      def median(self):
          if len(self.low) > len(self.high):
              return -self.low[0]
          return (-self.low[0] + self.high[0]) / 2
check: |
  import random, statistics, time
  m = MedianTracker()
  got = []
  for x in [5, 15, 1, 3]:
      m.add(x); got.append(m.median())
  assert got == [5, 10, 5, 4], f"Ожидали [5, 10, 5, 4], получили {got}"
  random.seed(6)
  m = MedianTracker()
  xs = []
  for _ in range(500):
      x = random.randrange(-50, 50)
      m.add(x); xs.append(x)
      assert m.median() == statistics.median(xs)
  m = MedianTracker()
  t = time.perf_counter()
  for i in range(50_000):
      m.add((i * 7919) % 10_007)
      m.median()
  assert time.perf_counter() - t < 2, "Слишком медленно"
hints:
  - "Порядок в `add`: положить `-x` в `low`; перенести максимум `low` в `high`; если `high` длиннее — вернуть её минимум в `low`."
  - "Максимум нижней кучи — `-self.low[0]`, минимум верхней — `self.high[0]`."
explain: |
  В настоящем мониторинге (Prometheus, VictoriaMetrics) медиану и p99 считают приближённо — гистограммами или скетчами вроде t-digest: памяти нужно в тысячи раз меньше, а точность в пределах процента. Две кучи — точный способ, когда данных не слишком много.
```

## Итог
- Медиана устойчива к выбросам, среднее — нет.
- Две кучи: max-куча для нижней половины, min-куча для верхней; корни дают медиану.
- Добавление O(log n), медиана O(1).

# Таймеры и отложенные задачи {#timers}

## Зачем это
«Отправить напоминание через 3 дня», «повторить запрос через 30 секунд», «закрыть сессию после часа бездействия»: у сервера миллионы таких таймеров. Цикл событий asyncio, Celery `eta`/`countdown` и планировщики в ядре ОС держат их в куче по времени срабатывания.

## Как это устроено
Куча из `(время_срабатывания, номер, задача)`. Цикл событий смотрит на корень: если его время наступило — снимает и выполняет, иначе спит ровно до этого времени. Отмена таймера — часто «ленивая»: задачу помечают отменённой, а из кучи она уйдёт, когда дойдёт её очередь.

```python
import heapq

timers = []
for seq, (at, what) in enumerate([(30, "повторить запрос"), (5, "пинг"), (3600, "закрыть сессию"), (5, "метрики")]):
    heapq.heappush(timers, (at, seq, what))

for now in [0, 5, 31, 4000]:
    while timers and timers[0][0] <= now:
        at, _, what = heapq.heappop(timers)
        print(f"t={now}: {what} (было назначено на {at})")
```

```exercise
id: timers
type: code
title: Таймеры с отменой
prompt: |
  Напишите класс `Timers`:

  - `add(at, name)` — завести таймер на момент `at`; вернуть номер таймера (0, 1, 2, …);
  - `cancel(timer_id)` — отменить таймер (O(1), ленивая отмена);
  - `due(now)` — вернуть имена всех неотменённых таймеров с `at <= now` в порядке срабатывания (при равном `at` — в порядке заведения) и убрать их.
starter: |
  import heapq

  class Timers:
      def __init__(self):
          self.heap = []
          self.cancelled = set()
          self.next_id = 0

      def add(self, at, name):
          ...

      def cancel(self, timer_id):
          ...

      def due(self, now):
          ...
solution: |
  import heapq

  class Timers:
      def __init__(self):
          self.heap = []
          self.cancelled = set()
          self.next_id = 0

      def add(self, at, name):
          tid = self.next_id
          self.next_id += 1
          heapq.heappush(self.heap, (at, tid, name))
          return tid

      def cancel(self, timer_id):
          self.cancelled.add(timer_id)

      def due(self, now):
          out = []
          while self.heap and self.heap[0][0] <= now:
              at, tid, name = heapq.heappop(self.heap)
              if tid in self.cancelled:
                  self.cancelled.discard(tid)
              else:
                  out.append(name)
          return out
check: |
  t = Timers()
  a = t.add(30, "повтор")
  b = t.add(5, "пинг")
  c = t.add(5, "метрики")
  d = t.add(100, "сессия")
  assert (a, b, c, d) == (0, 1, 2, 3)
  assert t.due(4) == []
  assert t.due(5) == ["пинг", "метрики"], "При равном времени — в порядке заведения"
  t.cancel(a)
  assert t.due(50) == [], "Отменённый таймер не срабатывает"
  e = t.add(60, "письмо")
  assert t.due(1000) == ["письмо", "сессия"]
  assert t.due(2000) == [] and t.heap == []
  t = Timers()
  ids = [t.add(i % 100, f"t{i}") for i in range(20_000)]
  for i in ids[::2]:
      t.cancel(i)
  assert len(t.due(99)) == 10_000
hints:
  - "`add`: положите в кучу `(at, номер, name)` и увеличьте счётчик."
  - "`due`: пока корень кучи созрел — снимайте; отменённые пропускайте, остальные — в ответ."
explain: |
  Ленивая отмена — частый приём: удалить из середины кучи дорого, а пометить дёшево. Минус — отменённые таймеры занимают память, пока не дойдёт очередь. Поэтому asyncio чистит кучу целиком, когда отменённых становится больше половины.
```

## Итог
- Таймеры — куча по времени срабатывания; цикл событий спит до времени корня.
- Номер в кортеже сохраняет порядок для равных времён.
- Ленивая отмена: пометить сейчас, выбросить при извлечении.

# Босс главы: планировщик задач {#boss}

Очередь Celery с приоритетами и несколькими воркерами — это две кучи: ожидающие задачи по приоритету и занятые воркеры по времени освобождения. Соберём такой планировщик и прогоним через него день работы.

````exercise
id: boss
type: code
boss: true
title: Воркеры и приоритеты
prompt: |
  Напишите `schedule(tasks, workers)`. `tasks` — список кортежей `(имя, когда_пришла, длительность, приоритет)`, отсортированный по времени прихода; `workers` — число воркеров с номерами `0 … workers − 1`.

  Правила:

  - в любой момент, когда есть свободный воркер и ожидающая задача, свободный воркер с **меньшим номером** берёт задачу с **меньшим приоритетом** (1 важнее 2); при равном приоритете — пришедшую раньше, при равенстве и этого — стоящую раньше в списке;
  - воркер, закончивший задачу в момент t, в этот же момент может взять новую; задача, пришедшая в момент t, тоже может начаться в t;
  - вернуть словарь `имя → (воркер, время_начала)`.

  ```python
  tasks = [("a", 0, 5, 2), ("b", 0, 3, 1), ("c", 1, 2, 1), ("d", 2, 1, 3)]
  schedule(tasks, 1)
  # {'b': (0, 0), 'c': (0, 3), 'a': (0, 5), 'd': (0, 10)}
  ```

  Проверка гоняет 60 000 задач на 8 воркерах.
starter: |
  import heapq

  def schedule(tasks, workers):
      free = list(range(workers))   # куча номеров свободных воркеров
      busy = []                     # куча (когда освободится, воркер)
      waiting = []                  # куча (приоритет, пришла, номер в списке, имя, длительность)
      result = {}
      i, now = 0, 0
      while i < len(tasks) or waiting:
          # 1. освободить воркеров, закончивших к моменту now
          # 2. принять в waiting задачи, пришедшие к now
          # 3. раздавать задачи, пока есть свободные воркеры и ожидающие задачи
          # 4. сдвинуть now к ближайшему событию
          break  # уберите, когда допишете шаги
      return result
solution: |
  import heapq

  def schedule(tasks, workers):
      free = list(range(workers))
      busy = []
      waiting = []
      result = {}
      i, now = 0, 0
      while i < len(tasks) or waiting:
          while busy and busy[0][0] <= now:
              _, w = heapq.heappop(busy)
              heapq.heappush(free, w)
          while i < len(tasks) and tasks[i][1] <= now:
              name, came, dur, prio = tasks[i]
              heapq.heappush(waiting, (prio, came, i, name, dur))
              i += 1
          while free and waiting:
              prio, came, idx, name, dur = heapq.heappop(waiting)
              w = heapq.heappop(free)
              result[name] = (w, now)
              heapq.heappush(busy, (now + dur, w))
          events = []
          if busy:
              events.append(busy[0][0])
          if i < len(tasks):
              events.append(tasks[i][1])
          if not events:
              break
          now = max(now, min(events))
      return result
check: |
  import random, time

  def reference(tasks, workers):
      end = max(t[1] for t in tasks) + sum(t[2] for t in tasks) + 1
      free_at = [0] * workers
      waiting, res, i = [], {}, 0
      for now in range(end + 1):
          while i < len(tasks) and tasks[i][1] == now:
              waiting.append((tasks[i][3], tasks[i][1], i))
              i += 1
          waiting.sort()
          for w in range(workers):
              if free_at[w] <= now and waiting:
                  prio, came, idx = waiting.pop(0)
                  name, _, dur, _ = tasks[idx]
                  res[name] = (w, now)
                  free_at[w] = now + dur
      return res

  tasks = [("a", 0, 5, 2), ("b", 0, 3, 1), ("c", 1, 2, 1), ("d", 2, 1, 3)]
  got = schedule(tasks, 1)
  assert got == {"b": (0, 0), "c": (0, 3), "a": (0, 5), "d": (0, 10)}, f"Получили {got}"
  got = schedule(tasks, 2)
  assert got == {"b": (0, 0), "a": (1, 0), "c": (0, 3), "d": (0, 5)}, f"Два воркера: {got}"
  assert schedule([], 3) == {}
  assert schedule([("x", 10, 1, 1)], 2) == {"x": (0, 10)}, "Задача приходит позже — время прыгает к ней"
  random.seed(11)
  for trial in range(40):
      n = random.randrange(1, 25)
      came = sorted(random.randrange(0, 30) for _ in range(n))
      tasks = [(f"t{k}", came[k], random.randrange(1, 8), random.randrange(1, 4)) for k in range(n)]
      w = random.randrange(1, 4)
      assert schedule(tasks, w) == reference(tasks, w), f"Расхождение на {tasks} при {w} воркерах"
  big = []
  t = 0
  for k in range(60_000):
      t += random.randrange(0, 3)
      big.append((f"j{k}", t, random.randrange(1, 15), random.randrange(1, 6)))
  t0 = time.perf_counter()
  res = schedule(big, 8)
  assert time.perf_counter() - t0 < 3, "Слишком медленно: нужны кучи, а не сортировки на каждом шаге"
  assert len(res) == 60_000
hints:
  - "Один проход цикла: освободить воркеров, у которых `busy[0][0] <= now`; принять пришедшие к `now` задачи в `waiting`; раздать задачи, пока есть и свободные, и ожидающие."
  - "Потом сдвинуть время к ближайшему событию: освобождение воркера `busy[0][0]` или приход следующей задачи `tasks[i][1]`."
  - "В `waiting` кортеж `(приоритет, пришла, номер, …)` сам даёт нужный порядок; в `free` — номера воркеров, меньший берётся первым."
explain: |
  Это дискретно-событийная симуляция: время не идёт по тикам, а прыгает к следующему событию, поэтому 60 000 задач считаются за доли секунды, даже если они растянуты на годы. Такой симулятор полезен в жизни: прогнать журнал вчерашних задач и посмотреть, сколько воркеров нужно, чтобы срочные задачи ждали не дольше минуты. К этому вернёмся в учебнике про высокие нагрузки.
````
