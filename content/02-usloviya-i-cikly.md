---
id: conditions-loops
number: 2
title: Условия и циклы
summary: Ветвления, правдивость значений, циклы for и while, генераторы списков — и чем всё это отличается от JS.
part: course
---

Условия и циклы в Python выглядят проще, чем в JS: меньше скобок, больше слов. Но за простотой прячутся отличия — что считается ложью, что возвращают `and` и `or`, куда делся `for (let i = 0; …)`.

В главе встретятся списки: `[1, 2, 3]`. Пока достаточно знать, что это аналог массива, а `items.append(x)` — аналог `items.push(x)`. Подробно о списках — в главе 3.

# if, elif, else {#if}

## Зачем это
Программа должна вести себя по-разному: бесплатная доставка от определённой суммы, разные цены билетов, проверка введённых данных.

## Как это устроено
Условие пишут без скобок, после него — двоеточие, а тело — с отступом. Вместо `else if` — короткое `elif`.

```python
total = 2400

if total >= 3000:
    print("Доставка бесплатно")
elif total >= 1000:
    print("Доставка 150 ₽")
else:
    print("Доставка 300 ₽")
```

```vs
python: |
  hour = 14
  if hour < 12:
      print("Доброе утро")
  elif hour < 18:
      print("Добрый день")
  else:
      print("Добрый вечер")
js: |
  const hour = 14;
  if (hour < 12) {
    console.log("Доброе утро");
  } else if (hour < 18) {
    console.log("Добрый день");
  } else {
    console.log("Добрый вечер");
  }
note: |
  Выполняется первая подходящая ветка, остальные пропускаются — как в JS. Скобки вокруг условия не нужны: конец условия обозначает двоеточие.
```

Операторы сравнения знакомые: `==`, `!=`, `<`, `>`, `<=`, `>=`. Отдельных `===` и `!==` нет: `==` и так не приводит типы. Строки сравниваются по алфавиту (точнее, по кодам символов): `"Аня" < "Борис"`.

Сравнения можно соединять в цепочки, как в математике:

```python
pages = 350
if 100 <= pages < 500:
    print("Книга средней толщины")
```

```vs
python: |
  print(3 > 2 > 1)
  x = 5
  print(1 < x < 10)
js: |
  console.log(3 > 2 > 1);        // false!
  const x = 5;
  console.log(1 < x && x < 10);  // true
note: |
  В Python `a < b < c` означает `a < b and b < c`. В JS то же выражение считается слева направо: `3 > 2` даёт `true`, а `true > 1` превращается в `1 > 1` — то есть `false`. Поэтому в JS цепочки не пишут, а в Python это обычный приём.
```

:::trap Ловушка для JS-разработчика
Сравнение разных типов на «больше-меньше» — ошибка: `"10" < 5` даёт `TypeError`, а не тихое приведение строки к числу. А `==` между разными типами просто возвращает `False`: `5 == "5"` — ложь.
:::

```exercise
id: ticket-price
type: code
title: Билет в музей
prompt: |
  Напишите функцию `ticket_price(age)`, которая возвращает цену билета:

  - до 7 лет — бесплатно (0);
  - от 7 до 17 лет включительно — 150;
  - от 18 до 64 лет включительно — 300;
  - 65 лет и старше — 150.
starter: |
  def ticket_price(age):
      ...
solution: |
  def ticket_price(age):
      if age < 7:
          return 0
      elif age <= 17:
          return 150
      elif age <= 64:
          return 300
      else:
          return 150
check: |
  for age, want in [(0, 0), (6, 0), (7, 150), (17, 150), (18, 300), (40, 300), (64, 300), (65, 150), (90, 150)]:
      got = ticket_price(age)
      assert got == want, f"ticket_price({age}): ожидали {want}, получили {got!r}"
hints:
  - Проверяйте возрастные границы по порядку, от младших к старшим.
  - |-
    Сработает первая подходящая ветка, поэтому после `if age < 7` можно писать просто `elif age <= 17`.
  - |-
    `if age < 7: return 0`, `elif age <= 17: return 150`, `elif age <= 64: return 300`, `else: return 150`.
explain: |
  Ветки проверяются сверху вниз, и срабатывает первая подходящая. Поэтому каждой следующей ветке не нужно повторять нижнюю границу: до неё доходят только те, кто не прошёл предыдущие условия. Можно было написать и цепочкой: `7 <= age <= 17`.
```

```exercise
id: predict-chains
type: predict
title: Цепочки сравнений
prompt: Что напечатает этот код?
code: |
  x = 5
  print(3 > 2 > 1)
  print(10 > x > 7)
  print(1 < x > 3)
  print(x == 5.0)
  print(x == "5")
answer: |
  True
  False
  True
  True
  False
explain: |
  Цепочка `a > b > c` — это `a > b and b > c`. `10 > 5` верно, но `5 > 7` — нет, поэтому `False`. `1 < x > 3` — странно выглядит, но значит `1 < 5 and 5 > 3`. Целое и дробное равны по значению, а строка и число — никогда.
```

## Итог
- `if` / `elif` / `else` без скобок, с двоеточием и отступом.
- `a < b < c` — настоящая цепочка сравнений, как в математике.
- `==` не приводит типы; `<` между строкой и числом — ошибка.

# Что считается ложью {#truthiness}

## Зачем это
`if cart:` или `while queue:` — в Python так проверяют «есть ли что-то». Правила похожи на JS, но в паре мест противоположны.

