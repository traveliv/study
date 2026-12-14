---
id: collections
number: 3
title: Коллекции
summary: Списки, кортежи, словари и множества — что заменяет Array, Object, Map и Set и где Python ведёт себя иначе.
part: course
---

В JS почти всё держится на массивах и объектах. В Python коллекций четыре: список, кортеж, словарь и множество. Каждая решает свою задачу, и выбор между ними — первое, чему стоит научиться.

Отдельная часть главы — о ссылках и копиях. Здесь Python ведёт себя как JS, но ошибки из-за общих ссылок встречаются так часто, что их стоит разобрать подробно.

# Списки {#lists}

## Зачем это
Список (list) — основная упорядоченная коллекция: товары в корзине, задачи на день, строки отчёта. Это аналог массива, но методы называются иначе.

## Как это устроено
```python
cart = ["хлеб", "молоко"]
cart.append("сыр")              # в конец — как push
cart.insert(0, "яблоки")        # по индексу — как splice(0, 0, …)
cart.extend(["чай", "сахар"])   # несколько в конец — как push(...arr)
print(cart)
print(len(cart), cart[0], cart[-1])
```

```vs
python: |
  cart = ["хлеб", "молоко", "сыр"]
  last = cart.pop()
  first = cart.pop(0)
  cart.remove("молоко")
  print(last, first, cart)
js: |
  const cart = ["хлеб", "молоко", "сыр"];
  const last = cart.pop();
  const first = cart.shift();
  cart.splice(cart.indexOf("молоко"), 1);
  console.log(last, first, cart);
note: |
  `pop()` снимает последний элемент, `pop(i)` — элемент по индексу. `remove(x)` удаляет первое вхождение по значению — в JS для этого нужна связка `indexOf` и `splice`. Длина — функция `len(cart)`, а не свойство `.length`.
```

Отрицательный индекс считает с конца: `tasks[-1]` — последний элемент, как `tasks.at(-1)`. Остальное знакомо, но называется по-своему:

```python
tasks = ["почта", "звонок", "отчёт", "звонок"]
print(tasks[-1])               # tasks.at(-1)
print("звонок" in tasks)       # tasks.includes("звонок")
print(tasks.index("отчёт"))    # tasks.indexOf("отчёт")
print(tasks.count("звонок"))   # сколько раз встречается
print(tasks + ["обед"])        # новый список, как concat
```

Превратить строку в список и обратно помогают `split` и `join`:

```python
line = "хлеб,молоко,сыр"
items = line.split(",")
print(items)
print(" + ".join(items))
print("чай  кофе какао".split())   # без аргумента — по любым пробелам
```

:::trap Ловушка для JS-разработчика
- Методы, меняющие список (`append`, `extend`, `insert`, `remove`, `sort`), возвращают `None`. `cart = cart.append("сыр")` превратит `cart` в `None`.
- `append(["a", "b"])` добавит один элемент — вложенный список. Чтобы добавить несколько, нужен `extend`.
- Индекс за пределами — ошибка `IndexError`, а не `undefined`. `remove` и `index` для отсутствующего элемента бросают `ValueError`: сначала проверьте через `in`.
- `join` — метод строки-разделителя: `", ".join(items)`, а не `items.join(", ")`. И склеивает он только строки.
:::

```exercise
id: predict-append
type: predict
title: append или extend
prompt: Что напечатает этот код?
code: |
  shelf = ["Дюна", "Солярис"]
  shelf.append(["Аэлита", "Гиперболоид"])
  shelf.extend(["Пикник", "Улитка"])
  print(len(shelf))
  print(shelf[2])
  print(shelf[-1])
answer: |
  5
  ['Аэлита', 'Гиперболоид']
  Улитка
explain: |
  `append` кладёт переданный список целиком, как один элемент, поэтому `shelf[2]` — вложенный список. `extend` добавляет элементы по одному. Итого 2 + 1 + 2 = 5.
```

```exercise
id: append-none
type: fix
title: Корзина пропала
prompt: |
  Функция `add_items(cart, new_items)` должна добавить в корзину все новые товары и вернуть её. Но уже на втором товаре она падает, а с одним товаром возвращает `None`. Почините.
starter: |
  def add_items(cart, new_items):
      for item in new_items:
          cart = cart.append(item)
      return cart
solution: |
  def add_items(cart, new_items):
      for item in new_items:
          cart.append(item)
      return cart
check: |
  got = add_items(["хлеб"], ["сыр", "чай"])
  assert got == ["хлеб", "сыр", "чай"], f"add_items(['хлеб'], ['сыр', 'чай']): ожидали ['хлеб', 'сыр', 'чай'], получили {got!r}"
  got = add_items([], ["яблоки"])
  assert got == ["яблоки"], f"add_items([], ['яблоки']): ожидали ['яблоки'], получили {got!r}"
  got = add_items(["хлеб"], [])
  assert got == ["хлеб"], f"add_items(['хлеб'], []): ожидали ['хлеб'], получили {got!r}"
hints:
  - Посмотрите, что возвращает метод append.
  - |-
    `append` меняет список на месте и возвращает `None`. Присваивать его результат не нужно.
  - |-
    Оставьте просто `cart.append(item)` — или замените весь цикл на `cart.extend(new_items)`.
explain: |
  `append` ничего не возвращает (точнее, возвращает `None`), он меняет сам список. Присваивание `cart = cart.append(...)` теряло список, и на следующем шаге у `None` не находилось метода `append`.
```

## Итог
- `append`, `extend`, `insert`, `pop`, `remove` — замена `push`, `push(...)`, `splice`, `pop`/`shift`.
- `items[-1]` — последний элемент; `x in items` — проверка наличия; `len(items)` — длина.
- Методы, меняющие список, возвращают `None`; `join` вызывают у разделителя.

# Срезы {#slices}

## Зачем это
Взять первые пять товаров, последние три сообщения или одну страницу списка — это срезы. Они заменяют `slice` и работают для списков, строк и кортежей.

## Как это устроено
Срез пишут как `items[start:stop:step]`. Правая граница не входит, любую часть можно пропустить.

```python
books = ["Дюна", "Солярис", "Аэлита", "Пикник", "Улитка"]
print(books[1:3])    # элементы 1 и 2
print(books[:2])     # первые два
print(books[-2:])    # последние два
print(books[::2])    # каждый второй
print(books[::-1])   # в обратном порядке
```

