---
id: alg-search
number: 2
title: Массивы и поиск
summary: Что быстро и что медленно в списке, бинарный поиск и его границы, модуль bisect, поиск по ответу, два указателя и скользящее окно. Босс — быстрые запросы к журналу событий.
part: basics
---

Найти нужное — самая частая операция в программах. Перебрать всё подряд — O(n) — работает всегда, но если данные **упорядочены**, можно найти что угодно среди миллиона за двадцать шагов. В этой главе — бинарный поиск и его родственники, а ещё два приёма, которые превращают квадратичные решения в линейные: два указателя и скользящее окно.

# Список изнутри {#arrays}

## Зачем это
Чтобы выбирать быстрые операции, нужно знать, как список устроен в памяти. Тогда понятно, почему `lst[500000]` мгновенно, а `lst.insert(0, x)` на большом списке тормозит.

## Как это устроено
Список Python — это **массив**: непрерывный кусок памяти, где подряд лежат ссылки на элементы. Адрес i-го элемента вычисляется одной формулой: начало + i × размер ссылки. Отсюда стоимость операций:

| Операция | Сложность | Почему |
|---|---|---|
| `lst[i]`, `lst[i] = x` | O(1) | адрес считается формулой |
| `lst.append(x)`, `lst.pop()` | O(1) амортизированно | работа в конце |
| `lst.insert(0, x)`, `lst.pop(0)` | O(n) | сдвинуть все элементы |
| `x in lst`, `lst.index(x)` | O(n) | перебор подряд |
| `lst[a:b]` | O(b − a) | копирование среза |
| `min`, `max`, `sum` | O(n) | один проход |
| `lst.sort()` | O(n log n) | сортировка |

```exercise
id: list-costs
type: quiz
title: Что медленно
prompt: "В обработчике Celery очередь задач хранится в списке: новые добавляются `queue.append(task)`, а следующая берётся `queue.pop(0)`. В очереди бывает до 100 000 задач. Что не так?"
options:
  - Всё в порядке, обе операции O(1)
  - "`pop(0)` сдвигает все элементы — O(n) на каждую задачу, O(n²) на всю очередь; нужен collections.deque"
  - "`append` медленный, надо вставлять в начало"
  - Списки нельзя использовать для чисел больше 65 535
answer: 1
explain: |
  `pop(0)` убирает первый элемент и сдвигает все остальные на место левее. 100 000 задач — 5 миллиардов сдвигов на всю очередь. `deque.popleft()` — O(1): двусторонняя очередь устроена как цепочка блоков, а не один сплошной массив.
```

## Итог
- Список — массив: доступ по индексу O(1), работа в конце O(1).
- Вставка и удаление в начале или середине — O(n), поиск значения — O(n).
- Для очереди — `deque`, для проверки «есть ли» — множество.

# Бинарный поиск {#binary}

## Зачем это
Если данные отсортированы, искать можно не подряд, а «делить пополам»: как в словаре, который открывают посередине. Каждый шаг отбрасывает половину кандидатов, поэтому миллион элементов — это 20 шагов, а миллиард — 30. На этой идее работают индексы баз данных, `git bisect` и поиск по отсортированным журналам.

## Как это устроено
Храним границы кандидатов `lo` и `hi`. Смотрим на середину:

- середина равна искомому — нашли;
- середина меньше — ответ правее, `lo = mid + 1`;
- середина больше — ответ левее, `hi = mid - 1`.

Если `lo > hi`, кандидатов нет. Пройдите по шагам, вписывая разные числа, в том числе те, которых нет в массиве.

```viz
widget: bsearch
title: Бинарный поиск
targets: [72, 5, 104, 50]
```

Число шагов — сколько раз n можно поделить пополам до единицы: log₂ n. Перебор подряд в среднем проверяет половину массива.

