---
id: functions
number: 4
title: Функции
summary: def вместо function и стрелок, аргументы по имени, *args и **kwargs, области видимости и замыкания — и ловушки, которых нет в JS.
part: course
---

Функции в Python — такие же значения, как в JS: их передают, возвращают и хранят в словарях. Но аргументы устроены богаче: любой параметр можно передать по имени, а лишние аргументы собираются в `*args` и `**kwargs`.

Есть и ловушки, которых в JS нет: изменяемые значения по умолчанию, правило «присваивание делает переменную локальной» и позднее связывание в замыканиях. Разберём каждую.

# def и return {#def}

## Зачем это
Функция даёт имя куску логики: посчитать сумму заказа, проверить ввод, собрать строку. Без функций код нельзя переиспользовать и тестировать.

## Как это устроено
```python
def order_total(price, quantity):
    total = price * quantity
    return total

print(order_total(120, 3))
```

```vs
python: |
  def add_tax(price):
      return price * 1.2

  print(add_tax(100))
js: |
  function addTax(price) {
    return price * 1.2;
  }

  const addTaxShort = (price) => price * 1.2;
  console.log(addTax(100), addTaxShort(100));
note: |
  `def` — аналог `function`. У стрелочных функций есть дальний родственник `lambda`, но его тело — только одно выражение (о нём — позже в этой главе). Поэтому почти все функции в Python пишут через `def`, даже короткие.
```

`return` завершает функцию и отдаёт значение. Без `return` функция возвращает `None`. Чтобы вернуть несколько значений, их перечисляют через запятую — на деле это один кортеж:

```python
def find_book(books, title):
    for book in books:
        if book["title"] == title:
            return book      # выходим сразу, как нашли
    return None              # можно не писать: так будет и без этой строки

def price_stats(prices):
    return min(prices), max(prices), sum(prices) / len(prices)

low, high, average = price_stats([120, 450, 90])
print(low, high, average)
print(find_book([{"title": "Дюна"}], "Солярис"))
```

`def` — это команда, которая выполняется по ходу программы: она создаёт объект-функцию и связывает его с именем. Поэтому функцию можно вызвать только после строки с её `def`. Внутри другой функции на неё можно сослаться и раньше: имя ищется в момент вызова, а к нему все `def` уже выполнены.

```python
def checkout(cart):
    return format_total(sum(cart))   # format_total объявлена ниже — это нормально

def format_total(total):
    return f"Итого: {total} ₽"

print(checkout([120, 80]))
```

:::trap Ловушка для JS-разработчика
- Поднятия (hoisting) нет: вызов функции выше её `def` на уровне модуля — `NameError`.
- `order_total` без скобок — сама функция, а не вызов. `print(order_total)` напечатает что-то вроде `<function order_total at 0x…>`.
- Неявного возврата, как у стрелки `x => x * 2`, нет: забыли `return` — получили `None`.
:::

```exercise
id: print-vs-return
type: fix
title: Напечатать — не вернуть
prompt: |
  `receipt_line("Чай", 120)` должна возвращать `"Чай: 120.00 ₽"`, а возвращает `"Чай: None"` (и что-то печатает по дороге). Почините `format_price`.
starter: |
  def format_price(price):
      print(f"{price:.2f} ₽")

  def receipt_line(title, price):
      return f"{title}: {format_price(price)}"
solution: |
  def format_price(price):
      return f"{price:.2f} ₽"

  def receipt_line(title, price):
      return f"{title}: {format_price(price)}"
check: |
  got = format_price(99.5)
  assert got == "99.50 ₽", f"format_price(99.5): ожидали '99.50 ₽', получили {got!r}"
  for title, price, want in [("Чай", 120, "Чай: 120.00 ₽"), ("Мёд", 450.5, "Мёд: 450.50 ₽")]:
      got = receipt_line(title, price)
      assert got == want, f"receipt_line({title!r}, {price!r}): ожидали {want!r}, получили {got!r}"
hints:
  - Посмотрите, что возвращает format_price.
  - |-
    `print` выводит текст на экран, но функция без `return` возвращает `None` — его и подставляет f-строка.
  - |-
    Замените `print(...)` на `return f"{price:.2f} ₽"`.
explain: |
  `print` и `return` делают разное: первый показывает текст, второй отдаёт значение вызывающему коду. Функция, которая только печатает, возвращает `None`, и именно он попадал в строку чека.
```

````exercise
id: no-hoisting
type: quiz
title: Вызов до объявления
prompt: |
  Что произойдёт при запуске этого файла?

  ```python
  print(greet("Аня"))

  def greet(name):
      return f"Привет, {name}!"
  ```
options:
  - Напечатается «Привет, Аня!»
  - Ошибка NameError
  - Напечатается None
  - Ошибка SyntaxError
answer: 1
explain: |
  Python выполняет файл сверху вниз, и на первой строке имени `greet` ещё нет: `def` до него не дошёл. В JS объявление `function` поднимается в начало, в Python — нет.
````

## Итог
- `def имя(параметры):` — аналог `function`; тело — с отступом.
- Без `return` функция возвращает `None`; `return a, b` возвращает кортеж.
- Hoisting нет: функцию вызывают после её `def`.

# Аргументы: по позиции, по имени, по умолчанию {#arguments}

## Зачем это
Вызов `make_order("Чай", 2, True, False)` нечитаем: непонятно, что значит каждое значение. Python позволяет передавать аргументы по имени и задавать значения по умолчанию — без объекта с опциями.

## Как это устроено
```python
def make_order(item, quantity=1, gift_wrap=False):
    wrap = ", в подарочной упаковке" if gift_wrap else ""
    return f"{item} × {quantity}{wrap}"

print(make_order("Чай"))
print(make_order("Чай", 3))
print(make_order("Чай", gift_wrap=True))
print(make_order(quantity=2, item="Кофе"))
```

```vs
python: |
  def make_order(item, quantity=1, gift_wrap=False):
      return f"{item} × {quantity}, упаковка: {gift_wrap}"

  print(make_order("Чай", gift_wrap=True))
js: |
  function makeOrder(item, { quantity = 1, giftWrap = false } = {}) {
    return `${item} × ${quantity}, упаковка: ${giftWrap}`;
  }

  console.log(makeOrder("Чай", { giftWrap: true }));
note: |
  В JS «аргументы по имени» имитируют объектом с опциями. В Python любой параметр можно передать по имени прямо при вызове — `gift_wrap=True`, — а пропущенные возьмут значение по умолчанию. Пробелы вокруг `=` в таком вызове и в значениях по умолчанию не ставят.
```

```walk
- code: |
    make_order("Чай", gift_wrap=True)
  note: Сначала позиционные аргументы раскладываются по порядку — "Чай" попадает в item.
- code: |
    # quantity -> 1, gift_wrap -> True
  note: Затем именованные — по именам. quantity никто не передал, поэтому берётся значение по умолчанию.
```

Правила простые:

- в вызове сначала позиционные аргументы, потом именованные;
- в объявлении параметры со значением по умолчанию идут после обязательных;
- число аргументов проверяется: не хватает или лишние — ошибка.

```python error
def make_order(item, quantity=1):
    return f"{item} × {quantity}"

make_order()
```

:::trap Ловушка для JS-разработчика
В JS недостающий аргумент молча становится `undefined`, а лишний игнорируется. В Python оба случая — `TypeError`, как и опечатка в имени аргумента: `make_order("Чай", quantiy=2)` сообщит о неизвестном параметре. Ошибка в вызове видна сразу, а не где-то дальше по коду.
:::

```exercise
id: book-label
type: code
title: Подпись книги
prompt: |
  Допишите функцию `book_label`, чтобы она принимала ещё два необязательных параметра — `year` (по умолчанию `None`) и `short` (по умолчанию `False`) — и работала так:

  - `book_label("Дюна", "Фрэнк Герберт")` → `"Дюна — Фрэнк Герберт"`;
  - `book_label("Дюна", "Фрэнк Герберт", 1965)` → `"Дюна — Фрэнк Герберт (1965)"`;
  - `book_label("Дюна", "Фрэнк Герберт", short=True)` → `"Дюна"` (без автора);
  - `book_label("Дюна", "Фрэнк Герберт", year=1965, short=True)` → `"Дюна (1965)"`.
starter: |
  def book_label(title, author):
      # добавьте параметры year и short со значениями по умолчанию
      ...
solution: |
  def book_label(title, author, year=None, short=False):
      label = title if short else f"{title} — {author}"
      if year is not None:
          label += f" ({year})"
      return label
check: |
  cases = [
      (("Дюна", "Фрэнк Герберт"), {}, "Дюна — Фрэнк Герберт"),
      (("Дюна", "Фрэнк Герберт", 1965), {}, "Дюна — Фрэнк Герберт (1965)"),
      (("Дюна", "Фрэнк Герберт"), {"short": True}, "Дюна"),
      (("Дюна", "Фрэнк Герберт"), {"year": 1965, "short": True}, "Дюна (1965)"),
      ((), {"author": "Станислав Лем", "title": "Солярис"}, "Солярис — Станислав Лем"),
  ]
  for args, kwargs, want in cases:
      call = "book_label(" + ", ".join([repr(a) for a in args] + [f"{k}={v!r}" for k, v in kwargs.items()]) + ")"
      got = book_label(*args, **kwargs)
      assert got == want, f"{call}: ожидали {want!r}, получили {got!r}"
hints:
  - Значения по умолчанию задаются прямо в списке параметров.
  - |-
    Сигнатура: `def book_label(title, author, year=None, short=False):`. Год добавляйте, только если `year is not None`.
  - |-
    `label = title if short else f"{title} — {author}"`, затем `if year is not None: label += f" ({year})"`.
explain: |
  Параметры со значениями по умолчанию можно не передавать, а передавать по имени — в любом порядке. Поэтому один и тот же вызов читается и как `book_label("Дюна", "…", 1965)`, и как `book_label(title="Дюна", author="…", short=True)`.
```

```exercise
id: invalid-call
type: quiz
title: Неверный вызов
prompt: |
  Функция объявлена так: `def f(a, b=2, c=3)`. Какой вызов не сработает?
options:
  - f(1)
  - f(1, c=5)
  - f(a=1, b=2)
  - f(b=2, 1)
answer: 3
explain: |
  Позиционный аргумент после именованного — синтаксическая ошибка: Python не может понять, какому параметру он предназначен. Остальные вызовы корректны: пропущенные параметры берут значения по умолчанию.
```

## Итог
- Любой параметр можно передать по имени: `f(quantity=2, item="Чай")`.
- Значения по умолчанию — `def f(x, y=1)`; параметры с ними идут после обязательных.
- Неверное число или имя аргументов — `TypeError`, а не `undefined`.

# Изменяемое значение по умолчанию {#mutable-default}

## Зачем это
Это самая известная ловушка Python: функция со списком по умолчанию «помнит» данные между вызовами. Поняв, откуда она берётся, вы её не допустите и сразу заметите в чужом коде.

## Как это устроено
```python
def add_task(task, tasks=[]):
    tasks.append(task)
    return tasks

print(add_task("почта"))
print(add_task("звонок"))     # неожиданно: в списке уже есть «почта»
```

Значение по умолчанию вычисляется **один раз** — когда выполняется `def`, — и хранится при функции. Каждый вызов без аргумента получает этот самый объект. Пока его никто не меняет, это незаметно; `append` его меняет.

```walk
- code: |
    def add_task(task, tasks=[]):
  note: Python выполняет def один раз и создаёт один-единственный пустой список, который запоминается как значение по умолчанию.
- code: |
    add_task("почта")
  note: tasks не передан, используется тот самый список. append кладёт в него «почта».
- code: |
    add_task("звонок")
  note: Снова тот же список — а в нём уже лежит «почта». Новый вызов не создаёт новый список.
```

```vs
python: |
  def add_tag(tag, tags=None):
      if tags is None:
          tags = []
      tags.append(tag)
      return tags

  print(add_tag("новинка"))
  print(add_tag("скидка"))
js: |
  function addTag(tag, tags = []) {
    tags.push(tag);
    return tags;
  }

  console.log(addTag("новинка"));  // ["новинка"]
  console.log(addTag("скидка"));   // ["скидка"]
note: |
  В JS выражение по умолчанию вычисляется при каждом вызове, поэтому `tags = []` каждый раз даёт новый массив. В Python — один раз при объявлении. Поэтому изменяемые значения (список, словарь, множество) по умолчанию не ставят: пишут `None` и создают новый объект внутри функции.
```

Неизменяемые значения по умолчанию безопасны: числа, строки, `None`, кортежи. То же правило «вычисляется один раз» касается и вызовов: в `def log(at=datetime.now())` время зафиксируется в момент объявления функции. Поэтому в Django пишут `default=timezone.now` — без скобок, передавая саму функцию, чтобы её вызывали каждый раз.

:::trap Ловушка для JS-разработчика
Никогда не пишите `def f(items=[])` или `def f(options={})`. Правильный шаблон — `def f(items=None):` и внутри `if items is None: items = []`.
:::

```exercise
id: predict-default
type: predict
title: Память функции
prompt: Что напечатает этот код?
code: |
  def remember(item, seen=[]):
      seen.append(item)
      return len(seen)

  print(remember("a"))
  print(remember("b"))
  print(remember("c", []))
  print(remember("d"))
answer: |
  1
  2
  1
  3
explain: |
  Вызовы без второго аргумента делят один список по умолчанию: в нём копятся `"a"`, `"b"` и `"d"`. Третий вызов получил свой новый список, поэтому в нём один элемент, а общий список он не тронул.
```

