---
id: alg-linear
number: 6
title: Стеки, очереди и списки
summary: Стек и очередь как дисциплины доступа, deque вместо list.pop(0), связные списки и указатели, монотонный стек, разбор выражений. Босс — undo/redo в редакторе.
part: structures
---

Список Python умеет всё, но не всё делает быстро. Часто задача требует не «любой доступ», а строгую **дисциплину**: брать последнее положенное (стек) или самое раннее (очередь). Такие ограничения делают код проще и быстрее, а на них построены стек вызовов, отмена действий, очереди задач Celery, буферы сетевых пакетов и разбор любого языка, от формул до JSON.

# Стек: последним пришёл, первым ушёл {#stack}

## Зачем это
Стек нужен всегда, когда есть **вложенность**: скобки в коде, теги в HTML, вызовы функций, папки в пути, шаги отмены. Последнее открытое закрывается первым, и именно это стек и хранит.

## Как это устроено
У стека две операции: **положить наверх** (push) и **снять сверху** (pop). Обе O(1). В Python стек — обычный список: `append` и `pop()` работают с концом списка, где ничего не надо сдвигать.

Проверка скобок — классика: открывающую скобку кладём в стек, на закрывающей снимаем верхнюю и сравниваем пару. Если пары не совпали или стек пуст раньше времени — ошибка. В конце стек должен опустеть.