```exercise
id: bsearch
type: code
title: Свой бинарный поиск
prompt: |
  Напишите `bsearch(arr, x)`: `arr` отсортирован по возрастанию. Верните индекс `x` в `arr` или `-1`, если его нет.

  Проверка подсчитает, сколько раз вы обратились к элементам массива: на миллионе элементов должно хватить 25 обращений. Не используйте `in`, `index` и модуль `bisect` — только сравнения с элементами.
starter: |
  def bsearch(arr, x):
      ...
solution: |
  def bsearch(arr, x):
      lo, hi = 0, len(arr) - 1
      while lo <= hi:
          mid = (lo + hi) // 2
          v = arr[mid]
          if v == x:
              return mid
          if v < x:
              lo = mid + 1
          else:
              hi = mid - 1
      return -1
check: |
  class Counted(list):
      reads = 0
      def __getitem__(self, i):
          Counted.reads += 1
          return list.__getitem__(self, i)
      def __contains__(self, x):
          raise AssertionError("Не используйте `in`: только сравнения с элементами")
      def index(self, *a):
          raise AssertionError("Не используйте index()")
  arr = [1, 3, 4, 7, 9, 11, 15]
  for i, v in enumerate(arr):
      assert bsearch(arr, v) == i, f"bsearch({arr}, {v}) должен вернуть {i}, получили {bsearch(arr, v)}"
  for x in [0, 2, 8, 16]:
      assert bsearch(arr, x) == -1, f"{x} нет в массиве"
  assert bsearch([], 5) == -1
  assert bsearch([5], 5) == 0
  big = Counted(range(0, 2_000_000, 2))
  for x in [0, 1_999_998, 777_776, 777_777, -5]:
      Counted.reads = 0
      got = bsearch(big, x)
      want = x // 2 if x % 2 == 0 and 0 <= x < 2_000_000 else -1
      assert got == want, f"bsearch(big, {x}): ждали {want}, получили {got}"
      assert Counted.reads <= 25, f"Для {x} понадобилось {Counted.reads} обращений — это не бинарный поиск"
hints:
  - "Цикл `while lo <= hi`, середина `mid = (lo + hi) // 2`."
  - "Не забудьте сдвигать границу за середину: `lo = mid + 1` или `hi = mid - 1`, иначе цикл может не кончиться."
explain: |
  Бинарный поиск знаменит ошибками: в первой публикации он появился в 1946 году, а версия без ошибок — только в 1962-м. Главные ловушки — бесконечный цикл, когда граница не сдвигается (`lo = mid` вместо `mid + 1`), и выход за границы на пустом массиве. В Python для этого есть готовый модуль `bisect` — о нём в следующем уроке.
```

```exercise
id: log-steps
type: number
title: Сколько шагов на миллиард
prompt: Сколько сравнений в худшем случае понадобится бинарному поиску в отсортированном массиве из миллиарда (10⁹) элементов?
answer: 30
tolerance: 0
verify: |
  import math
  print(math.floor(math.log2(1e9)) + 1)
hints:
  - "2¹⁰ ≈ 1000, значит 2³⁰ ≈ 10⁹."
explain: |
  Каждый шаг делит кандидатов пополам: 10⁹ → 5·10⁸ → … → 1 за 30 шагов. Поэтому индекс в базе данных (родственник бинарного поиска) находит строку среди миллиарда за несколько чтений с диска, а без индекса пришлось бы читать всю таблицу.
```

## Итог
- Бинарный поиск работает только на упорядоченных данных и делает log₂ n шагов.
- Границы `lo` и `hi` всегда сдвигаются за середину, иначе цикл не кончится.
- Миллион — 20 шагов, миллиард — 30.

# Границы и bisect {#bisect}

## Зачем это
Часто нужно не «есть ли x», а «где первый элемент не меньше x» или «сколько элементов в диапазоне». Это та же идея деления пополам, но ищем **границу**. В Python для этого есть модуль `bisect`. А ещё бинарным поиском можно искать не в массиве, а **ответ задачи**, если он монотонный.

## Как это устроено
```python
from bisect import bisect_left, bisect_right, insort