```exercise
id: fix-default
type: fix
title: Чужие товары в заказе
prompt: |
  `new_order(item)` должна создавать заказ из одного товара, а `new_order(item, items)` — добавлять товар к переданному списку. Но второй заказ без списка почему-то содержит товары первого. Почините.
starter: |
  def new_order(item, items=[]):
      items.append(item)
      return items
solution: |
  def new_order(item, items=None):
      if items is None:
          items = []
      items.append(item)
      return items
check: |
  first = new_order("чай")
  second = new_order("кофе")
  assert second == ["кофе"], f"Второй заказ: ожидали ['кофе'], получили {second!r}. Похоже, заказы делят один список."
  assert first == ["чай"], f"Первый заказ изменился после второго вызова: {first!r}"
  got = new_order("мёд", ["хлеб"])
  assert got == ["хлеб", "мёд"], f"new_order('мёд', ['хлеб']): ожидали ['хлеб', 'мёд'], получили {got!r}"
  third = new_order("сок")
  assert third == ["сок"], f"Третий заказ: ожидали ['сок'], получили {third!r}"
hints:
  - Список по умолчанию создаётся один раз и общий для всех вызовов.
  - |-
    Поставьте по умолчанию `None`, а новый список создавайте внутри функции.
  - |-
    `def new_order(item, items=None):` и первой строкой `if items is None: items = []`.
explain: |
  `None` неизменяем, поэтому его безопасно хранить по умолчанию. Новый список создаётся внутри функции — то есть при каждом вызове, как и ожидалось бы в JS.
```

## Итог
- Значение по умолчанию вычисляется один раз, при выполнении `def`.
- Изменяемые значения по умолчанию (`[]`, `{}`, `set()`) — ловушка; используйте `None`.
- Чтобы что-то вычислялось при каждом вызове, передают саму функцию (как `default=timezone.now` в Django).

# *args и **kwargs {#args-kwargs}

## Зачем это
Иногда заранее неизвестно, сколько аргументов передадут: сумма любого числа цен, параметры поиска. А ещё часто нужно передать готовый список или словарь как аргументы. Для этого есть `*` и `**`.

## Как это устроено
`*` перед параметром собирает все лишние позиционные аргументы в кортеж, `**` — все лишние именованные в словарь:

```python
def total(*prices):
    return sum(prices)

def book_card(title, **details):
    lines = [title]
    for key, value in details.items():
        lines.append(f"  {key}: {value}")
    return "\n".join(lines)

print(total(120, 80, 45), total())
print(book_card("Дюна", author="Фрэнк Герберт", year=1965))
```

```vs
python: |
  def log(level, *messages, **context):
      print(level, messages, context)

  log("INFO", "Заказ создан", "ждём оплату", order_id=7, user="Аня")
js: |
  function log(level, ...messages) {
    console.log(level, messages);
  }

  log("INFO", "Заказ создан", "ждём оплату");
  // «остаточных» именованных аргументов в JS нет —
  // для них передают объект
note: |
  `*args` — аналог rest-параметра `...args`, только собирает он кортеж, а не массив. `**kwargs` собирает в словарь все именованные аргументы, для которых нет своего параметра, — в JS такого нет. Имена `args` и `kwargs` — традиция, важны только звёздочки.
```

При вызове звёздочки работают наоборот — раскладывают коллекцию по аргументам:

```vs
python: |
  def order_total(price, quantity, discount=0):
      return price * quantity * (100 - discount) / 100

  row = [450, 2]
  options = {"discount": 10}
  print(order_total(*row, **options))
js: |
  function orderTotal(price, quantity, { discount = 0 } = {}) {
    return (price * quantity * (100 - discount)) / 100;
  }

  const row = [450, 2];
  const options = { discount: 10 };
  console.log(orderTotal(...row, options));
note: |
  `*row` — это spread `...row`: элементы списка становятся позиционными аргументами. `**options` раскладывает словарь по именованным аргументам: ключ становится именем параметра.
```

В Django это встречается постоянно: например, `Book.objects.filter(**filters)` превращает словарь условий в именованные аргументы запроса.

:::trap Ловушка для JS-разработчика
- `*args` — кортеж: `append` у него нет. Если нужен список, сделайте `list(args)`.
- `f(items)` и `f(*items)` — разные вызовы: без звёздочки весь список уходит одним аргументом.
:::

```exercise
id: build-query
type: code
title: Строка запроса
prompt: |
  Напишите функцию `build_query(**params)`, которая собирает строку запроса для адреса: `build_query(author="Лем", year=1961)` → `"?author=Лем&year=1961"`. Параметры со значением `None` пропускаются. Если параметров нет (или все `None`), верните пустую строку.
starter: |
  def build_query(**params):
      ...
solution: |
  def build_query(**params):
      parts = [f"{key}={value}" for key, value in params.items() if value is not None]
      if not parts:
          return ""
      return "?" + "&".join(parts)
check: |
  cases = [
      ({"author": "Лем", "year": 1961}, "?author=Лем&year=1961"),
      ({"page": 2}, "?page=2"),
      ({"page": 2, "tag": None, "sort": "title"}, "?page=2&sort=title"),
      ({"page": 0}, "?page=0"),
      ({}, ""),
      ({"tag": None}, ""),
  ]
  for params, want in cases:
      call = "build_query(" + ", ".join(f"{k}={v!r}" for k, v in params.items()) + ")"
      got = build_query(**params)
      assert got == want, f"{call}: ожидали {want!r}, получили {got!r}"
hints:
  - params внутри функции — обычный словарь.
  - |-
    Пройдите по `params.items()`, пропуская значения `None` (но не `0`!), и соберите строки `key=value`.
  - |-
    `parts = [f"{key}={value}" for key, value in params.items() if value is not None]`, затем `"?" + "&".join(parts)`, если список не пуст.
explain: |
  `**params` собирает все именованные аргументы в словарь, сохраняя их порядок. Дальше это обычная работа со словарём: генератор с `is not None` отсеивает пустые значения, а `join` склеивает пары через `&`.
```

```exercise
id: predict-star
type: predict
title: Что попало в args
prompt: Что напечатает этот код?
code: |
  def show(*args, **kwargs):
      print(args, kwargs)

  show(1, 2)
  show(1, x=2)
  show(*[1, 2], **{"y": 3})
  show([1, 2])
answer: |
  (1, 2) {}
  (1,) {'x': 2}
  (1, 2) {'y': 3}
  ([1, 2],) {}
explain: |
  Позиционные аргументы собираются в кортеж, именованные — в словарь. Кортеж из одного элемента печатается с запятой: `(1,)`. Звёздочки при вызове раскладывают список и словарь, а без звёздочки список уходит одним аргументом.
```

## Итог
- `*args` собирает лишние позиционные аргументы в кортеж, `**kwargs` — именованные в словарь.
- При вызове `f(*items, **options)` раскладывает коллекции по аргументам, как spread.
- `f(items)` и `f(*items)` — не одно и то же.

# Аргументы только по имени {#keyword-only}

## Зачем это
Вызов `search("дюна", 10, True)` не объясняет, что значат `10` и `True`. Python может потребовать, чтобы такие параметры передавали только по имени, — и вызов станет понятен без документации.