```viz
widget: stack
title: Проверка «{[()]}»
label: Стек скобок
frames:
  - {note: "Читаем `{` — открывающая, кладём в стек.", stack: [{fn: "{", vars: {}}]}
  - {note: "Читаем `[` — кладём сверху.", stack: [{fn: "{", vars: {}}, {fn: "[", vars: {}}]}
  - {note: "Читаем `(` — кладём сверху.", stack: [{fn: "{", vars: {}}, {fn: "[", vars: {}}, {fn: "(", vars: {}}]}
  - {note: "Читаем `)`. Сверху `(` — пара совпала, снимаем.", stack: [{fn: "{", vars: {}}, {fn: "[", vars: {}}]}
  - {note: "Читаем `]`. Сверху `[` — снимаем.", stack: [{fn: "{", vars: {}}]}
  - {note: "Читаем `}`. Сверху `{` — снимаем. Строка кончилась, стек пуст: скобки в порядке.", stack: [], out: "True"}
```

```python
stack = []
for word in ["задача", "подзадача", "шаг"]:
    stack.append(word)
    print("положили", word, stack)
while stack:
    print("сняли", stack.pop(), stack)
```

```exercise
id: brackets
type: code
title: Скобки в порядке
prompt: |
  Напишите `is_balanced(text)`: `True`, если скобки `()`, `[]`, `{}` в строке расставлены правильно. Остальные символы не важны.

  `is_balanced("f(a[1], {b: 2})")` → `True`, `is_balanced("(]")` → `False`, `is_balanced("((")` → `False`.
starter: |
  def is_balanced(text):
      pairs = {")": "(", "]": "[", "}": "{"}
      stack = []
      ...
solution: |
  def is_balanced(text):
      pairs = {")": "(", "]": "[", "}": "{"}
      stack = []
      for ch in text:
          if ch in "([{":
              stack.append(ch)
          elif ch in pairs:
              if not stack or stack.pop() != pairs[ch]:
                  return False
      return not stack
check: |
  cases = {
      "f(a[1], {b: 2})": True, "(]": False, "((": False, "": True, "abc": True,
      "{[()()]}": True, ")(": False, "([)]": False, "]": False, "[{}]{": False,
  }
  for s, want in cases.items():
      assert is_balanced(s) == want, f"is_balanced({s!r}) должно быть {want}"
  assert is_balanced("(" * 50_000 + ")" * 50_000)
hints:
  - "Открывающую скобку — в стек. Закрывающую сравните с верхней скобкой стека (`stack.pop()`)."
  - "Не забудьте два случая: стек пуст, когда пришла закрывающая, и стек не пуст в конце строки."
explain: |
  Тот же приём лежит в любом парсере: JSON, HTML, Python. Сообщение «unexpected EOF» или «unmatched ')'» — это ровно наши два случая: стек не пуст в конце или пуст раньше времени.
```

## Итог
- Стек: положить и снять сверху, обе операции O(1).
- В Python стек — список с `append` и `pop()`.
- Стек — инструмент для любой вложенности: скобки, теги, вызовы, отмена.

# Очередь и deque {#queue}

## Зачем это
Очередь — справедливость: кто раньше пришёл, тот раньше обслужен. Очереди задач (Celery, RabbitMQ), буфер входящих пакетов, обход графа в ширину, «последние N событий» — всё это очереди. И здесь легко ошибиться: `list.pop(0)` выглядит невинно, но стоит O(n).

## Как это устроено
У очереди две операции: **добавить в конец** и **взять из начала**. Список для этого плох: после `pop(0)` он сдвигает все остальные элементы на шаг влево. Для очереди в Python есть `collections.deque` (двусторонняя очередь): она хранит данные блоками и умеет O(1) с обоих концов: `append`, `appendleft`, `pop`, `popleft`.

Ещё приятность: `deque(maxlen=N)` сама выбрасывает старые элементы, когда новых больше N. Это готовый буфер «последние N».

```python
import time
from collections import deque

n = 100_000
lst = list(range(n))
t = time.perf_counter()
while lst:
    lst.pop(0)
print(f"list.pop(0):    {time.perf_counter() - t:.3f} с")

dq = deque(range(n))
t = time.perf_counter()
while dq:
    dq.popleft()
print(f"deque.popleft(): {time.perf_counter() - t:.3f} с")

last = deque(maxlen=3)
for event in ["вход", "просмотр", "оплата", "выход"]:
    last.append(event)
print(list(last))
```

Разница растёт с размером очереди: у списка общее время O(n²), у deque O(n).

```exercise
id: list-queue-cost
type: number
title: Цена pop(0)
prompt: |
  Очередь из 10 000 элементов разбирают через `list.pop(0)` до конца. Каждый `pop(0)` сдвигает все оставшиеся элементы. Сколько всего сдвигов элементов будет сделано? (Первый `pop(0)` сдвигает 9 999 элементов, последний — ни одного.)
answer: 49995000
tolerance: 0
unit: сдвигов
verify: |
  n = 10_000
  print(sum(n - 1 - i for i in range(n)))
explain: |
  9 999 + 9 998 + … + 0 = n(n − 1)/2 ≈ 50 миллионов сдвигов на 10 000 элементов. С `deque.popleft()` их ноль. Квадратичный разбор очереди — частая причина «на тестовых данных всё летало, а на проде встало».
```

```exercise
id: request-window
type: code
title: Запросы за последние N миллисекунд
prompt: |
  Ограничитель частоты запросов (rate limiter) считает, сколько запросов пришло за последнее окно времени. Напишите класс `RequestWindow(window)`:

  - `hit(t)` — пришёл запрос в момент `t` (мс, моменты не убывают); вернуть, сколько запросов было в окне `(t − window, t]`, включая этот.

  `hit` должен работать за O(1) в среднем: храните моменты в `deque` и выбрасывайте устаревшие из начала.
starter: |
  from collections import deque

  class RequestWindow:
      def __init__(self, window):
          self.window = window
          self.times = deque()

      def hit(self, t):
          ...
solution: |
  from collections import deque

  class RequestWindow:
      def __init__(self, window):
          self.window = window
          self.times = deque()

      def hit(self, t):
          self.times.append(t)
          while self.times[0] <= t - self.window:
              self.times.popleft()
          return len(self.times)
check: |
  import time
  w = RequestWindow(1000)
  got = [w.hit(t) for t in [1, 100, 1000, 1001, 1100, 1101, 3000]]
  assert got == [1, 2, 3, 3, 3, 4, 1], f"Ожидали [1, 2, 3, 3, 3, 4, 1], получили {got}"
  w = RequestWindow(50_000)
  t0 = time.perf_counter()
  for t in range(300_000):
      w.hit(t)
  assert time.perf_counter() - t0 < 2, "Слишком медленно: list.pop(0) вместо popleft?"
  assert w.hit(300_000) == 50_000
  assert "pop(0)" not in SOURCE
hints:
  - "Сначала добавьте `t` в конец, потом выбрасывайте из начала всё, что `<= t - window`."
  - "Ответ — длина очереди после чистки: `len(self.times)`."
explain: |
  Это алгоритм «скользящий журнал» (sliding log) для rate limiting. Он точный, но хранит все моменты в окне: при 10 000 запросов в секунду это 10 000 чисел на каждого клиента. В учебнике про высокие нагрузки посмотрим на более экономные варианты: фиксированное окно, token bucket.
```

## Итог
- Очередь: в конец добавляем, из начала берём.
- `list.pop(0)` — O(n), очередь на списке разбирается за O(n²). Используйте `deque.popleft()`.
- `deque(maxlen=N)` — готовый буфер последних N событий.

# Связные списки {#linked}

## Зачем это
В Python связные списки пишут редко, но они внутри многого: `OrderedDict` и LRU-кэши, списки в Redis, очереди в ядре ОС, свободные блоки в аллокаторе памяти. И это лучший тренажёр работы с **указателями**: где одна неверная строка теряет половину данных.

## Как это устроено
Массив хранит элементы подряд, связный список — **узлами**: в каждом значение и ссылка на следующий узел. Отсюда свойства:

| | массив (list) | связный список |
|---|---|---|
| взять i-й | O(1) | O(n), надо дойти |
| вставить в начало | O(n), сдвиг | O(1) |
| вставить после известного узла | O(n) | O(1) |
| память | компактно | + ссылка на каждый узел |

Двусвязный список хранит ещё и ссылку назад: тогда узел можно вырезать за O(1), зная только его самого. Это и делает LRU-кэш быстрым.

```python
class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next

head = Node(1, Node(2, Node(3)))
node = head
while node:
    print(node.value, end=" → ")
    node = node.next
print("None")

head = Node(0, head)
print("новая голова:", head.value, "за O(1)")
```

:::note Длинные цепочки в браузере
Когда цепочку из десятков тысяч узлов удаляют, освобождение памяти идёт по ссылкам вглубь. У Python в браузере (WebAssembly) стек маленький, и такое удаление может уронить интерпретатор. В обычном Python на компьютере проблемы нет. В задачах этой главы списки до пары тысяч узлов.
:::

```exercise
id: reverse-list
type: code
title: Развернуть список
prompt: |
  Напишите `reverse(head)`: развернуть связный список на месте (без создания новых узлов) и вернуть новую голову. Пустой список — `None`.

  Класс `Node` уже есть, его менять не нужно.
starter: |
  class Node:
      def __init__(self, value, next=None):
          self.value = value
          self.next = next

  def reverse(head):
      prev = None
      ...
solution: |
  class Node:
      def __init__(self, value, next=None):
          self.value = value
          self.next = next

  def reverse(head):
      prev = None
      node = head
      while node:
          nxt = node.next
          node.next = prev
          prev = node
          node = nxt
      return prev
check: |
  def build(xs):
      head = None
      for x in reversed(xs):
          head = Node(x, head)
      return head
  def to_list(h):
      out = []
      while h:
          out.append(h.value); h = h.next
      return out
  assert reverse(None) is None
  assert to_list(reverse(build([1]))) == [1]
  nodes = build([1, 2, 3, 4])
  ids = set()
  n = nodes
  while n:
      ids.add(id(n)); n = n.next
  r = reverse(nodes)
  assert to_list(r) == [4, 3, 2, 1], f"Получили {to_list(r)}"
  n = r
  while n:
      assert id(n) in ids, "Новые узлы создавать не нужно, переставьте ссылки"
      n = n.next
  assert to_list(reverse(build(list(range(2000))))) == list(range(1999, -1, -1))
hints:
  - "Три переменные: `prev` (уже развёрнутая часть), `node` (текущий), `nxt` (запомненный следующий)."
  - "На каждом шаге: запомнить `nxt = node.next`, повернуть `node.next = prev`, сдвинуться: `prev = node`, `node = nxt`."
explain: |
  Главная ловушка — потерять остаток списка: если сначала написать `node.next = prev`, ссылка на следующий узел пропадёт. Поэтому `nxt` запоминают первым. Этот порядок «запомнить, переставить, сдвинуться» встречается во всей работе с указателями.
```

```exercise
id: has-cycle
type: code
title: Нет ли петли
prompt: |
  Из-за ошибки последний узел списка может ссылаться на один из предыдущих, и обход станет бесконечным. Напишите `has_cycle(head)` за O(n) времени и **O(1) памяти** (без множеств и словарей).

  Приём «черепаха и заяц»: один указатель идёт по одному узлу, другой — по два. Если петля есть, быстрый догонит медленного.
starter: |
  class Node:
      def __init__(self, value, next=None):
          self.value = value
          self.next = next

  def has_cycle(head):
      slow = fast = head
      ...
solution: |
  class Node:
      def __init__(self, value, next=None):
          self.value = value
          self.next = next

  def has_cycle(head):
      slow = fast = head
      while fast and fast.next:
          slow = slow.next
          fast = fast.next.next
          if slow is fast:
              return True
      return False
check: |
  def build(n, loop_to=None):
      nodes = [Node(i) for i in range(n)]
      for a, b in zip(nodes, nodes[1:]):
          a.next = b
      if loop_to is not None and nodes:
          nodes[-1].next = nodes[loop_to]
      return nodes[0] if nodes else None
  assert has_cycle(None) is False
  assert has_cycle(build(1)) is False
  assert has_cycle(build(1, 0)) is True, "Узел, ссылающийся сам на себя, — тоже петля"
  assert has_cycle(build(2)) is False
  assert has_cycle(build(5, 2)) is True
  assert has_cycle(build(2000)) is False
  assert has_cycle(build(2000, 1500)) is True
  assert "set(" not in SOURCE and "{}" not in SOURCE and "dict" not in SOURCE, "Без множеств и словарей"
hints:
  - "Цикл идёт, пока у быстрого есть куда шагнуть: `while fast and fast.next`."
  - "Сравнивайте узлы через `is`, а не значения: значения могут повторяться."
explain: |
  Алгоритм Флойда. Внутри петли быстрый указатель приближается к медленному на один узел за шаг, поэтому догоняет не позже, чем за длину петли. Тот же приём ищет циклы в последовательностях вообще: например, повтор в генераторе случайных чисел.
```

## Итог
- Связный список: узлы со ссылкой на следующий. Вставка у известного узла — O(1), доступ по номеру — O(n).
- При перестановке ссылок сначала запоминайте, куда шли дальше.
- Два указателя с разной скоростью находят середину и петли за O(1) памяти.

# Монотонный стек {#monotonic}

## Зачем это
«Через сколько дней цена станет выше?», «ближайший больший элемент справа», «самый большой прямоугольник на гистограмме»: в лоб это O(n²). Монотонный стек решает такие задачи за O(n), и это частый приём в аналитике временных рядов.

## Как это устроено
Идём слева направо и храним в стеке индексы элементов, которые **ещё ждут** своего большего. Стек всегда убывает сверху вниз. Пришёл новый элемент: пока он больше верхнего в стеке, для верхнего ответ найден — снимаем и записываем. Потом кладём новый.

Каждый индекс один раз кладут и один раз снимают, поэтому всё вместе O(n), хотя внутри цикла есть `while`.

```viz
widget: stack
title: Ближайший больший для [3, 1, 4, 1, 5]
label: Стек дней, ждущих ответа
frames:
  - {note: "i = 0, цена 3. Стек пуст — кладём.", stack: [{fn: "0: 3", vars: {}}]}
  - {note: "i = 1, цена 1. Не больше 3 — кладём сверху.", stack: [{fn: "0: 3", vars: {}}, {fn: "1: 1", vars: {}}]}
  - {note: "i = 2, цена 4. Больше 1: для дня 1 ответ через 1 день, снимаем. Больше 3: для дня 0 ответ через 2 дня, снимаем. Кладём 4.", stack: [{fn: "2: 4", vars: {}}]}
  - {note: "i = 3, цена 1. Кладём.", stack: [{fn: "2: 4", vars: {}}, {fn: "3: 1", vars: {}}]}
  - {note: "i = 4, цена 5. Снимаем день 3 (через 1) и день 2 (через 2). Кладём 5.", stack: [{fn: "4: 5", vars: {}}]}
  - {note: "Конец. Для оставшихся в стеке большего не нашлось — ответ 0.", stack: [], out: "[2, 1, 2, 1, 0]"}
```

```exercise
id: days-until-higher
type: code
title: Через сколько дней дороже
prompt: |
  Напишите `days_until_higher(prices)`: для каждого дня — через сколько дней цена станет **строго выше**; если не станет — 0.

  `days_until_higher([3, 1, 4, 1, 5])` → `[2, 1, 2, 1, 0]`. Нужно O(n): проверка запускает 200 000 цен.
starter: |
  def days_until_higher(prices):
      answer = [0] * len(prices)
      stack = []  # индексы дней, ждущих большей цены
      ...
      return answer
solution: |
  def days_until_higher(prices):
      answer = [0] * len(prices)
      stack = []
      for i, p in enumerate(prices):
          while stack and prices[stack[-1]] < p:
              j = stack.pop()
              answer[j] = i - j
          stack.append(i)
      return answer
check: |
  import random, time
  assert days_until_higher([3, 1, 4, 1, 5]) == [2, 1, 2, 1, 0], f"[3, 1, 4, 1, 5]: ждали [2, 1, 2, 1, 0], получили {days_until_higher([3, 1, 4, 1, 5])}"
  assert days_until_higher([]) == [], "Пустой список — пустой ответ"
  assert days_until_higher([5, 5, 5]) == [0, 0, 0], "Нужна строго большая цена"
  assert days_until_higher([1, 2, 3]) == [1, 1, 0], "[1, 2, 3] → [1, 1, 0]"
  random.seed(2)
  xs = [random.randrange(20) for _ in range(300)]
  slow = [next((j - i for j in range(i + 1, len(xs)) if xs[j] > xs[i]), 0) for i in range(len(xs))]
  assert days_until_higher(xs) == slow, "Не совпало со сравнением в лоб на случайных ценах"
  big = list(range(200_000, 0, -1)) + [10**9]
  t = time.perf_counter()
  res = days_until_higher(big)
  assert time.perf_counter() - t < 2, "Слишком медленно: нужен O(n)"
  assert res[0] == 200_000 and res[-1] == 0, f"Убывающие цены: {res[0]}, {res[-1]}"
hints:
  - "Пока стек не пуст и цена верхнего дня меньше текущей — снимайте его и записывайте `i - j`."
  - "После `while` положите текущий индекс `i` в стек."
explain: |
  Проверка на убывающих ценах — худший случай для решения в лоб: для каждого дня приходится смотреть до самого конца, n²/2 = 20 миллиардов шагов. Монотонный стек делает 400 000 операций: каждый индекс один раз положили и один раз сняли.
```

## Итог
- Монотонный стек хранит элементы, ждущие ответа, в упорядоченном виде.
- Каждый элемент кладут и снимают один раз: O(n) вместо O(n²).
- Узнавайте задачи по словам «ближайший больший/меньший слева/справа».

# Выражения: стек вместо скобок {#rpn}

## Зачем это
Калькуляторы, формулы в таблицах, фильтры в поиске (`price > 100 and (brand = x or brand = y)`), шаблонизаторы: всё это разбор выражений с приоритетами и скобками. Классическое решение — два стека, и после этого урока парсеры перестанут казаться магией.

## Как это устроено
**Обратная польская запись** (RPN) пишет оператор после операндов: `2 3 +` вместо `2 + 3`. Скобки не нужны: `2 + 3 * 4` — это `2 3 4 * +`, а `(2 + 3) * 4` — `2 3 + 4 *`. Вычислять RPN просто: число — в стек; оператор — снять два числа, применить, положить результат.

Перевести обычную запись в RPN помогает алгоритм **сортировочной станции** Дейкстры: числа сразу идут в выход, операторы ждут в стеке. Новый оператор сначала выталкивает в выход те, что в стеке с приоритетом не ниже. `(` кладём в стек, `)` выталкивает всё до `(`.

```walk
- code: "2 + 3 * 4"
  note: Обычная запись. Приоритет у `*` выше.
- code: "выход: 2        стек: [+]"
  note: Число 2 сразу в выход. `+` в стек операторов.
- code: "выход: 2 3      стек: [+, *]"
  note: 3 в выход. `*` приоритетнее `+`, поэтому `+` остаётся, а `*` ложится сверху.
- code: "выход: 2 3 4 * +"
  note: 4 в выход. Строка кончилась — выталкиваем стек сверху вниз.
- code: "стек вычисления: [2] → [2, 3] → [2, 3, 4] → [2, 12] → [14]"
  note: Вычисляем RPN одним стеком. Ответ 14.
```

```exercise
id: eval-rpn
type: code
title: Вычислить RPN
prompt: |
  Напишите `eval_rpn(tokens)`: токены — строки с целыми числами и операторами `+ - * /` (деление целочисленное, `//`). Вернуть результат.

  `eval_rpn(["2", "3", "4", "*", "+"])` → `14`, `eval_rpn(["10", "4", "-"])` → `6`.
starter: |
  def eval_rpn(tokens):
      stack = []
      ...
solution: |
  def eval_rpn(tokens):
      ops = {
          "+": lambda a, b: a + b,
          "-": lambda a, b: a - b,
          "*": lambda a, b: a * b,
          "/": lambda a, b: a // b,
      }
      stack = []
      for tok in tokens:
          if tok in ops:
              b = stack.pop()
              a = stack.pop()
              stack.append(ops[tok](a, b))
          else:
              stack.append(int(tok))
      return stack.pop()
check: |
  assert eval_rpn(["2", "3", "4", "*", "+"]) == 14
  assert eval_rpn(["10", "4", "-"]) == 6, "Порядок важен: первым со стека снимается правый операнд"
  assert eval_rpn(["7", "2", "/"]) == 3
  assert eval_rpn(["2", "3", "+", "4", "*"]) == 20
  assert eval_rpn(["42"]) == 42
  assert eval_rpn(["-3", "4", "*"]) == -12, "Отрицательные числа — тоже числа"
hints:
  - "Оператор: снимите `b = stack.pop()`, потом `a = stack.pop()` и положите `a op b`."
  - "Проверяйте, оператор ли токен, через словарь операций: `\"-3\"` — это число, а не минус."
explain: |
  Так работает стековая виртуальная машина Python: `dis.dis("a + b * c")` покажет `LOAD a`, `LOAD b`, `LOAD c`, `BINARY_OP *`, `BINARY_OP +` — это и есть RPN.
```

````exercise
id: calc
type: code
title: Калькулятор со скобками
prompt: |
  Напишите `to_rpn(tokens)` — перевод токенов обычной записи в RPN по алгоритму сортировочной станции. Операторы `+ -` (приоритет 1) и `* /` (приоритет 2), все левоассоциативные; есть скобки.

  ```python
  to_rpn(["2", "+", "3", "*", "4"])               # ['2', '3', '4', '*', '+']
  to_rpn(["(", "2", "+", "3", ")", "*", "4"])     # ['2', '3', '+', '4', '*']
  to_rpn(["8", "-", "3", "-", "2"])               # ['8', '3', '-', '2', '-']
  ```

  Функция `calc(text)` уже написана: она режет строку на токены и вызывает `to_rpn` и `eval_rpn`.
starter: |
  import re

  PRIORITY = {"+": 1, "-": 1, "*": 2, "/": 2}

  def to_rpn(tokens):
      out, ops = [], []
      ...
      return out

  def eval_rpn(tokens):
      stack = []
      for tok in tokens:
          if tok in PRIORITY:
              b, a = stack.pop(), stack.pop()
              stack.append({"+": a + b, "-": a - b, "*": a * b, "/": a // b if b else 0}[tok])
          else:
              stack.append(int(tok))
      return stack.pop()

  def calc(text):
      return eval_rpn(to_rpn(re.findall(r"\d+|[-+*/()]", text)))
solution: |
  import re

  PRIORITY = {"+": 1, "-": 1, "*": 2, "/": 2}

  def to_rpn(tokens):
      out, ops = [], []
      for tok in tokens:
          if tok in PRIORITY:
              while ops and ops[-1] != "(" and PRIORITY[ops[-1]] >= PRIORITY[tok]:
                  out.append(ops.pop())
              ops.append(tok)
          elif tok == "(":
              ops.append(tok)
          elif tok == ")":
              while ops[-1] != "(":
                  out.append(ops.pop())
              ops.pop()
          else:
              out.append(tok)
      while ops:
          out.append(ops.pop())
      return out

  def eval_rpn(tokens):
      stack = []
      for tok in tokens:
          if tok in PRIORITY:
              b, a = stack.pop(), stack.pop()
              stack.append({"+": a + b, "-": a - b, "*": a * b, "/": a // b if b else 0}[tok])
          else:
              stack.append(int(tok))
      return stack.pop()

  def calc(text):
      return eval_rpn(to_rpn(re.findall(r"\d+|[-+*/()]", text)))
check: |
  assert to_rpn(["2", "+", "3", "*", "4"]) == ["2", "3", "4", "*", "+"]
  assert to_rpn(["(", "2", "+", "3", ")", "*", "4"]) == ["2", "3", "+", "4", "*"]
  assert to_rpn(["8", "-", "3", "-", "2"]) == ["8", "3", "-", "2", "-"], "Левая ассоциативность: (8 - 3) - 2"
  assert calc("2 + 3 * 4") == 14
  assert calc("(2 + 3) * 4") == 20
  assert calc("100 / 7 / 2") == 7
  assert calc("2 * (3 + 4) * (5 - 1)") == 56
  assert calc("((1))") == 1
  assert calc("1 + 2 * 3 - 4 / 2 + (6 - 2) * 3") == 17
hints:
  - "Оператор: пока сверху стека оператор (не `(`) с приоритетом `>=` текущего, перекладывайте его в `out`. Потом положите текущий."
  - "`)`: перекладывайте в `out`, пока сверху не `(`; саму `(` выбросьте. В конце переложите весь стек."
explain: |
  Условие `>=` даёт левую ассоциативность: `8 - 3 - 2` считается как `(8 - 3) - 2`. Для возведения в степень, которое правоассоциативно (`2 ** 3 ** 2` = `2 ** 9`), там стояло бы строгое `>`. Настоящие парсеры (в том числе у Python) чаще пишут рекурсивным спуском, но идея приоритетов та же.
````

## Итог
- RPN не нуждается в скобках и вычисляется одним стеком.
- Сортировочная станция переводит обычную запись в RPN: числа в выход, операторы ждут в стеке.
- Приоритеты и ассоциативность — это условие выталкивания из стека.

# Босс главы: отмена и повтор {#boss}

Ctrl+Z и Ctrl+Shift+Z есть в каждом редакторе, в Figma, в админках. Устроены они на двух стеках: в одном сделанные действия, в другом отменённые. Новое действие стирает стек повторов: история «ветвится», и старая ветка теряется.

````exercise
id: boss
type: code
boss: true
title: Редактор с историей
prompt: |
  Напишите класс `Editor(limit=100)` с атрибутом `text` (строка, сначала пустая):

  - `type(s)` — дописать `s` в конец текста;
  - `delete(n)` — стереть последние `n` символов (если символов меньше — все);
  - `undo()` — отменить последнее действие, `redo()` — повторить отменённое; если отменять или повторять нечего, ничего не делать и вернуть `False`, иначе `True`;
  - новое действие очищает историю повторов;
  - история отмен хранит не больше `limit` последних действий (самые старые забываются).

  Храните в истории **действия**, а не копии всего текста: удалённый кусок, напечатанный кусок. Проверка печатает 100 000 раз в длинный документ.

  Строки в Python неизменяемы, и `text += s` каждый раз копировал бы весь документ. Поэтому текст хранится списком символов `self.chars`: дописывать в конец и стирать с конца дёшево. Свойство `text` уже написано, оно склеивает список.

  ```python
  e = Editor()
  e.type("привет"); e.type(", мир"); e.delete(4)
  e.text        # 'привет,'
  e.undo(); e.text   # 'привет, мир'
  e.undo(); e.text   # 'привет'
  e.redo(); e.text   # 'привет, мир'
  ```
starter: |
  from collections import deque

  class Editor:
      def __init__(self, limit=100):
          self.chars = []                    # текст по символам
          self.done = deque(maxlen=limit)    # (вид, кусок текста)
          self.undone = []

      @property
      def text(self):
          return "".join(self.chars)

      def type(self, s):
          ...

      def delete(self, n):
          ...

      def undo(self):
          ...

      def redo(self):
          ...
solution: |
  from collections import deque

  class Editor:
      def __init__(self, limit=100):
          self.chars = []
          self.done = deque(maxlen=limit)
          self.undone = []

      @property
      def text(self):
          return "".join(self.chars)

      def _apply(self, kind, piece):
          if kind == "type":
              self.chars.extend(piece)
          elif piece:
              del self.chars[-len(piece):]

      def _revert(self, kind, piece):
          self._apply("delete" if kind == "type" else "type", piece)

      def type(self, s):
          self._apply("type", s)
          self.done.append(("type", s))
          self.undone.clear()

      def delete(self, n):
          n = min(n, len(self.chars))
          piece = "".join(self.chars[len(self.chars) - n:])
          self._apply("delete", piece)
          self.done.append(("delete", piece))
          self.undone.clear()

      def undo(self):
          if not self.done:
              return False
          kind, piece = self.done.pop()
          self._revert(kind, piece)
          self.undone.append((kind, piece))
          return True

      def redo(self):
          if not self.undone:
              return False
          kind, piece = self.undone.pop()
          self._apply(kind, piece)
          self.done.append((kind, piece))
          return True
check: |
  import time
  e = Editor()
  e.type("привет"); e.type(", мир"); e.delete(4)
  assert e.text == "привет,", f"После delete(4): {e.text!r}"
  assert e.undo() and e.text == "привет, мир"
  assert e.undo() and e.text == "привет"
  assert e.redo() and e.text == "привет, мир"
  assert e.redo() and e.text == "привет,"
  assert e.redo() is False and e.text == "привет,", "Повторять больше нечего"
  e.undo(); e.type("!")
  assert e.text == "привет, мир!"
  assert e.redo() is False, "Новое действие стирает историю повторов"
  e = Editor()
  e.type("abc"); e.delete(10)
  assert e.text == ""
  assert e.undo() and e.text == "abc", "delete(10) стёр только 3 символа — их и вернуть"
  assert e.undo() and e.text == "" and e.undo() is False
  e = Editor(limit=3)
  for ch in "abcde":
      e.type(ch)
  assert [e.undo() for _ in range(4)] == [True, True, True, False], "Хранить только 3 последних действия"
  assert e.text == "ab"
  e = Editor(limit=1000)
  e.type("x" * 10_000)
  t = time.perf_counter()
  for i in range(100_000):
      e.type("y")
      if i % 1000 == 0:
          e.undo(); e.redo()
  assert time.perf_counter() - t < 3, "Слишком медленно: копии всего текста в истории?"
  assert len(e.text) == 110_000
  assert "self.text +=" not in SOURCE
hints:
  - "Запись истории — пара `(вид, кусок)`. Отмена `type` — стереть `len(кусок)` символов, отмена `delete` — дописать кусок обратно."
  - "`delete(n)`: сначала обрежьте `n` до длины текста и запомните стёртый кусок `\"\".join(self.chars[len(self.chars) - n:])` — его вернёт `undo`. Стереть с конца: `del self.chars[-n:]` (осторожно с n = 0)."
  - "`deque(maxlen=limit)` сама забудет самые старые действия. Не забудьте `self.undone.clear()` в `type` и `delete`."
explain: |
  Это паттерн «Команда»: каждое действие умеет себя применить и отменить. Хранить действия вместо снимков — главное: документ на мегабайт и сто шагов истории — это сто мегабайт снимков против нескольких килобайт команд. Так же устроены миграции Django (`forwards` и `backwards`) и журнал транзакций в базе данных.
````