## Как это устроено
В условии любое значение превращается в `True` или `False` — это называют правдивостью значения (truthiness). Ложными считаются: `False`, `None`, ноль (`0`, `0.0`), пустая строка `""` и любые пустые коллекции — `[]`, `{}`, `set()`, `()`. Всё остальное — истина.

```python
print(bool(0), bool(""), bool([]), bool({}), bool(None))
print(bool(1), bool("0"), bool([0]), bool(" "))
```

```vs
python: |
  cart = []
  if not cart:
      print("Корзина пуста")
js: |
  const cart = [];
  if (cart.length === 0) {
    console.log("Корзина пуста");
  }
  // if (!cart) не сработает: [] в JS — истина
note: |
  В JS пустой массив и пустой объект — истина, поэтому там проверяют `.length`. В Python пустые коллекции — ложь, и `if not cart:` — обычный, принятый способ спросить «пусто ли». Логика простая: ложно всё, что пусто или равно нулю.
```

:::trap Ловушка для JS-разработчика
- `[]` и `{}` — ложь, хотя в JS это истина.
- Строки `"0"`, `" "` и `"False"` — истина: они не пустые. `bool("False")` — это `True`.
- `0` — ложь, поэтому `if count:` молча пропустит ноль. Если 0 — нормальное значение, а «нет данных» — это `None`, проверяйте `if count is None:`.
:::

```exercise
id: falsy-values
type: quiz
title: Ложные значения
prompt: Какие из этих значений в условии Python считаются ложью? Выберите все.
options:
  - "[]"
  - "\"0\" — строка с нулём"
  - "0.0"
  - "{}"
  - "\" \" — строка из пробела"
  - None
answer: [0, 2, 3, 5]
explain: |
  Ложны ноль, `None` и всё пустое: `[]`, `{}`, `""`. Строки `"0"` и `" "` не пустые, поэтому истинны — как и в JS. А вот пустой список и пустой словарь в JS были бы истиной.
```

```exercise
id: stock-zero
type: fix
title: Ноль — тоже число
prompt: |
  Функция `stock_label(count)` подписывает остаток товара: `None` значит «склад не ответил», `0` — товар закончился. Но для нуля она возвращает `"Нет данных"` вместо `"Нет в наличии"`. Почините.
starter: |
  def stock_label(count):
      if not count:
          return "Нет данных"
      if count == 0:
          return "Нет в наличии"
      return f"В наличии: {count} шт."
solution: |
  def stock_label(count):
      if count is None:
          return "Нет данных"
      if count == 0:
          return "Нет в наличии"
      return f"В наличии: {count} шт."
check: |
  for value, want in [(None, "Нет данных"), (0, "Нет в наличии"), (5, "В наличии: 5 шт."), (1, "В наличии: 1 шт.")]:
      got = stock_label(value)
      assert got == want, f"stock_label({value!r}): ожидали {want!r}, получили {got!r}"
hints:
  - Подумайте, что вернёт not 0.
  - |-
    `not count` истинно и для `None`, и для `0`. Нужна проверка, которая ловит только `None`.
  - |-
    Замените `if not count:` на `if count is None:`.
explain: |
  `not count` истинно для любого ложного значения, а `0` ложен — поэтому до проверки `count == 0` дело не доходило. `is None` отделяет «нет данных» от нуля.
```

## Итог
- Ложь — это `False`, `None`, ноль и всё пустое: `""`, `[]`, `{}`.
- `if not items:` — обычный способ проверить, что коллекция пуста.
- Когда 0 или пустая строка — допустимые значения, проверяйте `is None`.

# and, or, not {#logic}

## Зачем это
Сложные условия («книга в наличии и у читателя нет долгов») и значения по умолчанию («имя или “Гость”») собираются из логических операторов.

## Как это устроено
Вместо символов — слова: `and` вместо `&&`, `or` вместо `||`, `not` вместо `!`.

```python
in_stock = True
has_debt = False
if in_stock and not has_debt:
    print("Можно выдать книгу")
```

Как и в JS, `and` и `or` вычисляются лениво (если ответ ясен по левой части, правая не считается) и возвращают не `True`/`False`, а один из операндов:

```python
print("" or "Гость")       # первый истинный операнд
print("Аня" or "Гость")
print("Аня" and "Борис")   # все истинны — последний
print(0 and "Борис")       # первый ложный
```

```vs
python: |
  nickname = ""
  display = nickname or "Гость"
  print(display)
js: |
  const nickname = "";
  const display = nickname || "Гость";
  console.log(display);
note: |
  `or` возвращает первый истинный операнд (или последний, если истинных нет), `and` — первый ложный (или последний). Ровно как `||` и `&&` в JS, поэтому приём «значение по умолчанию через or» работает так же.
```

Оператора `??` в Python нет. Если по умолчанию нужно подставить значение только вместо `None`, а 0 и пустую строку оставить, пишут условное выражение (о нём — чуть ниже, в этой же главе):

```walk
- code: discount = 0
  note: Скидка известна и равна нулю.
- code: shown = discount or "не задана"
  note: 0 — ложь, поэтому or берёт правый операнд и получается «не задана». Для этой задачи это неверно.
- code: shown = discount if discount is not None else "не задана"
  note: Замена ?? — явная проверка на None. Здесь shown равно 0.
```

Приоритет: сначала `not`, потом `and`, потом `or`. Если сомневаетесь — ставьте скобки.