## Как это устроено
Всё, что стоит в списке параметров после одиночной `*`, можно передать только по имени:

```python
def search(query, *, limit=10, only_available=False):
    return f"{query!r}: limit={limit}, only_available={only_available}"

print(search("дюна", limit=5))
print(search("дюна", only_available=True))
```

```python error
def search(query, *, limit=10, only_available=False):
    return query

search("дюна", 5, True)
```

```vs
python: |
  def notify(to, *, subject, urgent=False):
      return f"{to}: {subject} (срочно: {urgent})"

  print(notify("reader@example.com", subject="Книга ждёт вас"))
js: |
  function notify(to, { subject, urgent = false }) {
    return `${to}: ${subject} (срочно: ${urgent})`;
  }

  console.log(notify("reader@example.com", { subject: "Книга ждёт вас" }));
note: |
  Одиночная `*` значит «дальше — только по имени». Это тот же объект с опциями из JS, только проверяет его сам язык: передать `subject` позиционно не выйдет. Параметр после `*` может быть без значения по умолчанию — тогда он обязательный, но всё равно именованный.
```

Параметры после `*args` тоже автоматически становятся «только по имени»: в `def total(*prices, discount=0)` скидку иначе не передать — все позиционные аргументы заберёт `*prices`.

Есть и обратное ограничение — «только по позиции» через `/`: в `def f(a, b, /, c)` параметры `a` и `b` нельзя передать по имени. Оно встречается в основном в документации встроенных функций, например `len(obj, /)`. Полный порядок такой: `def f(только_позиционные, /, обычные, *args, только_именованные, **kwargs)`.

```walk
- code: |
    def search(query, *, limit=10):
  note: query можно передать как угодно, limit — только как limit=….
- code: |
    search("дюна", limit=5)
  note: Работает — и сразу видно, что значит пятёрка.
- code: |
    search("дюна", 5)
  note: TypeError — функция принимает только один позиционный аргумент.
```

:::trap Ловушка для JS-разработчика
Булевы флаги и числа «с особым смыслом» в середине списка параметров — частый источник ошибок: `create_task("Хлеб", True)` легко принять за «выполнено», хотя `True` попал в приоритет. Делайте такие параметры только именованными.
:::

```exercise
id: total-discount
type: fill
title: Сумма со скидкой
prompt: |
  Функция `total` принимает любое число цен и необязательную скидку в процентах, которую можно передать только по имени: `total(100, 200, discount=10)` → `270.0`. Заполните пропуски `___`.
starter: |
  def total(___prices, ___=0):
      return sum(prices) * (100 - discount) / 100
solution: |
  def total(*prices, discount=0):
      return sum(prices) * (100 - discount) / 100
check: |
  for args, kwargs, want in [((100, 200), {}, 300), ((100, 200), {"discount": 10}, 270), ((), {}, 0), ((100, 10), {}, 110), ((500,), {"discount": 50}, 250)]:
      call = "total(" + ", ".join([repr(a) for a in args] + [f"{k}={v!r}" for k, v in kwargs.items()]) + ")"
      got = total(*args, **kwargs)
      assert got == want, f"{call}: ожидали {want}, получили {got!r}"
hints:
  - Чтобы принять любое число позиционных аргументов, нужна одна звёздочка перед именем.
  - |-
    `*prices` соберёт цены в кортеж, а параметр после него — `discount` — автоматически станет «только по имени».
explain: |
  `*prices` забирает все позиционные аргументы, поэтому `discount` можно передать только по имени. Вызов `total(100, 10)` честно считает 10 ценой, а не скидкой — и это видно по коду вызова.
```

```exercise
id: create-task
type: fix
title: Перепутанный флаг
prompt: |
  Кто-то вызвал `create_task("Купить хлеб", True)`, думая, что отмечает задачу выполненной, — а `True` попал в `priority`. Сделайте так, чтобы `priority` и `done` можно было передать **только по имени**; поведение остальных вызовов меняться не должно.
starter: |
  def create_task(title, priority=1, done=False):
      return {"title": title, "priority": priority, "done": done}
solution: |
  def create_task(title, *, priority=1, done=False):
      return {"title": title, "priority": priority, "done": done}
check: |
  got = create_task("Хлеб")
  assert got == {"title": "Хлеб", "priority": 1, "done": False}, f"create_task('Хлеб'): получили {got!r}"
  got = create_task("Хлеб", priority=2, done=True)
  assert got == {"title": "Хлеб", "priority": 2, "done": True}, f"create_task('Хлеб', priority=2, done=True): получили {got!r}"
  got = create_task(title="Почта", done=True)
  assert got == {"title": "Почта", "priority": 1, "done": True}, f"create_task(title='Почта', done=True): получили {got!r}"
  try:
      create_task("Хлеб", True)
  except TypeError:
      pass
  else:
      raise AssertionError("create_task('Хлеб', True) всё ещё срабатывает, а priority и done должны передаваться только по имени")
hints:
  - Нужен разделитель в списке параметров.
  - |-
    Всё, что стоит после одиночной `*`, передаётся только по имени.
  - |-
    `def create_task(title, *, priority=1, done=False):`
explain: |
  Одиночная `*` после `title` делает `priority` и `done` строго именованными. Теперь ошибочный вызов `create_task("Хлеб", True)` падает сразу, а правильные вызовы выглядят как `create_task("Хлеб", done=True)` и сами себя объясняют.
```

## Итог
- Параметры после `*` (или после `*args`) передаются только по имени.
- Это встроенная замена объекту с опциями из JS — и защита от перепутанных флагов.
- `/` делает параметры перед ним только позиционными.

# lambda и функции как значения {#lambda}

## Зачем это
Сортировка по цене, отбор по условию, выбор действия по имени — везде функция передаётся как значение. Для коротких таких функций в Python есть `lambda`.

## Как это устроено
Функция — обычный объект: её можно присвоить другому имени, положить в словарь, передать в другую функцию или вернуть из неё.

```python
def with_vat(price):
    return price * 1.2

def without_change(price):
    return price

rules = {"обычный": with_vat, "льготный": without_change}
calc = rules["обычный"]          # без скобок — сама функция
print(calc(100), rules["льготный"](100))
```

Чаще всего функцию передают в `sorted`, `min`, `max` через `key`:

```vs
python: |
  prices = {"чай": 120, "кофе": 180, "какао": 150}
  cheapest_first = sorted(prices, key=lambda name: prices[name])
  print(cheapest_first)
js: |
  const prices = { чай: 120, кофе: 180, какао: 150 };
  const cheapestFirst = Object.keys(prices).sort((a, b) => prices[a] - prices[b]);
  console.log(cheapestFirst);
note: |
  `lambda параметры: выражение` — аналог стрелочной функции с телом-выражением: она возвращает значение выражения без `return`. Тело — ровно одно выражение: ни присваиваний через `=`, ни циклов, ни нескольких строк. Если нужно больше — пишут обычную `def`.
```

