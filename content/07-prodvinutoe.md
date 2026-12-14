---
id: advanced
number: 7
title: Продвинутое
summary: Итераторы и генераторы, ленивые вычисления, контекстные менеджеры with и декораторы — механика, на которой держатся Django и его библиотеки.
part: course
---

В этой главе — три механизма, которые выглядят как «магия», пока не разберёшь их устройство:
`for` по чему угодно, `with` и `@декоратор`. В Django они встречаются на каждом шагу:
QuerySet лениво перебирается в `for`, транзакция открывается через `with`, а view защищает
`@login_required`. Разберём, как это работает изнутри.

# Протокол итерации {#iterators}

## Зачем это
`for` в Python перебирает списки, строки, словари, файлы, `range` — что угодно. Понимание,
как он устроен, объясняет ленивость, генераторы и то, почему некоторые объекты
«кончаются» после одного прохода.

## Как это устроено
Два понятия:

- **итерируемый объект** (iterable) — из него можно получить итератор функцией `iter(obj)`:
  список, строка, словарь, файл;
- **итератор** (iterator) — выдаёт значения по одному через `next(it)`, а когда они
  кончились, бросает исключение `StopIteration`.

```python
it = iter(["чай", "кофе"])
print(next(it))
print(next(it))
print(next(it, "больше нет"))  # значение по умолчанию вместо StopIteration
```

Цикл `for` делает ровно это:

```python static
for item in items:
    print(item)

# примерно то же самое:
it = iter(items)
while True:
    try:
        item = next(it)
    except StopIteration:
        break
    print(item)
```

Чтобы свой класс работал в `for`, ему нужны два метода: `__iter__` возвращает итератор
(часто сам объект), `__next__` возвращает следующее значение.

```vs
python: |
  class Countdown:
      def __init__(self, start):
          self.current = start

      def __iter__(self):
          return self

      def __next__(self):
          if self.current <= 0:
              raise StopIteration
          self.current -= 1
          return self.current + 1

  for n in Countdown(3):
      print(n)
js: |
  class Countdown {
    constructor(start) { this.current = start; }

    [Symbol.iterator]() { return this; }

    next() {
      if (this.current <= 0) return { done: true, value: undefined };
      this.current -= 1;
      return { done: false, value: this.current + 1 };
    }
  }

  for (const n of new Countdown(3)) console.log(n);
note: |
  `__iter__` — это `[Symbol.iterator]()`, `__next__` — `next()`. Разница в сигнале конца:
  JS возвращает объект `{ value, done }`, а Python — само значение, а конец обозначает
  исключением `StopIteration`. Функции `iter()` и `next()` — короткая запись для
  `obj[Symbol.iterator]()` и `it.next()`.
```

Список — итерируемый, но не итератор: каждый `for` получает от него новый итератор, поэтому
список можно перебирать сколько угодно раз. А итератор одноразовый: прошли до конца — он пуст.

:::trap Одноразовые объекты
`map`, `filter`, `zip`, `enumerate`, `reversed` и открытый файл возвращают итераторы, а не
списки. Второй проход по ним ничего не даст. Нужно несколько раз — сохраните результат
в список: `pairs = list(zip(a, b))`.
:::

````exercise
id: pages-iterator
type: code
title: Постраничный вывод
prompt: |
  Напишите класс-итератор `Pages(items, per_page)`, который выдаёт список по страницам:

  ```python
  for page in Pages([1, 2, 3, 4, 5], 2):
      print(page)
  # [1, 2]
  # [3, 4]
  # [5]
  ```

  Нужны методы `__iter__` (возвращает сам объект) и `__next__`. Когда страницы кончились,
  `__next__` бросает `StopIteration`.
starter: |
  class Pages:
      def __init__(self, items, per_page):
          self.items = items
          self.per_page = per_page
solution: |
  class Pages:
      def __init__(self, items, per_page):
          self.items = items
          self.per_page = per_page
          self.start = 0

      def __iter__(self):
          return self

      def __next__(self):
          if self.start >= len(self.items):
              raise StopIteration
          page = self.items[self.start:self.start + self.per_page]
          self.start += self.per_page
          return page
check: |
  assert hasattr(Pages, "__iter__") and hasattr(Pages, "__next__"), "В классе нужны методы __iter__ и __next__"
  result = list(Pages([1, 2, 3, 4, 5], 2))
  assert result == [[1, 2], [3, 4], [5]], f"Pages([1..5], 2): ожидали [[1, 2], [3, 4], [5]], получили {result!r}"
  result = list(Pages(["a", "b", "c"], 3))
  assert result == [["a", "b", "c"]], f"Pages(['a', 'b', 'c'], 3): ожидали одну страницу, получили {result!r}"
  assert list(Pages([], 2)) == [], "Для пустого списка страниц быть не должно"
  p = Pages([1, 2, 3], 2)
  assert iter(p) is p, "__iter__ должен возвращать сам объект (return self)"
  assert next(p) == [1, 2] and next(p) == [3], "next() должен выдавать страницы по очереди"
  try:
      next(p)
  except StopIteration:
      pass
  else:
      raise AssertionError("Когда страницы кончились, __next__ должен бросать StopIteration")
hints:
  - "Итератору нужно помнить, где он остановился: заведите в `__init__` атрибут `self.start = 0`."
  - "В `__next__`: если `self.start` дошёл до конца списка — `raise StopIteration`; иначе возьмите срез и сдвиньте `start` на `per_page`."
  - "`page = self.items[self.start:self.start + self.per_page]`, затем `self.start += self.per_page` и `return page`."
explain: |
  Итератор хранит своё положение в атрибуте `start`, и каждый `next` сдвигает его на
  страницу. `for` и `list()` вызывают `__next__`, пока не получат `StopIteration`, —
  это и есть весь протокол итерации.
````

```exercise
id: quiz-reusable
type: quiz
title: Можно ли пройти дважды
prompt: |
  Какие из этих объектов можно перебрать в `for` два раза подряд и оба раза получить все
  элементы? Выберите все верные ответы.
options:
  - "список [1, 2, 3]"
  - "range(3)"
  - "map(str, [1, 2, 3])"
  - "zip(\"ab\", [1, 2])"
  - "словарь {\"a\": 1}"
  - "(n for n in [1, 2, 3])"
answer: [0, 1, 4]
explain: |
  Список, `range` и словарь — итерируемые объекты: каждый `for` получает от них новый
  итератор. `map`, `zip` и генераторное выражение — сами итераторы, одноразовые: второй
  проход окажется пустым.
```

```exercise
id: predict-one-pass
type: predict
title: Второй проход
prompt: Что напечатает этот код?
code: |
  nums = [1, 2, 3]
  doubled = map(lambda n: n * 2, nums)
  print(list(doubled))
  print(list(doubled))

  pairs = zip("ab", [1, 2])
  print(dict(pairs), dict(pairs))
  print(sum(nums), sum(nums))

  it = iter(nums)
  print(next(it), list(it))
answer: |
  [2, 4, 6]
  []
  {'a': 1, 'b': 2} {}
  6 6
  1 [2, 3]
explain: |
  `map` и `zip` возвращают итераторы: первый проход забирает все значения, второй получает
  пустоту. Список `nums` — не итератор, каждый `sum` получает от него свежий итератор.
  А `list(it)` забирает только то, что осталось после `next`.
```

## Итог
- Итерируемый объект отдаёт итератор через `iter()`, итератор выдаёт значения через `next()` и заканчивается `StopIteration`.
- `__iter__` и `__next__` — аналоги `[Symbol.iterator]()` и `next()` в JS.
- `map`, `zip`, `filter`, файлы — одноразовые итераторы; списки можно перебирать много раз.

# Генераторы {#generators}

## Зачем это
Писать класс с `__iter__` и `__next__` ради простой последовательности долго. Генератор
делает то же самое обычной функцией со словом `yield`.

## Как это устроено
Функция, в которой есть `yield`, — генераторная. Её вызов не выполняет тело, а возвращает
объект-генератор. Каждый `next()` выполняет функцию до следующего `yield` и замирает там,
сохранив все локальные переменные.

```python
def countdown(start):
    while start > 0:
        yield start
        start -= 1

for n in countdown(3):
    print(n)
print(list(countdown(5)))
```

Те же пять строк, что класс `Countdown` из прошлого урока. Посмотрите, как функция
«замирает» на `yield`:

```python
def steps():
    print("начали")
    yield 1
    print("продолжили")
    yield 2
    print("закончили")

gen = steps()
print("генератор создан")
print(next(gen))
print(next(gen))
print(next(gen, "конец"))
```

```walk
- code: gen = steps()
  note: Тело функции ещё не выполнялось — создан только объект-генератор. Поэтому первым печатается «генератор создан».
- code: print(next(gen))
  note: Функция работает до первого yield — печатает «начали» и отдаёт 1. Здесь она замирает.
- code: print(next(gen))
  note: Продолжает с того же места — «продолжили» — и отдаёт 2 на втором yield.
- code: print(next(gen, "конец"))
  note: Доходит до конца функции — «закончили». Значений больше нет, это StopIteration, и next возвращает значение по умолчанию.
```

```vs
python: |
  def ids(prefix):
      n = 1
      while True:
          yield f"{prefix}-{n}"
          n += 1

  def all_items():
      yield from ["чай", "кофе"]
      yield "сок"

  gen = ids("заказ")
  print(next(gen), next(gen))
  print(list(all_items()))
js: |
  function* ids(prefix) {
    let n = 1;
    while (true) {
      yield `${prefix}-${n}`;
      n += 1;
    }
  }

  function* allItems() {
    yield* ["чай", "кофе"];
    yield "сок";
  }
note: |
  Почти один в один с `function*` в JS. Звёздочка не нужна: функцию делает генераторной
  само слово `yield` в теле. `yield from` — это `yield*`: отдать по очереди все значения
  другого итерируемого объекта. Бесконечный цикл в генераторе безопасен — значения
  вычисляются, только когда их просят.
```

:::note return в генераторе
`return` в генераторе просто завершает его (это `StopIteration`). Значение после `return`
в обычном `for` теряется, поэтому генераторы отдают данные только через `yield`.
:::

```exercise
id: chunks-generator
type: code
title: Порции
prompt: |
  Напишите генератор `chunks(items, size)`, который выдаёт элементы порциями — списками
  по `size` штук (последняя порция может быть короче):

  `list(chunks(range(7), 3))` → `[[0, 1, 2], [3, 4, 5], [6]]`

  `items` — любой итерируемый объект, даже генератор, поэтому срезы `items[i:i + size]`
  не подойдут: перебирайте его циклом `for`. И порции должны выдаваться лениво —
  не читайте весь вход заранее.
starter: |
  def chunks(items, size):
      result = []
      return result
solution: |
  def chunks(items, size):
      batch = []
      for item in items:
          batch.append(item)
          if len(batch) == size:
              yield batch
              batch = []
      if batch:
          yield batch
check: |
  import inspect
  import itertools

  assert inspect.isgeneratorfunction(chunks), "chunks должна быть генератором: используйте yield"
  result = list(chunks(range(7), 3))
  assert result == [[0, 1, 2], [3, 4, 5], [6]], f"chunks(range(7), 3): ожидали [[0, 1, 2], [3, 4, 5], [6]], получили {result!r}"
  result = list(chunks(["a", "b", "c", "d"], 2))
  assert result == [["a", "b"], ["c", "d"]], f"chunks(['a', 'b', 'c', 'd'], 2): ожидали [['a', 'b'], ['c', 'd']], получили {result!r}"
  assert list(chunks([], 3)) == [], "Для пустого входа порций быть не должно (и пустой порции тоже)"
  gen_input = (n * 10 for n in range(5))
  result = list(chunks(gen_input, 2))
  assert result == [[0, 10], [20, 30], [40]], f"Вход-генератор: ожидали [[0, 10], [20, 30], [40]], получили {result!r}"
  first = next(chunks(itertools.count(), 2))
  assert first == [0, 1], f"Для бесконечного входа первая порция должна быть [0, 1], получили {first!r}"
hints:
  - "Копите элементы в списке `batch`; как только в нём `size` штук — отдайте его через `yield` и начните новый."
  - "После цикла в `batch` могли остаться элементы — отдайте и их, но только если список не пустой."
  - "`for item in items: batch.append(item)`; `if len(batch) == size: yield batch; batch = []`; после цикла `if batch: yield batch`."
explain: |
  Генератор отдаёт порцию сразу, как только она набралась, и замирает до следующего
  запроса. Поэтому он работает и с бесконечным `itertools.count()`: чтобы получить первую
  порцию, ему нужно прочитать всего два числа.
```

```exercise
id: predict-generator-pause
type: predict
title: Генератор на паузе
prompt: Что напечатает этот код?
code: |
  def numbers():
      for n in [1, 2, 3]:
          print(f"даю {n}")
          yield n

  gen = numbers()
  print("старт")
  for n in gen:
      print(f"взяла {n}")
      if n == 2:
          break
  print(list(gen))
answer: |
  старт
  даю 1
  взяла 1
  даю 2
  взяла 2
  даю 3
  [3]
explain: |
  До первого `next` тело генератора не выполняется, поэтому «старт» — первым. Дальше
  генератор и цикл чередуются: «даю» — «взяла». После `break` генератор не сброшен, а
  стоит на паузе после двойки, и `list(gen)` продолжает с этого места.
```

## Итог
- Функция с `yield` возвращает генератор; тело выполняется по кусочкам при каждом `next`.
- Генератор помнит своё состояние между вызовами — как `function*` в JS, только без звёздочки.
- `yield from` отдаёт все значения другого итерируемого объекта, как `yield*`.

# Ленивость и генераторные выражения {#lazy}

## Зачем это
Файл журнала на гигабайт, миллион строк из базы, бесконечная последовательность номеров —
всё это нельзя держать в памяти списком. Ленивые вычисления обрабатывают данные по одному
элементу, когда он нужен.

## Как это устроено
Генераторное выражение (generator expression) выглядит как генератор списка, но в круглых
скобках. Оно не строит список, а возвращает генератор.

```python
import sys

squares_list = [n * n for n in range(100_000)]  # 100 000 чисел в памяти
squares_gen = (n * n for n in range(100_000))   # только «рецепт»

print(sys.getsizeof(squares_list) > 100_000)
print(sys.getsizeof(squares_gen) < 1_000)
print(sum(squares_gen))
print(sum(n * n for n in range(100_000)))       # в вызове функции скобки можно не дублировать
```

Генераторы можно соединять в конвейер: каждый элемент проходит все шаги, прежде чем
начнётся следующий, и промежуточных списков нет.

```vs
python: |
  orders = [120, 4500, 80, 990, 15000, 300]

  big = (price for price in orders if price > 500)
  with_tax = (round(price * 1.2) for price in big)
  print(with_tax)
  print(sum(with_tax))
js: |
  const orders = [120, 4500, 80, 990, 15000, 300];

  // Методы массивов жадные: каждый шаг строит новый массив
  const total = orders
    .filter((p) => p > 500)
    .map((p) => Math.round(p * 1.2))
    .reduce((a, b) => a + b, 0);

  // Ленивые помощники итераторов (ES2025)
  const lazy = orders.values().filter((p) => p > 500).map((p) => Math.round(p * 1.2));
note: |
  `filter().map()` у массивов в JS создаёт промежуточные массивы. Генераторные выражения
  ближе к новым помощникам итераторов (`values().filter().map()`): ничего не вычисляется,
  пока результат не начнут перебирать. Поэтому `print(with_tax)` показывает объект
  генератора, а не числа.
```

Этот же принцип в Django: `Book.objects.filter(...)` ничего не запрашивает у базы, пока
вы не начнёте перебирать результат.

:::trap Генератор — не список
У генератора нет `len()` и индексов, его нельзя перебрать дважды, а `if gen:` всегда
истинно — даже если он ничего не выдаст. Нужен список — так и пишите: `list(gen)` или
квадратные скобки.
:::

```exercise
id: predict-lazy-in
type: predict
title: Проверка съедает элементы
prompt: Что напечатает этот код?
code: |
  squares = (n * n for n in range(1, 6))
  print(9 in squares)
  print(list(squares))
  print(sum(n * n for n in range(1, 6)))

  evens = [n for n in range(6) if n % 2 == 0]
  print(evens, evens)
answer: |
  True
  [16, 25]
  55
  [0, 2, 4] [0, 2, 4]
explain: |
  Оператор `in` перебирает генератор, пока не найдёт 9, — значения 1, 4 и 9 уже забраны.
  В `list` попадает только остаток. Третья строка создаёт новый генератор, поэтому сумма
  полная. Список в квадратных скобках можно читать сколько угодно раз.
```