:::trap Ловушка для JS-разработчика
`&&`, `||` и `!` в Python не работают — это синтаксическая ошибка. А `or` как замена `??` подменит не только `None`, но и `0`, `""`, `[]`.
:::

```exercise
id: predict-logic
type: predict
title: Что вернут and и or
prompt: Что напечатает этот код?
code: |
  print(0 or "пусто")
  print([] and "текст")
  print(None or 0 or "последний")
  print("Аня" and "Борис")
  print(not "")
answer: |
  пусто
  []
  последний
  Борис
  True
explain: |
  `or` возвращает первый истинный операнд, `and` — первый ложный, а если такого нет — последний. `[]` ложен, поэтому `and` сразу вернул его. Только `not` всегда возвращает `True` или `False`.
```

```exercise
id: no-nullish
type: quiz
title: Вместо ??
prompt: Как в Python подставить значение по умолчанию, только если value равно None (а 0 и "" оставить как есть)?
options:
  - value ?? default
  - value or default
  - default if value is None else value
  - value || default
answer: 2
explain: |
  Оператора `??` в Python нет, а `||` — синтаксическая ошибка. `or` заменит не только `None`, но и `0`, и пустую строку. Точная замена `??` — условное выражение с `is None`.
```

```exercise
id: greeting
type: code
title: Приветствие гостя
prompt: |
  Напишите функцию `greeting(name)`, которая возвращает `"Привет, <имя>!"`. Имя может прийти с пробелами по краям — уберите их. Если имени нет (`None`) или оно пустое (в том числе из одних пробелов), верните `"Привет, гость!"`.
starter: |
  def greeting(name):
      ...
solution: |
  def greeting(name):
      clean = (name or "").strip()
      return f"Привет, {clean or 'гость'}!"
check: |
  for value, want in [("Аня", "Привет, Аня!"), (" Борис ", "Привет, Борис!"), ("", "Привет, гость!"), ("   ", "Привет, гость!"), (None, "Привет, гость!")]:
      got = greeting(value)
      assert got == want, f"greeting({value!r}): ожидали {want!r}, получили {got!r}"
hints:
  - У None нет метода strip, поэтому сначала превратите None в пустую строку.
  - |-
    `(name or "")` даёт строку в любом случае, а `.strip()` убирает пробелы.
  - |-
    `clean = (name or "").strip()`, а затем `clean or "гость"` внутри f-строки.
explain: |
  `name or ""` заменяет `None` на пустую строку, чтобы можно было вызвать `.strip()`. После очистки пустое имя ложно, и `clean or "гость"` подставляет запасной вариант — здесь поведение `or` как раз то, что нужно.
```

## Итог
- `and`, `or`, `not` — словами; `&&`, `||`, `!` не работают.
- `or` и `and` возвращают один из операндов: `name or "Гость"` работает как в JS.
- `??` нет: для «только вместо None» пишите `x if x is not None else default`.

# Условное выражение и match {#ternary-match}

## Зачем это
Выбрать одно из двух значений в одну строку или разобрать несколько вариантов статуса заказа — частые задачи. В Python для них свой синтаксис.

## Как это устроено
Аналог тернарного оператора `c ? a : b` — условное выражение `a if c else b`:

```python
hour = 22
status = "открыто" if 9 <= hour < 21 else "закрыто"
print(status)
```

```vs
python: |
  stock = 3
  label = "в наличии" if stock > 0 else "нет в наличии"
  print(label)
js: |
  const stock = 3;
  const label = stock > 0 ? "в наличии" : "нет в наличии";
  console.log(label);
note: |
  Порядок другой: сначала значение «если да», потом условие, потом «иначе». Читается как фраза: «в наличии, если stock > 0, иначе нет в наличии». Это выражение: его можно поставить в f-строку, аргумент функции или генератор списка.
```

Для выбора из нескольких вариантов есть `match` (с Python 3.10). Он похож на `switch`, но без `break` и без «проваливания» в следующую ветку:

```python
status = "paid"

match status:
    case "new":
        print("Заказ создан")
    case "paid" | "confirmed":
        print("Оплачен, собираем")
    case "shipped":
        print("В пути")
    case _:
        print("Неизвестный статус")
```

```vs
python: |
  day = "сб"
  match day:
      case "сб" | "вс":
          print("Выходной")
      case _:
          print("Рабочий день")
js: |
  const day = "сб";
  switch (day) {
    case "сб":
    case "вс":
      console.log("Выходной");
      break;
    default:
      console.log("Рабочий день");
  }
note: |
  Варианты одной ветки перечисляют через `|`, а `case _:` — аналог `default`. Выполняется только одна ветка, `break` не нужен. Вообще `match` умеет больше, чем `switch`: сопоставлять с образцом (pattern matching) кортежи и словари. Но в повседневном коде чаще всего он нужен именно так.
```

Для простого «значение → текст» в Python часто обходятся словарём — о нём в главе 3.

:::trap Ловушка для JS-разработчика
В `case` пишите литералы: строки, числа, `None`. Голое имя переменной в `case` — это не сравнение с ней, а «поймать любое значение в эту переменную». `case limit:` сработает для чего угодно.
:::