Почему так строго? Блоки в Python задаются отступами, а отступы нельзя вложить внутрь выражения посреди строки. Создатели языка решили, что именованная `def` читается лучше многострочной анонимной функции. По той же причине `lambda` не присваивают имени: вместо `area = lambda w, h: w * h` пишут `def`.

Ключ сортировки может вернуть кортеж — тогда сортировка идёт по первому полю, при равенстве — по второму. Минус перед числом разворачивает порядок для одного поля:

```python
books = [
    {"title": "Солярис", "year": 1961, "rating": 4.7},
    {"title": "Дюна", "year": 1965, "rating": 4.8},
    {"title": "Непобедимый", "year": 1964, "rating": 4.7},
]
by_rating = sorted(books, key=lambda b: (-b["rating"], b["title"]))
print([b["title"] for b in by_rating])
```

```walk
- code: |
    key=lambda b: (-b["rating"], b["title"])
  note: Для каждой книги вычисляется кортеж — например, (-4.7, "Солярис").
- code: |
    (-4.8, "Дюна") < (-4.7, "Непобедимый")
  note: Кортежи сравниваются поэлементно. Минус превращает «больший рейтинг» в «меньшее число», поэтому лучшие книги идут первыми.
- code: |
    (-4.7, "Непобедимый") < (-4.7, "Солярис")
  note: При равных рейтингах решает второе поле — название по алфавиту.
```

:::trap Ловушка для JS-разработчика
- `key=len`, а не `key=len()`: нужна сама функция, а не результат её вызова.
- В JS функция сравнения получает два элемента и возвращает число. `key` в Python получает **один** элемент и возвращает значение, по которому сравнивать.
- `lambda`, созданные в цикле, ведут себя неожиданно — об этом в разделе о замыканиях.
:::

```exercise
id: sort-products
type: code
title: Сортировка витрины
prompt: |
  Товар — словарь с ключами `"name"`, `"price"`, `"rating"`. Напишите функцию `showcase(products)`, которая возвращает список названий, отсортированный по цене (сначала дешёвые), а при равной цене — по рейтингу (сначала с большим рейтингом). Исходный список не меняйте.
starter: |
  def showcase(products):
      ...
solution: |
  def showcase(products):
      ordered = sorted(products, key=lambda p: (p["price"], -p["rating"]))
      return [p["name"] for p in ordered]
check: |
  products = [
      {"name": "Кофе", "price": 300, "rating": 4.5},
      {"name": "Чай", "price": 150, "rating": 4.1},
      {"name": "Какао", "price": 300, "rating": 4.9},
      {"name": "Цикорий", "price": 150, "rating": 4.6},
      {"name": "Мёд", "price": 500, "rating": 5.0},
  ]
  snapshot = [dict(p) for p in products]
  got = showcase(products)
  want = ["Цикорий", "Чай", "Какао", "Кофе", "Мёд"]
  assert got == want, f"Ожидали {want!r}, получили {got!r}"
  assert products == snapshot, "Исходный список изменился — используйте sorted(), а не .sort()"
  got = showcase([])
  assert got == [], f"Для пустого списка ожидали [], получили {got!r}"
hints:
  - Отсортируйте через sorted с key, а потом достаньте названия.
  - |-
    Ключ может вернуть кортеж из двух полей. Чтобы рейтинг шёл по убыванию, а цена — по возрастанию, поставьте перед рейтингом минус.
  - |-
    `sorted(products, key=lambda p: (p["price"], -p["rating"]))`, затем `[p["name"] for p in ...]`.
explain: |
  Кортеж `(цена, -рейтинг)` сравнивается поэлементно: сначала цена, при равенстве — рейтинг. Минус разворачивает порядок только для рейтинга. `sorted` возвращает новый список и не трогает исходный.
```

```exercise
id: lambda-body
type: quiz
title: Что не влезет в lambda
prompt: Что из этого НЕ может быть телом lambda?
options:
  - x * 2
  - a if a > b else b
  - total = x + 1
  - 'x["price"]'
answer: 2
explain: |
  Тело `lambda` — одно выражение, то есть то, что даёт значение. Условное выражение и обращение по ключу — выражения, а присваивание через `=` — инструкция, и `lambda` её не допускает.
```

## Итог
- Функции — значения: их передают, хранят в словарях, возвращают.
- `lambda x: выражение` — короткая функция из одного выражения; всё сложнее — через `def`.
- `key=` получает один элемент и возвращает, по чему сравнивать; кортеж даёт сортировку по нескольким полям.

# Области видимости: LEGB, global и nonlocal {#scope}

## Зачем это
Чтобы понимать, какую переменную видит функция и почему присваивание внутри функции «не меняет» внешнюю. Правило здесь другое, чем в JS, и оно — частый источник ошибки `UnboundLocalError`.

## Как это устроено
Область видимости (scope) — часть программы, где имя доступно. Встретив имя, Python ищет его в четырёх местах по порядку — правило LEGB:

1. **L**ocal — внутри текущей функции;
2. **E**nclosing — во внешних функциях, если функция вложенная;
3. **G**lobal — на уровне модуля (файла);
4. **B**uilt-in — среди встроенных имён: `len`, `print`, `sum`…

```python
tax = 0.2                       # Global

def price_with_tax(price):
    rate = 1 + tax              # rate — Local, tax найден в Global
    return price * rate

print(price_with_tax(100))      # print и len — Built-in
```

Область видимости создают функции (а ещё модули, классы и генераторы списков), но не блоки `if` и `for`.

Главное отличие от JS: **любое присваивание имени внутри функции делает его локальным во всей функции**. Python решает это ещё до запуска, глядя на весь код функции:

```python error
count = 0

def increment():
    count += 1      # count здесь локальная — а значения у неё ещё нет

increment()
```

```vs
python: |
  visits = 0

  def register_visit():
      global visits
      visits += 1

  register_visit()
  register_visit()
  print(visits)
js: |
  let visits = 0;

  function registerVisit() {
    visits += 1;
  }

  registerVisit();
  registerVisit();
  console.log(visits);
note: |
  В JS переменную объявляют явно (`let`), и присваивание во вложенной функции меняет найденную снаружи. В Python объявлений нет, поэтому правило обратное: присваивание создаёт локальную переменную. Чтобы изменить переменную модуля, её помечают `global`, а переменную внешней функции — `nonlocal`.
```

Менять объект, не присваивая имени, можно и без `global`: `cart.append(x)` внутри функции изменит внешний список, потому что имя `cart` не переприсваивается. На практике `global` почти не используют: функция возвращает новое значение, а вызывающий код сам решает, куда его сохранить.

```walk
- code: |
    def increment():
        count += 1
  note: Перед запуском Python видит присваивание count и помечает count как локальную для всей функции.
- code: |
    count += 1   # то есть count = count + 1
  note: Чтобы прибавить единицу, нужно прочитать локальную count, а значения у неё ещё нет — отсюда UnboundLocalError.
- code: |
    global count
  note: Эта строка сообщает Python, что count — переменная модуля и локальную создавать не нужно.
```