```vs
python: |
  days = ["пн", "вт", "ср", "чт", "пт"]
  print(days[-3:])
  print(days[1:-1])
  print(days[::-1])
js: |
  const days = ["пн", "вт", "ср", "чт", "пт"];
  console.log(days.slice(-3));
  console.log(days.slice(1, -1));
  console.log([...days].reverse());
note: |
  `[start:stop]` — это `slice(start, stop)`: правая граница не входит, отрицательные индексы считаются с конца. У среза есть ещё шаг: `[::2]` — каждый второй, `[::-1]` — разворот без отдельного `reverse()`.
```

Строки режутся так же: `"Python"[1:4]` — это `"yth"`. Срез всегда создаёт новый список или строку, исходные данные не меняются.

Срезы прощают выход за границы: `books[10:20]` вернёт пустой список, хотя `books[10]` — ошибка `IndexError`. На этом держится постраничный вывод:

```walk
- code: page, size = 3, 2
  note: Нужна третья страница, по два элемента на странице.
- code: start = (page - 1) * size
  note: Первые две страницы заняли 4 элемента, значит, третья начинается с индекса 4.
- code: items[start:start + size]
  note: Срез [4:6]. Если элементов меньше, он вернёт сколько есть или пустой список — без ошибки.
```

:::trap Ловушка для JS-разработчика
Правая граница среза не входит: `items[0:3]` — это три элемента с индексами 0, 1, 2. А один индекс и срез ведут себя по-разному: `items[10]` падает, `items[10:11]` возвращает `[]`.
:::

```exercise
id: predict-slices
type: predict
title: Режем строку
prompt: Что напечатает этот код?
code: |
  word = "библиотека"
  print(word[:4])
  print(word[-4:])
  print(word[::3])
  print(len(word[20:]))
  print(len(word[2:5]))
answer: |
  библ
  тека
  блта
  0
  3
explain: |
  `[:4]` — первые четыре символа, `[-4:]` — последние четыре. `[::3]` берёт символы с индексами 0, 3, 6, 9. Срез за границами не падает, а возвращает пустую строку, а `[2:5]` — это индексы 2, 3 и 4.
```

```exercise
id: pagination
type: code
title: Страница каталога
prompt: |
  Напишите функцию `get_page(items, number, size)`, которая возвращает страницу номер `number` (нумерация с 1), если на странице `size` элементов. Если страница за пределами списка, верните пустой список.
starter: |
  def get_page(items, number, size):
      ...
solution: |
  def get_page(items, number, size):
      start = (number - 1) * size
      return items[start:start + size]
check: |
  books = list(range(1, 11))
  for number, size, want in [(1, 3, [1, 2, 3]), (2, 3, [4, 5, 6]), (4, 3, [10]), (5, 3, []), (1, 20, books), (2, 5, [6, 7, 8, 9, 10])]:
      got = get_page(books, number, size)
      assert got == want, f"get_page(список от 1 до 10, {number}, {size}): ожидали {want!r}, получили {got!r}"
  got = get_page([], 1, 10)
  assert got == [], f"get_page([], 1, 10): ожидали [], получили {got!r}"
hints:
  - Сначала найдите индекс первого элемента нужной страницы.
  - |-
    Страница `number` начинается с индекса `(number - 1) * size`.
  - |-
    `start = (number - 1) * size`, затем `return items[start:start + size]`.
explain: |
  Срез `[start:start + size]` берёт ровно одну страницу, а на последней — сколько осталось. За границами списка он возвращает пустой список, поэтому отдельная проверка не нужна.
```

## Итог
- `items[start:stop:step]`; правая граница не входит, части можно пропускать.
- `[-n:]` — последние n, `[::-1]` — разворот, `[:]` — копия.
- Срез не падает за границами списка, в отличие от обращения по индексу.

# Сортировка: sort и sorted {#sorting}

## Зачем это
Отсортировать книги по названию, товары по цене, задачи по сроку — повседневная задача. В Python есть два способа: менять список на месте или получать новый.

## Как это устроено
```python
prices = [450, 120, 990, 80]
print(sorted(prices))      # новый отсортированный список
print(prices)              # исходный не изменился
prices.sort(reverse=True)  # сортирует сам список, по убыванию
print(prices)
```

`sorted()` — аналог `toSorted()` из новых версий JS, а `list.sort()` — аналог `sort()`.

```vs
python: |
  numbers = [10, 9, 1, 100]
  numbers.sort()
  print(numbers)
js: |
  const numbers = [10, 9, 1, 100];
  numbers.sort();
  console.log(numbers);  // [1, 10, 100, 9] — сравнил как строки!
  numbers.sort((a, b) => a - b);
note: |
  В JS `sort()` без функции сравнивает элементы как строки, поэтому числа сортируются неверно. Python сравнивает значения как есть: числа — как числа, строки — как строки. Вместо функции сравнения ему передают `key` — функцию, которая для каждого элемента говорит, по чему сортировать.
```

```python
titles = ["Солярис", "дюна", "Аэлита"]
print(sorted(titles))                 # заглавные буквы идут раньше строчных
print(sorted(titles, key=str.lower))  # без учёта регистра
print(sorted(titles, key=len))        # по длине
```

Функцию в `key` передают без скобок: `key=len`, а не `key=len()`. Своими короткими функциями (`lambda`) займёмся в главе 4. Сортировка устойчива: элементы с одинаковым ключом сохраняют исходный порядок.

`min`, `max` и `sum` тоже принимают любую коллекцию, а `min` и `max` — ещё и `key`:

```python
prices = [450, 120, 990, 80]
print(min(prices), max(prices), sum(prices))
print(max(["Дюна", "Солярис", "Аэлита"], key=len))
```

:::trap Ловушка для JS-разработчика
- `list.sort()` возвращает `None`. `top = prices.sort()` оставит в `top` пустоту — нужен `sorted(prices)`.
- Список из чисел и строк вперемешку не отсортировать: `[3, "2"]` даст `TypeError`. В JS сравнились бы строки.
:::

