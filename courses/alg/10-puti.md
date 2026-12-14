---
id: alg-paths
number: 10
title: Кратчайшие пути
summary: Почему веса ломают BFS, алгоритм Дейкстры на куче и восстановление маршрута, отрицательные веса и Беллман — Форд, A* с эвристикой. Босс — таблица маршрутизации, как в OSPF.
part: graphs
---

Навигатор ищет самый быстрый маршрут, роутеры — самый дешёвый путь пакета, курьерская служба — оптимальный объезд, а биржевой бот — цепочку обменов с выгодой. Всё это кратчайшие пути во **взвешенном** графе. BFS здесь уже не помогает: путь из трёх рёбер может оказаться дороже пути из пяти.

# Веса меняют всё {#weights}

## Зачем это
Понять, когда хватает BFS, а когда нужен другой алгоритм, — это половина решения. Ошибка тут тихая: код работает, маршрут находится, только не самый короткий.

## Как это устроено
BFS считает **рёбра**. Если у рёбер разная цена (минуты, километры, задержка канала), кратчайший по числу рёбер путь и самый дешёвый путь расходятся. Нужен алгоритм, который сравнивает **суммы весов**.

Посмотрите на граф: из A в E по числу рёбер короче через D, а по весам — через C и B.

```viz
widget: graph
title: Короче по рёбрам, но дороже по весам
algorithms: [bfs, dijkstra]
start: A
nodes:
  - {id: A, x: 80, y: 160}
  - {id: B, x: 300, y: 60}
  - {id: C, x: 200, y: 260}
  - {id: D, x: 400, y: 200}
  - {id: E, x: 600, y: 160}
edges:
  - {from: A, to: D, w: 9}
  - {from: D, to: E, w: 6}
  - {from: A, to: C, w: 2}
  - {from: C, to: B, w: 2}
  - {from: B, to: E, w: 3}
  - {from: C, to: D, w: 8}
```

```exercise
id: when-bfs
type: quiz
title: Хватит ли BFS
prompt: В каком случае для кратчайшего пути **достаточно** обхода в ширину?
options:
  - Найти самую быструю дорогу на карте, где у дорог разное время проезда
  - Найти минимальное число пересадок в метро между двумя станциями
  - Найти самый дешёвый путь пакета, когда у каналов разная стоимость
  - Найти самый короткий маршрут курьера в километрах
answer: 1
explain: |
  Пересадки — это число рёбер, все они «весят» одинаково, и BFS справится. Во всех остальных случаях у рёбер разные веса, и нужен алгоритм Дейкстры или его родственники. Кстати, если веса только 0 и 1, есть трюк: BFS с двусторонней очередью (0-1 BFS), рёбра веса 0 кладут в начало.
```

## Итог
- BFS находит путь с наименьшим числом рёбер, а не с наименьшей суммой весов.
- Если у рёбер разная цена — нужен алгоритм для взвешенных графов.
- Одинаковые веса — снова BFS.

# Алгоритм Дейкстры {#dijkstra}

## Зачем это
Это главный алгоритм кратчайших путей: он внутри навигаторов, протоколов маршрутизации OSPF и IS-IS, игровых движков, планировщиков логистики. Написать его по памяти за пять минут — полезный навык.

## Как это устроено
Идея — BFS, но вместо обычной очереди **куча по расстоянию**:

1. `dist[start] = 0`, в куче `(0, start)`.
2. Достаём вершину с наименьшим расстоянием. Если она уже обработана (в куче лежала устаревшая запись) — пропускаем.
3. Для каждого соседа: если путь через текущую вершину короче известного — обновляем `dist` и кладём в кучу новую запись. Это называется **релаксация**.

Как только вершину достали из кучи, её расстояние окончательно: все остальные пути к ней не короче, потому что веса неотрицательные. Время O((V + E) log V).