:::trap Ловушка для JS-разработчика
- Не называйте переменные именами встроенных функций: после `list = ["чай"]` вызов `list("abc")` сломается, а после `sum = 0` — `sum(prices)`. Особенно часто затирают `list`, `dict`, `sum`, `max`, `min`, `id`, `type`, `input`.
- Переменная, созданная внутри `if` или `for`, видна после блока: блочной области видимости нет.
:::

```exercise
id: predict-scope
type: predict
title: Чья переменная
prompt: Что напечатает этот код?
code: |
  total = 10

  def a():
      total = 5
      return total

  def b():
      return total * 2

  print(a())
  print(b())
  print(total)
answer: |
  5
  20
  10
explain: |
  В `a` присваивание создало локальную `total`, которая закрыла глобальную только внутри функции. `b` ничего не присваивает, поэтому находит глобальную `total` по правилу LEGB. Сама глобальная так и осталась 10.
```

```exercise
id: unbound-counter
type: fix
title: Счётчик заказов
prompt: |
  Функция `register_order()` должна увеличивать глобальный счётчик `orders_count` и возвращать его новое значение, но падает с `UnboundLocalError`. Почините так, чтобы вызовы остались прежними.
starter: |
  orders_count = 0

  def register_order():
      orders_count += 1
      return orders_count
solution: |
  orders_count = 0

  def register_order():
      global orders_count
      orders_count += 1
      return orders_count
check: |
  results = [register_order() for _ in range(3)]
  assert results == [1, 2, 3], f"Три вызова подряд: ожидали [1, 2, 3], получили {results!r}"
  assert orders_count == 3, f"Глобальный orders_count должен стать 3, а он {orders_count!r}"
hints:
  - Присваивание внутри функции делает orders_count локальной.
  - |-
    Нужно сказать Python, что `orders_count` — переменная модуля.
  - |-
    Первой строкой функции напишите `global orders_count`.
explain: |
  Из-за `+=` Python считал `orders_count` локальной и пытался прочитать её до присваивания. `global orders_count` связывает имя с переменной модуля, и функция меняет общий счётчик.
```

```exercise
id: legb-order
type: order
title: Где ищется имя
prompt: Расставьте по порядку, где Python ищет имя, встретив его внутри вложенной функции.
items:
  - Локальные имена самой функции (L)
  - Имена внешней, объемлющей функции (E)
  - Глобальные имена модуля (G)
  - Встроенные имена — len, print, sum (B)
explain: |
  Правило LEGB: от самого близкого к самому дальнему. Поэтому локальная переменная `sum` закроет встроенную функцию `sum` — Python найдёт локальную раньше.
```

## Итог
- Имена ищутся по правилу LEGB: локальные, внешней функции, модуля, встроенные.
- Присваивание внутри функции делает имя локальным; для внешних — `global` и `nonlocal`.
- Не затирайте встроенные имена вроде `list` и `sum`.

# Замыкания {#closures}

## Зачем это
Замыкание (closure) — функция, которая помнит переменные места, где её создали. На этом построены фабрики функций, счётчики, настраиваемые фильтры и декораторы, которые в Django встречаются на каждом шагу.

## Как это устроено
```python
def make_discount(percent):
    def apply(price):
        return price * (100 - percent) / 100
    return apply

sale = make_discount(20)
clearance = make_discount(50)
print(sale(1000), clearance(1000))
```

```vs
python: |
  def make_greeter(greeting):
      def greet(name):
          return f"{greeting}, {name}!"
      return greet

  hello = make_greeter("Привет")
  print(hello("Аня"))
js: |
  function makeGreeter(greeting) {
    return (name) => `${greeting}, ${name}!`;
  }

  const hello = makeGreeter("Привет");
  console.log(hello("Аня"));
note: |
  Замыкания устроены как в JS: внутренняя функция видит переменные внешней даже после того, как внешняя завершилась. Отличие одно: чтобы **присвоить** такой переменной новое значение, нужен `nonlocal` — иначе Python создаст локальную.
```

Счётчик с состоянием внутри замыкания:

```python
def make_counter():
    count = 0
    def next_number():
        nonlocal count
        count += 1
        return count
    return next_number

ticket = make_counter()
print(ticket(), ticket(), ticket())
```

Каждый вызов `make_counter()` создаёт свою переменную `count`, поэтому два счётчика друг другу не мешают.

Теперь ловушка позднего связывания (late binding). Замыкание помнит **переменную**, а не её значение в момент создания:

```vs
python: |
  handlers = []
  for size in ["S", "M", "L"]:
      handlers.append(lambda: size)
  print([h() for h in handlers])

  fixed = []
  for size in ["S", "M", "L"]:
      fixed.append(lambda size=size: size)
  print([h() for h in fixed])
js: |
  const handlers = [];
  for (const size of ["S", "M", "L"]) {
    handlers.push(() => size);
  }
  console.log(handlers.map((h) => h()));  // ["S", "M", "L"]
  // с var вместо const было бы ["L", "L", "L"]
note: |
  В JS `let` и `const` в цикле создают новую переменную на каждой итерации, и каждая стрелка помнит свою. В Python переменная цикла одна на весь цикл — как `var`. К моменту вызова в ней последнее значение. Значение по умолчанию `size=size` вычисляется сразу при создании функции и «замораживает» текущее значение.
```

```walk
- code: |
    for size in ["S", "M", "L"]:
        handlers.append(lambda: size)
  note: Создаются три функции. Ни одна не запоминает значение — все ссылаются на одну и ту же переменную size.
- code: |
    # после цикла size == "L"
  note: Цикл закончился, переменная цикла осталась жить со своим последним значением.
- code: |
    [h() for h in handlers]
  note: Каждая функция при вызове читает size — и все видят "L".
- code: |
    lambda size=size: size
  note: Значение по умолчанию вычисляется в момент создания функции — тот самый «один раз», который был ловушкой с изменяемыми значениями по умолчанию, здесь помогает.
```

:::trap Ловушка для JS-разработчика
Функции, созданные в цикле, видят переменную цикла, а не её значение на той итерации. Нужен снимок — передайте значение параметром по умолчанию (`lambda x=x: …`) или создайте функцию через отдельную функцию-фабрику.
:::