```exercise
id: cheapest
type: fix
title: Самые дешёвые
prompt: |
  Функция `cheapest(prices, n)` должна вернуть `n` самых низких цен по возрастанию и **не менять** исходный список. Сейчас она падает с ошибкой. Почините.
starter: |
  def cheapest(prices, n):
      return prices.sort()[:n]
solution: |
  def cheapest(prices, n):
      return sorted(prices)[:n]
check: |
  prices = [450, 120, 990, 80, 300]
  got = cheapest(prices, 3)
  assert got == [80, 120, 300], f"cheapest([450, 120, 990, 80, 300], 3): ожидали [80, 120, 300], получили {got!r}"
  assert prices == [450, 120, 990, 80, 300], f"Исходный список изменился: {prices!r}. Функция не должна его сортировать на месте."
  got = cheapest([5, 1], 10)
  assert got == [1, 5], f"cheapest([5, 1], 10): ожидали [1, 5], получили {got!r}"
  got = cheapest([], 2)
  assert got == [], f"cheapest([], 2): ожидали [], получили {got!r}"
hints:
  - Посмотрите, что возвращает prices.sort().
  - |-
    `sort()` возвращает `None` и к тому же меняет исходный список. Нужна функция, которая возвращает новый.
  - |-
    `return sorted(prices)[:n]`
explain: |
  `sorted()` создаёт новый отсортированный список и оставляет исходный нетронутым, а срез `[:n]` берёт первые `n`. `prices.sort()` меняет список на месте и возвращает `None`, поэтому срез от него и падал.
```

```exercise
id: predict-sort
type: predict
title: Что вернул sort
prompt: Что напечатает этот код?
code: |
  words = ["Солярис", "Дюна", "Аэлита"]
  result = words.sort()
  print(result)
  print(words)
  print(sorted(words, key=len))
answer: |
  None
  ['Аэлита', 'Дюна', 'Солярис']
  ['Дюна', 'Аэлита', 'Солярис']
explain: |
  `sort()` меняет список на месте и возвращает `None`. Сам `words` при этом отсортирован по алфавиту. С `key=len` сравниваются длины: 4, 6 и 7 букв.
```

## Итог
- `sorted(items)` — новый список, `items.sort()` — на месте и возвращает `None`.
- Числа сортируются как числа; порядок задаёт `key=функция`, обратный — `reverse=True`.
- `min`, `max`, `sum` работают с любой коллекцией; `min` и `max` понимают `key`.

# Кортежи и распаковка {#tuples}

## Зачем это
Кортеж (tuple) — неизменяемый набор значений: координаты, пара «название — цена», несколько результатов функции. А распаковка (unpacking) раскладывает любую коллекцию по переменным одной строкой.

## Как это устроено
```python
point = (55.75, 37.62)
book = ("Дюна", "Фрэнк Герберт", 1965)
print(book[0], len(book))
```

Кортеж нельзя изменить после создания:

```python error
book = ("Дюна", "Фрэнк Герберт", 1965)
book[2] = 1966
```

Кортеж создают запятые, а скобки лишь помогают читать: `size = 800, 600` — тоже кортеж. Список подходит для однородных данных переменной длины (все задачи дня), кортеж — для записи с фиксированной структурой (название, автор, год).

```vs
python: |
  title, author, year = ("Дюна", "Фрэнк Герберт", 1965)
  first, *rest = ["пн", "вт", "ср", "чт"]
  print(title, year)
  print(first, rest)
js: |
  const [title, author, year] = ["Дюна", "Фрэнк Герберт", 1965];
  const [first, ...rest] = ["пн", "вт", "ср", "чт"];
  console.log(title, year);
  console.log(first, rest);
note: |
  Распаковка — аналог деструктуризации массива, только без скобок и `const`. Вместо `...rest` пишут `*rest`, и стоять он может где угодно: `first, *middle, last = items`. Число переменных должно совпасть с числом элементов, иначе будет `ValueError` — в JS лишние переменные молча стали бы `undefined`.
```

```walk
- code: first, *middle, last = [1, 2, 3, 4, 5]
  note: Сначала заполняются обычные переменные с краёв — first = 1, last = 5.
- code: print(middle)
  note: Всё, что осталось посередине, собирается в список [2, 3, 4]. Звёздочная переменная — всегда список, даже если распаковывали кортеж или строку.
```

Ненужные значения принято складывать в переменную `_`: `title, _, year = book`. Распаковка работает и в заголовке цикла, и при возврате нескольких значений из функции:

```python
def price_range(prices):
    return min(prices), max(prices)   # на самом деле — один кортеж

low, high = price_range([450, 120, 990])
print(low, high)

for title, year in [("Дюна", 1965), ("Солярис", 1961)]:
    print(f"{title} — {year}")
```

:::trap Ловушка для JS-разработчика
- `("Дюна")` — просто строка в скобках. Кортеж из одного элемента — `("Дюна",)`, с запятой.
- Лишняя запятая в конце строки создаёт кортеж: после `total = 100,` в `total` лежит `(100,)`, а не число.
- `a, b = [1, 2, 3]` — ошибка: значений больше, чем переменных. Для «остального» нужен `*rest`.
:::

```exercise
id: predict-unpack
type: predict
title: Звёздочка и запятая
prompt: Что напечатает этот код?
code: |
  first, *middle, last = [1, 2, 3, 4, 5]
  print(first, middle, last)
  head, *tail = "кот"
  print(head, tail)
  total = 100,
  print(total)
answer: |
  1 [2, 3, 4] 5
  к ['о', 'т']
  (100,)
explain: |
  `*middle` собирает всё между краями в список. Строка распаковывается посимвольно, и «хвост» — тоже список. А запятая после 100 превратила число в кортеж из одного элемента.
```

```exercise
id: parse-book
type: code
title: Строка каталога
prompt: |
  Каталог хранит книги строками вида `"Дюна;Фрэнк Герберт;1965"`. Напишите функцию `parse_book(line)`, которая возвращает кортеж `(название, год)`, где год — целое число. Автор не нужен.
starter: |
  def parse_book(line):
      ...
solution: |
  def parse_book(line):
      title, _, year = line.split(";")
      return title, int(year)
check: |
  for line, want in [("Дюна;Фрэнк Герберт;1965", ("Дюна", 1965)), ("Солярис;Станислав Лем;1961", ("Солярис", 1961)), ("Маленький принц;Антуан де Сент-Экзюпери;1943", ("Маленький принц", 1943))]:
      got = parse_book(line)
      assert got == want, f"parse_book({line!r}): ожидали {want!r}, получили {got!r}"
      assert isinstance(got, tuple), f"Нужен кортеж, а функция вернула {type(got).__name__}"
hints:
  - Разрежьте строку по точке с запятой методом split.
  - |-
    `line.split(";")` даёт список из трёх строк — его можно сразу распаковать в три переменные, а автора положить в `_`.
  - |-
    `title, _, year = line.split(";")`, затем `return title, int(year)`.
explain: |
  `split(";")` превращает строку в список, а распаковка раскладывает его по именам: так сразу видно, что где лежит. `return title, int(year)` возвращает кортеж — запятая создаёт его без скобок.
```