```exercise
id: order-status
type: code
title: Статус заказа
prompt: |
  Напишите функцию `status_text(code)` через `match`. Она переводит код статуса в текст:

  - `"new"` → `"Создан"`;
  - `"paid"` и `"confirmed"` → `"Оплачен"`;
  - `"shipped"` → `"В пути"`;
  - `"done"` → `"Доставлен"`;
  - всё остальное → `"Неизвестный статус"`.
starter: |
  def status_text(code):
      ...
solution: |
  def status_text(code):
      match code:
          case "new":
              return "Создан"
          case "paid" | "confirmed":
              return "Оплачен"
          case "shipped":
              return "В пути"
          case "done":
              return "Доставлен"
          case _:
              return "Неизвестный статус"
check: |
  cases = [("new", "Создан"), ("paid", "Оплачен"), ("confirmed", "Оплачен"), ("shipped", "В пути"),
           ("done", "Доставлен"), ("lost", "Неизвестный статус"), ("", "Неизвестный статус")]
  for code, want in cases:
      got = status_text(code)
      assert got == want, f"status_text({code!r}): ожидали {want!r}, получили {got!r}"
  assert "match" in SOURCE and "case" in SOURCE, "Результат верный, но попробуйте решить через match / case"
hints:
  - Каждому статусу — своя ветка case, а для всего остального — case _.
  - |-
    Два кода в одной ветке перечисляют через `|`: `case "paid" | "confirmed":`.
explain: |
  `match` сравнивает значение с образцами сверху вниз и выполняет первую подходящую ветку. `|` объединяет варианты, а `_` ловит всё, что не подошло, как `default`.
```

```exercise
id: availability
type: fill
title: В наличии или нет
prompt: |
  Заполните пропуски так, чтобы функция возвращала `"в наличии"`, если `stock` больше нуля, и `"нет в наличии"` иначе.
starter: |
  def availability(stock):
      return "в наличии" ___ stock > 0 ___ "нет в наличии"
solution: |
  def availability(stock):
      return "в наличии" if stock > 0 else "нет в наличии"
check: |
  for stock, want in [(5, "в наличии"), (1, "в наличии"), (0, "нет в наличии")]:
      got = availability(stock)
      assert got == want, f"availability({stock}): ожидали {want!r}, получили {got!r}"
hints:
  - Условное выражение строится из двух слов.
  - |-
    Шаблон: `значение_если_да if условие else значение_если_нет`.
explain: |
  `a if условие else b` возвращает `a`, когда условие истинно, и `b` — когда ложно. Это аналог `условие ? a : b`, только условие стоит посередине.
```

## Итог
- `a if c else b` — аналог `c ? a : b`.
- `match` / `case` — как `switch`, но без `break`; `|` объединяет варианты, `case _:` — значение по умолчанию.
- В `case` пишут литералы, а не имена переменных.

# Цикл for и range {#for}

## Зачем это
Пройти по списку книг, по строкам заказа или повторить действие N раз — для всего этого есть `for`. Классического `for (let i = 0; i < n; i++)` в Python нет.

## Как это устроено
`for` перебирает элементы любой коллекции:

```python
books = ["Дюна", "Солярис", "Пикник на обочине"]
for title in books:
    print(title)
```

```vs
python: |
  tasks = ["купить хлеб", "оплатить интернет", "полить цветы"]
  for task in tasks:
      print("-", task)
js: |
  const tasks = ["купить хлеб", "оплатить интернет", "полить цветы"];
  for (const task of tasks) {
    console.log("-", task);
  }
note: |
  `for … in` в Python — это `for…of` в JS: он перебирает значения. JS-овский `for…in` с ключами тут ни при чём. Строки тоже перебираются — по символам.
```

Когда нужны числа, используют `range`:

```python
for i in range(3):
    print(i)                 # 0, 1, 2

for page in range(1, 4):
    print("Страница", page)  # 1, 2, 3

for n in range(10, 0, -3):
    print(n)                 # 10, 7, 4, 1
```

```vs
python: |
  for i in range(0, 10, 2):
      print(i)
js: |
  for (let i = 0; i < 10; i += 2) {
    console.log(i);
  }
note: |
  `range(start, stop, step)` — последовательность чисел от `start` до `stop`, **не включая** `stop`. С одним аргументом счёт идёт от нуля. `range` ленивый: он не создаёт список, поэтому `range(1_000_000)` не тратит память.
```

Новый список в цикле собирают через `append`:

```python
squares = []
for n in range(1, 6):
    squares.append(n * n)
print(squares)
```

:::trap Ловушка для JS-разработчика
В Python нет блочной области видимости: переменная цикла живёт и после него. После `for i in range(3):` переменная `i` равна 2. То же с переменными, созданными внутри `if`: блок их не «прячет», как `let` в JS.
:::

```exercise
id: time-slots
type: code
title: Расписание приёма
prompt: |
  Напишите функцию `time_slots(start_hour, end_hour, step)`, которая возвращает список времён начала приёма с шагом `step` минут: от `start_hour:00` включительно до `end_hour:00` не включительно. Время — строкой `ЧЧ:ММ`, часы и минуты с ведущим нулём.

  Например, `time_slots(9, 11, 30)` возвращает `["09:00", "09:30", "10:00", "10:30"]`.
starter: |
  def time_slots(start_hour, end_hour, step):
      slots = []
      ...
      return slots
solution: |
  def time_slots(start_hour, end_hour, step):
      slots = []
      for minutes in range(start_hour * 60, end_hour * 60, step):
          slots.append(f"{minutes // 60:02}:{minutes % 60:02}")
      return slots
check: |
  cases = [
      ((9, 11, 30), ["09:00", "09:30", "10:00", "10:30"]),
      ((10, 11, 15), ["10:00", "10:15", "10:30", "10:45"]),
      ((13, 15, 45), ["13:00", "13:45", "14:30"]),
      ((8, 8, 30), []),
  ]
  for args, want in cases:
      got = time_slots(*args)
      assert got == want, f"time_slots{args}: ожидали {want!r}, получили {got!r}"
hints:
  - Удобнее считать в минутах от полуночи, а в часы и минуты переводить уже при форматировании.
  - |-
    `range(start_hour * 60, end_hour * 60, step)` даст минуты каждого слота. Часы — `minutes // 60`, минуты — `minutes % 60`.
  - |-
    Формат `:02` дополняет число нулём до двух цифр: `f"{minutes // 60:02}:{minutes % 60:02}"`.