```viz
widget: graph
title: Дейкстра от A
algorithm: dijkstra
start: A
nodes:
  - {id: A, x: 70, y: 160}
  - {id: B, x: 220, y: 60}
  - {id: C, x: 220, y: 260}
  - {id: D, x: 400, y: 60}
  - {id: E, x: 400, y: 260}
  - {id: F, x: 600, y: 160}
edges:
  - {from: A, to: B, w: 4}
  - {from: A, to: C, w: 1}
  - {from: C, to: B, w: 2}
  - {from: B, to: D, w: 5}
  - {from: C, to: E, w: 8}
  - {from: D, to: E, w: 1}
  - {from: D, to: F, w: 6}
  - {from: E, to: F, w: 2}
```

```exercise
id: dijkstra
type: code
title: Дейкстра на heapq
prompt: |
  Напишите `dijkstra(graph, start)`: граф — словарь `вершина → список (сосед, вес)`, веса неотрицательные. Вернуть словарь кратчайших расстояний от `start` до всех **достижимых** вершин.
starter: |
  import heapq

  def dijkstra(graph, start):
      dist = {start: 0}
      heap = [(0, start)]
      done = set()
      ...
      return dist
solution: |
  import heapq

  def dijkstra(graph, start):
      dist = {start: 0}
      heap = [(0, start)]
      done = set()
      while heap:
          d, v = heapq.heappop(heap)
          if v in done:
              continue
          done.add(v)
          for u, w in graph.get(v, ()):
              nd = d + w
              if nd < dist.get(u, float("inf")):
                  dist[u] = nd
                  heapq.heappush(heap, (nd, u))
      return dist
check: |
  import random, time
  g = {
      "A": [("B", 4), ("C", 1)], "B": [("A", 4), ("C", 2), ("D", 5)], "C": [("A", 1), ("B", 2), ("E", 8)],
      "D": [("B", 5), ("E", 1), ("F", 6)], "E": [("C", 8), ("D", 1), ("F", 2)], "F": [("D", 6), ("E", 2)], "X": [],
  }
  got = dijkstra(g, "A")
  assert got == {"A": 0, "B": 3, "C": 1, "D": 8, "E": 9, "F": 11}, f"Получили {got}"
  assert dijkstra(g, "X") == {"X": 0}
  assert dijkstra({"a": [("b", 0)], "b": []}, "a") == {"a": 0, "b": 0}, "Вес 0 — тоже вес"
  random.seed(7)
  n = 2000
  big = {i: [] for i in range(n)}
  for _ in range(10_000):
      a, b, w = random.randrange(n), random.randrange(n), random.randrange(1, 100)
      big[a].append((b, w))
  ref = {0: 0}
  todo = {0}
  while todo:
      v = min(todo, key=ref.get)
      todo.discard(v)
      for u, w in big[v]:
          if ref[v] + w < ref.get(u, 10**9):
              ref[u] = ref[v] + w; todo.add(u)
  t = time.perf_counter()
  got = dijkstra(big, 0)
  assert time.perf_counter() - t < 2
  assert got == ref
hints:
  - "Цикл: достать `(d, v)` из кучи; если `v` уже в `done` — дальше; иначе пометить и релаксировать рёбра."
  - "Релаксация: `nd = d + w`; если `nd < dist.get(u, inf)` — записать в `dist` и положить `(nd, u)` в кучу. Старую запись в куче не удаляем — её отбросит проверка `done`."
explain: |
  Это «ленивая» Дейкстра: вместо уменьшения приоритета в куче кладём новую запись, а устаревшие пропускаем. В Python так проще и быстрее, чем куча с изменением приоритетов. Если нужен путь только до одной вершины, можно остановиться, как только её достали из кучи.
```

## Итог
- Дейкстра — BFS с кучей по расстоянию; вершина, вынутая из кучи, обработана окончательно.
- Релаксация: нашли путь короче — обновили расстояние и положили в кучу.
- Только для неотрицательных весов. Время O((V + E) log V).