````exercise
id: lazy-errors
type: code
title: Только ошибки
prompt: |
  Журнал приходит потоком строк вида `"INFO заказ принят"` или `"ERROR нет на складе"`.
  Напишите функцию `errors(lines)`, которая возвращает **ленивый** поток сообщений об
  ошибках — без префикса `"ERROR "`:

  ```python
  list(errors(["INFO ок", "ERROR нет на складе", "ERROR таймаут"]))
  # ['нет на складе', 'таймаут']
  ```

  Поток может быть огромным, поэтому не собирайте всё в список: верните генераторное
  выражение (или сделайте функцию генератором).
starter: |
  def errors(lines):
      return [line[6:] for line in lines if line.startswith("ERROR ")]
solution: |
  def errors(lines):
      return (line.removeprefix("ERROR ") for line in lines if line.startswith("ERROR "))
check: |
  result = list(errors(["INFO ок", "ERROR нет на складе", "ERROR таймаут"]))
  assert result == ["нет на складе", "таймаут"], f"Ожидали ['нет на складе', 'таймаут'], получили {result!r}"
  assert list(errors(["INFO всё хорошо"])) == [], "Если ошибок нет, поток должен быть пустым"
  assert list(errors(["WARNING ERROR не в начале"])) == [], "Ошибка — только строка, которая начинается с 'ERROR '"

  read = 0

  def source():
      global read
      for n in range(1, 1000):
          read += 1
          yield f"ERROR сбой {n}" if n % 3 == 0 else f"INFO ок {n}"

  stream = errors(source())
  assert iter(stream) is stream, "errors должна возвращать ленивый поток (генератор), а не список"
  first = next(stream)
  assert first == "сбой 3", f"Первая ошибка — 'сбой 3', получили {first!r}"
  assert read == 3, f"Чтобы найти первую ошибку, хватает трёх строк, а прочитано {read}: поток не ленивый"
hints:
  - "Квадратные скобки строят весь список сразу. Какие скобки дают генератор?"
  - "Префикс удобно убрать методом `line.removeprefix(\"ERROR \")` или срезом `line[6:]`."
  - "`return (line.removeprefix(\"ERROR \") for line in lines if line.startswith(\"ERROR \"))`."
explain: |
  Круглые скобки вместо квадратных превращают генератор списка в генераторное выражение.
  Оно ничего не делает при вызове `errors`, а читает строки по одной, только когда у него
  просят следующую ошибку, — поэтому для первой ошибки хватило трёх строк из тысячи.
````

## Итог
- `(выражение for x in ...)` — генераторное выражение: ленивое, почти не занимает памяти.
- Генераторы складываются в конвейер без промежуточных списков.
- У генератора нет `len()`, индексов и второго прохода; `if gen:` всегда истинно.

# itertools кратко {#itertools}

## Зачем это
Нарезать на порции, пронумеровать, склеить несколько источников, сгруппировать подряд
идущие элементы — для этого в модуле `itertools` есть готовые ленивые инструменты.

## Как это устроено
Самые полезные — в одном примере. Все они возвращают итераторы, поэтому для печати
оборачиваем их в `list`.

```python
from itertools import accumulate, batched, chain, count, groupby, islice, pairwise

print(list(islice(count(100), 3)))                # бесконечный счёт, берём первые 3
print(list(batched(["a", "b", "c", "d", "e"], 2)))  # порции по 2 (кортежи)
print(list(chain([1, 2], (3, 4), "аб")))          # склеить несколько источников
print(list(pairwise([10, 12, 15])))               # соседние пары
print(list(accumulate([100, -30, 50])))           # накопительная сумма: остаток на счёте

words = ["арбуз", "абрикос", "банан", "вишня", "апельсин"]
for letter, group in groupby(sorted(words), key=lambda w: w[0]):
    print(letter, list(group))
```

| Функция | Что делает |
|---|---|
| `count(start)` | бесконечный счёт: 100, 101, 102… |
| `islice(it, n)` | первые `n` элементов любого итератора (срез для ленивых) |
| `batched(it, n)` | порции по `n` |
| `chain(a, b, …)` | все элементы `a`, потом все `b` |
| `pairwise(it)` | пары соседей: `(a, b)`, `(b, c)`… |
| `accumulate(it)` | накопительные суммы |
| `groupby(it, key)` | группы **подряд идущих** элементов с одинаковым ключом |

```vs
python: |
  from itertools import groupby

  words = ["арбуз", "абрикос", "банан", "апельсин"]
  for letter, group in groupby(words, key=lambda w: w[0]):
      print(letter, list(group))
js: |
  const words = ["арбуз", "абрикос", "банан", "апельсин"];
  const groups = Object.groupBy(words, (w) => w[0]);
  // { "а": ["арбуз", "абрикос", "апельсин"], "б": ["банан"] }
note: |
  `Object.groupBy` собирает все элементы с одинаковым ключом вместе. `itertools.groupby`
  группирует только подряд идущие, поэтому «апельсин» попал в отдельную группу. Это не баг:
  так он работает лениво, не читая всё заранее. Перед `groupby` данные сортируют по тому же ключу.
```

```exercise
id: fill-itertools
type: fill
title: Рассадка гостей
prompt: |
  Заполните пропуски. Гостей рассаживают по трое за стол, столы нумеруются с 1.
  Нужен список пар «номер стола — гости», а затем только первые два стола.
starter: |
  from itertools import batched, count, islice

  guests = ["Аня", "Борис", "Вера", "Глеб", "Дина", "Егор", "Жанна"]
  numbers = ___(1)
  tables = list(zip(numbers, ___(guests, 3)))
  print(tables)
  first_two = list(___(tables, 2))
  print(first_two)
solution: |
  from itertools import batched, count, islice

  guests = ["Аня", "Борис", "Вера", "Глеб", "Дина", "Егор", "Жанна"]
  numbers = count(1)
  tables = list(zip(numbers, batched(guests, 3)))
  print(tables)
  first_two = list(islice(tables, 2))
  print(first_two)
check: |
  expected = [(1, ("Аня", "Борис", "Вера")), (2, ("Глеб", "Дина", "Егор")), (3, ("Жанна",))]
  assert tables == expected, f"tables: ожидали {expected}, получили {tables}"
  assert first_two == expected[:2], f"first_two: ожидали первые два стола, получили {first_two}"
hints:
  - "Номера столов — бесконечный счёт, порции гостей — `batched`, первые элементы — `islice`."
  - "`zip` останавливается на самом коротком источнике, поэтому бесконечный `count` здесь безопасен."
  - "Пропуски по порядку: `count`, `batched`, `islice`."
explain: |
  `count(1)` бесконечен, но `zip` заканчивается вместе с самым коротким источником — порциями
  гостей. `batched` режет список по трое (последний стол — неполный), а `islice` берёт первые
  элементы любого итерируемого объекта, даже ленивого, у которого нет срезов.
```

````exercise
id: daily-totals
type: fix
title: Продажи по дням
prompt: |
  Функция `daily_totals(sales)` получает список пар `(дата, сумма)` в произвольном порядке
  (дата — строка `"2026-05-14"`) и должна вернуть список пар `(дата, сумма за день)`,
  упорядоченный по дате:

  ```python
  daily_totals([("2026-05-15", 300), ("2026-05-14", 120), ("2026-05-15", 50)])
  # ожидали:  [("2026-05-14", 120), ("2026-05-15", 350)]
  # получаем: [("2026-05-15", 300), ("2026-05-14", 120), ("2026-05-15", 50)]
  ```

  Одна и та же дата попадает в результат несколько раз. Найдите причину и исправьте.
starter: |
  from itertools import groupby

  def daily_totals(sales):
      result = []
      for day, group in groupby(sales, key=lambda sale: sale[0]):
          result.append((day, sum(amount for _, amount in group)))
      return result
solution: |
  from itertools import groupby

  def daily_totals(sales):
      result = []
      ordered = sorted(sales, key=lambda sale: sale[0])
      for day, group in groupby(ordered, key=lambda sale: sale[0]):
          result.append((day, sum(amount for _, amount in group)))
      return result