## Итог
- Кортеж — неизменяемая запись фиксированной структуры; его создают запятые.
- `a, b = …`, `first, *rest = …` — аналог деструктуризации; число элементов должно совпадать.
- Функция может вернуть несколько значений: на деле это один кортеж.

# Словари {#dicts}

## Зачем это
Словарь (dict) хранит пары «ключ — значение»: карточку книги, настройки, остатки на складе. Это ближайший родственник объекта и `Map` из JS — и главная структура данных в Django.

## Как это устроено
```python
book = {"title": "Дюна", "author": "Фрэнк Герберт", "year": 1965}
print(book["title"])
book["year"] = 1966          # изменить
book["pages"] = 704          # добавить
del book["author"]           # удалить
print(book)
print(len(book), "title" in book)
```

```vs
python: |
  book = {"title": "Дюна", "year": 1965}
  print(book["title"])
  print(book.get("rating"))
  print(book.get("rating", 0))
js: |
  const book = { title: "Дюна", year: 1965 };
  console.log(book.title);
  console.log(book.rating);       // undefined
  console.log(book.rating ?? 0);
note: |
  Ключи-строки всегда пишут в кавычках, а обращаются к ним только квадратными скобками: `book["title"]`, через точку нельзя. Несуществующий ключ в `[]` — ошибка `KeyError`, а не `undefined`. Если ключа может не быть, используют `get(key)`: он вернёт `None` или переданное значение по умолчанию.
```

Ключом может быть любое неизменяемое значение: строка, число, кортеж. В JS-объекте ключи превращаются в строки, а в Python `1` и `"1"` — два разных ключа. Так что словарь заменяет и объект, и `Map`.

Перебор словаря:

```python
stock = {"чай": 12, "кофе": 0, "какао": 5}
for name in stock:                  # перебираются ключи
    print(name)
for name, count in stock.items():   # пары — как Object.entries
    print(name, count)
print(list(stock.keys()), list(stock.values()))
print(stock.pop("кофе"), stock)     # удалить и вернуть значение
```

Словарь помнит порядок добавления ключей. Изменение значения не двигает ключ; удалённый и добавленный заново ключ встаёт в конец.

:::trap Ловушка для JS-разработчика
- `book.title` — ошибка `AttributeError`: словарь — не объект с полями, к ключам обращаются только через `book["title"]`.
- `in` проверяет ключи, а не значения: `"Дюна" in book` — `False`. Для значений — `"Дюна" in book.values()`.
- Опциональной цепочки `?.` нет: для необязательных ключей — `get()`.
- Удалять и добавлять ключи прямо во время перебора словаря нельзя — `RuntimeError`. Перебирайте копию: `for key in list(stock):`.
:::

```exercise
id: dict-habits
type: fix
title: Карточка книги
prompt: |
  Функция `describe(book)` должна возвращать `"Дюна (1965)"`, а если года в словаре нет — `"Аэлита (год неизвестен)"`. Код написан по привычке из JS и падает. Почините.
starter: |
  def describe(book):
      year = book.year or "год неизвестен"
      return f"{book.title} ({year})"
solution: |
  def describe(book):
      year = book.get("year", "год неизвестен")
      return f"{book['title']} ({year})"
check: |
  for book, want in [({"title": "Дюна", "year": 1965}, "Дюна (1965)"), ({"title": "Аэлита"}, "Аэлита (год неизвестен)"), ({"title": "Солярис", "year": 1961, "pages": 300}, "Солярис (1961)")]:
      got = describe(book)
      assert got == want, f"describe({book!r}): ожидали {want!r}, получили {got!r}"
hints:
  - К ключам словаря обращаются через квадратные скобки, а не через точку.
  - |-
    Года может не быть — `book["year"]` тогда упадёт с `KeyError`. Для необязательного ключа есть `book.get("year", значение_по_умолчанию)`.
  - |-
    `year = book.get("year", "год неизвестен")` и `book['title']` внутри f-строки (обратите внимание на одинарные кавычки внутри двойных).
explain: |
  У словаря нет атрибутов-полей, только ключи: `book["title"]`. `get` с запасным значением заменяет связку `book.year ?? "…"` и не падает, если ключа нет.
```

```exercise
id: in-keys
type: quiz
title: Что проверяет in
prompt: |
  Что вернёт `"Дюна" in {"title": "Дюна"}`?
options:
  - "True"
  - "False"
  - Ошибку KeyError
  - None
answer: 1
explain: |
  Для словаря `in` проверяет только ключи. Ключ здесь — `"title"`, а `"Дюна"` — значение, поэтому `False`. Проверить значения можно так: `"Дюна" in d.values()`.
```

````exercise
id: dict-order
type: order
title: Порядок ключей
prompt: |
  Расставьте ключи в том порядке, в котором их напечатает последняя строка.

  ```python
  stock = {"чай": 1}
  stock["кофе"] = 2
  stock["какао"] = 3
  stock["чай"] = 10
  del stock["кофе"]
  stock["кофе"] = 5
  for key in stock:
      print(key)
  ```
items:
  - чай
  - какао
  - кофе
explain: |
  Словарь помнит порядок добавления. Новое значение для `"чай"` не двигает ключ, а `"кофе"` удалили и добавили заново — поэтому он оказался в конце.
````

## Итог
- Доступ — только `d["key"]`; отсутствующий ключ — `KeyError`, безопасно — `d.get("key", default)`.
- `in` проверяет ключи; `items()`, `keys()`, `values()` — как `Object.entries`, `keys`, `values`.
- Словарь помнит порядок добавления; ключом может быть любое неизменяемое значение.

# Генераторы словарей и слияние {#dict-tools}

## Зачем это
Посчитать слова, пересчитать все цены, объединить настройки по умолчанию с пользовательскими — частые операции со словарями, и для них есть короткая запись.

## Как это устроено
Генератор словаря (dict comprehension) устроен как генератор списка, только в фигурных скобках и с парой `ключ: значение`:

```python
prices = {"чай": 120, "кофе": 180, "какао": 150}
expensive = {name: p for name, p in prices.items() if p > 130}
print(expensive)
```