# Маршрут целиком {#route}

## Зачем это
Пользователю нужно не число «11 минут», а сам маршрут. Как и в BFS, достаточно запоминать, откуда пришли в каждую вершину.

## Как это устроено
При каждой успешной релаксации записываем `prev[u] = v`. В конце идём от цели по `prev` до старта и разворачиваем. Если цель недостижима, её нет в `dist`.

```python
prev = {"B": "C", "C": "A", "D": "B", "E": "D", "F": "E"}
node, path = "F", []
while node is not None:
    path.append(node)
    node = prev.get(node)
print(" → ".join(reversed(path)))
```

```exercise
id: route
type: code
title: Самый быстрый маршрут
prompt: |
  Напишите `route(graph, start, goal)`: вернуть пару `(стоимость, путь)`, где путь — список вершин от `start` до `goal`. Если не добраться — `(None, None)`. Остановитесь, как только `goal` достали из кучи: дальше считать незачем.
starter: |
  import heapq

  def route(graph, start, goal):
      dist = {start: 0}
      prev = {start: None}
      heap = [(0, start)]
      ...
solution: |
  import heapq

  def route(graph, start, goal):
      dist = {start: 0}
      prev = {start: None}
      heap = [(0, start)]
      done = set()
      while heap:
          d, v = heapq.heappop(heap)
          if v in done:
              continue
          if v == goal:
              path = []
              while v is not None:
                  path.append(v)
                  v = prev[v]
              return d, path[::-1]
          done.add(v)
          for u, w in graph.get(v, ()):
              if d + w < dist.get(u, float("inf")):
                  dist[u] = d + w
                  prev[u] = v
                  heapq.heappush(heap, (d + w, u))
      return None, None
check: |
  g = {
      "A": [("B", 4), ("C", 1)], "B": [("A", 4), ("C", 2), ("D", 5)], "C": [("A", 1), ("B", 2), ("E", 8)],
      "D": [("B", 5), ("E", 1), ("F", 6)], "E": [("C", 8), ("D", 1), ("F", 2)], "F": [("D", 6), ("E", 2)], "X": [],
  }
  assert route(g, "A", "F") == (11, ["A", "C", "E", "F"]), f"Получили {route(g, 'A', 'F')}"
  assert route(g, "A", "A") == (0, ["A"])
  assert route(g, "A", "X") == (None, None)
  line = {i: [(i + 1, 1)] for i in range(5000)}
  line[5000] = []
  line[0].append((4999, 10**6))
  cost, path = route(line, 0, 5000)
  assert cost == 5000 and len(path) == 5001
hints:
  - "Рядом с `dist[u] = …` пишите `prev[u] = v` — откуда пришли."
  - "Достали `goal` из кучи — пройдите по `prev` до `None`, разверните и верните `(d, путь)`."
explain: |
  Навигаторы не запускают Дейкстру по всей стране на каждый запрос: дороги заранее делят на уровни (contraction hierarchies), и поиск идёт в основном по магистралям. Это ускоряет ответ в тысячи раз, но в основе та же релаксация.
```

## Итог
- Запоминайте `prev` при релаксации — по нему восстанавливается путь.
- Для пути до одной цели останавливайтесь, когда цель вынута из кучи.
- Недостижимой вершины нет в `dist`.

# Отрицательные веса {#negative}

## Зачем это
Отрицательный вес — это выгода: кэшбэк, скидка, выигрыш на обмене валют. С ними Дейкстра ошибается, а **отрицательный цикл** означает бесконечную выгоду — например, арбитраж на бирже. Найти такой цикл умеет алгоритм Беллмана — Форда.

## Как это устроено
Дейкстра считает вершину готовой, когда её достали из кучи. Отрицательное ребро позже может сделать путь к ней ещё короче, а она уже «закрыта».