check: |
  sales = [("2026-05-15", 300), ("2026-05-14", 120), ("2026-05-15", 50), ("2026-05-13", 10), ("2026-05-14", 80)]
  result = daily_totals(sales)
  expected = [("2026-05-13", 10), ("2026-05-14", 200), ("2026-05-15", 350)]
  assert result == expected, f"Ожидали {expected}, получили {result}"
  assert daily_totals([]) == [], "Для пустого списка продаж ожидали []"
  result = daily_totals([("2026-01-01", 5)])
  assert result == [("2026-01-01", 5)], f"Одна продажа: ожидали [('2026-01-01', 5)], получили {result}"
hints:
  - "Запустите заготовку на примере из задания: почему одна и та же дата попала в результат дважды?"
  - "`groupby` объединяет только подряд идущие элементы. Отсортируйте продажи по дате перед группировкой."
  - "`ordered = sorted(sales, key=lambda sale: sale[0])` и передайте в `groupby` уже `ordered`."
explain: |
  `groupby` идёт по данным один раз и начинает новую группу, как только ключ меняется.
  После сортировки по дате все продажи одного дня стоят рядом и попадают в одну группу,
  а строки дат в формате ГГГГ-ММ-ДД сортируются так же, как сами даты.
````

## Итог
- `itertools` — ленивые инструменты: `count`, `islice`, `batched`, `chain`, `pairwise`, `accumulate`.
- `islice` — «срез» для итераторов и генераторов, у которых нет индексов.
- `groupby` группирует только подряд идущие элементы — сначала сортируйте по тому же ключу.

# with и файлы {#with}

## Зачем это
Файл нужно закрыть, соединение — вернуть, блокировку — снять, даже если в середине
случилась ошибка. Конструкция `with` делает это автоматически.

## Как это устроено
`open(путь, режим, encoding=...)` открывает файл, а `with` гарантирует, что он закроется
при выходе из блока — как бы этот выход ни случился.

```python
with open("/tmp/todo.txt", "w", encoding="utf-8") as f:
    f.write("купить хлеб\n")
    f.write("вернуть книгу в библиотеку\n")

with open("/tmp/todo.txt", encoding="utf-8") as f:
    for line in f:              # файл — итератор по строкам
        print(line.rstrip("\n"))

print(f.closed)                 # True: файл закрыт
```

Режимы: `"r"` — чтение (по умолчанию), `"w"` — запись с нуля (старое содержимое стирается),
`"a"` — дописать в конец, `"x"` — создать, только если файла ещё нет. Буква `"b"`
(`"rb"`, `"wb"`) — двоичный режим для картинок и архивов.

```vs
python: |
  f = open("/tmp/log.txt", "w", encoding="utf-8")
  try:
      f.write("старт\n")
  finally:
      f.close()

  # То же самое короче:
  with open("/tmp/log.txt", "a", encoding="utf-8") as f:
      f.write("ещё строка\n")

  with open("/tmp/log.txt", encoding="utf-8") as f:
      print(f.read())
js: |
  // Node: закрываем вручную в finally
  const handle = await fs.open("/tmp/log.txt", "w");
  try {
    await handle.write("старт\n");
  } finally {
    await handle.close();
  }

  // TypeScript 5.2+: using сам освободит ресурс в конце блока
  await using file = await fs.open("/tmp/log.txt", "a");
  await file.write("ещё строка\n");
note: |
  `with` — это `try`/`finally`, упакованный в объект. Ближайший аналог — `using` в
  TypeScript: при выходе из блока вызывается метод освобождения ресурса. В Python `with`
  используется повсюду: файлы, блокировки, транзакции базы данных
  (в Django — `with transaction.atomic():`).
```

:::trap Всегда указывайте encoding
Без `encoding="utf-8"` Python берёт кодировку из настроек системы. На Windows это может
оказаться `cp1251`, и файл с кириллицей, записанный на сервере, прочитается кракозябрами
или упадёт с `UnicodeDecodeError`. Пишите `encoding="utf-8"` в каждом `open` для текста.
:::

:::tip Короткий путь
Для «прочитать или записать целиком» есть `pathlib`:
`Path("/tmp/todo.txt").read_text(encoding="utf-8")` и `.write_text(текст, encoding="utf-8")`.
Файл открывается и закрывается внутри.
:::

```exercise
id: todo-file
type: code
title: Список дел в файле
prompt: |
  Напишите две функции:

  - `save_todo(path, items)` записывает дела в файл, каждое на своей строке с номером:
    `1. купить хлеб`, `2. полить цветы`…;
  - `load_todo(path)` читает такой файл и возвращает список дел без номеров.

  Используйте `with open(...)` и `encoding="utf-8"`. Файлы — в папке `/tmp`.
starter: |
  def save_todo(path, items):
      ...

  def load_todo(path):
      ...
solution: |
  def save_todo(path, items):
      with open(path, "w", encoding="utf-8") as f:
          for number, item in enumerate(items, start=1):
              f.write(f"{number}. {item}\n")

  def load_todo(path):
      with open(path, encoding="utf-8") as f:
          return [line.rstrip("\n").split(". ", 1)[1] for line in f if line.strip()]
check: |
  path = "/tmp/lab_todo.txt"
  save_todo(path, ["купить хлеб", "полить цветы", "позвонить в 10. 30"])
  with open(path, encoding="utf-8") as fh:
      text = fh.read()
  expected = "1. купить хлеб\n2. полить цветы\n3. позвонить в 10. 30\n"
  assert text == expected, f"Содержимое файла: ожидали {expected!r}, получили {text!r}"
  result = load_todo(path)
  assert result == ["купить хлеб", "полить цветы", "позвонить в 10. 30"], f"load_todo: получили {result!r}"
  save_todo(path, ["одно дело"])
  result = load_todo(path)
  assert result == ["одно дело"], f"Повторная запись должна заменять файл, а не дописывать: получили {result!r}"
  assert "encoding" in SOURCE, "Укажите encoding=\"utf-8\" в open"
hints:
  - "Для записи — режим `\"w\"`, для номеров — `enumerate(items, start=1)`."
  - "При чтении у каждой строки есть `\\n` в конце, а номер отделён от текста первой точкой с пробелом: `line.split(\". \", 1)`."
  - "Запись: `f.write(f\"{number}. {item}\\n\")`. Чтение: `[line.rstrip(\"\\n\").split(\". \", 1)[1] for line in f]`."
explain: |
  `with` закрывает файл сразу после блока, поэтому `load_todo` видит всё, что записал
  `save_todo`. Режим `"w"` каждый раз начинает файл заново, а `split(". ", 1)` режет только
  по первой точке — точки внутри самого дела не мешают.
```

```exercise
id: predict-file-modes
type: predict
title: w или a
prompt: Что напечатает этот код?
code: |
  path = "/tmp/lab_modes.txt"
  with open(path, "w", encoding="utf-8") as f:
      f.write("один\n")
  with open(path, "a", encoding="utf-8") as f:
      f.write("два\n")
  with open(path, "w", encoding="utf-8") as f:
      f.write("три\n")
  with open(path, "a", encoding="utf-8") as f:
      f.write("четыре\n")
  with open(path, encoding="utf-8") as f:
      print(f.read().split())
  print(f.closed)
answer: |
  ['три', 'четыре']
  True
explain: |
  Режим `"w"` стирает файл при открытии, поэтому «один» и «два» пропали при втором `"w"`.
  `"a"` дописывает в конец. Переменная `f` после блока `with` по-прежнему существует,
  но файл уже закрыт.
```

## Итог
- `with open(path, mode, encoding="utf-8") as f:` — файл закроется сам, даже при ошибке.
- `"r"` — читать, `"w"` — писать с нуля, `"a"` — дописывать; файл можно перебирать по строкам.
- `with` — это `try`/`finally` в одном слове, как `using` в TypeScript.

# Свой контекстный менеджер {#own-context}

## Зачем это
«Сделать что-то в начале и обязательно убрать за собой в конце» встречается постоянно:
замерить время, временно поменять настройку, открыть и закрыть транзакцию. Свой контекстный
менеджер упаковывает такую пару действий в один `with`.

## Как это устроено
Контекстный менеджер — объект с двумя методами:

- `__enter__(self)` — вызывается в начале блока; что он вернёт, попадёт в переменную после `as`;
- `__exit__(self, exc_type, exc, tb)` — вызывается в конце, даже при ошибке. Если ошибка была,
  в аргументах её тип, само исключение и трассировка; иначе — три `None`. Вернёт `True` —
  ошибка будет подавлена.

```vs
python: |
  import time

  class Timer:
      def __enter__(self):
          self.start = time.perf_counter()
          return self

      def __exit__(self, exc_type, exc, tb):
          self.seconds = time.perf_counter() - self.start
          print(f"Заняло {self.seconds:.4f} с")
          return False  # ошибки не глушим

  with Timer() as t:
      total = sum(range(100_000))
  print(total, t.seconds > 0)