ages = [1, 2, 2, 2, 3, 5, 8]
print(bisect_left(ages, 2))    # 1 — первая позиция, куда можно вставить 2 (перед всеми двойками)
print(bisect_right(ages, 2))   # 4 — последняя позиция (после всех двоек)
print(bisect_right(ages, 2) - bisect_left(ages, 2))   # 3 — сколько двоек
insort(ages, 4)                # вставить, сохранив порядок
print(ages)
```

Запомнить легко: `bisect_left(a, x)` — сколько элементов **меньше** x; `bisect_right(a, x)` — сколько **не больше** x. Отсюда число элементов в диапазоне [lo, hi]: `bisect_right(a, hi) - bisect_left(a, lo)`.

**Поиск по ответу.** Задача: курьеру нужно развезти посылки (их веса в порядке маршрута) за `days` дней, каждый день — подряд идущие посылки. Какая минимальная грузоподъёмность машины? Если грузоподъёмность C подходит, то подходит и любая большая — ответ монотонный. Значит, его можно искать бинарным поиском между «самая тяжёлая посылка» и «все посылки разом», проверяя каждого кандидата жадным проходом.

```exercise
id: in-range
type: code
title: Сколько в диапазоне
prompt: |
  Напишите `count_between(sorted_values, lo, hi)`: сколько элементов отсортированного списка лежит в отрезке `[lo, hi]` (включая границы). Используйте `bisect`: проверка вызовет функцию 10 000 раз на списке из 100 000 элементов.
starter: |
  from bisect import bisect_left, bisect_right

  def count_between(sorted_values, lo, hi):
      ...
solution: |
  from bisect import bisect_left, bisect_right

  def count_between(sorted_values, lo, hi):
      if lo > hi:
          return 0
      return bisect_right(sorted_values, hi) - bisect_left(sorted_values, lo)
check: |
  import time, random
  a = [1, 2, 2, 2, 3, 5, 8]
  assert count_between(a, 2, 2) == 3
  assert count_between(a, 2, 5) == 5
  assert count_between(a, 4, 4) == 0
  assert count_between(a, 0, 100) == 7
  assert count_between(a, 6, 3) == 0, "Пустой отрезок"
  assert count_between([], 1, 2) == 0
  random.seed(3)
  big = sorted(random.randrange(1_000_000) for _ in range(100_000))
  qs = [(random.randrange(1_000_000), random.randrange(1_000_000)) for _ in range(10_000)]
  t = time.perf_counter()
  res = [count_between(big, min(q), max(q)) for q in qs]
  spent = time.perf_counter() - t
  lo, hi = min(qs[0]), max(qs[0])
  assert res[0] == sum(1 for v in big if lo <= v <= hi)
  assert spent < 1.0, f"10 000 запросов заняли {spent:.2f} с: похоже на перебор"
hints:
  - "`bisect_right(a, hi)` — сколько элементов не больше hi, `bisect_left(a, lo)` — сколько меньше lo."
  - "Если `lo > hi`, отрезок пустой: сразу верните 0."
explain: |
  Так база данных отвечает на `WHERE created_at BETWEEN ... AND ...` по индексу: находит левую границу, правую — и всё, что между ними. Каждый запрос — два бинарных поиска, O(log n), а не проход по всей таблице.