**Беллман — Форд** проще и медленнее: V − 1 раз проходим по **всем** рёбрам и релаксируем каждое. Кратчайший путь содержит не больше V − 1 рёбер, поэтому этого хватает. Если и на V-м проходе что-то улучшилось — в графе есть отрицательный цикл. Время O(V · E).

**Арбитраж**: курсы обмена `rate` превращаем в веса `−log(rate)`. Произведение курсов по циклу больше 1 ⟺ сумма логарифмов больше 0 ⟺ сумма весов меньше 0. Отрицательный цикл = прибыльная цепочка обменов.

```python
import math

rates = {("USD", "EUR"): 0.9, ("EUR", "RUB"): 100.0, ("RUB", "USD"): 0.0112}
total = 1.0
for r in rates.values():
    total *= r
print("за круг из 1 доллара:", round(total, 4))
print("сумма весов −log:", round(sum(-math.log(r) for r in rates.values()), 4))
```

```exercise
id: arbitrage
type: code
title: Найти арбитраж
prompt: |
  Напишите `has_arbitrage(rates)`: `rates` — словарь `(из, в) → курс`. Вернуть `True`, если существует цикл обменов, после которого денег становится больше (с учётом погрешности: выгода больше 1e-9 в логарифмах).

  Используйте Беллмана — Форда с весами `−log(курс)`. Начальные расстояния всех валют — 0: это как будто есть фиктивная вершина, связанная со всеми.
starter: |
  import math

  def has_arbitrage(rates):
      nodes = {c for pair in rates for c in pair}
      edges = [(a, b, -math.log(r)) for (a, b), r in rates.items()]
      dist = {c: 0.0 for c in nodes}
      ...
solution: |
  import math

  def has_arbitrage(rates):
      nodes = {c for pair in rates for c in pair}
      edges = [(a, b, -math.log(r)) for (a, b), r in rates.items()]
      dist = {c: 0.0 for c in nodes}
      for _ in range(len(nodes) - 1):
          changed = False
          for a, b, w in edges:
              if dist[a] + w < dist[b] - 1e-12:
                  dist[b] = dist[a] + w
                  changed = True
          if not changed:
              return False
      return any(dist[a] + w < dist[b] - 1e-9 for a, b, w in edges)
check: |
  assert has_arbitrage({("USD", "EUR"): 0.9, ("EUR", "RUB"): 100.0, ("RUB", "USD"): 0.0112}) is True
  assert has_arbitrage({("USD", "EUR"): 0.9, ("EUR", "RUB"): 100.0, ("RUB", "USD"): 0.0111}) is False
  fair = {("A", "B"): 2.0, ("B", "A"): 0.5, ("B", "C"): 3.0, ("C", "B"): 1 / 3, ("A", "C"): 6.0, ("C", "A"): 1 / 6}
  assert has_arbitrage(fair) is False, "Честные курсы: выгоды нет (не перепутайте погрешность округления с арбитражем)"
  assert has_arbitrage({}) is False
  chain = {(f"c{i}", f"c{i + 1}"): 1.0 for i in range(60)}
  chain[("c60", "c0")] = 1.001
  assert has_arbitrage(chain) is True, "Выгода в длинном цикле"
  chain[("c60", "c0")] = 0.999
  assert has_arbitrage(chain) is False
hints:
  - "V − 1 раз пройдите по всем рёбрам: если `dist[a] + w < dist[b]`, обновите `dist[b]`. Если за проход ничего не поменялось — циклов нет, можно выйти раньше."
  - "После этого — ещё одна проверка всех рёбер: если какое-то ребро всё ещё улучшает расстояние больше чем на 1e-9, есть отрицательный цикл."
explain: |
  Беллмана — Форда используют там, где важна простота и распределённость: протокол RIP — это он, только каждый роутер считает свою часть и рассылает соседям («дистанционно-векторная маршрутизация»). А на настоящих биржах арбитраж живёт миллисекунды: курсы меняются быстрее, чем успеет пройти цепочка сделок.
```