js: |
  class Timer {
    constructor() {
      this.start = performance.now();
    }
    [Symbol.dispose]() {
      this.ms = performance.now() - this.start;
      console.log(`Заняло ${this.ms} мс`);
    }
  }

  {
    using t = new Timer();
    // ...работа...
  } // здесь вызовется [Symbol.dispose]()
note: |
  `__exit__` — это `[Symbol.dispose]()`. Отличие: Python передаёт в `__exit__` сведения
  об ошибке, и менеджер может решить, что с ней делать, — например, откатить транзакцию
  или подавить исключение. У `Symbol.dispose` таких аргументов нет.
```

Писать класс не обязательно. Декоратор `contextlib.contextmanager` превращает генератор
с одним `yield` в контекстный менеджер:

```python
from contextlib import contextmanager

@contextmanager
def tag(name):
    print(f"<{name}>")
    try:
        yield
    finally:
        print(f"</{name}>")

with tag("ul"):
    with tag("li"):
        print("чай")
```

```walk
- code: print(f"<{name}>")
  note: Всё до yield — это __enter__. Выполняется при входе в блок with.
- code: yield
  note: Здесь генератор замирает, и выполняется тело блока with. Значение после yield (если есть) попадёт в переменную после as.
- code: |
    finally:
        print(f"</{name}>")
  note: Всё после yield — это __exit__. Если в блоке случилась ошибка, она «вылетит» из yield, поэтому уборку кладут в finally — иначе она не выполнится.
```

:::note Где это встретится
`with transaction.atomic():` в Django открывает транзакцию и откатывает её, если внутри
блока случилось исключение. А в тестах `with self.assertRaises(ValueError):` и
`with override_settings(DEBUG=True):` — тоже контекстные менеджеры.
:::

````exercise
id: temporary-setting
type: code
title: Временная настройка
prompt: |
  Напишите контекстный менеджер `temporary(settings, key, value)`: внутри блока `with`
  в словаре `settings` значение `key` заменено на `value`, а после блока возвращается
  прежнее — даже если в блоке случилась ошибка (саму ошибку не подавляйте).
  Если ключа раньше не было, после блока его не должно остаться.

  ```python
  settings = {"currency": "RUB"}
  with temporary(settings, "currency", "USD"):
      print(settings["currency"])  # USD
  print(settings["currency"])      # RUB
  ```

  Можно классом с `__enter__`/`__exit__` или через `@contextmanager`.
starter: |
  from contextlib import contextmanager

  @contextmanager
  def temporary(settings, key, value):
      settings[key] = value
      yield
solution: |
  from contextlib import contextmanager

  _MISSING = object()

  @contextmanager
  def temporary(settings, key, value):
      old = settings.get(key, _MISSING)
      settings[key] = value
      try:
          yield
      finally:
          if old is _MISSING:
              del settings[key]
          else:
              settings[key] = old
check: |
  settings = {"currency": "RUB", "debug": False}
  with temporary(settings, "currency", "USD"):
      inside = settings["currency"]
  assert inside == "USD", f"Внутри блока ожидали 'USD', получили {inside!r}"
  assert settings == {"currency": "RUB", "debug": False}, f"После блока настройки должны вернуться: получили {settings}"

  try:
      with temporary(settings, "debug", True):
          raise ValueError("сбой внутри блока")
  except ValueError:
      pass
  else:
      raise AssertionError("Ошибку внутри блока подавлять нельзя: ValueError должна вылететь наружу")
  assert settings["debug"] is False, f"После ошибки значение тоже должно вернуться: debug = {settings['debug']!r}"

  with temporary(settings, "theme", "dark"):
      inside = settings.get("theme")
  assert inside == "dark", f"Внутри блока ожидали theme = 'dark', получили {inside!r}"
  assert "theme" not in settings, f"Ключа theme раньше не было — после блока его быть не должно: {settings}"

  with temporary(settings, "debug", None):
      pass
  assert settings["debug"] is False, "Значение None внутри блока не должно мешать вернуть прежнее"
hints:
  - "Запомните старое значение до замены. Чтобы отличить «ключа не было» от «там лежал None», удобно завести особый объект-метку: `_MISSING = object()`."
  - "Восстановление положите в `finally` вокруг `yield` — тогда оно выполнится и при ошибке в блоке."
  - "`old = settings.get(key, _MISSING)`, затем `try: yield` / `finally:` — если `old is _MISSING`, то `del settings[key]`, иначе `settings[key] = old`."
explain: |
  Ошибка из блока `with` «вылетает» прямо из `yield`, поэтому восстановление стоит в
  `finally`: оно выполнится в любом случае, а исключение полетит дальше. Объект-метка
  `_MISSING` отличает «ключа не было» от «значение было `None`». Так же устроен
  `override_settings` в тестах Django.
````

```exercise
id: predict-exit
type: predict
title: Вход и выход
prompt: Что напечатает этот код?
code: |
  class Step:
      def __init__(self, name, swallow=False):
          self.name = name
          self.swallow = swallow

      def __enter__(self):
          print("вход", self.name)
          return self.name.upper()

      def __exit__(self, exc_type, exc, tb):
          print("выход", self.name, exc_type.__name__ if exc_type else "-")
          return self.swallow

  with Step("a") as value:
      print(value)

  with Step("b", swallow=True):
      raise ValueError("упс")
  print("дальше")

  try:
      with Step("c"):
          raise KeyError("ключ")
  except KeyError:
      print("поймали снаружи")
answer: |
  вход a
  A
  выход a -
  вход b
  выход b ValueError
  дальше
  вход c
  выход c KeyError
  поймали снаружи
explain: |
  В переменную после `as` попадает то, что вернул `__enter__`, — здесь `"A"`. `__exit__`
  вызывается всегда и знает тип ошибки. `Step("b")` вернул `True` и подавил `ValueError`,
  поэтому программа пошла дальше. `Step("c")` вернул `False` — исключение полетело наружу
  уже после того, как `__exit__` отработал.
```

## Итог
- Контекстный менеджер — объект с `__enter__` и `__exit__`; `__exit__` вызывается всегда и видит ошибку.
- `@contextmanager`: код до `yield` — вход, после — выход; уборку кладите в `finally`.
- `__exit__`, вернувший `True`, подавляет исключение — пользуйтесь этим осознанно.

# Декораторы {#decorators}

## Зачем это
Замерить время, закэшировать результат, проверить права, записать в журнал — и всё это
для десятка функций, не трогая их код. Декоратор оборачивает функцию дополнительным
поведением. В Django они повсюду: `@admin.register`, `@login_required`, `@api.get`.

## Как это устроено
Функции в Python — обычные объекты: их можно передать в другую функцию и вернуть из неё.
Декоратор — функция, которая принимает функцию и возвращает новую, обычно обёртку вокруг
старой. Сначала вручную:

```python
def log_calls(func):
    def wrapper(*args, **kwargs):
        print(f"→ {func.__name__}{args}")
        result = func(*args, **kwargs)
        print(f"← {result!r}")
        return result
    return wrapper

def add(a, b):
    return a + b

add = log_calls(add)   # заменили функцию обёрткой
print(add(2, 3))
```

`*args, **kwargs` в обёртке принимают любые аргументы и передают их дальше без изменений.
А запись `@` — просто сокращение для той же замены:

```python
def log_calls(func):
    def wrapper(*args, **kwargs):
        print(f"→ {func.__name__}{args}")
        return func(*args, **kwargs)
    return wrapper

@log_calls             # то же, что multiply = log_calls(multiply) после def
def multiply(a, b):
    return a * b

print(multiply(4, 5))
print(multiply.__name__)  # wrapper — имя потерялось
```

Обёртка «прячет» исходную функцию: у неё чужое имя и нет документации. Это мешает отладке
и инструментам. Лечится декоратором `functools.wraps`:

```vs
python: |
  import functools
  import time

  def timed(func):
      @functools.wraps(func)      # скопировать имя, docstring и т. д.
      def wrapper(*args, **kwargs):
          start = time.perf_counter()
          try:
              return func(*args, **kwargs)
          finally:
              print(f"{func.__name__}: {time.perf_counter() - start:.4f} с")
      return wrapper

  @timed
  def build_report(n):
      """Собирает отчёт."""
      return sum(range(n))

  print(build_report(100_000))
  print(build_report.__name__, build_report.__doc__)