explain: |
  `range` с шагом заменяет классический `for (let i = …; i += step)`, а правая граница не входит — как и требуется. Перевод минут в часы — это `//` и `%`, а `:02` добавляет ведущий ноль.
```

```exercise
id: predict-range
type: predict
title: range с шагом
prompt: Что напечатает этот код?
code: |
  for i in range(10, 0, -3):
      print(i)
  print("после цикла:", i)
answer: |
  10
  7
  4
  1
  после цикла: 1
explain: |
  Шаг −3 ведёт счёт вниз, а граница 0 не входит, поэтому после 1 цикл заканчивается. Переменная `i` остаётся жить после цикла со своим последним значением.
```

## Итог
- `for x in коллекция` — аналог `for…of`.
- `range(start, stop, step)` заменяет `for (let i = …)`; `stop` не входит.
- Переменная цикла видна и после цикла: блочной области видимости нет.

# enumerate и zip {#enumerate-zip}

## Зачем это
Часто нужен не только элемент, но и его номер, или нужно идти по двум спискам сразу — по названиям и ценам. Для этого в Python не заводят счётчик `i`.

## Как это устроено
`enumerate` выдаёт пары «номер, элемент»:

```python
tasks = ["полить цветы", "купить хлеб", "ответить на письмо"]
for number, task in enumerate(tasks, start=1):
    print(f"{number}. {task}")
```

```vs
python: |
  books = ["Дюна", "Солярис"]
  for i, title in enumerate(books):
      print(i, title)
js: |
  const books = ["Дюна", "Солярис"];
  books.forEach((title, i) => {
    console.log(i, title);
  });
  // или: for (const [i, title] of books.entries())
note: |
  `for i, title in …` сразу раскладывает пару по двум переменным, как `const [i, title]` в JS. Порядок обратный `forEach`: сначала номер, потом элемент. `start=1` начинает счёт с единицы.
```

`zip` идёт по нескольким коллекциям параллельно и выдаёт кортежи — неизменяемые наборы значений (подробно — в главе 3):

```python
names = ["Чай", "Кофе", "Какао"]
prices = [120, 180, 150]
for name, price in zip(names, prices):
    print(f"{name}: {price} ₽")
```

В JS готового `zip` нет, обычно пишут `names.map((name, i) => [name, prices[i]])`.

`enumerate` и `zip` можно сочетать. Тогда номер и пару раскладывают вложенно:

```walk
- code: pairs = zip(names, prices)
  note: Пары (название, цена) — по одной на каждый товар.
- code: |
    for number, (name, price) in enumerate(pairs, start=1):
  note: enumerate добавляет к каждой паре номер, а запись number, (name, price) раскладывает «номер плюс пара» по трём переменным.
- code: |
        print(f"{number}. {name} — {price} ₽")
  note: Внутри цикла все три значения доступны по именам — без индексов вида prices[i].
```

:::trap Ловушка для JS-разработчика
`zip` молча останавливается на самой короткой коллекции: лишние элементы длинной просто пропадут. Если длины обязаны совпадать, пишите `zip(a, b, strict=True)` — тогда при разной длине будет ошибка. И не пишите `for i in range(len(items))` ради индекса: для этого есть `enumerate`.
:::

````exercise
id: price-list
type: code
title: Прайс-лист
prompt: |
  Напишите функцию `price_list(names, prices)`, которая возвращает список строк прайс-листа с номерами от 1:

  ```text
  1. Чай — 120 ₽
  2. Кофе — 180 ₽
  ```

  Если цен меньше, чем названий, товары без цены в список не попадают.
starter: |
  def price_list(names, prices):
      lines = []
      ...
      return lines
solution: |
  def price_list(names, prices):
      lines = []
      for number, (name, price) in enumerate(zip(names, prices), start=1):
          lines.append(f"{number}. {name} — {price} ₽")
      return lines
check: |
  got = price_list(["Чай", "Кофе", "Какао"], [120, 180, 150])
  want = ["1. Чай — 120 ₽", "2. Кофе — 180 ₽", "3. Какао — 150 ₽"]
  assert got == want, f"Для трёх товаров ожидали {want!r}, получили {got!r}"
  got = price_list(["Сок", "Вода"], [90])
  assert got == ["1. Сок — 90 ₽"], f"Цена есть только у первого товара: ожидали ['1. Сок — 90 ₽'], получили {got!r}"
  got = price_list([], [])
  assert got == [], f"Для пустых списков ожидали [], получили {got!r}"
hints:
  - zip соединит названия с ценами, а enumerate добавит номер.
  - |-
    `enumerate(zip(names, prices), start=1)` выдаёт элементы вида `(1, ("Чай", 120))`.
  - |-
    `for number, (name, price) in enumerate(zip(names, prices), start=1):` и внутри `lines.append(f"{number}. {name} — {price} ₽")`.
explain: |
  `zip` собирает пары «название — цена» и сам отбрасывает товары без цены, а `enumerate(..., start=1)` нумерует пары с единицы. Вложенная распаковка `number, (name, price)` избавляет от индексов.
````

```exercise
id: zip-shortest
type: quiz
title: zip разной длины
prompt: |
  Что вернёт `list(zip([1, 2, 3], ["a", "b"]))`?