```vs
python: |
  prices = {"чай": 120, "кофе": 180}
  doubled = {name: p * 2 for name, p in prices.items()}
  print(doubled)
js: |
  const prices = { чай: 120, кофе: 180 };
  const doubled = Object.fromEntries(
    Object.entries(prices).map(([name, p]) => [name, p * 2])
  );
  console.log(doubled);
note: |
  В JS то же самое требует связки `Object.entries` → `map` → `Object.fromEntries`. В Python достаточно одной записи `{ключ: значение for … in …}`. Если ключи повторяются, побеждает последнее значение.
```

Слить словари можно так же, как объекты через spread:

```vs
python: |
  defaults = {"theme": "light", "page_size": 20}
  user = {"page_size": 50}
  settings = {**defaults, **user}
  print(settings)
  print(defaults | user)
js: |
  const defaults = { theme: "light", pageSize: 20 };
  const user = { pageSize: 50 };
  const settings = { ...defaults, ...user };
  console.log(settings);
note: |
  `**` внутри фигурных скобок — это spread для словарей: значения справа перезаписывают значения слева. С Python 3.9 то же делает оператор `|`. Метод `update()` сливает на месте, меняя сам словарь, как `Object.assign(target, source)`.
```

Самый частый приём со словарём — подсчёт:

```python
words = ["чай", "кофе", "чай", "какао", "чай"]
counts = {}
for word in words:
    counts[word] = counts.get(word, 0) + 1
print(counts)
```

```walk
- code: counts = {}
  note: Пустой словарь-счётчик.
- code: counts.get(word, 0)
  note: Если слово встретилось впервые, ключа ещё нет, и get вернёт 0 вместо ошибки KeyError.
- code: counts[word] = counts.get(word, 0) + 1
  note: Берём текущее значение (или 0), прибавляем единицу и записываем обратно.
```

Для группировки удобен `setdefault`: он возвращает значение по ключу, а если ключа нет — сначала записывает туда значение по умолчанию.

```python
books = [("Дюна", "фантастика"), ("Эмма", "роман"), ("Солярис", "фантастика")]
by_genre = {}
for title, genre in books:
    by_genre.setdefault(genre, []).append(title)
print(by_genre)
```

:::tip Готовые инструменты
В модуле `collections` есть `Counter` — словарь-счётчик: `Counter(words).most_common(2)` вернёт два самых частых слова. А `defaultdict(list)` сам создаёт пустой список для нового ключа.
:::

:::trap Ловушка для JS-разработчика
`{**a, **b}` и `a | b` создают новый словарь, а `a.update(b)` меняет `a` и возвращает `None` — как `sort()` у списков. `settings = defaults.update(user)` оставит в `settings` пустоту.
:::

```exercise
id: count-words
type: code
title: Частота слов
prompt: |
  Напишите функцию `count_words(text)`, которая возвращает словарь «слово → сколько раз встретилось». Слова разделены пробелами; регистр не важен: «Чай» и «чай» — одно слово (в ключ кладите его в нижнем регистре).
starter: |
  def count_words(text):
      ...
solution: |
  def count_words(text):
      counts = {}
      for word in text.lower().split():
          counts[word] = counts.get(word, 0) + 1
      return counts
check: |
  for text, want in [("Чай кофе чай", {"чай": 2, "кофе": 1}), ("", {}), ("А а  А", {"а": 3}), ("книга", {"книга": 1})]:
      got = count_words(text)
      assert got == want, f"count_words({text!r}): ожидали {want!r}, получили {got!r}"
hints:
  - Приведите текст к нижнему регистру и разбейте на слова.
  - |-
    `text.lower().split()` — список слов; `split()` без аргумента режет по любым пробелам и не оставляет пустых строк.
  - |-
    В цикле: `counts[word] = counts.get(word, 0) + 1`.
explain: |
  `lower()` и `split()` готовят слова, а `get(word, 0)` позволяет не проверять отдельно, встречалось ли слово раньше. Для пустого текста цикл не выполнится ни разу, и вернётся пустой словарь.
```

```exercise
id: final-prices
type: fill
title: Итоговые цены
prompt: |
  Все цены снижаются на 10 ₽, а затем поверх применяются особые цены из `overrides`. Заполните пропуски `___`.
starter: |
  def final_prices(prices, overrides):
      reduced = {name: ___ for name, price in prices.___()}
      return {___reduced, ___overrides}
solution: |
  def final_prices(prices, overrides):
      reduced = {name: price - 10 for name, price in prices.items()}
      return {**reduced, **overrides}
check: |
  cases = [
      (({"чай": 120, "кофе": 180}, {"кофе": 99}), {"чай": 110, "кофе": 99}),
      (({"какао": 150}, {}), {"какао": 140}),
      (({}, {"мёд": 400}), {"мёд": 400}),
  ]
  for (prices, overrides), want in cases:
      got = final_prices(prices, overrides)
      assert got == want, f"final_prices({prices!r}, {overrides!r}): ожидали {want!r}, получили {got!r}"
hints:
  - Пары ключ — значение даёт метод items.
  - |-
    Новая цена — `price - 10`. Слить два словаря так, чтобы правый побеждал, можно через `**`.
explain: |
  Генератор словаря проходит по `prices.items()` и строит новый словарь со сниженными ценами. `{**reduced, **overrides}` сливает словари: где ключ совпал, побеждает значение из `overrides`.
```

## Итог
- `{k: v for k, v in d.items() if …}` — генератор словаря.
- `{**a, **b}` или `a | b` — слияние, как `{...a, ...b}`; `update` меняет на месте.
- Подсчёт — `d[k] = d.get(k, 0) + 1`, группировка — `d.setdefault(k, []).append(x)`.

# Множества {#sets}

## Зачем это
Множество (set) хранит уникальные значения: теги, прочитанные книги, посетителей за день. Оно мгновенно отвечает «есть ли такой элемент» и умеет находить пересечения и разности.

## Как это устроено
```python
tags = {"фантастика", "классика", "фантастика"}
print(len(tags))                  # дубликат не добавился
tags.add("детектив")
tags.discard("классика")          # удалить, если есть
print("детектив" in tags)
```

```vs
python: |
  visitors = ["Аня", "Борис", "Аня", "Вера", "Борис"]
  unique = set(visitors)
  print(len(unique))
  print(sorted(unique))
js: |
  const visitors = ["Аня", "Борис", "Аня", "Вера", "Борис"];
  const unique = new Set(visitors);
  console.log(unique.size);
  console.log([...unique].sort());
note: |
  `set(...)` — это `new Set(...)`: убирает дубликаты. Размер — `len()`, проверка — `in` вместо `has()`. Главное отличие: множество Python не помнит порядок добавления, поэтому для вывода его обычно сортируют.
```