js: |
  function timed(fn) {
    return function (...args) {
      const start = performance.now();
      try {
        return fn(...args);
      } finally {
        console.log(`${fn.name}: ${performance.now() - start} мс`);
      }
    };
  }

  const buildReport = timed(function buildReport(n) {
    let s = 0;
    for (let i = 0; i < n; i++) s += i;
    return s;
  });
note: |
  В JS это обычная функция высшего порядка (HOF). Python добавляет только синтаксис `@`
  над `def`. Декораторы TypeScript (`@decorator`) применяются лишь к классам и их членам,
  а в Python — к любой функции и любому классу. `@property`, `@classmethod` и `@dataclass`
  из прошлой главы — тоже декораторы.
```

Готовый полезный декоратор — `functools.cache`: запоминает результат для каждого набора
аргументов.

```python
from functools import cache

@cache
def delivery_cost(city):
    print(f"считаем доставку: {city}")
    return len(city) * 50

print(delivery_cost("Казань"))
print(delivery_cost("Казань"))    # из кэша: «считаем» не печатается
print(delivery_cost.cache_info())
```

:::trap Кэш помнит всё и навсегда
Аргументы `@cache` должны быть хешируемыми (список передать нельзя — `TypeError`), а
результаты хранятся, пока работает программа. Не кэшируйте функции, которые зависят от
текущего времени или базы данных: они будут возвращать устаревшее. Нужно ограничение по
размеру — `@functools.lru_cache(maxsize=128)`.
:::

````exercise
id: count-calls
type: code
title: Счётчик вызовов
prompt: |
  Напишите декоратор `count_calls`. Обёрнутая функция работает как раньше (с любыми
  аргументами), а в атрибуте `calls` хранит, сколько раз её вызвали. Имя функции
  сохраните через `functools.wraps`.

  ```python
  @count_calls
  def greet(name):
      return f"Привет, {name}"

  greet("Аня"); greet(name="Борис")
  greet.calls      # 2
  greet.__name__   # 'greet'
  ```
starter: |
  import functools

  def count_calls(func):
      return func
solution: |
  import functools

  def count_calls(func):
      @functools.wraps(func)
      def wrapper(*args, **kwargs):
          wrapper.calls += 1
          return func(*args, **kwargs)
      wrapper.calls = 0
      return wrapper
check: |
  @count_calls
  def greet(name, punctuation="!"):
      """Приветствие."""
      return f"Привет, {name}{punctuation}"

  @count_calls
  def total(*prices):
      return sum(prices)

  assert getattr(greet, "calls", None) == 0, f"До первого вызова calls должен быть 0, получили {getattr(greet, 'calls', None)!r}"
  assert greet("Аня") == "Привет, Аня!", "Функция должна возвращать прежний результат"
  assert greet(name="Борис", punctuation=".") == "Привет, Борис.", "Именованные аргументы тоже должны передаваться"
  assert greet.calls == 2, f"После двух вызовов ожидали calls == 2, получили {greet.calls!r}"
  assert total(1, 2, 3) == 6, "total(1, 2, 3) должна вернуть 6"
  assert total.calls == 1 and greet.calls == 2, "У каждой функции должен быть свой счётчик"
  assert greet.__name__ == "greet" and greet.__doc__ == "Приветствие.", (
      f"Сохраните имя и описание функции через functools.wraps: сейчас __name__ = {greet.__name__!r}"
  )
hints:
  - "Внутри `count_calls` определите обёртку `wrapper(*args, **kwargs)`, которая вызывает `func` и возвращает её результат."
  - "Функция — объект, ей можно добавить атрибут: `wrapper.calls = 0` до `return wrapper`, а внутри обёртки — `wrapper.calls += 1`."
  - "Над `def wrapper` поставьте `@functools.wraps(func)`, а в конце `count_calls` — `return wrapper`."
explain: |
  Каждый вызов `count_calls` создаёт новую обёртку со своим атрибутом `calls`, поэтому
  счётчики разных функций не смешиваются. `*args, **kwargs` пропускают любые аргументы,
  а `functools.wraps` копирует в обёртку имя и docstring исходной функции.
````

```exercise
id: predict-decorator-time
type: predict
title: Когда работает декоратор
prompt: Что напечатает этот код?
code: |
  def register(func):
      print(f"регистрирую {func.__name__}")
      return func

  print("до")

  @register
  def hello():
      print("привет")

  print("после")
  hello()
  hello()
answer: |
  до
  регистрирую hello
  после
  привет
  привет
explain: |
  Декоратор выполняется один раз — в момент определения функции, а не при каждом вызове.
  `register` вернул саму функцию без обёртки, поэтому вызовы `hello()` печатают только
  «привет». Именно так Django и Ninja регистрируют модели в админке и адреса в API: при
  импорте модуля.
```

## Итог
- Декоратор — функция, которая принимает функцию и возвращает новую; `@deco` над `def` — это `f = deco(f)`.
- Обёртка принимает `*args, **kwargs`, а `functools.wraps` сохраняет имя и docstring.
- Декоратор выполняется один раз — при определении функции; `@cache` запоминает результаты.

# Декоратор с параметрами {#decorator-args}

## Зачем это
`@require_role("librarian")`, `@lru_cache(maxsize=128)`, `@api.get("/books")` — декоратору
часто нужны настройки. Для этого добавляется ещё один уровень функций.

## Как это устроено
`@require_role("librarian")` сначала вызывает `require_role("librarian")`, а уже результат —
настоящий декоратор — применяет к функции. Получается три вложенные функции:
фабрика с параметрами → декоратор → обёртка.

```python
import functools

def require_role(role):
    def decorator(func):
        @functools.wraps(func)
        def wrapper(user, *args, **kwargs):
            if role not in user["roles"]:
                raise PermissionError(f"{user['name']}: нужна роль {role}")
            return func(user, *args, **kwargs)
        return wrapper
    return decorator

@require_role("librarian")
def remove_book(user, title):
    return f"{user['name']} списала «{title}»"

anna = {"name": "Анна", "roles": ["librarian"]}
boris = {"name": "Борис", "roles": ["reader"]}

print(remove_book(anna, "Старый атлас"))
try:
    remove_book(boris, "Дюна")
except PermissionError as error:
    print("Отказано:", error)
```

```walk
- code: require_role("librarian")
  note: Сначала вызывается фабрика. Она запоминает role в замыкании и возвращает decorator.
- code: decorator(remove_book)
  note: Затем decorator получает функцию и возвращает wrapper. Имя remove_book теперь указывает на wrapper.
- code: remove_book(boris, "Дюна")
  note: При вызове работает wrapper. Он видит и role (из фабрики), и func (из декоратора) — это замыкания из главы 4. Роли нет — PermissionError, и исходная функция не вызывается.
```

```vs
python: |
  def tagged(tag):
      def decorator(func):
          def wrapper(*args):
              return f"<{tag}>{func(*args)}</{tag}>"
          return wrapper
      return decorator

  @tagged("b")
  def title(text):
      return text.upper()

  print(title("скидки"))
js: |
  const tagged = (tag) => (fn) => (...args) =>
    `<${tag}>${fn(...args)}</${tag}>`;

  const title = tagged("b")((text) => text.toUpperCase());
  console.log(title("скидки"));
note: |
  То же каррирование, что и в JS: функция возвращает функцию, которая возвращает функцию.
  В JS это пишут стрелками в одну строку, в Python — вложенными `def`, а применяют
  через `@`.