options:
  - "[(1, 'a'), (2, 'b')]"
  - "[(1, 'a'), (2, 'b'), (3, None)]"
  - Ошибку — длины разные
  - "[(1, 'a'), (2, 'b'), (3, undefined)]"
answer: 0
explain: |
  `zip` останавливается на самой короткой коллекции, и тройка просто не попадает в результат. Ошибка будет, только если передать `strict=True`.
```

## Итог
- `enumerate(items, start=1)` даёт номер и элемент — без ручного счётчика.
- `zip(a, b)` идёт по коллекциям параллельно и останавливается на короткой.
- Пары раскладываются прямо в заголовке цикла: `for number, (name, price) in …`.

# while, break, continue и else у цикла {#while}

## Зачем это
Когда заранее неизвестно, сколько будет шагов — «читать, пока книга не кончится», «обслуживать, пока есть очередь», — нужен `while`. А `break`, `continue` и `else` управляют ходом любого цикла.

## Как это устроено
```python
pages_left = 50
day = 0
while pages_left > 0:
    day += 1
    pages_left -= 15
print("Дней:", day)
```

```vs
python: |
  queue = ["Аня", "Борис", "Вера"]
  while queue:
      reader = queue.pop(0)
      print("Обслуживаем:", reader)
js: |
  const queue = ["Аня", "Борис", "Вера"];
  while (queue.length > 0) {
    const reader = queue.shift();
    console.log("Обслуживаем:", reader);
  }
note: |
  `while` такой же, как в JS, только без скобок. `while queue:` работает благодаря правдивости: пустой список — ложь. `pop(0)` снимает первый элемент, как `shift()`. Цикла `do … while` нет: пишут `while True:` и выходят через `break`.
```

`break` и `continue` работают как в JS:

```python
for title in ["Дюна", "", "Солярис", "СТОП", "Улитка на склоне"]:
    if not title:
        continue    # пустое название пропускаем
    if title == "СТОП":
        break       # дальше не идём
    print(title)
```

У циклов в Python есть необычная ветка `else`. Она выполняется, если цикл дошёл до конца сам, без `break`:

```vs
python: |
  books = ["Дюна", "Солярис"]
  for title in books:
      if title == "Аэлита":
          print("Нашли")
          break
  else:
      print("Такой книги нет")
js: |
  const books = ["Дюна", "Солярис"];
  let found = false;
  for (const title of books) {
    if (title === "Аэлита") {
      console.log("Нашли");
      found = true;
      break;
    }
  }
  if (!found) console.log("Такой книги нет");
note: |
  `else` у цикла заменяет флаг `found`: он сработает, только если `break` не случился. Название сбивает с толку — читайте его как «если не было break». Это частый приём для поиска.
```

:::trap Ловушка для JS-разработчика
- `else` у цикла не значит «если цикл не выполнился ни разу». Для пустого списка он как раз выполнится: `break` ведь не было.
- Следите, чтобы условие `while` когда-нибудь стало ложным, иначе цикл не закончится никогда и программу придётся останавливать вручную (в терминале — Ctrl+C).
:::

```exercise
id: reading-days
type: code
title: Книжный марафон
prompt: |
  Читатель в первый день читает `first_day` страниц, а каждый следующий день — на `step` страниц больше, чем накануне. Напишите функцию `days_to_finish(pages, first_day, step)`: за сколько дней он дочитает книгу из `pages` страниц? Книга из 0 страниц читается за 0 дней.

  Например, для `(100, 10, 5)`: 10 + 15 + 20 + 25 + 30 = 100, то есть 5 дней.
starter: |
  def days_to_finish(pages, first_day, step):
      ...
solution: |
  def days_to_finish(pages, first_day, step):
      days = 0
      read = 0
      today = first_day
      while read < pages:
          read += today
          today += step
          days += 1
      return days
check: |
  for args, want in [((100, 10, 5), 5), ((45, 10, 5), 3), ((46, 10, 5), 4), ((0, 10, 5), 0), ((10, 10, 0), 1), ((11, 10, 0), 2)]:
      got = days_to_finish(*args)
      assert got == want, f"days_to_finish{args}: ожидали {want}, получили {got!r}"
hints:
  - Заранее неизвестно, сколько будет дней, — это работа для while.
  - Нужны три переменные — прочитано страниц, сколько читаем сегодня, сколько прошло дней.
  - |-
    `while read < pages:` — внутри прибавьте `today` к `read`, увеличьте `today` на `step` и `days` на 1.
explain: |
  `while` повторяет «день чтения», пока прочитано меньше, чем страниц в книге. Для пустой книги условие ложно с самого начала, и цикл не выполняется ни разу — ответ 0.