## Итог
- С отрицательными весами Дейкстра ошибается.
- Беллман — Форд: V − 1 проходов релаксации по всем рёбрам, O(V · E).
- Улучшение на V-м проходе — отрицательный цикл; через `−log` так ищут арбитраж.

# A*: искать в нужную сторону {#astar}

## Зачем это
Дейкстра расходится от старта кругом во все стороны, даже от цели. Если есть подсказка, где цель (координаты на карте), можно искать направленно. Так работают навигация в играх и роботах: A* обходит в разы меньше клеток.

## Как это устроено
A* — это Дейкстра, где приоритет в куче не `g` (пройдено), а `g + h`: пройдено плюс **оценка** оставшегося. Эвристика `h` не должна завышать настоящее расстояние: тогда найденный путь остаётся кратчайшим. На сетке с ходами по четырём направлениям годится **манхэттенское расстояние** `|r1 − r2| + |c1 − c2|`.

Если `h = 0`, A* — это обычная Дейкстра. Чем точнее `h`, тем меньше лишних вершин.

````exercise
id: astar
type: code
title: A* по складу
prompt: |
  Напишите `astar(grid)` для склада из прошлой главы (`S`, `E`, `#`, `.`; ходы на 1 клетку по четырём направлениям): вернуть пару `(шагов, раскрыто)`, где `раскрыто` — сколько клеток достали из кучи и обработали (без устаревших записей). Если не доехать — `(-1, раскрыто)`.

  Приоритет в куче — `(g + h, g, клетка)`, `h` — манхэттенское расстояние до `E`. Проверка сравнит число раскрытых клеток с обычным BFS.

  ```python
  astar(["S...", "....", "...E"])   # (5, ...): кратчайший путь 5 ходов
  ```
starter: |
  import heapq

  def astar(grid):
      rows, cols = len(grid), len(grid[0])
      for r in range(rows):
          for c in range(cols):
              if grid[r][c] == "S":
                  start = (r, c)
              elif grid[r][c] == "E":
                  goal = (r, c)

      def h(cell):
          return abs(cell[0] - goal[0]) + abs(cell[1] - goal[1])

      g = {start: 0}
      heap = [(h(start), 0, start)]
      done = set()
      ...
solution: |
  import heapq

  def astar(grid):
      rows, cols = len(grid), len(grid[0])
      for r in range(rows):
          for c in range(cols):
              if grid[r][c] == "S":
                  start = (r, c)
              elif grid[r][c] == "E":
                  goal = (r, c)

      def h(cell):
          return abs(cell[0] - goal[0]) + abs(cell[1] - goal[1])

      g = {start: 0}
      heap = [(h(start), 0, start)]
      done = set()
      while heap:
          f, cost, cell = heapq.heappop(heap)
          if cell in done:
              continue
          done.add(cell)
          if cell == goal:
              return cost, len(done)
          r, c = cell
          for nr, nc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
              if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] != "#":
                  nxt = (nr, nc)
                  if cost + 1 < g.get(nxt, float("inf")):
                      g[nxt] = cost + 1
                      heapq.heappush(heap, (cost + 1 + h(nxt), cost + 1, nxt))
      return -1, len(done)