Операции над множествами записываются операторами:

```python
read = {"Дюна", "Солярис", "Аэлита"}
wishlist = {"Солярис", "Пикник", "Улитка"}
print(sorted(read & wishlist))   # пересечение: есть в обоих
print(sorted(read | wishlist))   # объединение
print(sorted(wishlist - read))   # разность: хочется, но ещё не прочитано
print(sorted(read ^ wishlist))   # только в одном из двух
```

В новых версиях JS у `Set` появились методы `intersection`, `union`, `difference` — в Python это `&`, `|` и `-`. Элементы множества должны быть неизменяемыми: строки, числа, кортежи можно, списки — нет.

Проверка `x in big_set` работает мгновенно при любом размере, а `x in big_list` перебирает элементы один за другим. Если нужно много раз спрашивать «есть ли», превратите список в множество.

:::trap Ловушка для JS-разработчика
- `{}` — это пустой **словарь**, а не множество. Пустое множество — `set()`.
- Порядок элементов не определён и может меняться от запуска к запуску. Если важен порядок — `sorted(...)`.
- `set("книга")` — множество букв, а не множество из одной строки: строка перебирается посимвольно.
:::

```exercise
id: empty-braces
type: quiz
title: Пустые скобки
prompt: |
  Какого типа значение `{}`?
options:
  - set
  - dict
  - list
  - object
answer: 1
explain: |
  Фигурные скобки исторически принадлежат словарю, поэтому `{}` — пустой словарь. Пустое множество создают только так: `set()`.
```

```exercise
id: compare-tags
type: code
title: Сравнение тегов
prompt: |
  Напишите функцию `compare_tags(a, b)`: `a` и `b` — списки тегов двух книг (теги могут повторяться). Верните словарь с тремя ключами, значения — **отсортированные** списки без повторов:

  - `"common"` — теги, которые есть у обеих книг;
  - `"only_a"` — только у первой;
  - `"only_b"` — только у второй.
starter: |
  def compare_tags(a, b):
      ...
solution: |
  def compare_tags(a, b):
      tags_a, tags_b = set(a), set(b)
      return {
          "common": sorted(tags_a & tags_b),
          "only_a": sorted(tags_a - tags_b),
          "only_b": sorted(tags_b - tags_a),
      }
check: |
  got = compare_tags(["фантастика", "классика", "фантастика"], ["роман", "фантастика"])
  want = {"common": ["фантастика"], "only_a": ["классика"], "only_b": ["роман"]}
  assert got == want, f"Ожидали {want!r}, получили {got!r}"
  got = compare_tags(["б", "а"], ["в", "г"])
  want = {"common": [], "only_a": ["а", "б"], "only_b": ["в", "г"]}
  assert got == want, f"compare_tags(['б', 'а'], ['в', 'г']): ожидали {want!r}, получили {got!r}"
  got = compare_tags([], [])
  want = {"common": [], "only_a": [], "only_b": []}
  assert got == want, f"compare_tags([], []): ожидали {want!r}, получили {got!r}"
hints:
  - Превратите оба списка в множества — повторы исчезнут сами.
  - |-
    Пересечение — `&`, разность — `-`. `sorted()` от множества вернёт отсортированный список.
  - |-
    `"common": sorted(set(a) & set(b))`, `"only_a": sorted(set(a) - set(b))` и так же для `"only_b"`.
explain: |
  `set()` убирает дубликаты, операторы `&` и `-` дают пересечение и разность, а `sorted()` превращает множество в упорядоченный список — без него порядок был бы случайным.
```

## Итог
- `set(items)` убирает дубликаты; `in` по множеству работает мгновенно.
- `&`, `|`, `-`, `^` — пересечение, объединение, разность, симметричная разность.
- `{}` — пустой словарь; пустое множество — `set()`; порядок не гарантирован.

# Ссылки и копии {#references}

## Зачем это
Две переменные могут указывать на один и тот же список — тогда изменение через одну видно через другую. Это источник тонких ошибок, особенно когда функция меняет переданные ей данные.

## Как это устроено
Присваивание не копирует данные, а вешает второй ярлык на тот же объект:

```python
cart = ["хлеб", "молоко"]
saved = cart              # тот же самый список
cart.append("сыр")
print(saved)
print(saved is cart)
```

```vs
python: |
  original = ["a", "b"]
  copy1 = original.copy()
  copy2 = list(original)
  copy3 = original[:]
  original.append("c")
  print(copy1, copy2, copy3)
js: |
  const original = ["a", "b"];
  const copy1 = [...original];
  const copy2 = Array.from(original);
  const copy3 = original.slice();
  original.push("c");
  console.log(copy1, copy2, copy3);
note: |
  Здесь Python ведёт себя точно как JS: присваивание копирует ссылку, а не данные. Поверхностную копию дают `.copy()`, `list(...)` и срез `[:]` — аналоги `[...arr]` и `slice()`. Для словарей — `.copy()`, `dict(d)` или `{**d}`.
```

Поверхностная копия (shallow copy) копирует только верхний уровень. Вложенные списки и словари остаются общими. Полную копию делает `copy.deepcopy` — аналог `structuredClone` в JS:

```python
import copy

order = {"id": 1, "items": ["чай"]}
shallow = order.copy()
deep = copy.deepcopy(order)
order["items"].append("кофе")
print(shallow["items"])
print(deep["items"])
```

```walk
- code: shallow = order.copy()
  note: Новый словарь, но значение по ключу "items" — ссылка на тот же самый список.
- code: order["items"].append("кофе")
  note: Меняем вложенный список. Он общий, поэтому изменение видно и через shallow.
- code: deep = copy.deepcopy(order)
  note: deepcopy рекурсивно копирует всё, включая вложенные списки, — у deep свой список.
```

Функция получает ссылку на тот же объект, что и вызывающий код. Если она меняет список на месте, изменения видны снаружи. Поэтому функции, которые «возвращают новый вариант», не должны трогать то, что им передали:

```python
def with_gift(items):
    return items + ["открытка"]   # новый список, исходный цел

my_cart = ["книга"]
print(with_gift(my_cart), my_cart)
```

Строки, числа и кортежи неизменяемы: их «изменение» всегда создаёт новый объект, поэтому делить их между переменными безопасно.