```

```exercise
id: predict-loop-else
type: predict
title: else у цикла
prompt: Что напечатает этот код?
code: |
  for n in [3, 5, 7]:
      if n % 2 == 0:
          print("чётное:", n)
          break
  else:
      print("чётных нет")

  for n in [3, 4, 5]:
      if n % 2 == 0:
          print("чётное:", n)
          break
  else:
      print("чётных нет")
answer: |
  чётных нет
  чётное: 4
explain: |
  В первом цикле `break` не сработал ни разу, поэтому выполнился `else`. Во втором цикл прервался на 4 — и `else` пропущен.
```

## Итог
- `while условие:` — как в JS; `do … while` заменяют `while True:` с `break`.
- `break` и `continue` работают как в JS.
- `else` у цикла выполняется, если не было `break`, — удобно для поиска.

# Генераторы списков, any и all {#comprehensions}

## Зачем это
Преобразовать или отфильтровать список — одна из самых частых операций с данными. В Python для неё есть компактная запись, которая заменяет `map` и `filter`.

## Как это устроено
```python
prices = [120, 450, 80, 990]
doubled = [p * 2 for p in prices]
cheap = [p for p in prices if p < 200]
print(doubled)
print(cheap)
```

```vs
python: |
  prices = [120, 450, 80, 990]
  doubled = [p * 2 for p in prices]
  cheap = [p for p in prices if p < 200]
  print(doubled, cheap)
js: |
  const prices = [120, 450, 80, 990];
  const doubled = prices.map((p) => p * 2);
  const cheap = prices.filter((p) => p < 200);
  console.log(doubled, cheap);
note: |
  Генератор списка (list comprehension) — `[выражение for элемент in коллекция if условие]` — делает `map` и `filter` одной записью. Читается как фраза: «p * 2 для каждого p из prices». Функции `map` и `filter` в Python тоже есть, но генераторы списков читаются проще, поэтому в чужом коде вы чаще встретите именно их.
```

```walk
- code: books = ["Дюна", "Солярис", "Пикник на обочине"]
  note: Исходный список. Генератор его не меняет, а создаёт новый.
- code: |
    long_titles = [t.upper() for t in books if len(t) > 4]
  note: Для каждого t из books сначала проверяется условие len(t) > 4, и только для прошедших вычисляется t.upper().
- code: print(long_titles)
  note: Получится ['СОЛЯРИС', 'ПИКНИК НА ОБОЧИНЕ'] — «Дюна» не прошла фильтр.
```

Если нужно не отфильтровать, а выбрать одно из двух значений для каждого элемента, условное выражение ставят в начало:

```python
stock = [3, 0, 12]
labels = ["есть" if s > 0 else "нет" for s in stock]
print(labels)
```

Проверки «хоть один» и «все» — функции `any` и `all`. Им удобно передавать выражение-генератор (generator expression) — тот же генератор, только без квадратных скобок:

```vs
python: |
  prices = [120, 450, 80]
  print(any(p > 400 for p in prices))
  print(all(p > 50 for p in prices))
  print(sum(p for p in prices if p < 200))
js: |
  const prices = [120, 450, 80];
  console.log(prices.some((p) => p > 400));
  console.log(prices.every((p) => p > 50));
  console.log(prices.filter((p) => p < 200).reduce((a, b) => a + b, 0));
note: |
  `any`, `all` и `sum` — встроенные функции, а не методы списка. Выражение-генератор не строит список целиком, а выдаёт значения по одному, и `any` останавливается на первом `True`. Сумма — просто `sum(...)`, без `reduce`.
```

:::trap Ловушка для JS-разработчика
Условие фильтра стоит в конце, после `for`: `[p for p in prices if p < 200]`. Условное выражение — в начале: `["да" if p < 200 else "нет" for p in prices]`. Перепутать их — синтаксическая ошибка или совсем другой результат.
:::

```exercise
id: in-stock
type: code
title: Что есть в наличии
prompt: |
  Напишите функцию `titles_in_stock(titles, stock)`: `titles` — названия книг, `stock` — сколько экземпляров каждой есть (в том же порядке). Верните список названий, которых больше нуля. Решите одной строкой — генератором списка.
starter: |
  def titles_in_stock(titles, stock):
      ...
solution: |
  def titles_in_stock(titles, stock):
      return [title for title, count in zip(titles, stock) if count > 0]
check: |
  got = titles_in_stock(["Дюна", "Солярис", "Аэлита"], [2, 0, 5])
  assert got == ["Дюна", "Аэлита"], f"Ожидали ['Дюна', 'Аэлита'], получили {got!r}"
  got = titles_in_stock(["Дюна"], [0])
  assert got == [], f"Если ничего нет в наличии, ожидали [], получили {got!r}"
  got = titles_in_stock([], [])
  assert got == [], f"Для пустых списков ожидали [], получили {got!r}"
  assert " for " in SOURCE and "[" in SOURCE, "Результат верный, но попробуйте записать решение генератором списка: [... for ... in ... if ...]"
hints:
  - Пройти по двум спискам сразу поможет zip.
  - |-
    Шаблон: `[что_взять for название, количество in zip(...) if условие]`.
  - |-
    `return [title for title, count in zip(titles, stock) if count > 0]`
explain: |
  `zip` соединяет название с количеством, распаковка `title, count` даёт им имена, а `if count > 0` в конце отбрасывает то, чего нет. Получается `map` и `filter` в одной строке.