```

````exercise
id: retry-decorator
type: code
title: Повторить попытку
prompt: |
  Напишите декоратор с параметром `retry(times)`. Если функция бросает исключение,
  обёртка вызывает её снова — всего не больше `times` попыток. Если все попытки неудачны,
  пробросьте последнее исключение. Если какая-то попытка удалась — сразу верните результат.
  Сохраните имя функции через `functools.wraps`.

  ```python
  @retry(times=3)
  def fetch_rates():
      ...  # иногда падает с ConnectionError
  ```
starter: |
  import functools

  def retry(times):
      def decorator(func):
          return func
      return decorator
solution: |
  import functools

  def retry(times):
      def decorator(func):
          @functools.wraps(func)
          def wrapper(*args, **kwargs):
              for attempt in range(1, times + 1):
                  try:
                      return func(*args, **kwargs)
                  except Exception:
                      if attempt == times:
                          raise
          return wrapper
      return decorator
check: |
  attempts = []

  @retry(times=3)
  def flaky(value):
      """Падает дважды, потом работает."""
      attempts.append(value)
      if len(attempts) < 3:
          raise ConnectionError(f"попытка {len(attempts)}")
      return value * 2

  result = flaky(21)
  assert result == 42, f"На третьей попытке функция работает: ожидали 42, получили {result!r}"
  assert len(attempts) == 3, f"Ожидали ровно 3 попытки, было {len(attempts)}"
  assert flaky.__name__ == "flaky", f"Сохраните имя функции через functools.wraps: сейчас {flaky.__name__!r}"

  calls = []

  @retry(times=2)
  def broken():
      calls.append(1)
      raise ValueError(f"сбой {len(calls)}")

  try:
      broken()
  except ValueError as error:
      assert str(error) == "сбой 2", f"Пробросить нужно последнее исключение ('сбой 2'), а пришло {str(error)!r}"
  else:
      raise AssertionError("Если все попытки неудачны, исключение должно вылететь наружу")
  assert len(calls) == 2, f"retry(times=2): ожидали 2 попытки, было {len(calls)}"

  ok_calls = []

  @retry(times=5)
  def stable(a, b=1):
      ok_calls.append(1)
      return a + b

  assert stable(1, b=2) == 3 and len(ok_calls) == 1, "Если первая попытка удачна, повторять не нужно"
hints:
  - "Нужны три уровня: `retry(times)` возвращает `decorator`, `decorator(func)` возвращает `wrapper`, а в `wrapper` — цикл попыток."
  - "В цикле `for attempt in range(1, times + 1):` вызывайте `func` внутри `try` и сразу `return` результат. В `except` проверьте, последняя ли это попытка."
  - "В `except Exception:` напишите `if attempt == times: raise` — `raise` без аргументов пробросит пойманное исключение как есть."
explain: |
  Фабрика `retry` запоминает `times`, декоратор — `func`, а обёртка пользуется обоими
  через замыкания. `return` внутри `try` выходит из цикла при первой удачной попытке, а
  `raise` без аргументов на последней попытке отправляет наружу именно последнее исключение.
````

## Итог
- Декоратор с параметрами — три уровня: фабрика(параметры) → декоратор(функция) → обёртка(аргументы).
- `@deco(x)` над `def f` — это `f = deco(x)(f)`.
- Это каррирование, знакомое по JS: `(x) => (fn) => (...args) => …`.

# Декораторы в Django {#django-decorators}

## Зачем это
Теперь можно прочитать типичный код Django и понять, что делает каждая строка с `@`,
а не воспринимать её как заклинание.

## Как это устроено
Три декоратора, которые встретятся в первых же главах о Django:

```python static
from django.contrib import admin
from django.contrib.auth.decorators import login_required
from ninja import NinjaAPI

from .models import Book

@admin.register(Book)                  # 1. регистрация в админке
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "year"]

@login_required                        # 2. только для вошедших
def my_loans(request):
    ...

api = NinjaAPI()

@api.get("/books")                     # 3. адрес в API
def list_books(request):
    return [{"title": book.title} for book in Book.objects.all()]
```

1. **`@admin.register(Book)`** — декоратор с параметром. Он кладёт пару «модель → класс
   настроек» в реестр админки и возвращает класс без изменений. Это то же самое, что
   `admin.site.register(Book, BookAdmin)` после определения класса.
2. **`@login_required`** — обычный декоратор-обёртка. Обёртка смотрит на
   `request.user`: если пользователь не вошёл, возвращает перенаправление на страницу
   входа; если вошёл — вызывает ваш view.
3. **`@api.get("/books")`** — метод объекта `api`, который возвращает декоратор. Он
   запоминает функцию в таблице адресов под ключом «GET /books» и возвращает её же.
   Когда придёт запрос, Ninja найдёт функцию в таблице и вызовет её.

Проверим на настоящем Django (упрощённая модель `Book`; о моделях — в главе 10):

```python django
from django.contrib import admin
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import AnonymousUser
from django.db import models
from django.http import HttpResponse
from django.test import RequestFactory
from ninja import NinjaAPI
from ninja.testing import TestClient


class Book(models.Model):
    title = models.CharField(max_length=200)


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title"]

print(BookAdmin)                        # класс вернулся без изменений
print(admin.site.is_registered(Book))   # и уже зарегистрирован


@login_required
def my_loans(request):
    return HttpResponse("Ваши книги")

print(my_loans.__name__)                # имя сохранено через functools.wraps
request = RequestFactory().get("/my/loans/")
request.user = AnonymousUser()          # гость, не вошёл
response = my_loans(request)
print(response.status_code, response["Location"])


api = NinjaAPI()

@api.get("/books")
def list_books(request):
    return ["Дюна", "Солярис"]

print(list_books)                       # обычная функция, не обёртка
print(TestClient(api).get("/books").json())
```

Вся «магия» регистрации — это код, который выполняется один раз, при импорте модуля.
Пока модуль не импортирован, его декораторы не сработали. Поэтому Django при старте сам
импортирует `admin.py` каждого приложения, а модуль с API должен быть подключён в `urls.py`.

```vs
python: |
  class MiniAPI:
      def __init__(self):
          self.routes = {}

      def get(self, path):
          def decorator(func):
              self.routes[("GET", path)] = func
              return func
          return decorator

  api = MiniAPI()

  @api.get("/books")
  def list_books():
      return ["Дюна", "Солярис"]

  print(api.routes[("GET", "/books")]())
js: |
  // Express регистрирует обработчик вызовом метода
  const app = express();

  app.get("/books", (req, res) => {
    res.json(["Дюна", "Солярис"]);
  });
note: |
  В Express вы передаёте функцию в `app.get(path, handler)`. В Ninja — то же самое, только
  функция определяется отдельно через `def`, а связь задаёт `@api.get(path)` над ней.
  Внутри это словарь «метод и путь → функция», как в `MiniAPI`.
```

```exercise
id: mini-router
type: code
title: Свой маршрутизатор
prompt: |
  Допишите класс `Router` — маленький аналог `NinjaAPI`:

  - `route(method, path)` — декоратор с параметрами: запоминает функцию в словаре
    `self.routes` под ключом `(method, path)` и возвращает **ту же самую** функцию;
  - `get(path)` и `post(path)` уже написаны и пользуются `route`;
  - `dispatch(method, path, *args)` вызывает нужную функцию с аргументами `args` и
    возвращает `(200, результат)`; если адреса нет — `(404, "Не найдено")`.
starter: |
  class Router:
      def __init__(self):
          self.routes = {}

      def route(self, method, path):
          ...

      def get(self, path):
          return self.route("GET", path)

      def post(self, path):
          return self.route("POST", path)

      def dispatch(self, method, path, *args):
          ...
solution: |
  class Router:
      def __init__(self):
          self.routes = {}

      def route(self, method, path):
          def decorator(func):
              self.routes[(method, path)] = func
              return func
          return decorator

      def get(self, path):
          return self.route("GET", path)

      def post(self, path):
          return self.route("POST", path)

      def dispatch(self, method, path, *args):
          view = self.routes.get((method, path))
          if view is None:
              return 404, "Не найдено"
          return 200, view(*args)
check: |
  books = ["Дюна"]
  router = Router()

  @router.get("/books")
  def list_books():
      return list(books)

  @router.post("/books")
  def add_book(title):
      books.append(title)
      return title

  assert callable(list_books) and list_books.__name__ == "list_books", (
      "Декоратор должен возвращать ту же функцию: сейчас list_books — это "
      f"{list_books!r}"
  )
  assert router.routes.get(("GET", "/books")) is list_books, "В routes под ключом ('GET', '/books') должна лежать функция list_books"
  assert router.routes.get(("POST", "/books")) is add_book, "В routes под ключом ('POST', '/books') должна лежать функция add_book"
  assert list_books() == ["Дюна"], "Функцию можно вызывать и напрямую"
  result = router.dispatch("POST", "/books", "Солярис")
  assert result == (200, "Солярис"), f"dispatch('POST', '/books', 'Солярис'): ожидали (200, 'Солярис'), получили {result!r}"
  result = router.dispatch("GET", "/books")
  assert result == (200, ["Дюна", "Солярис"]), f"dispatch('GET', '/books'): ожидали (200, ['Дюна', 'Солярис']), получили {result!r}"
  result = router.dispatch("DELETE", "/books")
  assert result == (404, "Не найдено"), f"Неизвестный адрес: ожидали (404, 'Не найдено'), получили {result!r}"
  other = Router()
  assert other.routes == {}, "У каждого маршрутизатора должен быть свой словарь routes"
  assert other.dispatch("GET", "/books") == (404, "Не найдено"), "Адреса одного Router не должны появляться в другом"