check: |
  from collections import deque
  def bfs(grid):
      rows, cols = len(grid), len(grid[0])
      start = next((r, c) for r in range(rows) for c in range(cols) if grid[r][c] == "S")
      dist = {start: 0}
      q = deque([start])
      seen = 0
      while q:
          r, c = q.popleft()
          seen += 1
          if grid[r][c] == "E":
              return dist[(r, c)], seen
          for nr, nc in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
              if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] != "#" and (nr, nc) not in dist:
                  dist[(nr, nc)] = dist[(r, c)] + 1; q.append((nr, nc))
      return -1, seen
  assert astar(["S...", "....", "...E"])[0] == 5
  assert astar(["S#E"])[0] == -1
  maze = ["S" + "." * 9, "#########.", "." * 10, ".#########", "." * 9 + "E"]
  assert astar(maze)[0] == 31
  field = ["." * 120 for _ in range(120)]
  field[60] = "S" + "." * 119
  field[60] = field[60][:110] + "E" + field[60][111:]
  for r in range(40, 81):
      if r != 70:
          field[r] = field[r][:80] + "#" + field[r][81:]
  steps_a, opened_a = astar(field)
  steps_b, opened_b = bfs(field)
  assert steps_a == steps_b, f"A* нашёл {steps_a}, а кратчайший путь {steps_b}"
  assert opened_a * 3 < opened_b, f"A* раскрыл {opened_a} клеток, BFS {opened_b}: эвристика почти не помогает?"
hints:
  - "Цикл как у Дейкстры: достали `(f, cost, cell)`; если уже в `done` — пропустить; отметить; если это цель — вернуть `(cost, len(done))`."
  - "Соседу с `cost + 1 < g.get(сосед, inf)` записать `g` и положить в кучу `(cost + 1 + h(сосед), cost + 1, сосед)`."
explain: |
  Манхэттенское расстояние никогда не завышает путь на такой сетке, поэтому A* находит кратчайший. На открытом поле он идёт почти прямо к цели, а BFS заливает всё вокруг. Если эвристику умножить на коэффициент больше 1 (weighted A*), поиск станет ещё быстрее, но путь может оказаться не самым коротким: в играх так часто и делают.
````

## Итог
- A* — Дейкстра с приоритетом `g + h`, где `h` оценивает остаток пути.
- Эвристика не должна завышать расстояние, иначе путь может стать не кратчайшим.
- На картах и сетках A* раскрывает в разы меньше вершин.

# Босс главы: таблица маршрутизации {#boss}

В учебнике про сети таблицу маршрутов давали готовой. Её строит протокол вроде **OSPF**: каждый роутер знает карту всей сети с ценами каналов и запускает Дейкстру от себя. Для каждого адресата ему нужна не вся дорога, а только **следующий прыжок**: кому отдать пакет.

````exercise
id: boss
type: code
boss: true
title: Свой OSPF
prompt: |
  Напишите `routing_table(links, source, down=())`:

  - `links` — список каналов `(роутер1, роутер2, цена)`, каналы двусторонние, цены положительные;
  - `down` — каналы, которые сейчас упали: пары `(роутер1, роутер2)` в любом порядке; их не учитываем;
  - вернуть словарь `адресат → (следующий прыжок, цена пути)` для всех достижимых роутеров, кроме самого `source`.

  Если кратчайших путей несколько, выбирать тот, у которого следующий прыжок меньше по алфавиту.

  ```python
  links = [("R1", "R2", 1), ("R2", "R3", 1), ("R1", "R3", 5), ("R3", "R4", 1)]
  routing_table(links, "R1")
  # {'R2': ('R2', 1), 'R3': ('R2', 2), 'R4': ('R2', 3)}
  routing_table(links, "R1", down=[("R2", "R1")])
  # {'R3': ('R3', 5), 'R4': ('R3', 6), 'R2': ('R3', 6)}
  ```
starter: |
  import heapq
  from collections import defaultdict

  def routing_table(links, source, down=()):
      broken = {frozenset(pair) for pair in down}
      graph = defaultdict(list)
      for a, b, cost in links:
          if frozenset((a, b)) not in broken:
              graph[a].append((b, cost))
              graph[b].append((a, cost))
      # в куче: (цена, следующий прыжок, роутер)
      ...