```

```exercise
id: comprehension-order
type: order
title: Части генератора
prompt: Расставьте части генератора списка в правильном порядке, чтобы получить удвоенные цены дешевле 200.
items:
  - "cheap_doubled = ["
  - p * 2
  - for p in prices
  - if p < 200
  - "]"
explain: |
  Сначала — что положить в новый список (`p * 2`), потом — откуда брать элементы (`for p in prices`), и в конце — условие отбора (`if p < 200`). В цепочке `filter().map()` в JS порядок обратный.
```

```exercise
id: all-empty
type: quiz
title: Все из ничего
prompt: |
  Что вернёт `all([])`?
options:
  - "True"
  - "False"
  - None
  - Ошибку — список пуст
answer: 0
explain: |
  `all` ищет хотя бы один ложный элемент; в пустом списке его нет, поэтому ответ `True`. `any([])`, наоборот, `False`. В JS так же: `[].every(...)` — `true`, `[].some(...)` — `false`.
```

## Итог
- `[выражение for x in коллекция if условие]` заменяет `map` и `filter`.
- Фильтр — в конце, условное выражение «да/нет» — в начале.
- `any`, `all`, `sum` принимают выражение-генератор: `any(p > 400 for p in prices)`.

# Босс главы: отчёт по задачам {#boss}

Соберите отчёт по списку дел на неделю: здесь пригодятся `zip`, правдивость, генератор списка, `enumerate`, ветвления, `sum` и `any`.

````exercise
id: boss-week-report
type: code
boss: true
title: Отчёт по задачам
prompt: |
  Напишите функцию `week_report(tasks, hours)`. `tasks` — названия задач, `hours` — сколько часов займёт каждая (в том же порядке). Функция возвращает список строк отчёта:

  1. Задачи с пустым названием (`""`) пропускаются целиком — вместе с их часами.
  2. Остальные нумеруются с 1, подряд, без пропусков.
  3. У каждой задачи метка: меньше 1 часа — `быстро`, от 1 до 3 часов включительно — `обычно`, больше 3 — `долго`.
  4. Последняя строка — сумма часов: `Итого: N ч`. Если есть хотя бы одна долгая задача, к ней добавляется `, есть долгие задачи`.

  Например, для

  ```python
  week_report(["Купить продукты", "", "Убрать квартиру", "Позвонить в банк"], [1, 2, 3.5, 0.5])
  ```

  результат такой:

  ```python
  [
      "1. Купить продукты — 1 ч (обычно)",
      "2. Убрать квартиру — 3.5 ч (долго)",
      "3. Позвонить в банк — 0.5 ч (быстро)",
      "Итого: 5.0 ч, есть долгие задачи",
  ]
  ```
starter: |
  def week_report(tasks, hours):
      lines = []
      # ваш код
      return lines
solution: |
  def week_report(tasks, hours):
      pairs = [(name, h) for name, h in zip(tasks, hours) if name]
      lines = []
      for number, (name, h) in enumerate(pairs, start=1):
          if h < 1:
              label = "быстро"
          elif h <= 3:
              label = "обычно"
          else:
              label = "долго"
          lines.append(f"{number}. {name} — {h} ч ({label})")
      summary = f"Итого: {sum(h for name, h in pairs)} ч"
      if any(h > 3 for name, h in pairs):
          summary += ", есть долгие задачи"
      lines.append(summary)
      return lines
check: |
  def show(lines):
      return "\n".join(repr(x) for x in lines) if isinstance(lines, list) else repr(lines)

  cases = [
      (
          (["Купить продукты", "", "Убрать квартиру", "Позвонить в банк"], [1, 2, 3.5, 0.5]),
          ["1. Купить продукты — 1 ч (обычно)", "2. Убрать квартиру — 3.5 ч (долго)",
           "3. Позвонить в банк — 0.5 ч (быстро)", "Итого: 5.0 ч, есть долгие задачи"],
      ),
      (
          (["Полить цветы", "Записаться к врачу"], [0.25, 3]),
          ["1. Полить цветы — 0.25 ч (быстро)", "2. Записаться к врачу — 3 ч (обычно)", "Итого: 3.25 ч"],
      ),
      (
          (["", "Разобрать почту", ""], [5, 1, 4]),
          ["1. Разобрать почту — 1 ч (обычно)", "Итого: 1 ч"],
      ),
      (([], []), ["Итого: 0 ч"]),
  ]
  for (tasks, hours), want in cases:
      got = week_report(list(tasks), list(hours))
      assert got == want, f"week_report({tasks!r}, {hours!r})\nожидали:\n{show(want)}\nполучили:\n{show(got)}"
hints:
  - |-
    Сначала избавьтесь от пустых задач: генератор списка по `zip(tasks, hours)` с условием `if name` оставит только пары с названием.
  - |-
    Нумеруйте уже отфильтрованные пары через `enumerate(pairs, start=1)` — тогда номера пойдут подряд. Метку выберите через `if` / `elif` / `else`.
  - |-
    Итог: `sum(h for name, h in pairs)`, а проверка долгих задач — `any(h > 3 for name, h in pairs)`; если она истинна, допишите `", есть долгие задачи"` через `+=`.
explain: |
  Фильтрация до нумерации — главное: если пропускать пустые задачи внутри цикла с `enumerate`, в номерах появятся дыры. Генератор списка с `if name` использует правдивость (пустая строка — ложь), `enumerate` нумерует подряд, а `sum` и `any` с выражениями-генераторами считают итог без ручных счётчиков.
````