hints:
  - "`route` — фабрика декоратора: внутри определите `decorator(func)` и верните его."
  - "`decorator` записывает `self.routes[(method, path)] = func` и возвращает `func` — функция остаётся прежней."
  - "`dispatch`: `view = self.routes.get((method, path))`; если `None` — `return 404, \"Не найдено\"`, иначе `return 200, view(*args)`."
explain: |
  `route` — метод, который возвращает декоратор, точно как `api.get` в Ninja. Декоратор
  ничего не оборачивает, а только записывает функцию в таблицу и возвращает её, поэтому
  функцию можно вызывать и напрямую. Регистрация происходит в момент `def`, а `dispatch`
  потом лишь ищет функцию по ключу.
```

```exercise
id: order-api-get
type: order
title: Что делает @api.get
prompt: |
  Расставьте по порядку, что происходит с кодом
  `@api.get("/books")` над `def list_books(request): ...` — от импорта модуля до запроса.
items:
  - "Python вычисляет выражение api.get(\"/books\") и получает декоратор"
  - "Python создаёт объект функции list_books"
  - "Декоратор получает функцию и записывает её в таблицу адресов под «GET /books»"
  - "Декоратор возвращает ту же функцию, и имя list_books указывает на неё"
  - "Приходит запрос GET /books, Ninja находит функцию в таблице и вызывает её"
explain: |
  Выражение после `@` вычисляется первым, ещё до создания функции. Затем Python создаёт
  функцию, передаёт её декоратору и связывает имя с тем, что декоратор вернул. Всё это —
  один раз, при импорте модуля. Сам вызов случается намного позже, когда приходит запрос.
```

## Итог
- `@admin.register(Model)` и `@api.get(path)` — регистрация: запоминают объект в реестре и возвращают его без изменений.
- `@login_required` — обёртка: проверяет `request.user` до вызова view.
- Декораторы срабатывают при импорте модуля: пока `admin.py` или модуль с API не импортирован, регистрации нет.

# Босс главы: отчёт по продажам {#boss}

Соберём вместе генератор, `with`, `itertools.groupby` и декоратор с параметром.

````exercise
id: boss-sales-report
type: code
boss: true
title: Отчёт по продажам
prompt: |
  Магазин пишет продажи в текстовый файл, строки вида `2026-05-14;чай;150`.
  В файле бывают пустые строки и комментарии, начинающиеся с `#`. Записи упорядочены по дате.

  Напишите:

  1. Генератор `read_sales(path)` — открывает файл через `with` (`encoding="utf-8"`) и
     лениво выдаёт кортежи `(дата, товар, сумма)`, где сумма — `int`. Пустые строки и
     комментарии пропускает.
  2. Генератор `daily_totals(sales)` — получает поток кортежей из `read_sales` и выдаёт пары
     `(дата, сумма за день)`. Используйте `itertools.groupby`.
  3. Декоратор с параметром `require_role(role)` — пропускает вызов, только если в
     `user["roles"]` есть `role`, иначе бросает `PermissionError`. Первый аргумент
     обёрнутой функции — `user`. Имя функции сохраните через `functools.wraps`.
  4. Функцию `report(user, path)` с декоратором `@require_role("manager")`. Она возвращает
     список строк `"2026-05-14: 1500"` — по одной на день.

  ```text
  # продажи за май
  2026-05-14;чай;150
  2026-05-14;кофе;400

  2026-05-15;сок;90
  ```

  Для такого файла `report(manager, path)` → `["2026-05-14: 550", "2026-05-15: 90"]`.
starter: |
  import functools
  from itertools import groupby


  def read_sales(path):
      ...


  def daily_totals(sales):
      ...


  def require_role(role):
      ...


  def report(user, path):
      ...
solution: |
  import functools
  from itertools import groupby


  def read_sales(path):
      with open(path, encoding="utf-8") as f:
          for line in f:
              line = line.strip()
              if not line or line.startswith("#"):
                  continue
              day, item, amount = line.split(";")
              yield day, item, int(amount)


  def daily_totals(sales):
      for day, group in groupby(sales, key=lambda sale: sale[0]):
          yield day, sum(amount for _, _, amount in group)


  def require_role(role):
      def decorator(func):
          @functools.wraps(func)
          def wrapper(user, *args, **kwargs):
              if role not in user["roles"]:
                  raise PermissionError(f"Нужна роль {role}")
              return func(user, *args, **kwargs)
          return wrapper
      return decorator


  @require_role("manager")
  def report(user, path):
      return [f"{day}: {total}" for day, total in daily_totals(read_sales(path))]
check: |
  import inspect

  path = "/tmp/lab_sales.txt"
  with open(path, "w", encoding="utf-8") as fh:
      fh.write(
          "# продажи за май\n"
          "2026-05-14;чай;150\n"
          "2026-05-14;кофе;400\n"
          "\n"
          "2026-05-15;сок;90\n"
          "# вечер\n"
          "2026-05-16;чай;150\n"
          "2026-05-16;печенье;75\n"
          "2026-05-16;кофе;400\n"
      )

  assert inspect.isgeneratorfunction(read_sales), "read_sales должна быть генератором: используйте yield"
  rows = list(read_sales(path))
  assert rows[:2] == [("2026-05-14", "чай", 150), ("2026-05-14", "кофе", 400)], (
      f"read_sales: первые записи должны быть ('2026-05-14', 'чай', 150) и ('2026-05-14', 'кофе', 400), получили {rows[:2]}"
  )
  assert len(rows) == 6, f"В файле 6 продаж (без пустых строк и комментариев), получили {len(rows)}"
  assert all(isinstance(r[2], int) for r in rows), "Сумма должна быть int"

  assert inspect.isgeneratorfunction(daily_totals), "daily_totals должна быть генератором: используйте yield"
  totals = list(daily_totals(iter(rows)))
  assert totals == [("2026-05-14", 550), ("2026-05-15", 90), ("2026-05-16", 625)], f"daily_totals: получили {totals}"

  manager = {"name": "Анна", "roles": ["manager", "seller"]}
  seller = {"name": "Борис", "roles": ["seller"]}
  result = report(manager, path)
  assert result == ["2026-05-14: 550", "2026-05-15: 90", "2026-05-16: 625"], f"report: получили {result}"
  assert report.__name__ == "report", f"Сохраните имя функции через functools.wraps: сейчас {report.__name__!r}"
  try:
      report(seller, path)
  except PermissionError:
      pass
  else:
      raise AssertionError("Без роли manager report должна бросать PermissionError")

  @require_role("admin")
  def secret(user, x, y=1):
      return x + y

  assert secret({"roles": ["admin"]}, 2, y=3) == 5, "Обёртка должна передавать все аргументы функции"
hints:
  - "Делайте по шагам и проверяйте каждый: сначала `read_sales` (в `with` — цикл по строкам, `strip`, пропуск, `split(\";\")`, `yield`), потом `daily_totals`, потом декоратор."
  - "`daily_totals`: данные уже упорядочены по дате, так что `groupby(sales, key=lambda sale: sale[0])` и `yield day, sum(...)`. Декоратор — три уровня, как `require_role` из урока о декораторах с параметрами."
  - "`report` в одну строку: `return [f\"{day}: {total}\" for day, total in daily_totals(read_sales(path))]`, а над `def report` — `@require_role(\"manager\")`."
explain: |
  `read_sales` и `daily_totals` — ленивый конвейер: строки читаются из файла по одной и
  сразу превращаются в суммы по дням, файл целиком в память не попадает, а `with` закроет
  его, когда генератор дочитает до конца. `groupby` работает без сортировки, потому что
  файл уже упорядочен по дате. Декоратор с параметром отделяет проверку прав от логики
  отчёта — так же устроены `@login_required` и `@permission_required` в Django.
````