solution: |
  import heapq
  from collections import defaultdict

  def routing_table(links, source, down=()):
      broken = {frozenset(pair) for pair in down}
      graph = defaultdict(list)
      for a, b, cost in links:
          if frozenset((a, b)) not in broken:
              graph[a].append((b, cost))
              graph[b].append((a, cost))
      best = {source: (0, "")}
      heap = [(0, "", source)]
      done = set()
      table = {}
      while heap:
          d, hop, v = heapq.heappop(heap)
          if v in done:
              continue
          done.add(v)
          if v != source:
              table[v] = (hop, d)
          for u, w in graph[v]:
              label = (d + w, hop if v != source else u)
              if label < best.get(u, (float("inf"), "")):
                  best[u] = label
                  heapq.heappush(heap, (label[0], label[1], u))
      return table
check: |
  import random, time
  links = [("R1", "R2", 1), ("R2", "R3", 1), ("R1", "R3", 5), ("R3", "R4", 1)]
  assert routing_table(links, "R1") == {"R2": ("R2", 1), "R3": ("R2", 2), "R4": ("R2", 3)}
  assert routing_table(links, "R1", down=[("R2", "R1")]) == {"R3": ("R3", 5), "R4": ("R3", 6), "R2": ("R3", 6)}
  assert routing_table(links, "R4") == {"R3": ("R3", 1), "R2": ("R3", 2), "R1": ("R3", 3)}
  assert routing_table(links, "R1", down=[("R1", "R2"), ("R1", "R3")]) == {}, "Все каналы упали — никого не достать"
  tie = [("A", "C", 1), ("A", "B", 1), ("B", "D", 1), ("C", "D", 1)]
  assert routing_table(tie, "A")["D"] == ("B", 2), "Два равных пути: следующий прыжок по алфавиту"
  random.seed(15)
  n = 600
  names = [f"R{i:03d}" for i in range(n)]
  big = [(names[i], names[i + 1], random.randrange(1, 20)) for i in range(n - 1)]
  for _ in range(2400):
      a, b = random.sample(names, 2)
      big.append((a, b, random.randrange(1, 20)))
  adj = defaultdict(list)
  for a, b, w in big:
      adj[a].append((b, w)); adj[b].append((a, w))
  def sp(src):
      dist = {src: 0}
      hq = [(0, src)]
      while hq:
          d, v = heapq.heappop(hq)
          if d > dist[v]:
              continue
          for u, w in adj[v]:
              if d + w < dist.get(u, 10**9):
                  dist[u] = d + w; heapq.heappush(hq, (d + w, u))
      return dist
  src = names[0]
  dist = sp(src)
  first = {}
  for u, w in adj[src]:
      first[u] = min(first.get(u, 10**9), w)
  from_hop = {u: sp(u) for u in first}
  t = time.perf_counter()
  table = routing_table(big, src)
  assert time.perf_counter() - t < 2
  assert len(table) == n - 1
  for dst, (hop, cost) in table.items():
      assert cost == dist[dst], f"{dst}: цена {cost}, а кратчайшая {dist[dst]}"
      good = sorted(u for u in first if first[u] + from_hop[u][dst] == cost)
      assert hop == good[0], f"{dst}: следующий прыжок {hop}, а подходят {good}"
hints:
  - "Это Дейкстра, где в куче вместе с ценой едет следующий прыжок: `(цена, прыжок, роутер)`. У соседей самого `source` прыжок — это они сами, дальше он наследуется."
  - "Сравнивайте метки парами `(цена, прыжок)`: при равной цене выиграет меньший прыжок. Обновляйте, если новая пара меньше лучшей известной."
  - "Вынули роутер из кучи впервые — его строка таблицы готова: `table[v] = (прыжок, цена)`."
explain: |
  Сравнение пар `(цена, прыжок)` работает в Дейкстре, потому что добавление положительного веса не меняет их порядок. Настоящий OSPF при равных ценах не выбирает один путь, а делит трафик между всеми (ECMP, equal-cost multipath). А при падении канала роутеры рассылают обновление карты, и каждый заново запускает Дейкстру: в сетях из сотен роутеров это миллисекунды. Посмотрите на итог в учебнике «Сети»: таблица из `ip route` — это результат такого расчёта.
````