```exercise
id: make-stock
type: code
title: Резерв со склада
prompt: |
  Напишите функцию `make_stock(count)`, которая возвращает функцию `reserve(n)`. `reserve` резервирует `n` штук товара: если на складе хватает, уменьшает остаток и возвращает `True`, иначе ничего не меняет и возвращает `False`. У каждого склада, созданного через `make_stock`, свой остаток.
starter: |
  def make_stock(count):
      ...
solution: |
  def make_stock(count):
      def reserve(n):
          nonlocal count
          if n > count:
              return False
          count -= n
          return True
      return reserve
check: |
  reserve = make_stock(5)
  assert callable(reserve), f"make_stock(5) должна вернуть функцию, а вернула {reserve!r}"
  steps = [(2, True), (2, True), (2, False), (1, True), (1, False)]
  for n, want in steps:
      got = reserve(n)
      assert got is want, f"Склад на 5 штук, reserve({n}) по порядку: ожидали {want}, получили {got!r}"
  other = make_stock(1)
  assert other(1) is True, "Новый склад на 1 штуку должен отдать одну штуку — склады не должны делить остаток"
  assert other(1) is False, "Второй reserve(1) на складе из одной штуки должен вернуть False"
  big = make_stock(10)
  assert big(10) is True, "make_stock(10): reserve(10) должен забрать всё и вернуть True"
hints:
  - Внутри make_stock объявите функцию reserve и верните её без скобок.
  - |-
    Остаток — это параметр `count` внешней функции. Чтобы reserve могла его уменьшать, нужен `nonlocal count`.
  - |-
    В reserve: `nonlocal count`, затем `if n > count: return False`, иначе `count -= n` и `return True`.
explain: |
  Каждый вызов `make_stock` создаёт новую переменную `count`, и возвращённая `reserve` помнит именно её. `nonlocal` разрешает присваивать этой переменной, а не создавать локальную. Получается объект с состоянием без класса — как замыкание-счётчик в JS.
```

```exercise
id: predict-late-binding
type: predict
title: Функции из цикла
prompt: Что напечатает этот код?
code: |
  funcs = []
  for n in range(3):
      funcs.append(lambda: n * 10)
  print([f() for f in funcs])

  fixed = [lambda n=n: n * 10 for n in range(3)]
  print([f() for f in fixed])
answer: |
  [20, 20, 20]
  [0, 10, 20]
explain: |
  Все три функции из первого цикла ссылаются на одну переменную `n`, а к моменту вызова в ней 2. Во втором случае `n=n` в момент создания каждой функции сохраняет текущее значение как значение по умолчанию.
```

## Итог
- Замыкание помнит переменные места, где функцию создали, — как в JS.
- Чтобы присвоить переменной внешней функции, нужен `nonlocal`.
- В цикле замыкание видит переменную, а не значение; снимок — через `lambda x=x: …`.

# Документация и подсказки типов {#docstrings-hints}

## Зачем это
Строка документации объясняет, что делает функция, а подсказки типов — что она принимает и возвращает. Это как JSDoc и TypeScript, только встроено в язык; редактор, анализаторы кода и Django Ninja читают их, чтобы подсказывать и проверять данные.

## Как это устроено
```python
def order_total(price: float, quantity: int = 1) -> float:
    """Возвращает стоимость позиции заказа.

    price — цена за штуку, quantity — количество.
    """
    return price * quantity

print(order_total(120.0, 3))
help(order_total)
```

Строка документации (docstring) — это первая строка в теле функции, обычно в тройных кавычках. Это не комментарий: Python сохраняет её в `order_total.__doc__`, и её показывают `help()` и всплывающие подсказки редактора. По соглашению первая строка — короткое описание, а подробности идут после пустой строки.

```vs
python: |
  def discount(price: float, percent: int = 0) -> float:
      """Цена со скидкой в процентах."""
      return price * (100 - percent) / 100

  print(discount(1000, 15))
js: |
  /** Цена со скидкой в процентах. */
  function discount(price: number, percent: number = 0): number {
    return (price * (100 - percent)) / 100;
  }

  console.log(discount(1000, 15));
note: |
  Подсказки типов (type hints) похожи на аннотации TypeScript, но с важным отличием: Python их не проверяет при запуске и не убирает при сборке — их просто сохраняют рядом с функцией. Проверяют их отдельные инструменты: `mypy`, `pyright` (на нём работает Pylance в VS Code). А библиотеки вроде Django Ninja и pydantic читают подсказки, чтобы проверять данные, пришедшие в API.
```

```python
def double(x: int) -> int:
    return x * 2

print(double("ха"))   # подсказка не мешает: Python просто склеит строку
```

Частые формы подсказок:

```python
def find_price(prices: dict[str, int], name: str) -> int | None:
    """Цена товара или None, если такого нет."""
    return prices.get(name)

def titles(books: list[dict]) -> list[str]:
    return [book["title"] for book in books]

def log(message: str) -> None:
    print(message)

print(find_price({"чай": 120}, "кофе"))
```

`list[str]` — список строк, `dict[str, int]` — словарь со строковыми ключами и целыми значениями, `int | None` — «целое или `None`» (в TypeScript — `number | null`). `-> None` означает, что функция ничего не возвращает.

:::trap Ловушка для JS-разработчика
- Подсказки не защищают во время работы программы: `double("ха")` вернёт `"хаха"` без единой ошибки. Ошибку покажет только анализатор в редакторе.
- У параметра с подсказкой и значением по умолчанию пробелы вокруг `=` ставят: `quantity: int = 1`. Без подсказки — без пробелов: `quantity=1`.
:::

```exercise
id: average-rating
type: code
title: Средняя оценка
prompt: |
  Напишите функцию `average_rating(ratings)`, которая возвращает среднюю оценку, округлённую до одного знака (`round(x, 1)`), или `None`, если оценок нет. Добавьте подсказки типов (список целых на входе, «дробное или `None`» на выходе) и короткую строку документации.
starter: |
  def average_rating(ratings):
      ...
solution: |
  def average_rating(ratings: list[int]) -> float | None:
      """Средняя оценка с одним знаком после точки или None, если оценок нет."""
      if not ratings:
          return None
      return round(sum(ratings) / len(ratings), 1)
check: |
  for ratings, want in [([5, 4, 4], 4.3), ([5], 5.0), ([3, 4], 3.5), ([], None)]:
      got = average_rating(ratings)
      assert got == want, f"average_rating({ratings!r}): ожидали {want!r}, получили {got!r}"
  assert average_rating([]) is None, "Для пустого списка нужно вернуть именно None"
  doc = (average_rating.__doc__ or "").strip()
  assert doc, "Добавьте строку документации — первой строкой в теле функции, в тройных кавычках"
  hints_found = getattr(average_rating, "__annotations__", {})
  assert "ratings" in hints_found, "Добавьте подсказку типа для параметра: ratings: list[int]"
  assert "return" in hints_found, "Добавьте подсказку для результата: -> float | None"
hints:
  - Сначала обработайте пустой список — делить на ноль нельзя.
  - |-
    Подсказки пишут так: `def average_rating(ratings: list[int]) -> float | None:`. Строка документации — первой строкой тела, в `"""…"""`.
  - |-
    `if not ratings: return None`, иначе `return round(sum(ratings) / len(ratings), 1)`.
explain: |
  Пустой список ложен, поэтому `if not ratings` ловит случай без оценок до деления. Подсказки `list[int]` и `float | None` описывают контракт функции для редактора и анализаторов, а docstring попадает в `__doc__` и `help()` — но на выполнение кода ни то ни другое не влияет.
```