:::trap Ловушка для JS-разработчика
- `a += [x]` для списка меняет его на месте (как `extend`), а `a = a + [x]` создаёт новый список. Если на список смотрят две переменные, результат разный.
- `[[0] * 3] * 2` — это два указателя на **один** вложенный список. Таблицу создают генератором: `[[0] * 3 for _ in range(2)]`.
:::

```exercise
id: predict-refs
type: predict
title: Чей это список
prompt: Что напечатает этот код?
code: |
  a = [1, 2]
  b = a
  c = a[:]
  a += [3]
  a = a + [4]
  print(a)
  print(b)
  print(c)
answer: |
  [1, 2, 3, 4]
  [1, 2, 3]
  [1, 2]
explain: |
  `b` — второй ярлык на тот же список, а `c` — копия. `a += [3]` меняет общий список, поэтому тройку видит и `b`. `a = a + [4]` создаёт новый список и перевешивает на него только `a`, `b` остаётся со старым.
```

```exercise
id: recipe-variant
type: fix
title: Испорченный рецепт
prompt: |
  Функция `make_variant(recipe, extra)` должна вернуть новый рецепт с дополнительным ингредиентом, не трогая исходный. Но после её вызова в исходном рецепте тоже появляется новый ингредиент. Почините.
starter: |
  def make_variant(recipe, extra):
      variant = recipe.copy()
      variant["ingredients"].append(extra)
      return variant
solution: |
  import copy

  def make_variant(recipe, extra):
      variant = copy.deepcopy(recipe)
      variant["ingredients"].append(extra)
      return variant
check: |
  base = {"name": "Блины", "ingredients": ["мука", "молоко", "яйца"]}
  variant = make_variant(base, "сахар")
  assert variant["ingredients"] == ["мука", "молоко", "яйца", "сахар"], f"В новом рецепте ожидали ['мука', 'молоко', 'яйца', 'сахар'], получили {variant['ingredients']!r}"
  assert base["ingredients"] == ["мука", "молоко", "яйца"], f"Исходный рецепт изменился: {base['ingredients']!r}. Вложенный список общий у копии и оригинала."
  assert variant["name"] == "Блины", f"Название должно сохраниться, получили {variant['name']!r}"
  second = make_variant(base, "соль")
  assert second["ingredients"] == ["мука", "молоко", "яйца", "соль"], f"Второй вариант: ожидали ['мука', 'молоко', 'яйца', 'соль'], получили {second['ingredients']!r}"
hints:
  - recipe.copy() копирует только верхний уровень словаря.
  - |-
    Список `"ingredients"` у копии и оригинала общий. Нужна полная копия — `copy.deepcopy` (не забудьте `import copy`).
  - |-
    Или скопируйте список явно: `variant["ingredients"] = recipe["ingredients"] + [extra]`.
explain: |
  `.copy()` создаёт новый словарь, но значения в нём — те же объекты, поэтому `append` менял общий список. `copy.deepcopy` копирует и вложенные данные, и новый рецепт становится независимым.
```

## Итог
- Присваивание и передача в функцию не копируют данные — как в JS.
- Поверхностная копия: `.copy()`, `list(x)`, `x[:]`, `{**d}`; полная — `copy.deepcopy`.
- `a += [x]` меняет список на месте, `a = a + [x]` создаёт новый.

# Вложенные структуры {#nested}

## Зачем это
Реальные данные — это списки словарей со списками внутри: ответ API, заказ с товарами, каталог книг. В Python они выглядят почти как JSON, и в Django с ними приходится работать постоянно.

## Как это устроено
```python
books = [
    {"title": "Дюна", "year": 1965, "tags": ["фантастика", "классика"]},
    {"title": "Солярис", "year": 1961, "tags": ["фантастика"]},
]
print(books[0]["title"])
print(books[1]["tags"][0])
for book in books:
    print(book["title"], len(book["tags"]))
```

```vs
python: |
  import json

  order = {"id": 7, "items": [{"name": "чай", "qty": 2}], "paid": True, "note": None}
  text = json.dumps(order, ensure_ascii=False)
  print(text)
  back = json.loads(text)
  print(back["items"][0]["name"])
js: |
  const order = { id: 7, items: [{ name: "чай", qty: 2 }], paid: true, note: null };
  const text = JSON.stringify(order);
  console.log(text);
  const back = JSON.parse(text);
  console.log(back.items[0].name);
note: |
  Словари и списки Python почти один в один совпадают с JSON: `True` становится `true`, `None` — `null`. Модуль `json` — аналог объекта `JSON`: `dumps` вместо `stringify`, `loads` вместо `parse`. `ensure_ascii=False` оставляет кириллицу читаемой, иначе она превратится в коды вида `ч`.
```

Агрегаты по вложенным данным удобно считать выражениями-генераторами:

```python
cart = [
    {"name": "Чай", "price": 120, "qty": 2},
    {"name": "Печенье", "price": 95, "qty": 3},
    {"name": "Мёд", "price": 450, "qty": 1},
]
total = sum(item["price"] * item["qty"] for item in cart)
names = [item["name"] for item in cart]
priciest = max(cart, key=lambda item: item["price"])
print(total, names, priciest["name"])
```

```walk
- code: |
    sum(item["price"] * item["qty"] for item in cart)
  note: Для каждого товара считаем стоимость позиции и сразу суммируем — без промежуточного списка.
- code: |
    max(cart, key=lambda item: item["price"])
  note: |
    `lambda item: item["price"]` — короткая функция, как `item => item.price` в JS (подробно — в главе 4). max сравнивает товары по цене, а возвращает сам словарь.
```

:::trap Ловушка для JS-разработчика
`order["customer"]["phone"]` упадёт с `KeyError`, если ключа `"customer"` нет, — `?.` в Python нет. Для необязательных уровней пишут `order.get("customer", {}).get("phone")`: пустой словарь по умолчанию позволяет сделать следующий `get`.
:::