```

````exercise
id: ship-capacity
type: code
title: Поиск по ответу
prompt: |
  Напишите `min_capacity(weights, days)`: минимальная грузоподъёмность машины, чтобы развезти посылки за `days` дней. Посылки везут **по порядку**: каждый день — несколько подряд идущих, суммарный вес за день не больше грузоподъёмности.

  ```python
  min_capacity([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5)   # 15: [1..5], [6, 7], [8], [9], [10]
  ```

  Сделайте вспомогательную `fits(weights, days, cap)` (жадно: грузим, пока влезает, иначе — следующий день) и бинарный поиск по `cap` от `max(weights)` до `sum(weights)`.
starter: |
  def fits(weights, days, cap):
      ...

  def min_capacity(weights, days):
      ...
solution: |
  def fits(weights, days, cap):
      used, load = 1, 0
      for w in weights:
          if load + w > cap:
              used += 1
              load = 0
          load += w
      return used <= days

  def min_capacity(weights, days):
      lo, hi = max(weights), sum(weights)
      while lo < hi:
          mid = (lo + hi) // 2
          if fits(weights, days, mid):
              hi = mid
          else:
              lo = mid + 1
      return lo
check: |
  import time, random
  assert min_capacity([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5) == 15, f"Получили {min_capacity([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5)}"
  assert min_capacity([3, 2, 2, 4, 1, 4], 3) == 6
  assert min_capacity([1, 2, 3, 1, 1], 4) == 3
  assert min_capacity([10], 1) == 10
  assert min_capacity([5, 5, 5], 10) == 5, "Дней больше, чем посылок: хватит самой тяжёлой"
  random.seed(5)
  ws = [random.randint(1, 500) for _ in range(20000)]
  t = time.perf_counter()
  c = min_capacity(ws, 37)
  spent = time.perf_counter() - t
  assert fits(ws, 37, c) and not fits(ws, 37, c - 1), "Это не минимальная грузоподъёмность"
  assert spent < 2.0, f"{spent:.2f} с: перебирать все грузоподъёмности подряд слишком долго"
hints:
  - "В `fits` считайте дни: начинаем с первого, если следующая посылка не влезает — новый день."
  - "Поиск границы: `while lo < hi`, если `fits(mid)` — `hi = mid`, иначе `lo = mid + 1`."
explain: |
  Перебор всех грузоподъёмностей подряд — O(n · sum), бинарный поиск — O(n · log sum): 20 000 × 24 проверки вместо 20 000 × 5 миллионов. Приём «бинарный поиск по ответу» работает везде, где ответ монотонный: минимальный таймаут, при котором проходит 99% запросов, минимальное число воркеров, чтобы очередь не росла, `git bisect` для поиска коммита, сломавшего тесты.
````

## Итог
- `bisect_left` — сколько элементов меньше x, `bisect_right` — сколько не больше; их разность считает диапазон.
- Поиск границы: `while lo < hi`, сдвигаем `hi = mid` или `lo = mid + 1`.
- Если ответ монотонный, его можно искать бинарным поиском, проверяя кандидатов.

# Два указателя {#two-pointers}

## Зачем это
Многие задачи на парах элементов решаются «в лоб» двойным циклом за O(n²). Если массив отсортирован, часто хватает двух указателей, которые идут навстречу друг другу или в одну сторону: O(n).

## Как это устроено
Задача: в отсортированном списке цен найти два товара на сумму ровно `target`. Ставим указатели на начало и конец:

- сумма меньше — нужно больше, двигаем левый вправо;
- сумма больше — двигаем правый влево;
- равна — нашли.

Каждый шаг выбрасывает один элемент из рассмотрения: всего не больше n шагов.

```python
def pair_with_sum(prices, target):
    i, j = 0, len(prices) - 1
    while i < j:
        s = prices[i] + prices[j]
        if s == target:
            return prices[i], prices[j]
        if s < target:
            i += 1
        else:
            j -= 1
    return None

print(pair_with_sum([100, 250, 400, 590, 750, 990], 1240))
```

Тот же приём сливает два отсортированных списка за O(n + m) — это шаг сортировки слиянием из следующей главы — и удаляет повторы из отсортированного списка на месте.

```exercise
id: dedup-sorted
type: code
title: Убрать повторы на месте
prompt: |
  Напишите `dedup(a)`: `a` — отсортированный список. Уберите повторы **на месте**, не создавая нового списка: переставьте уникальные значения в начало и обрежьте хвост (`del a[k:]`). Верните число уникальных.

  Используйте два указателя: «куда писать» и «что читаем».
starter: |
  def dedup(a):
      ...
solution: |
  def dedup(a):
      if not a:
          return 0
      write = 1
      for read in range(1, len(a)):
          if a[read] != a[write - 1]:
              a[write] = a[read]
              write += 1
      del a[write:]
      return write
check: |
  a = [1, 1, 2, 3, 3, 3, 7]
  ident = id(a)
  assert dedup(a) == 4 and a == [1, 2, 3, 7], f"Получили {a}"
  assert id(a) == ident, "Список должен остаться тем же объектом"
  b = []
  assert dedup(b) == 0 and b == []
  c = [5, 5, 5]
  assert dedup(c) == 1 and c == [5]
  assert "set(" not in SOURCE, "Решите двумя указателями, без множества"
hints:
  - "`write` — позиция, куда положить следующее уникальное значение; начните с 1."
  - "Значение уникальное, если оно не равно последнему записанному `a[write - 1]`."
explain: |
  Два указателя, идущие в одну сторону с разной скоростью, — основа многих алгоритмов «на месте»: фильтрация без копии, разбиение в быстрой сортировке, слияние. Здесь память O(1) и один проход O(n).
```

## Итог
- На отсортированных данных пары и тройки часто ищутся двумя указателями за O(n).
- Указатели навстречу — для поиска суммы; в одну сторону — для фильтрации и слияния.
- Каждый шаг отбрасывает элемент, поэтому шагов не больше n.

# Скользящее окно {#window}

## Зачем это
«Сколько запросов было за последнюю минуту», «самая длинная серия без повторов», «максимальная выручка за 7 дней подряд» — задачи про **отрезок подряд идущих элементов**. Пересчитывать каждый отрезок заново — O(n · k). Скользящее окно обновляет ответ при сдвиге за O(1).

## Как это устроено
Окно — отрезок `[left, right]`. Правый край идёт вперёд по одному; левый подтягивается, когда окно нарушает условие. Пример: максимальная сумма за k дней подряд.

```python
def best_week(revenue, k=7):
    window = sum(revenue[:k])
    best = window
    for right in range(k, len(revenue)):
        window += revenue[right] - revenue[right - k]   # вошёл новый день, вышел старый
        best = max(best, window)
    return best

print(best_week([3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8, 9, 7], k=7))
```

Окно переменной длины: правый край расширяет, левый сжимает, пока условие снова не выполнится. Так считают ограничения частоты запросов (rate limiting): «не больше 100 запросов за любые 60 секунд».

````exercise
id: longest-unique
type: code
title: Самая длинная подстрока без повторов
prompt: |
  Напишите `longest_unique(s)`: длина самой длинной подстроки (подряд идущих символов) без повторяющихся символов.

  ```python
  longest_unique("abcabcbb")   # 3: "abc"
  longest_unique("pwwkew")     # 3: "wke"
  ```

  Решение должно быть линейным: проверка даст строку из 200 000 символов.
starter: |
  def longest_unique(s):
      ...
solution: |
  def longest_unique(s):
      last = {}
      left = best = 0
      for right, ch in enumerate(s):
          if ch in last and last[ch] >= left:
              left = last[ch] + 1
          last[ch] = right
          best = max(best, right - left + 1)
      return best
check: |
  import time, random, string
  assert longest_unique("abcabcbb") == 3
  assert longest_unique("bbbbb") == 1
  assert longest_unique("pwwkew") == 3
  assert longest_unique("") == 0
  assert longest_unique("abba") == 2, "После второго b левый край не должен откатываться назад из-за a"
  assert longest_unique("dvdf") == 3
  random.seed(7)
  s = "".join(random.choice(string.ascii_lowercase) for _ in range(200_000))
  t = time.perf_counter()
  r = longest_unique(s)
  spent = time.perf_counter() - t
  assert 5 <= r <= 26
  assert spent < 1.0, f"{spent:.2f} с: нужно линейное решение"
hints:
  - "Запоминайте в словаре, где последний раз видели каждый символ."
  - "Если символ уже был **внутри окна**, сдвиньте левый край за его прошлое положение."
explain: |
  Каждый символ входит в окно один раз и выходит не больше одного раза — O(n), хотя внутри есть «откат» левого края. Проверка `last[ch] >= left` важна: старое положение символа может быть уже за пределами окна (случай "abba").
````

## Итог
- Скользящее окно решает задачи про отрезки подряд за O(n) вместо O(n·k).
- Окно фиксированной длины обновляется «плюс вошедший, минус вышедший».
- Окно переменной длины расширяется справа и сжимается слева, пока условие не выполнится.

# Босс главы: журнал событий {#boss}

Журнал входов на сайт — отсортированный список времён (в секундах). По нему нужно быстро отвечать на вопросы мониторинга. Соберите бинарный поиск и скользящее окно.

````exercise
id: boss
type: code
boss: true
title: Запросы к журналу
prompt: |
  `times` — отсортированный по возрастанию список моментов событий (целые секунды, могут повторяться). Напишите класс `EventLog(times)` с методами:

  - `count(start, end)` — сколько событий в отрезке `[start, end]` (включительно). Будет вызываться очень часто: O(log n).
  - `first_after(t)` — первый момент события **строго позже** `t`, или `None`.
  - `busiest(window)` — наибольшее число событий в любом отрезке длины `window` секунд, то есть в `[x, x + window - 1]` для какого-то x. O(n) двумя указателями.

  Проверка: 100 000 событий, 20 000 вызовов `count` и вызов `busiest` — всё вместе меньше 2 секунд.
starter: |
  from bisect import bisect_left, bisect_right

  class EventLog:
      def __init__(self, times):
          self.times = times

      def count(self, start, end):
          ...

      def first_after(self, t):
          ...

      def busiest(self, window):
          ...
solution: |
  from bisect import bisect_left, bisect_right

  class EventLog:
      def __init__(self, times):
          self.times = times

      def count(self, start, end):
          if start > end:
              return 0
          return bisect_right(self.times, end) - bisect_left(self.times, start)

      def first_after(self, t):
          i = bisect_right(self.times, t)
          return self.times[i] if i < len(self.times) else None

      def busiest(self, window):
          best = left = 0
          ts = self.times
          for right in range(len(ts)):
              while ts[right] - ts[left] >= window:
                  left += 1
              best = max(best, right - left + 1)
          return best
check: |
  import random, time
  log = EventLog([10, 12, 12, 15, 30, 31, 32, 33, 90])
  assert log.count(12, 30) == 4, f"count(12, 30): {log.count(12, 30)}"
  assert log.count(0, 9) == 0 and log.count(91, 100) == 0
  assert log.count(12, 12) == 2
  assert log.count(40, 20) == 0
  assert log.first_after(12) == 15, f"first_after(12): {log.first_after(12)}"
  assert log.first_after(0) == 10 and log.first_after(90) is None
  assert log.busiest(4) == 4, f"Отрезок [30, 33] длиной 4 секунды: {log.busiest(4)}"
  assert log.busiest(3) == 3, "Длина 3: [10,12] или [30,32]"
  assert log.busiest(1) == 2, "Окно в одну секунду: два события в момент 12"
  assert log.busiest(1000) == 9
  assert EventLog([]).busiest(10) == 0 and EventLog([]).first_after(5) is None
  random.seed(9)
  ts = sorted(random.randrange(86_400) for _ in range(100_000))
  log = EventLog(ts)
  t = time.perf_counter()
  total = sum(log.count(a, a + 600) for a in range(0, 86_400, 5)[:20_000])
  b = log.busiest(60)
  spent = time.perf_counter() - t
  w = max(range(0, 86_400, 997), key=lambda x: log.count(x, x + 59))
  assert b >= log.count(w, w + 59), "busiest меньше, чем нашлось в одном из окон"
  assert spent < 2.0, f"{spent:.2f} с — слишком медленно"
hints:
  - "`count` — разность двух `bisect`, `first_after` — `bisect_right` и проверка выхода за конец."
  - "`busiest`: правый указатель идёт по событиям, левый подтягивается, пока `ts[right] - ts[left] >= window`."
  - "Окно длины w секунд содержит события с разницей времён не больше w − 1."
explain: |
  Это ядро любой системы мониторинга: Prometheus и аналоги хранят время событий упорядоченно и отвечают на «сколько за период» бинарным поиском по блокам. А `busiest` — основа ограничителя частоты запросов: если в любом окне 60 секунд больше 100 входов с одного адреса, пора показать капчу.
````