```exercise
id: hints-not-checked
type: quiz
title: Подсказка против строки
prompt: |
  Функция объявлена как `def double(x: int) -> int: return x * 2`. Что вернёт вызов `double("ха")`?
options:
  - Ошибку TypeError — ожидался int
  - Строку "хаха"
  - None
  - Ошибку SyntaxError
answer: 1
explain: |
  Python не проверяет подсказки типов при выполнении. Строка, умноженная на 2, повторяется — получается `"хаха"`. Несоответствие типа заметит только анализатор кода, например mypy или Pylance.
```

## Итог
- Docstring — первая строка тела в тройных кавычках; доступна через `help()` и `__doc__`.
- Подсказки типов: `x: int`, `-> list[str]`, `int | None`; при запуске Python их не проверяет.
- Проверяют подсказки mypy и pyright, а Django Ninja и pydantic используют их для проверки данных.

# Босс главы: каталог с фильтрами {#boss}

Финальная задача главы объединяет почти всё: аргументы только по имени, `None` по умолчанию, `*args`, замыкания, функции как значения, `lambda` в `key` и бережное отношение к входным данным.

````exercise
id: boss-catalog-filters
type: code
boss: true
title: Каталог с фильтрами
prompt: |
  Книга в каталоге — словарь с ключами `"title"`, `"author"`, `"year"`, `"tags"` (список строк). Напишите две функции.

  **`make_filter(*, author=None, min_year=None, tag=None)`** возвращает функцию-проверку `check(book)`, которая отвечает `True` или `False`. Учитываются только заданные критерии (не `None`):

  - `author` — автор совпадает;
  - `min_year` — год не меньше `min_year`;
  - `tag` — тег есть в списке тегов книги.

  Критерии передаются **только по имени**: `make_filter("Станислав Лем")` должен падать с `TypeError`. Без критериев проверка пропускает любую книгу.

  **`select(books, *filters, sort_by="title", reverse=False)`** возвращает список названий книг, которые прошли **все** переданные проверки, отсортированный по ключу `sort_by` (с `reverse=True` — в обратном порядке). Без фильтров подходят все книги. Исходный список менять нельзя.

  ```python
  lem = make_filter(author="Станислав Лем")
  modern = make_filter(min_year=1960)
  select(books, lem, modern, sort_by="year")   # ['Солярис', 'Непобедимый']
  ```
starter: |
  # Напишите две функции: make_filter и select (см. условие).
  # Подсказка: make_filter возвращает вложенную функцию check(book).
solution: |
  def make_filter(*, author=None, min_year=None, tag=None):
      def check(book):
          if author is not None and book["author"] != author:
              return False
          if min_year is not None and book["year"] < min_year:
              return False
          if tag is not None and tag not in book["tags"]:
              return False
          return True
      return check

  def select(books, *filters, sort_by="title", reverse=False):
      chosen = [book for book in books if all(f(book) for f in filters)]
      ordered = sorted(chosen, key=lambda book: book[sort_by], reverse=reverse)
      return [book["title"] for book in ordered]
check: |
  import copy

  books = [
      {"title": "Солярис", "author": "Станислав Лем", "year": 1961, "tags": ["фантастика"]},
      {"title": "Непобедимый", "author": "Станислав Лем", "year": 1964, "tags": ["фантастика", "роман"]},
      {"title": "Дюна", "author": "Фрэнк Герберт", "year": 1965, "tags": ["фантастика", "классика"]},
      {"title": "Эмма", "author": "Джейн Остин", "year": 1815, "tags": ["роман", "классика"]},
      {"title": "Аэлита", "author": "Алексей Толстой", "year": 1923, "tags": ["фантастика"]},
  ]
  before = copy.deepcopy(books)

  try:
      make_filter("Станислав Лем")
  except TypeError:
      pass
  else:
      raise AssertionError("make_filter('Станислав Лем') сработал, а критерии должны передаваться только по имени: make_filter(author=...)")

  lem = make_filter(author="Станислав Лем")
  assert callable(lem), f"make_filter(...) должна вернуть функцию, а вернула {lem!r}"
  assert lem(books[0]) and not lem(books[2]), "Фильтр по автору: Солярис должен пройти, Дюна — нет"
  anything = make_filter()
  assert all(anything(b) for b in books), "make_filter() без критериев должен пропускать любую книгу"

  cases = [
      ("select(books)", select(books), ["Аэлита", "Дюна", "Непобедимый", "Солярис", "Эмма"]),
      ("select(books, автор Лем)", select(books, lem), ["Непобедимый", "Солярис"]),
      ("select(books, автор Лем, с 1960 года, sort_by='year')",
       select(books, lem, make_filter(min_year=1960), sort_by="year"), ["Солярис", "Непобедимый"]),
      ("select(books, тег «фантастика», с 1960 года)",
       select(books, make_filter(tag="фантастика"), make_filter(min_year=1960)), ["Дюна", "Непобедимый", "Солярис"]),
      ("select(books, тег «классика», sort_by='year')",
       select(books, make_filter(tag="классика"), sort_by="year"), ["Эмма", "Дюна"]),
      ("select(books, с 1900 года, sort_by='year', reverse=True)",
       select(books, make_filter(min_year=1900), sort_by="year", reverse=True), ["Дюна", "Непобедимый", "Солярис", "Аэлита"]),
      ("select(books, тег «фантастика» и автор Фрэнк Герберт в одном фильтре)",
       select(books, make_filter(tag="фантастика", author="Фрэнк Герберт")), ["Дюна"]),
      ("select(books, с 1965 года) — граница включается",
       select(books, make_filter(min_year=1965)), ["Дюна"]),
      ("select([], автор Лем)", select([], lem), []),
  ]
  for call, got, want in cases:
      assert got == want, f"{call}: ожидали {want!r}, получили {got!r}"
  assert books == before, "Исходный каталог изменился — используйте sorted(), а не .sort(), и не меняйте словари книг"
hints:
  - |-
    `make_filter` — фабрика: внутри объявите `def check(book):`, которая видит `author`, `min_year` и `tag` через замыкание, и верните `check` без скобок. Звёздочка в начале списка параметров делает критерии строго именованными.
  - |-
    В `check` проверяйте каждый критерий, только если он `is not None`, и возвращайте `False` при первом несовпадении. В `select` книга подходит, если `all(f(book) for f in filters)` — для пустого набора фильтров `all` вернёт `True`.
  - |-
    `select`: `chosen = [book for book in books if all(f(book) for f in filters)]`, затем `sorted(chosen, key=lambda book: book[sort_by], reverse=reverse)` и названия генератором списка. Параметры `sort_by` и `reverse` после `*filters` и так передаются только по имени.
explain: |
  `make_filter` возвращает замыкание: каждая проверка помнит свои критерии, поэтому несколько фильтров живут независимо. Одиночная `*` делает критерии именованными, а `None` по умолчанию честно означает «критерий не задан» — в отличие от проверки на ложность, которая спутала бы его, например, с годом 0. `select` принимает любое число фильтров через `*filters`, объединяет их через `all` и сортирует копию через `sorted` с `lambda` в `key`, поэтому исходный каталог не меняется.
````