```exercise
id: titles-by-tag
type: code
title: Книги по тегу
prompt: |
  Каталог — список словарей с ключами `"title"` и `"tags"` (список строк). Напишите функцию `titles_by_tag(books, tag)`, которая возвращает отсортированный список названий книг с этим тегом.
starter: |
  def titles_by_tag(books, tag):
      ...
solution: |
  def titles_by_tag(books, tag):
      return sorted(book["title"] for book in books if tag in book["tags"])
check: |
  books = [
      {"title": "Солярис", "tags": ["фантастика"]},
      {"title": "Эмма", "tags": ["роман", "классика"]},
      {"title": "Дюна", "tags": ["фантастика", "классика"]},
      {"title": "Блокнот", "tags": []},
  ]
  for tag, want in [("фантастика", ["Дюна", "Солярис"]), ("классика", ["Дюна", "Эмма"]), ("детектив", [])]:
      got = titles_by_tag(books, tag)
      assert got == want, f"titles_by_tag(каталог, {tag!r}): ожидали {want!r}, получили {got!r}"
  got = titles_by_tag([], "роман")
  assert got == [], f"Для пустого каталога ожидали [], получили {got!r}"
hints:
  - Для каждой книги проверьте, есть ли тег в её списке тегов.
  - |-
    `tag in book["tags"]` — проверка вхождения в список. Отберите названия генератором и отсортируйте.
  - |-
    `return sorted(book["title"] for book in books if tag in book["tags"])`
explain: |
  Генератор проходит по словарям, `in` проверяет вложенный список тегов, а `sorted` собирает отобранные названия в упорядоченный список.
```

```exercise
id: safe-nested
type: quiz
title: Необязательный уровень
prompt: |
  В словаре `order` ключа `"customer"` может не быть. Как получить телефон покупателя без ошибки (или `None`, если его нет)?
options:
  - order["customer"]["phone"]
  - order.customer?.phone
  - order.get("customer", {}).get("phone")
  - order?.["customer"]?.["phone"]
answer: 2
explain: |
  Опциональной цепочки в Python нет, а `[]` падает на отсутствующем ключе. `get("customer", {})` возвращает пустой словарь, если покупателя нет, и следующий `get("phone")` спокойно отдаёт `None`.
```

## Итог
- Списки словарей — обычный способ хранить записи; они почти совпадают с JSON.
- `json.dumps` / `json.loads` — аналоги `JSON.stringify` / `JSON.parse`.
- `sum`, `max`, `min` с генератором или `key` считают агрегаты; вместо `?.` — цепочка `get`.

# Босс главы: отчёт библиотеки {#boss}

Финальная задача главы: список словарей на входе, словарь на выходе. Пригодятся генераторы, подсчёт через `get`, множества, `sorted`, `max` — и аккуратность со ссылками.

````exercise
id: boss-library-report
type: code
boss: true
title: Отчёт библиотеки
prompt: |
  Каталог — список словарей такого вида:

  ```python
  {"title": "Дюна", "author": "Фрэнк Герберт", "year": 1965,
   "tags": ["фантастика", "классика"], "available": True}
  ```

  Напишите функцию `library_report(books)`, которая возвращает словарь:

  - `"total"` — сколько всего книг;
  - `"available"` — отсортированный список названий книг, которые сейчас на месте (`available` истинно);
  - `"by_author"` — словарь «автор → сколько его книг»;
  - `"tags"` — отсортированный список всех тегов без повторов;
  - `"newest"` — название самой новой книги (с наибольшим годом) или `None`, если каталог пуст.

  Исходный список и словари в нём менять нельзя — проверка это заметит.
starter: |
  def library_report(books):
      report = {}
      # ваш код
      return report
solution: |
  def library_report(books):
      by_author = {}
      tags = set()
      for book in books:
          by_author[book["author"]] = by_author.get(book["author"], 0) + 1
          tags |= set(book["tags"])
      newest = max(books, key=lambda book: book["year"])["title"] if books else None
      return {
          "total": len(books),
          "available": sorted(book["title"] for book in books if book["available"]),
          "by_author": by_author,
          "tags": sorted(tags),
          "newest": newest,
      }
check: |
  import copy

  books = [
      {"title": "Дюна", "author": "Фрэнк Герберт", "year": 1965, "tags": ["фантастика", "классика"], "available": True},
      {"title": "Солярис", "author": "Станислав Лем", "year": 1961, "tags": ["фантастика"], "available": False},
      {"title": "Непобедимый", "author": "Станислав Лем", "year": 1964, "tags": ["фантастика", "роман"], "available": True},
      {"title": "Аэлита", "author": "Алексей Толстой", "year": 1923, "tags": [], "available": True},
  ]
  before = copy.deepcopy(books)
  got = library_report(books)
  assert isinstance(got, dict), f"Функция должна вернуть словарь, а вернула {got!r}"
  want = {
      "total": 4,
      "available": ["Аэлита", "Дюна", "Непобедимый"],
      "by_author": {"Фрэнк Герберт": 1, "Станислав Лем": 2, "Алексей Толстой": 1},
      "tags": ["классика", "роман", "фантастика"],
      "newest": "Дюна",
  }
  for key in want:
      assert key in got, f"В отчёте нет ключа {key!r}"
      assert got[key] == want[key], f"Ключ {key!r}: ожидали {want[key]!r}, получили {got[key]!r}"
  assert books == before, "Исходный каталог изменился — функция не должна менять переданные данные (сортировать на месте, дописывать ключи...)"

  one = [{"title": "Эмма", "author": "Джейн Остин", "year": 1815, "tags": ["роман", "роман"], "available": False}]
  got = library_report(one)
  want = {"total": 1, "available": [], "by_author": {"Джейн Остин": 1}, "tags": ["роман"], "newest": "Эмма"}
  assert got == want, f"Для одной книги ожидали {want!r}, получили {got!r}"

  got = library_report([])
  want = {"total": 0, "available": [], "by_author": {}, "tags": [], "newest": None}
  assert got == want, f"Для пустого каталога ожидали {want!r}, получили {got!r}"
hints:
  - |-
    Разбейте задачу на части. `total` — это `len(books)`, `available` — генератор с условием `if book["available"]`, обёрнутый в `sorted(...)`.
  - |-
    Авторов посчитайте через `by_author.get(author, 0) + 1`, теги соберите в множество (`tags |= set(book["tags"])`) и отсортируйте. Самая новая книга — `max(books, key=lambda book: book["year"])`, но для пустого списка `max` упадёт.
  - |-
    `newest = max(books, key=lambda book: book["year"])["title"] if books else None`. Не сортируйте `books` через `.sort()` — это изменит исходный список; если нужна сортировка, берите `sorted(...)`.
explain: |
  Каждая часть отчёта — свой инструмент: `len`, генератор с фильтром и `sorted`, подсчёт через `get`, множество для уникальных тегов, `max` с `key` для самой новой книги. Пустой каталог обрабатывается условным выражением, потому что `max` от пустого списка — ошибка. А исходные данные остаются нетронутыми, потому что все результаты — новые списки, словари и множества.
````
