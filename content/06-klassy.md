---
id: classes
number: 6
title: Классы
summary: Классы, self, наследование, магические методы, property, dataclasses и подсказки типов — то, на чём построены модели и схемы Django.
part: course
---

Классы в Python похожи на классы в JavaScript, но устроены честнее: никакой магии с `this`, никаких прототипов «под капотом», зато много соглашений. Объект в Python — это словарь атрибутов плюс ссылка на свой класс, и почти всё в этой главе следует из этой простой картины.

Для Django эта глава — ключевая. Там почти всё — классы: модели (`class Book(models.Model)`), формы, админка, схемы API, представления. Строчки вроде `def __str__(self)`, `class Meta:`, `@property`, `Book.objects.filter(...)` после этой главы будут читаться так же легко, как обычные функции.

# Класс, __init__ и self {#first-class}

## Зачем это
Книга в каталоге — это несколько значений (название, автор, число страниц) и действия над ними (описать себя, проверить, длинная ли она). Без классов данные хранят в словаре, а действия пишут отдельными функциями: `is_long(book)`, `describe(book)`. Пока функций две, это работает. Когда их двадцать и они разбросаны по файлам, трудно понять, что вообще можно делать с книгой и какие у неё обязательные поля. Класс собирает данные и действия в одном месте и даёт этому имя. Из одного класса создают сколько угодно объектов — экземпляров (instances): каждая книга со своими данными, но с общим набором действий.

## Пример руками: что происходит при создании объекта
```python
class Book:
    def __init__(self, title, author, pages):
        self.title = title
        self.author = author
        self.pages = pages

    def describe(self):
        return f"«{self.title}», {self.author}, {self.pages} стр."

    def is_long(self):
        return self.pages > 400

book = Book("Дюна", "Фрэнк Герберт", 704)
print(book.describe())
print(book.is_long())
print(book.title)
```

Проследим строку `book = Book("Дюна", "Фрэнк Герберт", 704)`:

| Шаг | Что делает Python |
|---|---|
| 1 | создаёт новый пустой объект класса `Book` |
| 2 | вызывает `__init__`, подставив этот объект в `self`: `Book.__init__(объект, "Дюна", "Фрэнк Герберт", 704)` |
| 3 | `self.title = title` — у объекта появляется атрибут `title`; так же `author` и `pages` |
| 4 | `__init__` заканчивается (он ничего не возвращает), и вызов `Book(...)` отдаёт готовый объект |
| 5 | ярлык `book` вешается на этот объект |

`__init__` не создаёт объект, а **настраивает** уже созданный — отсюда имя: initialize, «инициализировать». Поэтому `return` со значением в `__init__` писать нельзя: Python ответит `TypeError`.

```vs
python: |
  class Book:
      def __init__(self, title, author):
          self.title = title
          self.author = author

      def describe(self):
          return f"«{self.title}», {self.author}"

  book = Book("Дюна", "Фрэнк Герберт")
  print(book.describe())
js: |
  class Book {
    constructor(title, author) {
      this.title = title;
      this.author = author;
    }

    describe() {
      return `«${this.title}», ${this.author}`;
    }
  }

  const book = new Book("Дюна", "Фрэнк Герберт");
  console.log(book.describe());
note: |
  `__init__` играет роль `constructor`: он настраивает уже созданный объект. Объект создают
  вызовом класса как функции — `Book(...)`, без `new`. Поля заранее не объявляют: атрибут
  появляется в момент присваивания `self.title = ...`. `self` — то же, что `this`, но его
  явно пишут первым параметром каждого метода.
```

## Почему self явный
Метод — это обычная функция, лежащая в классе. Запись `book.describe()` Python превращает в `Book.describe(book)`: объект слева от точки становится первым аргументом.

```python
class Book:
    def __init__(self, title):
        self.title = title

    def describe(self):
        return f"Книга «{self.title}»"

book = Book("Солярис")
print(book.describe())
print(Book.describe(book))  # то же самое: объект передан явно
```

Имя `self` — соглашение, а не ключевое слово: Python подставит объект в первый параметр, как бы он ни назывался. Но пишут всегда `self`, и линтеры жалуются на другие имена. Явный `self` делает видимым то, что в JS скрыто: в теле метода `self.title` — атрибут объекта, а просто `title` — локальная переменная функции. Перепутать их нельзя.

Отсюда приятное следствие: метод не теряет свой объект, если его куда-то передать.

```vs
python: |
  class ClickCounter:
      def __init__(self):
          self.count = 0

      def click(self):
          self.count += 1
          return self.count

  counter = ClickCounter()
  handler = counter.click   # метод «запомнил» свой объект
  handler()
  print(handler())
js: |
  class ClickCounter {
    constructor() { this.count = 0; }
    click() {
      this.count += 1;
      return this.count;
    }
  }

  const counter = new ClickCounter();
  const handler = counter.click;
  handler(); // TypeError: Cannot read properties of undefined
  // нужно counter.click.bind(counter) или стрелочная функция
note: |
  В JS `this` определяется в момент вызова, поэтому метод, переданный как колбэк, теряет
  объект. В Python `counter.click` — связанный метод (bound method): объект уже подставлен
  в `self`. Ни `bind`, ни стрелочные функции для этого не нужны.
```

:::trap Ловушка для JS-разработчика
Две частые ошибки. Забыли `self` в параметрах (`def click():`) — при вызове будет
`TypeError: ... takes 0 positional arguments but 1 was given`: Python передал объект,
а принять его некуда. Забыли `self.` перед именем (`count += 1`) — это уже локальная
переменная функции, и будет `NameError` или `UnboundLocalError`. Неявного `this` нет.
:::

## Что внутри объекта
Атрибуты объекта хранятся в словаре `__dict__`. Это можно увидеть:

```python
class Book:
    def __init__(self, title, pages):
        self.title = title
        self.pages = pages

book = Book("Дюна", 704)
print(book.__dict__)
book.rating = 5
print(book.__dict__)
print(type(book).__name__, isinstance(book, Book))
```

Заметьте: атрибут `rating` появился просто от присваивания, хотя в `__init__` его не было. Поля в Python не объявляют заранее, объект можно дополнить в любой момент. Обратная сторона — опечатка не даёт ошибки: `book.titel = "Дюна 2"` молча создаст новый атрибут `titel`, а `title` останется прежним. Защиту от этого — `slots` — разберём в уроке о dataclasses.

`type(book)` отвечает, какого класса объект, а `isinstance(book, Book)` — является ли он экземпляром класса или его наследника. В проверках почти всегда нужен `isinstance`: он правильно работает с наследниками, о которых — через урок.

## Проверки в __init__: объект не бывает неправильным
`__init__` — единственный вход, через который проходит каждый новый объект. Поэтому это лучшее место для проверок: если данные плохие, объект просто не создаётся.

```python
class Book:
    def __init__(self, title, pages):
        if not title.strip():
            raise ValueError("у книги должно быть название")
        if pages <= 0:
            raise ValueError(f"страниц должно быть больше нуля, а не {pages}")
        self.title = title.strip()
        self.pages = pages

print(Book(" Дюна ", 704).title)
for title, pages in [("", 100), ("Дюна", 0)]:
    try:
        Book(title, pages)
    except ValueError as error:
        print("ValueError:", error)
```

Если `__init__` бросил исключение, вызов `Book(...)` не вернёт никакого объекта, и ярлык не на что повесить. Значит, любая книга, которая существует в программе, уже прошла проверки: у неё есть название и положительное число страниц. Остальным методам (`is_long`, `describe`) не нужно каждый раз сомневаться в данных. Такое правило, которое верно для каждого объекта класса всё время его жизни, называют инвариантом. В главе 5 вы учились бросать исключения, здесь видно, зачем они классам. Позже в этой главе инвариант научится защищать и изменения атрибутов (`@property`), и данные в dataclass (`__post_init__`).

## Словарь или класс
Когда хватит словаря, а когда нужен класс? Ориентир:

| Ситуация | Что взять |
|---|---|
| данные пришли из JSON и уйдут дальше почти без обработки | словарь |
| у данных есть постоянный набор полей и действия над ними | класс |
| нужно проверять значения при создании или изменении | класс |
| одна и та же «форма» данных используется во многих местах | класс или dataclass |

Словарь проще, но о его ключах знает только тот, кто его создал: опечатка `book["titel"]` всплывёт в виде `KeyError` где-то далеко. У класса есть имя, набор атрибутов виден в `__init__`, а редактор подсказывает методы после точки.

## Класс в Django
Модель Django — это класс, и с её объектами работают точно так же:

```python static
from django.db import models

class Book(models.Model):
    title = models.CharField(max_length=200)
    pages = models.PositiveIntegerField()

    def is_long(self):
        return self.pages > 400

book = Book(title="Дюна", pages=704)   # объект в памяти, в базе его ещё нет
book.is_long()                          # True — обычный метод
book.save()                             # теперь запись появилась в базе
```

Поля модели описаны в теле класса, а объект создают вызовом класса с именованными аргументами. `__init__` модели пишет сам Django, свой определять не нужно. Подробно о моделях — в главе 11.

## Частые ошибки
- **Забытый `self` в параметрах метода.** `TypeError: ... takes 0 positional arguments but 1 was given`.
- **Забытый `self.` перед именем.** Это локальная переменная, а не атрибут.
- **`return` значения из `__init__`.** `__init__` только настраивает объект; вернуть он может лишь `None`.
- **Опечатка в имени атрибута при присваивании.** Создаётся новый атрибут, ошибки нет.
- **`new Book(...)`.** В Python класс вызывают как функцию: `Book(...)`.

:::think Почему Python не требует объявлять поля заранее, как TypeScript?
Объект в Python — это, по сути, словарь атрибутов, а словарь можно дополнять в любой момент. Язык создавался динамическим: никакой отдельной стадии проверки типов, всё решается во время работы. Удобно для быстрых скриптов и экспериментов, опасно в большом коде: опечатка превращается в новый атрибут. Поэтому в серьёзных проектах «форму» объекта всё равно описывают — подсказками типов, dataclass-ами, моделями Django, — и анализаторы вроде mypy ловят обращения к несуществующим полям до запуска.
:::

````exercise
id: recipe
type: code
title: Рецепт
prompt: |
  Напишите класс `Recipe`:

  - `Recipe(title, portions)` сохраняет название, число порций и заводит пустой словарь
    `ingredients` (ингредиент → граммы);
  - метод `add(name, grams)` добавляет ингредиент; если он уже есть — прибавляет граммы;
  - метод `for_portions(portions)` возвращает новый словарь с граммами, пересчитанными на
    другое число порций (округлите `round`). Сам рецепт не меняется.

  ```python
  pancakes = Recipe("Блины", 4)
  pancakes.add("мука", 200)
  pancakes.add("молоко", 500)
  pancakes.for_portions(2)  # {"мука": 100, "молоко": 250}
  ```
starter: |
  class Recipe:
      def __init__(self, title, portions):
          ...

      def add(self, name, grams):
          ...

      def for_portions(self, portions):
          ...
solution: |
  class Recipe:
      def __init__(self, title, portions):
          self.title = title
          self.portions = portions
          self.ingredients = {}

      def add(self, name, grams):
          self.ingredients[name] = self.ingredients.get(name, 0) + grams

      def for_portions(self, portions):
          factor = portions / self.portions
          return {name: round(grams * factor) for name, grams in self.ingredients.items()}
check: |
  pancakes = Recipe("Блины", 4)
  assert getattr(pancakes, "title", None) == "Блины", "Recipe('Блины', 4).title должен быть 'Блины'"
  assert getattr(pancakes, "portions", None) == 4, "Recipe('Блины', 4).portions должен быть 4"
  assert getattr(pancakes, "ingredients", None) == {}, "У нового рецепта ingredients должен быть пустым словарём"
  pancakes.add("мука", 200)
  pancakes.add("молоко", 500)
  pancakes.add("мука", 50)
  assert pancakes.ingredients == {"мука": 250, "молоко": 500}, (
      f"После add('мука', 200), add('молоко', 500), add('мука', 50) ожидали "
      f"{{'мука': 250, 'молоко': 500}}, получили {pancakes.ingredients!r}"
  )
  half = pancakes.for_portions(2)
  assert half == {"мука": 125, "молоко": 250}, f"for_portions(2): ожидали {{'мука': 125, 'молоко': 250}}, получили {half!r}"
  big = pancakes.for_portions(6)
  assert big == {"мука": 375, "молоко": 750}, f"for_portions(6): ожидали {{'мука': 375, 'молоко': 750}}, получили {big!r}"
  assert pancakes.ingredients == {"мука": 250, "молоко": 500}, "for_portions не должен менять сам рецепт"
  salad = Recipe("Салат", 2)
  assert salad.ingredients == {}, "У каждого рецепта должен быть свой словарь ingredients — заводите его в __init__"
hints:
  - "В `__init__` сохраните всё в атрибуты через `self.`: `self.title`, `self.portions`, `self.ingredients = {}`."
  - "В `add` пригодится `self.ingredients.get(name, 0) + grams`. В `for_portions` посчитайте коэффициент `portions / self.portions`."
  - "`return {name: round(grams * factor) for name, grams in self.ingredients.items()}` — генератор словаря создаёт новый словарь, не трогая старый."
explain: |
  Всё состояние объекта живёт в атрибутах `self`, поэтому каждый метод видит те же данные.
  Словарь `ingredients` создаётся в `__init__` — значит, у каждого рецепта он свой.
  `for_portions` строит новый словарь генератором, и исходный рецепт остаётся прежним.
````

```exercise
id: fix-library-self
type: fix
title: Класс по привычке из JS
prompt: |
  Класс `Library` писали по привычке из JavaScript, и в нём три ошибки, связанные с `self`.
  Нужно, чтобы у каждой библиотеки был свой список книг, `add` добавлял книгу,
  а `count()` возвращал их число.
starter: |
  class Library:
      def __init__(self, name):
          self.name = name
          books = []

      def add(self, title):
          books.append(title)

      def count():
          return len(self.books)
solution: |
  class Library:
      def __init__(self, name):
          self.name = name
          self.books = []

      def add(self, title):
          self.books.append(title)

      def count(self):
          return len(self.books)
check: |
  city = Library("Городская")
  city.add("Дюна")
  city.add("Солярис")
  result = city.count()
  assert result == 2, f"После двух add ожидали count() == 2, получили {result!r}"
  school = Library("Школьная")
  assert school.count() == 0, f"У новой библиотеки count() должен быть 0, получили {school.count()!r}"
  assert city.books == ["Дюна", "Солярис"], f"Ожидали books == ['Дюна', 'Солярис'], получили {city.books!r}"
hints:
  - "Запустите код с парой вызовов и прочитайте ошибку. Где Python ждёт `self`, а его нет?"
  - "`books = []` в `__init__` — это локальная переменная, она исчезнет после выхода из метода. Атрибут объекта пишется через `self.`."
  - "Нужно: `self.books = []`, `self.books.append(title)` и `def count(self):`."
explain: |
  В Python нет неявного `this`. Атрибут объекта всегда пишется через `self.`, иначе это
  локальная переменная. И каждый метод принимает `self` первым параметром — туда Python
  подставляет объект, на котором метод вызвали.
```

```exercise
id: predict-init-steps
type: predict
title: Счётчик с началом
prompt: Что напечатает этот код?
code: |
  class Counter:
      def __init__(self, start):
          print("init", start)
          self.value = start

      def add(self, n):
          self.value += n
          return self.value

  c = Counter(10)
  print(c.add(5), c.add(1))
  print(Counter.add(c, 4))
answer: |
  init 10
  15 16
  20
explain: |
  `Counter(10)` вызывает `__init__`, он печатает «init 10» и сохраняет 10 в `self.value`. Затем `c.add(5)` даёт 15, `c.add(1)` — 16: оба меняют один и тот же атрибут. `Counter.add(c, 4)` — тот же метод, вызванный через класс с явным объектом: 16 + 4 = 20.
```

## Итог
- `class Book:` + `__init__(self, ...)` — как `class` + `constructor`; объект создают вызовом `Book(...)` без `new`, а `__init__` настраивает уже созданный объект.
- `self` явный: `book.describe()` — это `Book.describe(book)`; связанный метод помнит свой объект.
- Атрибуты объекта лежат в `__dict__` и появляются от присваивания; опечатка создаёт новый атрибут.
- `isinstance` — правильная проверка типа объекта; модели Django — обычные классы.

# Атрибуты экземпляра и класса {#class-attributes}

## Зачем это
Иногда значение общее для всех объектов: срок выдачи книги — 14 дней для любой книги, валюта магазина — рубли для любого заказа. Хранить его в каждом объекте расточительно и опасно: поменяли правило — нужно обойти все объекты. Такое значение кладут в сам класс. Но здесь же прячется одна из самых коварных ловушек Python — общий изменяемый список, — и понять её проще всего, разобравшись, где Python ищет атрибуты.

## Пример руками: где ищется атрибут
Атрибут, присвоенный в теле класса, принадлежит самому классу и виден всем экземплярам. При чтении `obj.name` Python сначала ищет атрибут у объекта, потом — у класса.

```python
class Book:
    loan_days = 14            # атрибут класса: общий для всех книг

    def __init__(self, title):
        self.title = title    # атрибут экземпляра: у каждой книги свой

a = Book("Дюна")
b = Book("Солярис")
print(a.loan_days, b.loan_days)

Book.loan_days = 21           # меняем у класса — видят все
print(a.loan_days, b.loan_days)

a.loan_days = 7               # присваивание через объект создаёт СВОЙ атрибут
print(a.loan_days, b.loan_days, Book.loan_days)
print(a.__dict__)             # атрибуты самого объекта
```

```walk
- code: print(a.loan_days, b.loan_days)
  note: У объектов нет своего loan_days, Python находит его у класса — 14 и 14.
- code: Book.loan_days = 21
  note: Меняем атрибут класса. Объекты по-прежнему читают его оттуда — 21 и 21.
- code: a.loan_days = 7
  note: Присваивание через объект никогда не трогает класс. У a появился собственный атрибут, который заслоняет классовый.
- code: print(a.__dict__)
  note: __dict__ — словарь атрибутов объекта. Здесь title и loan_days, а у b — только title.
```

Сведём поиск в таблицу для последней строки с `print`:

| Выражение | Есть в `__dict__` объекта? | Есть в классе? | Результат |
|---|---|---|---|
| `a.loan_days` | да, 7 — своё | — | 7 |
| `b.loan_days` | нет | да, 21 | 21 |
| `Book.loan_days` | — | да, 21 | 21 |

Правило асимметричное: **чтение** идёт по цепочке «объект → класс», а **присваивание** через объект всегда пишет в сам объект. Методы, кстати, ищутся так же: `a.describe` не лежит в `a.__dict__`, Python находит его в классе.

## Общий список в классе
Теперь ловушка. Изменяемое значение — список или словарь — в теле класса одно на всех:

```vs
python: |
  class Cart:
      items = []          # ОДИН список на все корзины

      def add(self, item):
          self.items.append(item)

  anna, boris = Cart(), Cart()
  anna.add("чай")
  print(boris.items)      # ['чай'] — у Бориса тоже чай
js: |
  class Cart {
    items = [];           // у каждой корзины свой массив

    add(item) {
      this.items.push(item);
    }
  }

  const anna = new Cart(), boris = new Cart();
  anna.add("чай");
  console.log(boris.items); // []
note: |
  Поле класса в JS — сокращение для `this.items = []` в конструкторе: массив создаётся
  заново для каждого объекта. В Python тело класса выполняется один раз, когда создаётся
  сам класс, и список становится общим. `append` меняет этот общий список, а не создаёт
  свой. Изменяемые значения заводите в `__init__`: `self.items = []`.
```

:::trap Ловушка для JS-разработчика
Похоже на ловушку из главы 4 с `def f(items=[])`: значение создаётся один раз и потом
переиспользуется. Правило одно: списки, словари и множества, которые должны быть у каждого
объекта свои, создавайте внутри `__init__`. В теле класса оставляйте только общие
константы — числа, строки, кортежи.
:::

Почему здесь не помогло правило «присваивание пишет в объект»? Потому что присваивания нет: `self.items.append(item)` **читает** `self.items` (находит список у класса) и меняет этот найденный список. Ярлык не перевешивается, меняется общий объект — та же история, что в главах 3 и 4.

## Счётчик объектов: ещё одна ловушка
Атрибут класса удобен для счётчика: сколько билетов уже выдано. Но первая попытка обычно выглядит так:

```python
class Ticket:
    count = 0

    def __init__(self):
        self.count += 1

a, b = Ticket(), Ticket()
print(a.count, b.count, Ticket.count)
```

Разберём `self.count += 1` руками. Это сокращение для `self.count = self.count + 1`. Справа — чтение: у объекта своего `count` нет, Python находит 0 у класса. Слева — присваивание через объект: создаётся **свой** атрибут объекта со значением 1. Класс не меняется. Итог: у каждого билета `count` равен 1, а `Ticket.count` так и остался 0.

Правильно — менять атрибут класса через сам класс:

```python
class Ticket:
    count = 0

    def __init__(self):
        Ticket.count += 1
        self.number = Ticket.count

a, b = Ticket(), Ticket()
print(a.number, b.number, Ticket.count)
```

Теперь общий счётчик растёт, а каждый билет запоминает свой номер в атрибуте экземпляра. Это хорошая иллюстрация границы: общее — в классе, своё — в `self`.

## Читать через self, менять через класс
Внутри методов атрибут класса можно прочитать двумя способами: `self.loan_days` или `Book.loan_days`. Разница проявляется, когда у объекта есть своё значение:

```python
from datetime import date, timedelta

class Book:
    loan_days = 14

    def __init__(self, title):
        self.title = title

    def due(self, start):
        return start + timedelta(days=self.loan_days)

    def due_fixed(self, start):
        return start + timedelta(days=Book.loan_days)

rare = Book("Первое издание")
rare.loan_days = 3          # редкую книгу дают на три дня
start = date(2026, 5, 1)
print(rare.due(start), rare.due_fixed(start))
```

`self.loan_days` идёт по обычной цепочке «объект, потом класс» и находит три дня у редкой книги. `Book.loan_days` смотрит сразу в класс и видит общие 14: особый срок проигнорирован. Чтение через `self` уважает и настройку конкретного объекта, и, как будет видно в уроке про наследование, настройку класса-наследника. Отсюда простое правило: **читайте через `self`, а общее значение меняйте через класс**, как счётчик билетов выше.

## Константы класса и Django
Чаще всего в теле класса хранят константы: значения, которые не меняются и нужны всем объектам. Их пишут заглавными буквами:

```python static
class Order:
    STATUS_NEW = "new"
    STATUS_PAID = "paid"
    MAX_ITEMS = 50
```

В Django в теле класса живёт ещё больше: поля модели (`title = models.CharField(...)`) — это атрибуты класса, по которым Django строит таблицу, а вложенный `class Meta:` — атрибут класса, который сам является классом и хранит настройки модели. У объектов модели при этом свои значения полей: Django при создании объекта кладёт их в его `__dict__`, и `book.title` находит строку «Дюна», а не описание поля.

## Частые ошибки
- **Список или словарь в теле класса.** Один на все объекты; заводите в `__init__`.
- **`self.count += 1` для общего счётчика.** Создаёт атрибут объекта; пишите `Ticket.count += 1`.
- **Изменение «настройки» через объект.** `a.loan_days = 7` меняет только `a`, остальные книги видят значение класса.
- **Ожидание, что поля в теле класса — как в JS.** В JS поле класса создаётся для каждого объекта, в Python тело класса выполняется один раз.

:::think Почему тело класса выполняется один раз, а не при создании каждого объекта?
Тело класса — обычный код, который выполняется, когда Python встречает `class`: так создаются атрибуты и методы класса. Это та же модель, что с `def` в главе 4: определение выполняется один раз, и всё, что в нём создано, общее. JS с полями классов пошёл другим путём и переносит инициализацию полей в конструктор. Python разделяет явно: в теле класса — общее, в `__init__` — своё для каждого объекта. Запомнив это, ловушку с общим списком уже ни с чем не спутать.
:::

```exercise
id: predict-class-attrs
type: predict
title: Общее и своё
prompt: Что напечатает этот код?
code: |
  class Ticket:
      issued = 0
      tags = []

      def __init__(self, tag):
          self.issued += 1
          self.tags.append(tag)

  a = Ticket("кино")
  b = Ticket("театр")
  print(a.issued, b.issued, Ticket.issued)
  print(a.tags)
  print(a.tags is Ticket.tags)
answer: |
  1 1 0
  ['кино', 'театр']
  True
explain: |
  `self.issued += 1` — это `self.issued = self.issued + 1`: прочитали 0 у класса, а записали
  1 уже в атрибут объекта. Класс остался с нулём. А `self.tags.append(...)` ничего не
  присваивает — он меняет тот самый общий список класса, поэтому в нём оба тега.
```

```exercise
id: fix-shared-cart
type: fix
title: Чужие покупки
prompt: |
  В корзине `Cart` товары одного покупателя появляются у другого. Исправьте класс так,
  чтобы у каждой корзины был свой список и свой словарь цен. Общей должна остаться только
  валюта `currency`.
starter: |
  class Cart:
      currency = "RUB"
      items = []
      prices = {}

      def add(self, item, price):
          self.items.append(item)
          self.prices[item] = price

      def total(self):
          return sum(self.prices[item] for item in self.items)
solution: |
  class Cart:
      currency = "RUB"

      def __init__(self):
          self.items = []
          self.prices = {}

      def add(self, item, price):
          self.items.append(item)
          self.prices[item] = price

      def total(self):
          return sum(self.prices[item] for item in self.items)
check: |
  anna = Cart()
  boris = Cart()
  anna.add("чай", 150)
  anna.add("печенье", 90)
  boris.add("кофе", 400)
  assert anna.items == ["чай", "печенье"], f"У Анны ожидали ['чай', 'печенье'], получили {anna.items!r}"
  assert boris.items == ["кофе"], f"У Бориса ожидали ['кофе'], получили {boris.items!r}"
  assert anna.total() == 240, f"Итог Анны: ожидали 240, получили {anna.total()!r}"
  assert boris.total() == 400, f"Итог Бориса: ожидали 400, получили {boris.total()!r}"
  assert Cart().items == [], "У новой корзины список товаров должен быть пустым"
  assert Cart.currency == "RUB" and anna.currency == "RUB", "Валюта должна остаться атрибутом класса: Cart.currency == 'RUB'"
hints:
  - "Какие атрибуты в теле класса изменяемые? Именно они оказываются общими."
  - "Добавьте `__init__` и перенесите туда списки и словари."
  - "`def __init__(self):` / `self.items = []` / `self.prices = {}` — а `currency = \"RUB\"` оставьте в теле класса."
explain: |
  Тело класса выполняется один раз, поэтому `items = []` создавал один список на всех.
  В `__init__` новый список и словарь создаются для каждого объекта. Строку `currency`
  можно оставить в классе: её никто не меняет на месте, это общая константа.
```

```exercise
id: predict-self-count
type: predict
title: Чей счётчик
prompt: Что напечатает этот код?
code: |
  class Visit:
      total = 0

      def __init__(self):
          self.total += 1

  Visit()
  v = Visit()
  print(v.total, Visit.total)
answer: |
  1 0
explain: |
  `self.total += 1` читает `total` у класса (0) и записывает результат 1 в атрибут **объекта**. У класса ничего не меняется, поэтому `Visit.total` остаётся 0, а у каждого объекта свой `total`, равный 1. Для общего счётчика нужно `Visit.total += 1`.
```

## Итог
- Атрибут в теле класса — общий; атрибут через `self.` в `__init__` — у каждого объекта свой.
- Чтение ищет сначала у объекта, потом у класса; присваивание через объект создаёт свой атрибут.
- Списки и словари в теле класса — общие на всех; заводите их в `__init__`. Общий счётчик меняют через класс.
- В теле класса — константы и описания (поля модели Django, `class Meta`), в `__init__` — данные объекта.

# Наследование и super() {#inheritance}

## Зачем это
Электронная книга — тоже книга: у неё есть название и цена, её можно описать. Но у неё есть и своё: размер файла, формат, отсутствие доставки. Писать класс `Ebook` с нуля значит скопировать половину `Book`, а потом исправлять ошибки в двух местах. Наследование позволяет взять готовый класс и описать только то, что отличается. В Django вы наследуетесь постоянно, даже не задумываясь: `class Book(models.Model)`, `class BookAdmin(admin.ModelAdmin)`, `class BookForm(forms.ModelForm)`. Всё, что умеет модель — сохраняться, удаляться, проверять поля, — ваш класс получает от родителя.

## Пример руками: откуда берётся метод
Родителя указывают в скобках. Дочерний класс получает все методы родителя и может их переопределить, а `super()` даёт доступ к родительской версии:

```vs
python: |
  class Item:
      def __init__(self, title, price):
          self.title = title
          self.price = price

      def label(self):
          return f"{self.title} — {self.price} ₽"

  class Book(Item):
      def __init__(self, title, price, author):
          super().__init__(title, price)
          self.author = author

      def label(self):
          return f"{super().label()} ({self.author})"

  book = Book("Дюна", 950, "Фрэнк Герберт")
  print(book.label())
  print(isinstance(book, Item), isinstance(book, Book))
js: |
  class Item {
    constructor(title, price) {
      this.title = title;
      this.price = price;
    }
    label() {
      return `${this.title} — ${this.price} ₽`;
    }
  }

  class Book extends Item {
    constructor(title, price, author) {
      super(title, price);
      this.author = author;
    }
    label() {
      return `${super.label()} (${this.author})`;
    }
  }
note: |
  `extends Item` → `(Item)`, `super(title, price)` → `super().__init__(title, price)`,
  `super.label()` → `super().label()`. В Python `super()` — вызов функции, а конструктор
  родителя вызывают по имени `__init__`. JS требует вызвать `super()` до первого `this`;
  Python этого не требует, но забыть вызов легко — тогда у объекта не будет атрибутов
  родителя.
```

Что происходит при вызове `book.label()`? Python ищет метод по цепочке классов — от класса объекта к родителям:

| Где ищем | Есть ли `label`? | Что дальше |
|---|---|---|
| `book.__dict__` (сам объект) | нет: там только данные | идём в класс |
| `Book` | есть — берём его | поиск окончен |

Внутри `Book.label` стоит `super().label()` — «найди `label`, начиная со следующего класса в цепочке». Следующий после `Book` — `Item`, там своя версия, она возвращает «Дюна — 950 ₽», и `Book.label` дописывает к этому автора. Саму цепочку можно посмотреть: `Book.__mro__` (method resolution order, «порядок поиска методов») — это кортеж `(Book, Item, object)`. `object` — общий предок всех классов Python.

## Если забыть super().__init__
Самая частая ошибка с наследованием — свой `__init__` в дочернем классе без вызова родительского:

```python
class Item:
    def __init__(self, title):
        self.title = title

    def label(self):
        return f"товар: {self.title}"

class Book(Item):
    def __init__(self, title, author):
        self.author = author          # забыли super().__init__(title)

book = Book("Дюна", "Фрэнк Герберт")
print(book.__dict__)
try:
    print(book.label())
except AttributeError as error:
    print("AttributeError:", error)
```

Руками: `Book("Дюна", ...)` вызывает `Book.__init__`, а не `Item.__init__` — Python берёт первый найденный `__init__`, и это версия `Book`. В ней атрибут `title` никто не создаёт. Ошибка всплывает не сразу, а позже — при первом обращении к `self.title` в `label`: `'Book' object has no attribute 'title'`. В JS забыть `super()` в конструкторе нельзя — будет ошибка ещё до первого `this`. Python такой проверки не делает, поэтому правило стоит запомнить: свой `__init__` в наследнике почти всегда начинается с `super().__init__(...)`.

Если же в дочернем классе своего `__init__` нет вовсе, используется родительский — и всё работает.

## Полиморфизм: родитель вызывает метод потомка
Метод родителя, вызвавший `self.что-то`, получит версию дочернего класса. Это и есть полиморфизм — «одна запись, разное поведение»:

```python
class Item:
    def __init__(self, title):
        self.title = title

    def kind(self):
        return "товар"

    def label(self):
        return f"{self.kind()}: {self.title}"

class Book(Item):
    def kind(self):
        return "книга"

print(Item("Кружка").label())
print(Book("Дюна").label())  # label из Item, а kind — из Book
```

Проследим второй вызов: `label` у `Book` нет, Python находит его в `Item`. Внутри стоит `self.kind()`, а `self` — это книга, объект класса `Book`. Поиск `kind` снова начинается с класса объекта, то есть с `Book`, — и находит «книга». Код родителя не знает о существовании `Book`, но работает с ним правильно. На этом приёме построены классы Django: базовый класс задаёт общий порядок действий, а вы переопределяете отдельные шаги — например, метод `get_queryset` в представлении или `save` в модели.

:::note Несколько родителей
Python разрешает наследоваться сразу от нескольких классов: `class BookList(LoginRequiredMixin, ListView)`.
В Django так подключают «примеси» (mixins) — маленькие классы, добавляющие одно умение,
например «только для вошедших». Порядок поиска методов при этом — слева направо.
:::

## Наследник меняет настройки родителя
Атрибуты класса наследуются так же, как методы, и наследник может их переопределить:

```python
class Book:
    loan_days = 14

    def __init__(self, title):
        self.title = title

class Ebook(Book):
    loan_days = 7           # электронные книги выдаём на неделю

class Comic(Book):
    pass

print(Book("Дюна").loan_days, Ebook("Дюна").loan_days, Comic("Дюна").loan_days)
Book.loan_days = 21
print(Ebook("Дюна").loan_days, Comic("Дюна").loan_days)
```

Поиск идёт по той же цепочке: объект, его класс, родители. У `Ebook` своё значение 7, а `Comic` своего не имеет и берёт его у `Book`, поэтому смена значения у `Book` задела только комиксы. Именно так настраивается админка Django. У базового класса `admin.ModelAdmin` есть атрибуты со значениями по умолчанию: `list_display = ('__str__',)`, `list_per_page = 100`, `search_fields = ()` (проверено на Django 6.1). Когда вы пишете `class BookAdmin(admin.ModelAdmin): list_display = ["title", "author"]`, вы переопределяете один атрибут, а остальные берутся у родителя. Сотни строк кода админки читают эти настройки через `self.list_display` и видят ваши значения.

## Несколько родителей: миксины
Класс может наследовать сразу от нескольких: `class BookList(LoginRequiredMixin, ListView)` — типичная строка из Django. Маленький класс-добавка вроде `LoginRequiredMixin` называется миксином (mixin, «примесь»): он добавляет одно умение к основному классу. Посмотрим, как это работает, на упрощённой модели:

```python
class LoginRequired:
    def get(self):
        print("проверяю вход")
        return super().get()

class ListPage:
    def get(self):
        return "список книг"

class BookList(LoginRequired, ListPage):
    pass

class WrongOrder(ListPage, LoginRequired):
    pass

print(BookList().get())
print([c.__name__ for c in BookList.__mro__])
print(WrongOrder().get())
```

У `LoginRequired` нет родителя, кроме `object`, но его `super().get()` попадает в `ListPage`. Дело в том, что `super()` значит не «родитель», а «следующий класс в цепочке `__mro__` объекта». Для `BookList` цепочка такая: `BookList`, `LoginRequired`, `ListPage`, `object`, и следующим после `LoginRequired` идёт `ListPage`. Классы в цепочке выстраиваются в порядке, в котором их перечислили в скобках. Поэтому в `WrongOrder` первым нашёлся `ListPage.get`, он вернул список, и проверка входа не выполнилась вовсе: в настоящем приложении это была бы дыра в безопасности. Документация Django по той же причине требует ставить `LoginRequiredMixin` в списке родителей первым, левее представления.

## Наследование или вложение
Наследование выражает отношение «является»: электронная книга **является** книгой. Частая ошибка — наследоваться там, где отношение «содержит»: корзина **содержит** товары, но не является списком. Класс `class Cart(list)` технически работает — у корзины появятся `append`, `len`, срезы, — но вместе с ними и десятки методов, которые корзине не нужны и могут её сломать: `cart.sort()`, `cart.clear()`, `cart * 3`. Лучше хранить список внутри и открыть наружу только нужные действия:

```python static
class Cart:
    def __init__(self):
        self.items = []               # корзина СОДЕРЖИТ список

    def add(self, item):
        self.items.append(item)

    def total(self):
        return sum(item.price for item in self.items)
```

Правило из книг по проектированию звучит как «предпочитайте композицию наследованию»: вложенный объект проще заменить и проверить, а цепочки наследования из пяти уровней быстро становятся непонятными.

## Частые ошибки
- **Забыли `super().__init__(...)`.** Атрибутов родителя у объекта нет, ошибка всплывает позже.
- **`super.label()` без скобок.** В Python `super()` — вызов функции: `super().label()`.
- **Наследование ради пары методов.** «Корзина — это список» — неправда; храните список внутри.
- **Проверка `type(x) == Item`.** Для наследника она ложна; используйте `isinstance(x, Item)`.

:::think Почему родительский метод видит переопределения потомка, хотя написан раньше и ничего о потомке не знает?
Потому что поиск метода происходит в момент вызова и всегда начинается с класса объекта. Код `self.kind()` в родителе не «привязан» к родительскому `kind`: он означает «найди `kind` у этого объекта». Объект — книга, поиск начинается с `Book`. Это то же правило «имена ищутся в момент выполнения», что для переменных в главе 4. Цена такой гибкости — нужно помнить, что переопределённый метод может вызываться из кода родителя, поэтому его поведение должно соответствовать ожиданиям родителя.
:::

````exercise
id: student-membership
type: code
title: Студенческий абонемент
prompt: |
  Есть класс абонемента в спортзал `Membership`. Напишите наследника `StudentMembership`:

  - `StudentMembership(name, months, university)` — вызывает конструктор родителя и
    дополнительно сохраняет `university`;
  - `price()` — на 30% дешевле обычной цены (целое число: используйте `round`);
  - `describe()` — описание родителя плюс `" (студенческий, <университет>)"`.

  ```python
  StudentMembership("Аня", 3, "МГУ").describe()
  # 'Аня: 3 мес., 4200 ₽ (студенческий, МГУ)'
  ```
starter: |
  class Membership:
      def __init__(self, name, months):
          self.name = name
          self.months = months

      def price(self):
          return self.months * 2000

      def describe(self):
          return f"{self.name}: {self.months} мес., {self.price()} ₽"


  class StudentMembership(Membership):
      ...
solution: |
  class Membership:
      def __init__(self, name, months):
          self.name = name
          self.months = months

      def price(self):
          return self.months * 2000

      def describe(self):
          return f"{self.name}: {self.months} мес., {self.price()} ₽"


  class StudentMembership(Membership):
      def __init__(self, name, months, university):
          super().__init__(name, months)
          self.university = university

      def price(self):
          return round(super().price() * 0.7)

      def describe(self):
          return f"{super().describe()} (студенческий, {self.university})"
check: |
  m = StudentMembership("Аня", 3, "МГУ")
  assert isinstance(m, Membership), "StudentMembership должен наследоваться от Membership"
  assert getattr(m, "name", None) == "Аня" and getattr(m, "months", None) == 3, (
      "name и months должен сохранить конструктор родителя: вызовите super().__init__(name, months)"
  )
  assert getattr(m, "university", None) == "МГУ", "Сохраните university в атрибут"
  assert m.price() == 4200, f"3 месяца со скидкой 30%: ожидали 4200, получили {m.price()!r}"
  result = m.describe()
  assert result == "Аня: 3 мес., 4200 ₽ (студенческий, МГУ)", (
      f"Ожидали 'Аня: 3 мес., 4200 ₽ (студенческий, МГУ)', получили {result!r}"
  )
  m2 = StudentMembership("Борис", 12, "СПбГУ")
  assert m2.price() == 16800, f"12 месяцев со скидкой: ожидали 16800, получили {m2.price()!r}"
  base = Membership("Вера", 3)
  assert base.price() == 6000 and base.describe() == "Вера: 3 мес., 6000 ₽", "Родительский класс не должен меняться"
  assert "super()" in SOURCE, "Используйте super(), чтобы не повторять код родителя"
hints:
  - "Нужны три метода: `__init__`, `price` и `describe`. В каждом можно опереться на версию родителя через `super()`."
  - "`super().__init__(name, months)` и потом `self.university = university`; цена — `round(super().price() * 0.7)`."
  - "`describe` — `return f\"{super().describe()} (студенческий, {self.university})\"`. Цена в описании подставится сама: родительский describe вызывает self.price(), а это уже ваш метод."
explain: |
  `super()` позволяет дополнить родителя, а не переписать его. Самое интересное — в `describe`:
  родительский метод вызывает `self.price()`, а `self` — это студенческий абонемент, поэтому
  в описание попадает цена со скидкой без единой лишней строки.
````

```exercise
id: predict-polymorphism
type: predict
title: Чей метод
prompt: Что напечатает этот код?
code: |
  class Item:
      def __init__(self, title):
          self.title = title

      def kind(self):
          return "товар"

      def label(self):
          return f"{self.kind()}: {self.title}"

  class Book(Item):
      def kind(self):
          return "книга"

  class Ebook(Book):
      def label(self):
          return super().label() + " (файл)"

  for thing in [Item("Кружка"), Book("Дюна"), Ebook("Солярис")]:
      print(thing.label())
  print(isinstance(Ebook("x"), Item), isinstance(Item("x"), Book))
answer: |
  товар: Кружка
  книга: Дюна
  книга: Солярис (файл)
  True False
explain: |
  `Book` не переопределяет `label`, но `label` из `Item` вызывает `self.kind()`, а для книги
  это `"книга"`. `Ebook` вызывает родительский `label` через `super()` — и `kind` по-прежнему
  берётся у `Book`. Электронная книга — это и `Book`, и `Item`, а вот кружка книгой не является.
```

```exercise
id: predict-missing-super
type: predict
title: Пропавшее название
prompt: Что напечатает этот код?
code: |
  class Item:
      def __init__(self, title):
          self.title = title

  class Book(Item):
      def __init__(self, title, author):
          self.author = author

  b = Book("Дюна", "Герберт")
  print(b.author)
  print(hasattr(b, "title"))
answer: |
  Герберт
  False
explain: |
  `Book("Дюна", "Герберт")` вызывает `Book.__init__`, а он не вызывает `super().__init__(title)`. Поэтому атрибут `author` у объекта есть, а `title` никто не создал: `hasattr` отвечает `False`.
```

## Итог
- `class Book(Item):` — наследование; `super().__init__(...)` и `super().method()` — версия родителя.
- Методы ищутся по цепочке `__mro__`: объект → его класс → родители → `object`.
- Забытый `super().__init__` — атрибутов родителя у объекта нет.
- Метод родителя через `self` вызывает переопределённые методы потомка; «содержит» — повод для вложения, а не наследования.

# Магические методы {#dunder}

## Зачем это
Напечатайте объект своего класса, и Python покажет что-то вроде `<__main__.Book object at 0x7f3a2c1b8e10>`: имя класса и адрес в памяти. В отладке, в логах, в админке Django такая строка бесполезна: по ней не понять, какая это книга. Две одинаковые книги на вопрос `==` ответят `False`. А `len(shelf)` для своей полки закончится ошибкой `TypeError: object of type 'Shelf' has no len()`.

Python решает всё это одним механизмом. Встроенные операции (`print`, `==`, `len`, `+`, `for`, `in`, квадратные скобки) не знают ничего о ваших классах: они просто ищут у объекта метод с особым именем и вызывают его. Определите такой метод, и операция заработает с вашим объектом так же, как со строкой или списком. На этом устроены и встроенные типы: `len("Дюна")` — это вызов метода `__len__` у строки.

## Пример руками: что делает print(book)
Проследим, что происходит при `print(book)`:

| Шаг | Что делает Python |
|---|---|
| 1 | `print` превращает аргумент в строку: вызывает `str(book)` |
| 2 | `str` ищет у класса `Book` метод `__str__` |
| 3 | нашёл — вызывает `Book.__str__(book)` и печатает то, что метод вернул |
| 4 | не нашёл — берёт `__repr__` |
| 5 | нет и `__repr__` — работает версия из общего предка `object`: `<__main__.Book object at 0x…>` |

Четыре варианта класса и то, что они печатают:

| Что определено в классе | `print(obj)` | `print([obj])` |
|---|---|---|
| ничего | `<__main__.A object at 0x…>` | `[<__main__.A object at 0x…>]` |
| только `__repr__` | `OnlyRepr()` | `[OnlyRepr()]` |
| только `__str__` | `строка` | `[<__main__.OnlyStr object at 0x…>]` |
| оба | `строка` | `[Both()]` |

Из таблицы следует практичное правило: если пишете только один метод, пишите `__repr__`. Он работает и для `print`, и для списков, и для отладчика. `__str__` добавляют, когда людям нужен другой, более красивый вид.

## Как это устроено
Методы с двойными подчёркиваниями по краям называют магическими или dunder-методами (double underscore). Вы их обычно не вызываете сами, их вызывает Python:

| Что вы пишете | Что вызывает Python |
|---|---|
| `print(b)`, `str(b)`, `f"{b}"` | `b.__str__()` |
| `repr(b)`, `f"{b!r}"`, элементы списка при печати | `b.__repr__()` |
| `a == b`, `a != b` | `a.__eq__(b)`; `!=` Python выводит из `__eq__` сам |
| `len(b)` | `b.__len__()` |
| `if b:`, `bool(b)` | `b.__bool__()`, а если его нет, проверяет `len(b) != 0` |
| `b[0]`, `b[1:3]` | `b.__getitem__(0)`, `b.__getitem__(slice(1, 3))` |
| `for x in b` | `b.__iter__()`, а если его нет, `__getitem__` с 0, 1, 2… до `IndexError` |
| `x in b` | `b.__contains__(x)`, а если его нет, перебор через `for` |
| `a + b` | `a.__add__(b)`, а если не вышло, `b.__radd__(a)` |
| `a < b`, `sorted(...)` | `a.__lt__(b)`, об этом следующий урок |

`__str__` пишут для людей, `__repr__` для разработчика: по нему должно быть видно, что это за объект, в идеале так, чтобы строку можно было скопировать в код и получить такой же объект. Поэтому в `__repr__` строки показывают в кавычках через `!r`: `Book('Дюна', 'Фрэнк Герберт')`, а не `Book(Дюна, Фрэнк Герберт)`.

```python
class Book:
    def __init__(self, title, author):
        self.title = title
        self.author = author

    def __str__(self):
        return f"«{self.title}» — {self.author}"

    def __repr__(self):
        return f"Book({self.title!r}, {self.author!r})"

    def __eq__(self, other):
        if not isinstance(other, Book):
            return NotImplemented
        return (self.title, self.author) == (other.title, other.author)

b = Book("Дюна", "Фрэнк Герберт")
print(b)
print([b])
print(b == Book("Дюна", "Фрэнк Герберт"))
print(b is Book("Дюна", "Фрэнк Герберт"))
print(b == "Дюна")
```

Четвёртая строка напоминает разницу из главы 3: `==` спрашивает «одинаковые ли?», и на это отвечает ваш `__eq__`, а `is` спрашивает «один ли это объект?», и его переопределить нельзя.

## NotImplemented: «не умею, спросите другого»
Самое интересное в примере выше — последняя строка, `b == "Дюна"`. Проследим её руками:

| Шаг | Вызов | Результат |
|---|---|---|
| 1 | `b.__eq__("Дюна")` | `NotImplemented`: книга не умеет сравниваться со строкой |
| 2 | Python пробует с другой стороны: `"Дюна".__eq__(b)` | тоже `NotImplemented`: строка не знает о книгах |
| 3 | обе стороны отказались, и для `==` Python проверяет, один ли это объект | `False` |

`NotImplemented` — специальное значение, а не ошибка: метод им говорит «я не знаю, как сравнить себя с таким типом». Почему бы сразу не вернуть `False`? Потому что тогда вторая сторона не получит слова. Если бы другой класс, скажем `Ebook`, умел сравниваться с `Book`, ответ `False` из шага 1 закрыл бы ему дорогу. А для `<` два отказа подряд дают понятную ошибку `TypeError: '<' not supported between instances…` вместо неверного ответа.

Без проверки `isinstance` метод ломался бы иначе: `other.title` у строки нет, и сравнение книги со строкой падало бы с `AttributeError`. Сравнение с чем угодно должно отвечать, а не падать: в Django, например, объекты сравнивают при поиске в списках, в `in`, в тестах.

```vs
python: |
  class Shelf:
      def __init__(self, books):
          self.books = list(books)

      def __len__(self):
          return len(self.books)

      def __str__(self):
          return f"Полка: {', '.join(self.books)}"

  shelf = Shelf(["Дюна", "Солярис"])
  print(len(shelf))
  print(shelf)
  print(bool(Shelf([])))
js: |
  class Shelf {
    constructor(books) { this.books = [...books]; }
    get length() { return this.books.length; }
    toString() { return `Полка: ${this.books.join(", ")}`; }
  }

  const shelf = new Shelf(["Дюна", "Солярис"]);
  console.log(shelf.length);
  console.log(`${shelf}`);
  console.log(Boolean(new Shelf([]))); // true: объект всегда истина
note: |
  `__str__` — аналог `toString()`. А вот перегрузить `==` или `len` в JS нельзя: `==` для
  объектов всегда сравнивает ссылки. В Python `==` вызывает `__eq__`, `len()` — `__len__`,
  а пустой по `__len__` объект считается ложью в `if`.
```

## Свой контейнер: len, квадратные скобки, for и in
Когда объект хранит набор чего-то (плейлист, корзина, полка), его удобно сделать похожим на список. Для этого хватает двух методов:

```python
class Playlist:
    def __init__(self, songs):
        self.songs = list(songs)

    def __len__(self):
        return len(self.songs)

    def __getitem__(self, i):
        return self.songs[i]

p = Playlist(["Утро", "Дождь", "Ночь"])
print(len(p), p[0], p[-1], p[1:])
for song in p:
    print("играет", song)
print("Дождь" in p, "Снег" in p)
print(sorted(p))
```

Мы не писали ни `__iter__`, ни `__contains__`, а `for` и `in` работают. Это запасной путь из таблицы: без `__iter__` цикл вызывает `p[0]`, `p[1]`, `p[2]`, `p[3]`, и на четвёртом вызове список внутри отвечает `IndexError`, что для `for` значит «элементы кончились». `in` перебирает элементы тем же способом и сравнивает их через `==`. Срезы `p[1:]` и отрицательные индексы достались бесплатно: `__getitem__` просто передаёт индекс внутреннему списку.

Так же устроен `QuerySet` в Django. `len(qs)`, `qs[:10]`, `for book in qs`, `if qs:` — это его магические методы, и у каждого своя логика. `qs[:10]` не загружает все книги: `__getitem__` со срезом добавляет к SQL-запросу `LIMIT 10`. А вот `if qs:` вызывает `__bool__`, и тот загружает все строки, чтобы понять, пусто ли. Для проверки «есть ли хоть одна» поэтому пишут `qs.exists()`: он делает запрос с `LIMIT 1`.

## Арифметика: __add__ и ловушка с sum
Сложение тоже магический метод. Сумма денег удобна как объект: рубли уже не перепутать с граммами.

```python
class Money:
    def __init__(self, rub):
        self.rub = rub

    def __repr__(self):
        return f"Money({self.rub})"

    def __add__(self, other):
        if not isinstance(other, Money):
            return NotImplemented
        return Money(self.rub + other.rub)

print(Money(100) + Money(50))
prices = [Money(1), Money(2)]
try:
    print(sum(prices))
except TypeError as error:
    print("TypeError:", error)
print(sum(prices, Money(0)))
```

`Money(100) + Money(50)` работает, а `sum` падает. Почему, видно руками. `sum` начинает счёт с нуля, то есть сначала считает `0 + Money(1)`:

| Шаг | Что вызывает Python | Результат |
|---|---|---|
| 1 | `(0).__add__(Money(1))`: целое число складывается с деньгами | `NotImplemented`: `int` ничего не знает о `Money` |
| 2 | пробует справа: `Money(1).__radd__(0)` | такого метода нет |
| 3 | обе стороны отказались | `TypeError: unsupported operand type(s) for +: 'int' and 'Money'` |

Есть два решения. Первое: дать `sum` правильный старт, `sum(prices, Money(0))`, тогда первым будет `Money(0) + Money(1)`. Второе: научить `Money` складываться справа. `__radd__` (r — right) Python вызывает, когда объект стоит справа от `+`, а левый операнд отказался:

```python
class Money:
    def __init__(self, rub):
        self.rub = rub

    def __repr__(self):
        return f"Money({self.rub})"

    def __add__(self, other):
        if not isinstance(other, Money):
            return NotImplemented
        return Money(self.rub + other.rub)

    def __radd__(self, other):
        if other == 0:          # sum начинает с нуля
            return self
        return NotImplemented

print(sum([Money(1), Money(2), Money(3)]))
```

Так же устроены все операторы: `__sub__` для `-`, `__mul__` для `*`, `__truediv__` для `/`, и у каждого есть правая версия. Для настоящих денег рубли с копейками храните целым числом копеек или в `Decimal`, а не в `float` (почему, в главе 2).

## Хеш: что ломает __eq__
Определите в классе `__eq__`, и объекты перестанут помещаться в множество:

```python
class Book:
    def __init__(self, title):
        self.title = title

    def __eq__(self, other):
        if not isinstance(other, Book):
            return NotImplemented
        return self.title == other.title

try:
    shelf = {Book("Дюна"), Book("Дюна")}
except TypeError as error:
    print("TypeError:", error)
print(Book.__hash__)
```

Python сам записал в класс `__hash__ = None`. Причина в том, как работает множество: оно находит место элемента по хешу, а потом сравнивает кандидатов через `==`. Обычный хеш берётся из адреса объекта, поэтому у двух равных книг он разный. Множество положило бы их в разные места и никогда бы не сравнило, и «одинаковые» книги лежали бы в нём дважды. Чтобы такого не случилось, Python запрещает хешировать объекты, у которых равенство своё, а хеш нет.

:::trap Определили __eq__, потеряли хеш
Ошибка выглядит так: `TypeError: cannot use 'Book' as a set element (unhashable type: 'Book')`, для словаря `... as a dict key ...`. Нужен хеш, определите его по тем же полям, что и равенство: `def __hash__(self): return hash(self.title)`. Правило одно: равные объекты обязаны иметь одинаковый хеш. И не меняйте эти поля у объекта, который уже лежит в множестве: он окажется не на своём месте и потеряется. Проще всего взять `@dataclass(frozen=True)` из урока о dataclasses: он сделает и `__eq__`, и `__hash__`, и запретит изменения.
:::

## Магические методы в Django
Почти в каждой модели Django есть `__str__`:

```python static
class Book(models.Model):
    title = models.CharField(max_length=200)

    def __str__(self):
        return self.title
```

Его видно повсюду: в списках админки, в выпадающих списках форм, в консоли `python manage.py shell`. Без него книга в shell выглядит как `<Book: Book object (1)>`, с ним `<Book: Дюна>`. Это `__repr__` модели, который Django написал за вас: имя класса плюс ваш `__str__` (проверено на Django 6.1).

Равенство у моделей тоже своё: два объекта равны, если это одна модель с одинаковым первичным ключом. Книга, загруженная дважды (`Book.objects.get(pk=1)` в двух местах), даст `==` → `True`, хотя `is` → `False`. А у несохранённых объектов ключа ещё нет, и `Book(title="Дюна") == Book(title="Дюна")` даёт `False`: Django не считает их одной записью. Положить несохранённый объект в множество нельзя совсем: `TypeError: Model instances without primary key value are unhashable`.

## Частые ошибки
- **`__str__` печатает вместо того, чтобы вернуть.** `print` внутри метода выведет текст, но метод вернёт `None`, и Python ответит `TypeError: __str__ returned non-string (type NoneType)`. Магические методы возвращают результат.
- **`__str__` возвращает не строку.** `return self.pages` даст `TypeError: __str__ returned non-string (type int)`. Нужно `return str(self.pages)` или f-строка.
- **`__eq__` без проверки типа.** Сравнение с `None` или строкой падает с `AttributeError` вместо `False`.
- **Вызов магического метода руками.** `book.__len__()` работает, но принято писать `len(book)`: так короче, и встроенная функция добавляет свои проверки.
- **Забытый хеш.** Добавили `__eq__`, и код, который клал объекты в `set`, сломался. Это не баг Python, а защита.

:::think Почему список печатает свои элементы через `__repr__`, а не через `__str__`?
Представьте список `["1", 1]`. Если бы элементы печатались через `str`, вывод был бы `[1, 1]`, и не понять, где строка, а где число. `repr` показывает строку в кавычках: `['1', 1]`. Для коллекции важнее однозначность, чем красота, поэтому она зовёт «разработческий» вид своих элементов. Тот же довод объясняет и правило «если метод один, пусть это `__repr__`»: однозначный вид годится везде, а красивый не всегда.
:::

```exercise
id: ingredient-dunder
type: code
title: Ингредиент
prompt: |
  Напишите класс `Ingredient(name, grams)` с магическими методами:

  - `str(Ingredient("мука", 200))` → `"мука: 200 г"`;
  - `repr(Ingredient("мука", 200))` → `"Ingredient('мука', 200)"`;
  - два ингредиента равны, если совпадают и название, и граммы;
  - сравнение с чем-то другим (`Ingredient("мука", 200) == "мука"`) даёт `False`, а не ошибку.
starter: |
  class Ingredient:
      def __init__(self, name, grams):
          self.name = name
          self.grams = grams
solution: |
  class Ingredient:
      def __init__(self, name, grams):
          self.name = name
          self.grams = grams

      def __str__(self):
          return f"{self.name}: {self.grams} г"

      def __repr__(self):
          return f"Ingredient({self.name!r}, {self.grams!r})"

      def __eq__(self, other):
          if not isinstance(other, Ingredient):
              return NotImplemented
          return (self.name, self.grams) == (other.name, other.grams)
check: |
  flour = Ingredient("мука", 200)
  assert str(flour) == "мука: 200 г", f"str: ожидали 'мука: 200 г', получили {str(flour)!r}"
  assert repr(flour) == "Ingredient('мука', 200)", f"repr: ожидали \"Ingredient('мука', 200)\", получили {repr(flour)!r}"
  assert str([flour]) == "[Ingredient('мука', 200)]", "Список при печати показывает элементы через __repr__"
  assert flour == Ingredient("мука", 200), "Ingredient('мука', 200) должен быть равен Ingredient('мука', 200)"
  assert flour != Ingredient("мука", 250), "Разные граммы — разные ингредиенты"
  assert flour != Ingredient("сахар", 200), "Разные названия — разные ингредиенты"
  try:
      same = flour == "мука"
  except Exception as error:
      raise AssertionError(
          f"Сравнение со строкой упало с {type(error).__name__}: проверьте isinstance и верните NotImplemented"
      )
  assert same is False, f"Ingredient('мука', 200) == 'мука' должно быть False, получили {same!r}"
hints:
  - "Понадобятся три метода: `__str__`, `__repr__` и `__eq__(self, other)`."
  - "В `__repr__` удобно `!r`: `f\"Ingredient({self.name!r}, {self.grams!r})\"` — строка получит кавычки сама."
  - "В `__eq__` сначала `if not isinstance(other, Ingredient): return NotImplemented`, потом сравните кортежи `(self.name, self.grams) == (other.name, other.grams)`."
explain: |
  `print` и f-строки зовут `__str__`, а списки и отладчик — `__repr__`. `__eq__` сравнивает
  содержимое, а для чужих типов возвращает `NotImplemented`: Python понимает, что сравнивать
  нечего, и `==` даёт `False` вместо `AttributeError`.
```

```exercise
id: predict-str-repr
type: predict
title: str или repr
prompt: Что напечатает этот код?
code: |
  class Tag:
      def __init__(self, name):
          self.name = name

      def __str__(self):
          return f"#{self.name}"

      def __repr__(self):
          return f"Tag({self.name!r})"

  tags = [Tag("python"), Tag("django")]
  print(tags[0])
  print(tags)
  print(f"Теги: {tags[1]}")
  print(Tag("python") == Tag("python"))
answer: |
  #python
  [Tag('python'), Tag('django')]
  Теги: #django
  False
explain: |
  `print` и f-строка используют `__str__`. Список печатает свои элементы через `__repr__`.
  А `__eq__` в классе нет, поэтому `==` сравнивает, один ли это объект, — как `===` для
  объектов в JS. Два разных объекта не равны, даже если содержимое одинаковое.
```

```exercise
id: predict-empty-shelf
type: predict
title: Пустая полка
prompt: Что напечатает этот код?
code: |
  class Shelf:
      def __init__(self, books):
          self.books = list(books)

      def __len__(self):
          return len(self.books)

  home = Shelf(["Дюна"])
  empty = Shelf([])
  print(len(home), len(empty))
  if empty:
      print("есть что почитать")
  else:
      print("полка пустая")
answer: |
  1 0
  полка пустая
explain: |
  `len()` вызывает `__len__`. Метода `__bool__` в классе нет, поэтому `if empty:` проверяет длину: `__len__` вернул 0, значит, объект ложный, как пустой список.
```

## Итог
- Встроенные операции вызывают методы с особыми именами: `print` — `__str__`, списки — `__repr__`, `==` — `__eq__`, `len` и `if` — `__len__`, `[]` и `for` — `__getitem__`, `+` — `__add__`.
- Пишете один метод вывода — пусть это `__repr__`; `__str__` добавляют для красивого вида.
- Для чужих типов возвращайте `NotImplemented`: Python спросит другую сторону, а `sum` справится, если есть `__radd__` или правильный старт.
- `__eq__` без `__hash__` делает объекты нехешируемыми; модели Django сравниваются по первичному ключу.

# Сравнение и сортировка {#ordering}

## Зачем это
Отсортировать задачи по приоритету, версии по номеру, книги по году. В главе 3 вы сортировали числа, строки и словари и передавали `key`. Свои объекты Python сравнить не умеет, и это честно: он не знает, что значит «одна задача меньше другой». По приоритету? По названию? По сроку? Ответить можно двумя способами: раз и навсегда в самом классе (метод `__lt__`) или отдельно для каждой сортировки (`key`). Этот урок о том, как работает каждый способ и когда какой выбрать.

## Пример руками: о чём спрашивает сортировка
Без подсказки `sorted` не знает, как сравнить две задачи:

```python error
class Task:
    def __init__(self, title, priority):
        self.title = title
        self.priority = priority

sorted([Task("почта", 2), Task("отчёт", 1)])
```

Механизм тот же, что у `==` в прошлом уроке. `sorted` спрашивает «`a < b`?», Python ищет у задачи метод `__lt__` (less than, «меньше чем»), находит только заглушку из `object`, которая отвечает `NotImplemented`, пробует перевёрнутый вопрос `b > a`, получает второй отказ и сдаётся с `TypeError`. Определим `__lt__` и заодно подсмотрим, какие вопросы задаёт сортировка:

```python
class Task:
    def __init__(self, title, priority):
        self.title = title
        self.priority = priority

    def __repr__(self):
        return self.title

    def __lt__(self, other):
        print(f"  {self.title} < {other.title}?")
        return self.priority < other.priority

tasks = [Task("почта", 2), Task("отчёт", 1), Task("обед", 3)]
print(sorted(tasks))
print("max:", max(tasks))
print(sorted(tasks, key=lambda t: t.title))
```

Разберём вопросы `sorted` по порядку (в скобках приоритеты):

| Вопрос | Ответ | Что узнала сортировка |
|---|---|---|
| `отчёт < почта?` | 1 < 2, да | отчёт идёт раньше почты |
| `обед < отчёт?` | 3 < 1, нет | обед не раньше отчёта: упорядоченный кусок `[отчёт, почта]` закончился, обед надо вставить |
| `отчёт < обед?` | 1 < 3, да | ищем место обеду: он после отчёта |
| `обед < почта?` | 3 < 2, нет | и после почты, значит, в конец |

Точный набор вопросов зависит от алгоритма (в Python это Timsort), но кое-что видно сразу: других вопросов, кроме «меньше ли?», сортировка не задаёт. Поэтому одного `__lt__` хватает для `sorted`, `list.sort`, `min`, а также для `heapq` и `bisect` из стандартной библиотеки.

`max` задаёт вопрос «больше ли?»: `отчёт > почта?`. Метода `__gt__` в классе нет, и Python переворачивает вопрос: `a > b` то же, что `b < a`. Поэтому в выводе видно `почта < отчёт?` и `почта < обед?`. А в последней строке вопросов нет вовсе: когда задан `key`, сортировка сравнивает ключи (здесь строки-названия), а `__lt__` задач не вызывает ни разу.

## Естественный порядок или разовый
`__lt__` задаёт «естественный» порядок объекта, тот, что подразумевается всегда. Для разового порядка (по названию, по убыванию, по сроку) передают `key`, и он важнее `__lt__`. С объектами в ключе обычно берут атрибуты, а несколько полей собирают в кортеж:

```vs
python: |
  class Task:
      def __init__(self, title, priority):
          self.title = title
          self.priority = priority

      def __repr__(self):
          return self.title

  tasks = [Task("почта", 2), Task("отчёт", 1), Task("обед", 3), Task("звонок", 1)]
  print(sorted(tasks, key=lambda t: t.title))
  print(sorted(tasks, key=lambda t: (-t.priority, t.title)))
js: |
  const tasks = [
    { title: "почта", priority: 2 }, { title: "отчёт", priority: 1 },
    { title: "обед", priority: 3 }, { title: "звонок", priority: 1 },
  ];
  tasks.toSorted((a, b) => a.title.localeCompare(b.title));
  tasks.toSorted((a, b) => b.priority - a.priority || a.title.localeCompare(b.title));
note: |
  В JS компаратор сравнивает два элемента и возвращает число, а несколько условий склеивают
  через `||`. В Python ключ возвращает значение для одного элемента, и кортежи сравниваются
  поэлементно: `(-приоритет, название)` значит «по убыванию приоритета, при равенстве —
  по названию». Минус работает для чисел; для строк по убыванию — `reverse=True`.
```

Кортеж в ключе и сортировку в два прохода для строк по убыванию вы уже видели в главе 3, с объектами всё то же самое. Вместо `lambda t: (t.priority, t.title)` можно написать `operator.attrgetter("priority", "title")`: результат тот же, а читается как «по атрибутам priority и title».

Как выбрать между `__lt__` и `key`? Спросите себя: есть ли у этих объектов один порядок, который все понимают одинаково?

| Объекты | Естественный порядок | Что делать |
|---|---|---|
| номера версий `1.9.0`, `1.10.0` | да, по числам | `__lt__` в классе |
| размеры одежды `S`, `M`, `L` | да, от меньшего к большему | `__lt__` в классе |
| суммы денег | да, по величине | `__lt__` в классе |
| задачи | нет: по приоритету, сроку, названию | `key` в каждой сортировке |
| книги | нет: по году, автору, названию | `key` в каждой сортировке |

Если `__lt__` у задач сравнивает приоритеты, то `max(tasks)` вернёт самую неважную задачу, и через месяц никто не вспомнит, почему. С `max(tasks, key=lambda t: t.priority)` намерение видно в самой строке. Сомневаетесь — берите `key`.

## total_ordering: остальные сравнения бесплатно
Одного `__lt__` хватает сортировке, но не людям: `size <= other` без метода `__le__` даст `TypeError: '<=' not supported between instances…`. Писать все четыре метода (`<`, `<=`, `>`, `>=`) вручную долго и легко ошибиться. Декоратор `functools.total_ordering` достроит недостающие из `__eq__` и `__lt__`:

```python
from functools import total_ordering

@total_ordering
class Size:
    ORDER = ["XS", "S", "M", "L", "XL"]

    def __init__(self, label):
        self.label = label

    def __repr__(self):
        return self.label

    def __eq__(self, other):
        if not isinstance(other, Size):
            return NotImplemented
        return self.label == other.label

    def __lt__(self, other):
        if not isinstance(other, Size):
            return NotImplemented
        return self.ORDER.index(self.label) < self.ORDER.index(other.label)

sizes = [Size("L"), Size("XS"), Size("M")]
print(sorted(sizes))
print(Size("M") <= Size("M"), Size("XL") >= Size("S"), Size("S") > Size("L"))
print(max(sizes), min(sizes))
```

Размеры одежды — хороший пример естественного порядка: он один и всем понятен. Список `ORDER` — атрибут класса из урока про атрибуты: он общий для всех размеров, и `__lt__` сравнивает позиции в нём. Декоратор дописал методы по простым правилам: `a <= b` — это «`a < b` или `a == b`», `a >= b` — «не `a < b`», `a > b` — «не `a < b` и не `a == b`».

:::trap Сравнение с чужим типом
`__lt__` из примера сломается на `Task("a", 1) < 5`: у числа нет `priority`, и вылетит
`AttributeError`. Как и в `__eq__`, для чужого типа возвращайте `NotImplemented` — тогда
Python выдаст понятную ошибку `TypeError: '<' not supported between instances of 'Task' and 'int'`.
:::

## Равенство и порядок — разные вопросы
У двух задач с одинаковым приоритетом ни одна не меньше другой. Для сортировки они равноправны, и она оставляет их в исходном порядке: сортировка в Python устойчивая. Но это не значит, что задачи равны: «почта» и «звонок» — разные дела. Поэтому Python не выводит `==` из `<`, это отдельный метод `__eq__`. Если сделать `__eq__` по приоритету, то `Task("почта", 2) == Task("звонок", 2)` вернёт `True`, и `tasks.remove(Task("почта", 2))` может удалить звонок: `remove` ищет первый равный элемент.

Отсюда же самая коварная ошибка в `__lt__`: написать `<=` вместо `<`. Сортировка продолжит работать, но для равных элементов ответ «меньше» станет «да» в обе стороны, и устойчивость сломается. В нашей проверке четыре элемента `a`, `b`, `c` (приоритет 1) и `d` (приоритет 0) с таким методом встали как `[d, c, b, a]`: равные элементы перевернулись. `min` и `max` при этом указали на один и тот же элемент. Метод «меньше» должен отвечать строго.

## Сортировка в Django: order_by вместо sorted
У моделей Django нет `__lt__`, и `sorted(Book.objects.all())` закончится знакомым `TypeError: '<' not supported between instances of 'Book' and 'Book'`. Порядок записей задают по-другому. Естественный порядок модели пишут в `class Meta`: `ordering = ["-year", "title"]`, и все запросы без явного порядка будут сортироваться так. Разовый порядок задаёт `order_by`:

```python static
Book.objects.order_by("-year", "title")
# SQL для приложения library (начало запроса сокращено):
# ... ORDER BY "library_book"."year" DESC, "library_book"."title" ASC
```

Это та же пара «естественный порядок / разовый», что `__lt__` и `key`, только сортирует база данных. Минус перед именем поля значит «по убыванию» и, в отличие от минуса в ключе Python, работает и для строк. Почему не `sorted(qs, key=...)`? Он загрузит в память все строки таблицы, а база данных отсортирует по индексу и вернёт только нужные: `order_by(...)[:10]` превращается в `ORDER BY ... LIMIT 10`. Сортировать в Python имеет смысл небольшие списки и значения, которых нет в базе, например результат `@property` из следующего урока.

## Частые ошибки
- **`<=` вместо `<` в `__lt__`.** Ломает устойчивость сортировки и `min`/`max` для равных элементов.
- **Числа в строках.** `sorted(["10", "9", "100"])` даёт `['10', '100', '9']`: строки сравниваются посимвольно. Нужен `key=int` или класс вроде `Version` из упражнения ниже.
- **`tasks = tasks.sort()`.** `sort` сортирует на месте и возвращает `None`, после такой строки списка больше нет.
- **Смешанные типы.** `sorted([1, "2"])` даёт `TypeError: '<' not supported between instances of 'str' and 'int'`: Python 3 не сравнивает числа со строками.
- **`__lt__` там, где порядка нет.** Если объекты сортируют то так, то эдак, естественного порядка у них нет: передавайте `key`.

:::think Почему сортировке хватает одного вопроса «меньше ли?», а равенство всё равно задают отдельно?
Чтобы расставить элементы, достаточно для любой пары знать, кто из них раньше. Если ни `a < b`, ни `b < a`, элементы для сортировки равноправны, и она оставит их как были. Но «равноправны в очереди» не значит «одинаковые»: две задачи с одним приоритетом остаются разными задачами. Если бы `==` выводился из `<`, поиск в списке, удаление и проверка `in` путали бы разные объекты. Поэтому порядок (`__lt__`) и равенство (`__eq__`) — два разных вопроса, и у каждого свой метод.
:::

```exercise
id: version-sort
type: code
title: Номера версий
prompt: |
  Строки версий сортируются неправильно: `"1.10.0" < "1.9.0"`, потому что строки
  сравниваются посимвольно. Допишите класс `Version`:

  - в `__init__` сохраните кортеж чисел `parts`: `Version("1.10.2").parts == (1, 10, 2)`;
  - `__eq__` и `__lt__` сравнивают версии по `parts`.

  Тогда `sorted()` расставит версии правильно.
starter: |
  class Version:
      def __init__(self, text):
          self.text = text
          self.parts = ...

      def __repr__(self):
          return f"Version({self.text!r})"
solution: |
  class Version:
      def __init__(self, text):
          self.text = text
          self.parts = tuple(int(part) for part in text.split("."))

      def __repr__(self):
          return f"Version({self.text!r})"

      def __eq__(self, other):
          if not isinstance(other, Version):
              return NotImplemented
          return self.parts == other.parts

      def __lt__(self, other):
          if not isinstance(other, Version):
              return NotImplemented
          return self.parts < other.parts
check: |
  v = Version("1.10.2")
  assert v.parts == (1, 10, 2), f"Version('1.10.2').parts: ожидали (1, 10, 2), получили {v.parts!r}"
  texts = ["1.10.0", "1.2.0", "1.9.3", "0.9.9", "1.9.10"]
  result = [x.text for x in sorted(Version(t) for t in texts)]
  expected = ["0.9.9", "1.2.0", "1.9.3", "1.9.10", "1.10.0"]
  assert result == expected, f"sorted: ожидали {expected}, получили {result}"
  assert Version("2.0.0") == Version("2.0.0"), "Одинаковые версии должны быть равны"
  assert Version("1.0.0") != Version("1.0.1"), "Разные версии не должны быть равны"
  assert Version("1.9.0") < Version("1.10.0"), "1.9.0 должна быть меньше 1.10.0"
  newest = max(Version(t) for t in texts)
  assert newest.text == "1.10.0", f"max: ожидали 1.10.0, получили {newest.text}"
hints:
  - "Разбейте строку по точке (`text.split(\".\")`) и превратите каждую часть в `int`."
  - "Кортежи чисел уже сравниваются как надо: `(1, 9, 0) < (1, 10, 0)`. Осталось сравнить `self.parts` и `other.parts`."
  - "`self.parts = tuple(int(part) for part in text.split(\".\"))`, `__lt__`: `return self.parts < other.parts`, `__eq__` — аналогично через `==`."
explain: |
  Строки сравниваются посимвольно, и `"1" < "9"` решает дело раньше, чем дойдёт до
  «десяти». Кортежи чисел сравниваются поэлементно как числа: `(1, 9) < (1, 10)`.
  `sorted` и `max` пользуются только `__lt__`, а `!=` Python выводит из `__eq__` сам.
```

```exercise
id: predict-sort-key
type: predict
title: Порядок задач
prompt: Что напечатает этот код?
code: |
  class Task:
      def __init__(self, title, priority):
          self.title = title
          self.priority = priority

      def __repr__(self):
          return self.title

      def __lt__(self, other):
          return self.priority < other.priority

  tasks = [Task("почта", 2), Task("отчёт", 1), Task("звонок", 2), Task("обед", 3)]
  print(sorted(tasks))
  print(sorted(tasks, key=lambda t: t.title))
  print(sorted(tasks, key=lambda t: (-t.priority, t.title)))
  print(max(tasks), min(tasks))
answer: |
  [отчёт, почта, звонок, обед]
  [звонок, обед, отчёт, почта]
  [обед, звонок, почта, отчёт]
  обед отчёт
explain: |
  Без `key` работает `__lt__`: по приоритету. У «почты» и «звонка» он одинаковый, и сортировка
  устойчивая — они остаются в исходном порядке. `key` важнее `__lt__`: во второй строке —
  по алфавиту. В третьей кортеж: сначала по убыванию приоритета, при равенстве — по названию.
  `max` работает и без `__gt__`: Python переворачивает сравнение.
```

```exercise
id: predict-key-without-lt
type: predict
title: Коробки без сравнения
prompt: Что напечатает этот код?
code: |
  class Box:
      def __init__(self, size):
          self.size = size

      def __repr__(self):
          return f"Box({self.size})"

  boxes = [Box(3), Box(1), Box(2)]
  print(sorted(boxes, key=lambda b: b.size))
  print(max(boxes, key=lambda b: b.size))
  try:
      print(sorted(boxes))
  except TypeError:
      print("TypeError")
answer: |
  [Box(1), Box(2), Box(3)]
  Box(3)
  TypeError
explain: |
  С `key` сортировка и `max` сравнивают числа-ключи, а сами коробки им сравнивать не нужно. Без `key` Python должен сравнить коробки через `<`, а метода `__lt__` в классе нет: `TypeError`.
```

## Итог
- `sorted`, `min`, `max`, `heapq`, `bisect` спрашивают только «меньше ли?», то есть вызывают `__lt__`; `max` переворачивает вопрос.
- `key=` важнее `__lt__`: им задают разовый порядок; кортеж в ключе — сортировка по нескольким полям.
- `__lt__` пишут, когда у объектов есть один естественный порядок; `total_ordering` достроит `<=`, `>`, `>=`.
- Порядок и равенство — разные методы; в `__lt__` строгое `<`, для чужих типов `NotImplemented`.
- В Django порядок задают `Meta.ordering` и `order_by`: сортирует база, а не Python.

# @property и приватность {#property}

## Зачем это
Цена товара не может быть отрицательной. Пока цена — обычный атрибут, это правило держится только на внимательности: любая строка кода может написать `tea.price = -5`, и Python не возразит. Ошибка проявится далеко от места, где её сделали: в сумме заказа, в отчёте, в письме покупателю. Хочется, чтобы проверка жила в одном месте, в самом классе, и срабатывала при любом изменении цены. Ещё хочется, чтобы «цена с НДС» считалась сама и никогда не расходилась с ценой. В JS для этого есть `get` и `set`, в Python `@property`.

## Пример руками: атрибут, который ничего не проверяет
```python
class Product:
    def __init__(self, title, price):
        self.title = title
        self.price = price

tea = Product("Чай", 150)
tea.price = -5          # опечатка в форме или ошибка в коде
print(tea.price * 3)    # корзина из трёх пачек
```

Корзина стоит −15 рублей, и никто не заметил. Перепишем цену свойством.

## Как это устроено
`@property` превращает метод в атрибут: обращение `p.price_with_vat` вызывает метод без скобок. Сеттер добавляют декоратором `@имя.setter`, и тогда присваивание `p.price = ...` тоже вызывает метод.

```vs
python: |
  class Product:
      def __init__(self, title, price):
          self.title = title
          self.price = price          # пройдёт через сеттер ниже

      @property
      def price(self):
          return self._price

      @price.setter
      def price(self, value):
          if value < 0:
              raise ValueError("Цена не может быть отрицательной")
          self._price = value

      @property
      def price_with_vat(self):
          return round(self.price * 1.2, 2)

  tea = Product("Чай", 150)
  tea.price = 200
  print(tea.price, tea.price_with_vat)
js: |
  class Product {
    #price;
    constructor(title, price) {
      this.title = title;
      this.price = price;
    }
    get price() { return this.#price; }
    set price(value) {
      if (value < 0) throw new RangeError("Цена не может быть отрицательной");
      this.#price = value;
    }
    get priceWithVat() {
      return Math.round(this.price * 1.2 * 100) / 100;
    }
  }
note: |
  `@property` — это `get`, `@price.setter` — `set`. Само значение хранят в атрибуте с
  подчёркиванием `_price`, чтобы не зациклиться. Свойство без сеттера доступно только для
  чтения: `tea.price_with_vat = 1` даст `AttributeError`.
```

Проследим, какие строки что вызывают:

| Строка | Что находит Python | Что происходит |
|---|---|---|
| `self.price = price` в `__init__` | в классе `price` — свойство с сеттером | сеттер: проверка, затем `self._price = 150` |
| `tea.price = 200` | то же свойство | сеттер: проверка, `self._price = 200` |
| `tea.price` | свойство | геттер: возвращает `self._price`, то есть 200 |
| `tea.price_with_vat` | свойство без сеттера | геттер считает `round(200 * 1.2, 2)` и возвращает `240.0` |
| `tea.price_with_vat = 1` | свойство без сеттера | `AttributeError: property 'price_with_vat' of 'Product' object has no setter` |
| `tea.price = -5` | свойство с сеттером | сеттер бросает `ValueError`, старая цена 200 остаётся |

В словаре объекта после этого лежат `{'title': 'Чай', '_price': 200}`, а `price` там нет: свойство живёт в классе. Обычно чтение атрибута начинается с объекта, а потом идёт в класс (урок про атрибуты). Для свойств порядок обратный: если в классе есть свойство с таким именем, оно перехватывает и чтение, и присваивание, ещё до словаря объекта. Поэтому проверку проходит даже присваивание в `__init__`: одна проверка защищает и создание товара, и каждое изменение.

## Почему значение лежит в _price
Значение нужно где-то хранить, и под своим же именем хранить его нельзя. Если геттер напишет `return self.price`, то `self.price` снова вызовет геттер, тот снова `self.price`, и так тысячу раз, пока Python не остановит это: `RecursionError: maximum recursion depth exceeded`. С сеттером то же самое: `self.price = value` внутри сеттера вызывает сеттер. Поэтому значение кладут в атрибут с другим именем, по соглашению с подчёркиванием: `_price`. Под этим именем свойства нет, и Python просто пишет в словарь объекта.

## Начните с обычного атрибута
Python-стиль: начинайте с обычных публичных атрибутов. Понадобилась проверка или вычисление — превратите атрибут в свойство, и внешний код не изменится: `p.price` как был, так и остался. Первая версия класса выше (без проверок) и вторая (со свойством) снаружи выглядят одинаково: `tea.price = 200`, `print(tea.price)`. Весь код, который уже пользуется классом, продолжит работать.

В Java так нельзя, поэтому там с первого дня пишут `getPrice()` и `setPrice()` «на всякий случай»: вдруг понадобится проверка, а менять сотню вызовов `tea.price` на методы будет поздно. В Python эта страховка не нужна, свойство добавляется потом без единой правки снаружи. Поэтому методы `get_price()` / `set_price()` в Python-коде выглядят чужеродно.

## Вычисляемые свойства и cached_property
Свойство без сеттера, вроде `price_with_vat`, пересчитывается при каждом обращении. Это его главное достоинство: значение не может устареть, потому что его нигде не хранят. Поменяли цену, и цена с НДС уже новая.

Но если вычисление дорогое (сумма по миллиону строк, запрос к базе), пересчитывать его при каждом обращении жалко. Для этого есть `functools.cached_property`: посчитать один раз и запомнить.

```python
from functools import cached_property

class Report:
    def __init__(self, rows):
        self.rows = rows

    @cached_property
    def total(self):
        print("считаем...")
        return sum(self.rows)

r = Report([1, 2, 3])
print(r.total)
print(r.total)
print(r.__dict__)
r.rows.append(10)
print(r.total)          # устарело: 10 не учтено
del r.total             # сбросили запомненное
print(r.total)
```

Первое обращение вызывает метод и кладёт результат в словарь объекта под тем же именем `total`. Второе обращение находит его в словаре и метод не вызывает: «считаем...» напечатано один раз. Цена этого — устаревание: после `append` сумма осталась 6, пока запомненное значение не удалили через `del`. Поэтому `cached_property` берут для данных, которые после создания объекта не меняются. В Django есть свой `django.utils.functional.cached_property`, он встречается в коде самого фреймворка и работает так же.

## Приватность: соглашения вместо замков
В Python нет настоящих приватных атрибутов, есть соглашения:

```python
class Account:
    def __init__(self, owner):
        self.owner = owner      # публичный
        self._balance = 0       # «внутренний»: снаружи трогать не принято
        self.__history = []     # имя будет искажено

acc = Account("Аня")
print(acc.__dict__)
print(acc._balance)             # работает: это только соглашение
print(acc._Account__history)    # и это работает: искажение — не защита
```

- `_name` — «внутреннее, не для внешнего кода». Python ничего не запрещает, но редакторы и линтеры предупредят, а коллеги поймут намёк.
- `__name` — Python переименует атрибут в `_Класс__name` (name mangling). Это видно в `acc.__dict__`: там лежит `_Account__history`. Снаружи `acc.__history` не сработает (`AttributeError`), но полное имя доступно любому.

Зачем тогда искажение? Чтобы родитель и потомок случайно не затёрли атрибуты друг друга:

```python
class Base:
    def __init__(self):
        self.__id = "base"

    def base_id(self):
        return self.__id

class Child(Base):
    def __init__(self):
        super().__init__()
        self.__id = "child"     # своё поле с тем же именем

c = Child()
print(c.__dict__)
print(c.base_id())
```

Оба класса написали `self.__id`, но Python превратил это в два разных атрибута: `_Base__id` и `_Child__id`. Метод родителя по-прежнему видит своё значение. С одним подчёркиванием потомок перезаписал бы поле родителя, и `base_id()` вернул бы `"child"`. Двойное подчёркивание нужно редко, в основном авторам библиотек, чьи классы наследуют незнакомые им люди. В обычном коде хватает одного.

В JS `#private` недоступен снаружи на уровне языка. В Python принято доверять: «все мы здесь взрослые люди» (we are all consenting adults here).

## @property в Django
Свойства в моделях встречаются постоянно:

```python static
class Loan(models.Model):
    title = models.CharField(max_length=200)
    due = models.DateTimeField()

    @property
    def is_overdue(self):
        return self.due < timezone.now()
```

`loan.is_overdue` работает в коде, в шаблоне (`{{ loan.is_overdue }}`) и в списке админки (`list_display = ["title", "is_overdue"]`). Но в запросе его нет: `Loan.objects.filter(is_overdue=True)` даёт `FieldError: Cannot resolve keyword 'is_overdue' into field. Choices are: due, id, title` (проверено на Django 6.1). Свойство вычисляет Python для каждого объекта, а база данных знает только столбцы. Отфильтровать просроченные можно условием на столбец: `Loan.objects.filter(due__lt=timezone.now())`. Правило: свойство для показа одного объекта, условие в запросе для отбора.

## Частые ошибки
- **Геттер читает сам себя.** `return self.price` внутри свойства `price` даёт `RecursionError`; храните значение в `_price`.
- **Скобки после свойства.** `tea.price()` вызывает геттер, получает число и пытается вызвать его: `TypeError: 'int' object is not callable`.
- **Сеттер под другим именем.** `@price.setter def set_price(...)` создаёт новое свойство `set_price`, а `price` остаётся только для чтения: `AttributeError: property 'price' of '...' object has no setter`. Имя метода сеттера должно совпадать с именем свойства.
- **Тяжёлая работа в свойстве.** Свойство выглядит как дешёвое поле, его вызывают в циклах и шаблонах. Если оно делает запрос к базе, страница со списком из ста объектов сделает сто запросов.
- **Геттеры и сеттеры «на всякий случай».** `get_price()` и `set_price()` без нужды; в Python свойство добавляется потом.

:::think Почему Python позволяет прочитать `acc._balance` снаружи, если атрибут «внутренний»?
Потому что язык рассчитывает на договорённость, а не на запрет. Подчёркивание предупреждает: «это детали устройства, они могут поменяться, не опирайтесь на них». Но иногда заглянуть внутрь нужно: в тесте, при отладке, в наследнике. Жёсткий замок мешал бы именно в этих случаях, а от злого умысла внутри одной программы он всё равно не защищает. Защиту данных от пользователей делают на другом уровне: проверками на сервере и правами доступа, а не модификаторами в классах.
:::

```exercise
id: rating-property
type: code
title: Оценка книги
prompt: |
  Напишите класс `Rating` для оценки книги от 1 до 5 звёзд:

  - `Rating(stars)`; свойство `stars` можно читать и менять, но только на целое от 1 до 5 —
    иначе `ValueError` (и при создании, и при изменении). Хранить значение — в `_stars`;
  - свойство только для чтения `label` возвращает звёзды: для 3 — `"★★★☆☆"`.
starter: |
  class Rating:
      def __init__(self, stars):
          self.stars = stars
solution: |
  class Rating:
      def __init__(self, stars):
          self.stars = stars

      @property
      def stars(self):
          return self._stars

      @stars.setter
      def stars(self, value):
          if value not in (1, 2, 3, 4, 5):
              raise ValueError(f"Оценка должна быть от 1 до 5, а не {value!r}")
          self._stars = value

      @property
      def label(self):
          return "★" * self.stars + "☆" * (5 - self.stars)
check: |
  r = Rating(3)
  assert r.stars == 3, f"Rating(3).stars: ожидали 3, получили {r.stars!r}"
  assert getattr(r, "label", None) == "★★★☆☆", f"Rating(3).label: ожидали '★★★☆☆', получили {getattr(r, 'label', None)!r}"
  r.stars = 5
  assert r.label == "★★★★★", f"После stars = 5 ожидали '★★★★★', получили {r.label!r}"
  for bad in (0, 6, -1):
      try:
          r.stars = bad
      except ValueError:
          pass
      else:
          raise AssertionError(f"stars = {bad} должно вызывать ValueError")
  assert r.stars == 5, f"После неудачной попытки оценка должна остаться 5, а она {r.stars!r}"
  try:
      Rating(10)
  except ValueError:
      pass
  else:
      raise AssertionError("Rating(10) должен вызывать ValueError: проверка нужна и при создании")
  try:
      r.label = "★"
  except AttributeError:
      pass
  else:
      raise AssertionError("label должен быть только для чтения: присваивание должно вызывать AttributeError")
  assert "_stars" in vars(r), "Храните значение в атрибуте _stars"
hints:
  - "Нужны два свойства: `stars` с сеттером и `label` без сеттера."
  - "Если в `__init__` написать `self.stars = stars`, значение пройдёт через сеттер — проверка сработает и при создании."
  - "`@property def stars(self): return self._stars`, `@stars.setter def stars(self, value):` — проверка, затем `self._stars = value`; `label`: `\"★\" * self.stars + \"☆\" * (5 - self.stars)`."
explain: |
  Присваивание `self.stars = ...` в `__init__` идёт через сеттер, поэтому одна проверка
  защищает и создание, и изменение. Само значение лежит в `_stars`, а `label` вычисляется
  при каждом обращении и не может разойтись с оценкой.
```

```exercise
id: quiz-private
type: quiz
title: _balance и #balance
prompt: Чем атрибут `self._balance` в Python отличается от поля `#balance` в JavaScript?
options:
  - "_balance — только соглашение: снаружи прочитать и изменить можно, но не принято; #balance недоступен снаружи на уровне языка"
  - "Ничем: оба недоступны снаружи класса"
  - "_balance недоступен снаружи, а #balance — доступен"
  - "_balance нельзя изменить после создания объекта"
answer: 0
explain: |
  Одно подчёркивание — договорённость между людьми, Python её не проверяет. Даже два
  подчёркивания лишь переименовывают атрибут в `_Класс__имя`. Настоящей приватности,
  как у `#` в JS, в Python нет.
```

```exercise
id: predict-square-area
type: predict
title: Свойство пересчитывается
prompt: Что напечатает этот код?
code: |
  class Square:
      def __init__(self, side):
          self.side = side

      @property
      def area(self):
          return self.side * self.side

  sq = Square(2)
  print(sq.area)
  sq.side = 5
  print(sq.area)
  print("area" in sq.__dict__)
answer: |
  4
  25
  False
explain: |
  Свойство `area` не хранит значение, а считает его при каждом обращении, поэтому после изменения стороны площадь уже новая. В словаре объекта лежит только `side`: свойство живёт в классе.
```

## Итог
- `@property` — геттер без скобок, `@имя.setter` — проверка при каждом присваивании, в том числе в `__init__`; значение храните в `_имя`.
- Свойство в классе перехватывает и чтение, и запись раньше словаря объекта; без сеттера оно только для чтения.
- Начинайте с обычных атрибутов: свойство добавляется потом, внешний код не меняется. `cached_property` считает один раз и может устареть.
- `_name` — «внутреннее» по соглашению, `__name` — искажение имени против случайных совпадений в наследниках.
- В Django свойство работает в коде, шаблонах и админке, но не в `filter`: фильтруют условиями на столбцы.
# @classmethod и @staticmethod {#classmethod}

## Зачем это
Книги приходят в программу в разном виде: строкой из CSV-файла, словарём из JSON, полями из формы. А `__init__` принимает готовые значения: название, автора, год. Можно научить `__init__` разбирать все форматы (если пришла строка, режем её, если словарь, достаём ключи), но тогда он превратится в клубок условий, и уже не понять, какие параметры он ждёт. Удобнее оставить `__init__` простым, а для каждого формата сделать свой именованный вход: `Book.from_line(...)`, `Book.from_dict(...)`. Это альтернативные конструкторы, и пишут их через `@classmethod`.

Бывает и обратное: функция по смыслу относится к классу (проверить год издания, очистить строку), но ей не нужен ни объект, ни класс. Такую функцию можно положить в класс через `@staticmethod`.

## Три вида методов
| Вид | Первый параметр | Как вызывают | Для чего |
|---|---|---|---|
| обычный метод | `self` — объект | `book.describe()` | работа с данными конкретного объекта |
| `@classmethod` | `cls` — класс | `Book.from_line(...)` | альтернативные конструкторы, работа с атрибутами класса |
| `@staticmethod` | нет | `Book.is_valid_year(1965)` | вспомогательная функция, которой не нужны ни объект, ни класс |

Имя `cls` — такое же соглашение, как `self`: это обычный параметр, просто все пишут именно так. Слово `class` занято языком, поэтому и не `class`.

```vs
python: |
  class Book:
      def __init__(self, title, author, year):
          self.title = title
          self.author = author
          self.year = year

      @classmethod
      def from_line(cls, line):
          title, author, year = line.split(";")
          return cls(title.strip(), author.strip(), int(year))

      @staticmethod
      def is_valid_year(year):
          return 1450 <= year <= 2100

      def __repr__(self):
          return f"{type(self).__name__}({self.title!r}, {self.year})"

  class Ebook(Book):
      pass

  print(Book.from_line("Дюна; Фрэнк Герберт; 1965"))
  print(Ebook.from_line("Солярис; Станислав Лем; 1961"))
  print(Book.is_valid_year(1965))
js: |
  class Book {
    constructor(title, author, year) {
      Object.assign(this, { title, author, year });
    }

    static fromLine(line) {
      const [title, author, year] = line.split(";").map((s) => s.trim());
      return new this(title, author, Number(year));
    }

    static isValidYear(year) {
      return year >= 1450 && year <= 2100;
    }
  }

  class Ebook extends Book {}
  Ebook.fromLine("Солярис; Станислав Лем; 1961"); // объект Ebook
note: |
  В JS оба случая — `static`, а внутри статического метода `this` указывает на класс.
  Python разделяет их явно: `@classmethod` получает класс в `cls` (как `this` в static),
  `@staticmethod` не получает ничего. Благодаря `cls` метод работает и в наследниках:
  `Ebook.from_line(...)` создаёт `Ebook`, а не `Book`.
```

## Пример руками: откуда берётся cls
Проследим вызов `Ebook.from_line("Солярис; Станислав Лем; 1961")` из примера выше:

| Шаг | Что происходит |
|---|---|
| 1 | Python ищет `from_line` у `Ebook`, не находит и идёт к родителю: находит у `Book` |
| 2 | метод помечен `@classmethod`, поэтому первым аргументом подставляется класс, **у которого вызвали** метод: `cls = Ebook` |
| 3 | `line.split(";")` даёт `["Солярис", " Станислав Лем", " 1961"]`, три части раскладываются по переменным |
| 4 | `cls(title.strip(), author.strip(), int(year))` — то же, что `Ebook("Солярис", "Станислав Лем", 1961)` |
| 5 | своего `__init__` у `Ebook` нет, работает `Book.__init__`, и получается объект класса `Ebook` |

`__repr__` в примере пишет `type(self).__name__`, поэтому видно, что второй объект действительно `Ebook`. Если бы внутри `from_line` стояло `Book(...)` вместо `cls(...)`, `Ebook.from_line` молча возвращал бы обычную `Book`: наследник потерял бы свой тип, и ошибку пришлось бы долго искать. `cls` делает метод честным для всех потомков.

## Без декоратора
Что будет, если забыть `@classmethod`?

```python
class Book:
    def __init__(self, title, year):
        self.title = title
        self.year = year

    def from_line(cls, line):          # забыли @classmethod
        title, year = line.split(";")
        return cls(title.strip(), int(year))

try:
    Book.from_line("Дюна; 1965")
except TypeError as error:
    print("TypeError:", error)
```

Руками: без декоратора это обычная функция в классе. При вызове через класс Python ничего не подставляет сам, и единственный аргумент, строка, попадает в первый параметр `cls`. Для `line` ничего не осталось: `TypeError: Book.from_line() missing 1 required positional argument: 'line'`. Та же ошибка с другой стороны — вызвать обычный метод через класс: `Book.describe()` скажет `missing 1 required positional argument: 'self'`. Декоратор как раз и говорит Python, что подставлять первым: объект, класс или ничего.

## Альтернативные конструкторы в стандартной библиотеке
Вы уже пользовались такими методами, не зная, как они устроены:

| Вызов | Что создаёт | Что напечатает `print` |
|---|---|---|
| `date.fromisoformat("2026-05-14")` | дату из строки | `2026-05-14` |
| `datetime.fromtimestamp(0, tz=UTC)` | момент времени из числа секунд | `1970-01-01 00:00:00+00:00` |
| `dict.fromkeys(["a", "b"], 0)` | словарь из списка ключей | `{'a': 0, 'b': 0}` |
| `int.from_bytes(b"\x01\x00", "big")` | число из байтов | `256` |

Общее у них соглашение об именах: `from` плюс источник. Встретив `Something.from_...`, можно сразу догадаться, что это способ создать объект из чего-то другого.

## from_dict: проверка на входе
Альтернативный конструктор — хорошее место для проверки внешних данных. Словарь из JSON может прийти без нужного ключа, а число в нём может оказаться строкой:

```python
class User:
    def __init__(self, name, age):
        self.name = name
        self.age = age

    def __repr__(self):
        return f"User({self.name!r}, {self.age})"

    @classmethod
    def from_dict(cls, data):
        missing = [key for key in ("name", "age") if key not in data]
        if missing:
            raise ValueError(f"не хватает полей: {', '.join(missing)}")
        return cls(data["name"], int(data["age"]))

print(User.from_dict({"name": "Аня", "age": "31"}))
try:
    User.from_dict({"name": "Аня"})
except ValueError as error:
    print("ValueError:", error)
```

`from_dict` работает как пропускной пункт: всё, что прошло через него, уже проверено и приведено к нужным типам, и остальной код класса может на это опираться. Ошибка при этом понятная («не хватает полей: age»), а не `KeyError: 'age'` где-то в глубине. В главе 13 то же самое за вас будут делать схемы Django Ninja.

## @staticmethod: функция, которая живёт в классе
```python
class Book:
    def __init__(self, title):
        self.title = title

    @staticmethod
    def clean(text):
        return text.strip().capitalize()

    @classmethod
    def from_raw(cls, raw):
        return cls(cls.clean(raw))

    def shout(self):
        return self.clean(self.title).upper()

b = Book.from_raw("  дюна ")
print(b.title, b.shout())
print(Book.clean("  солярис"))
```

`clean` не получает ни объекта, ни класса: это обычная функция, которая просто лежит в классе. Вызвать её можно через класс (`Book.clean`, `cls.clean`) и через объект (`self.clean`), результат одинаковый. Если внутри статического метода написать `self.title`, будет `NameError: name 'self' is not defined`: никакого `self` ему не передают.

Зачем вообще класть функцию в класс? Чтобы она лежала рядом с кодом, который ею пользуется, и находилась через `Book.` в подсказках редактора. Но в Python функция на уровне модуля — тоже нормальное решение, в отличие от Java, где всё обязано жить в классах.

:::tip Когда что
Нужен доступ к данным объекта — обычный метод. Нужно создать объект или прочитать атрибут
класса — `@classmethod`. Функция просто логически относится к классу — `@staticmethod`
(или обычная функция в модуле: в Python это тоже нормально).
:::

## В Django: методы класса, а не объекта
В Django вы постоянно обращаетесь к классу: `Book.objects.filter(...)`, `User.objects.create_user(...)`. `objects` — менеджер, он живёт на классе модели, а не на объекте, и через объект его не достать: `loan.objects` даёт `AttributeError: Manager isn't accessible via Loan instances` (проверено на Django 6.1). Логика та же, что у `@classmethod`: запрос «все книги 1965 года» относится ко всей таблице, то есть к классу, а не к одной книге-строке. Действия с одной записью (`book.save()`, `book.delete()`) — обычные методы объекта.

Сам Django тоже пользуется альтернативными конструкторами. Например, объекты моделей из строк базы данных он создаёт классовым методом `Model.from_db(...)`, и наследники моделей получают объекты своего класса как раз благодаря `cls`.

## Частые ошибки
- **Забыли `@classmethod`.** Строка попадает в `cls`, а для настоящего параметра ничего не остаётся: `missing 1 required positional argument`.
- **`Book(...)` вместо `cls(...)`.** Наследники получают объект родителя.
- **`self` в статическом методе.** `NameError`: статическому методу ничего не передают.
- **Разбор всех форматов в `__init__`.** Цепочка `if isinstance(data, str) ... elif isinstance(data, dict)` вместо отдельных `from_line` и `from_dict`.
- **Обычный метод через класс.** `Book.describe()` без объекта: `missing 1 required positional argument: 'self'`.

:::think Почему альтернативный конструктор делают методом класса, а не обычной функцией `book_from_line(line)` в модуле?
Обычная функция назвала бы класс по имени: `return Book(...)`. Тогда для `Ebook` пришлось бы писать вторую функцию, для `RareBook` третью. Классовый метод получает класс в момент вызова и один на всех создаёт объект нужного типа. Вторая причина практическая: все способы создать книгу видны в одном месте, через `Book.` в подсказках редактора, а не разбросаны по модулям.
:::

```exercise
id: timer-classmethod
type: code
title: Кухонный таймер
prompt: |
  Допишите класс `Timer`, который хранит длительность в секундах:

  - `@classmethod from_text(cls, text)` создаёт таймер из строки `"мм:сс"` или `"чч:мм:сс"`:
    `Timer.from_text("01:30").seconds == 90`, `Timer.from_text("1:02:03").seconds == 3723`;
  - `@staticmethod two_digits(n)` возвращает число двумя цифрами: `7` → `"07"`;
  - метод `__str__` уже написан и пользуется `two_digits`.

  Метод `from_text` должен работать и у наследников: `KitchenTimer.from_text(...)` создаёт `KitchenTimer`.
starter: |
  class Timer:
      def __init__(self, seconds):
          self.seconds = seconds

      def __str__(self):
          minutes, seconds = divmod(self.seconds, 60)
          return f"{self.two_digits(minutes)}:{self.two_digits(seconds)}"
solution: |
  class Timer:
      def __init__(self, seconds):
          self.seconds = seconds

      @classmethod
      def from_text(cls, text):
          total = 0
          for part in text.split(":"):
              total = total * 60 + int(part)
          return cls(total)

      @staticmethod
      def two_digits(n):
          return f"{n:02d}"

      def __str__(self):
          minutes, seconds = divmod(self.seconds, 60)
          return f"{self.two_digits(minutes)}:{self.two_digits(seconds)}"
check: |
  t = Timer.from_text("01:30")
  assert isinstance(t, Timer) and t.seconds == 90, f"Timer.from_text('01:30'): ожидали таймер на 90 секунд, получили {getattr(t, 'seconds', t)!r}"
  t = Timer.from_text("1:02:03")
  assert t.seconds == 3723, f"Timer.from_text('1:02:03'): ожидали 3723 секунды, получили {t.seconds!r}"
  assert Timer.from_text("00:05").seconds == 5, "Timer.from_text('00:05') — 5 секунд"
  assert Timer.two_digits(7) == "07" and Timer.two_digits(42) == "42", (
      f"two_digits(7) должно быть '07', а two_digits(42) — '42', получили {Timer.two_digits(7)!r} и {Timer.two_digits(42)!r}"
  )
  assert str(Timer(90)) == "01:30", f"str(Timer(90)): ожидали '01:30', получили {str(Timer(90))!r}"

  class KitchenTimer(Timer):
      pass

  k = KitchenTimer.from_text("00:10")
  assert type(k) is KitchenTimer, (
      f"KitchenTimer.from_text должен создавать KitchenTimer, а создал {type(k).__name__}: используйте cls(...) вместо Timer(...)"
  )
hints:
  - "`from_text` получает класс первым аргументом (`cls`) — создайте объект вызовом `cls(seconds)`."
  - "Разбейте строку по двоеточию. Удобный приём: идти по частям слева направо и делать `total = total * 60 + int(part)` — так работают и «мм:сс», и «чч:мм:сс»."
  - "`two_digits`: `return f\"{n:02d}\"` — формат `02d` дополняет число нулём слева до двух цифр."
explain: |
  `cls` — это класс, у которого вызвали метод, поэтому `KitchenTimer.from_text` создаёт
  `KitchenTimer`. Если написать внутри `Timer(...)`, наследник получил бы объект родителя.
  `two_digits` не нужен ни объект, ни класс — это обычная функция, которая просто живёт в классе.
```

```exercise
id: predict-cls
type: predict
title: Какой класс создан
prompt: Что напечатает этот код?
code: |
  class Shape:
      def __init__(self, name):
          self.name = name

      @classmethod
      def square(cls):
          return cls("квадрат")

  class Tile(Shape):
      pass

  a = Shape.square()
  b = Tile.square()
  print(type(a).__name__, a.name)
  print(type(b).__name__, b.name)
answer: |
  Shape квадрат
  Tile квадрат
explain: |
  `square` — метод класса, и в `cls` попадает тот класс, у которого его вызвали. Для `Tile.square()` это `Tile`, поэтому `cls("квадрат")` создаёт плитку, хотя сам метод написан в `Shape`.
```

```exercise
id: quiz-method-kind
type: quiz
title: Какой метод выбрать
prompt: Функция `is_valid_isbn(text)` проверяет, похожа ли строка на номер ISBN. Ей не нужны ни данные книги, ни класс `Book`. Как её лучше оформить?
options:
  - "Как @staticmethod в классе Book или как обычную функцию в модуле"
  - "Только как @classmethod: все функции, связанные с классом, получают cls"
  - "Как обычный метод с self: иначе её нельзя вызвать через объект"
  - "Внутри __init__, чтобы проверка шла при создании"
answer: 0
explain: |
  Функции не нужен ни объект, ни класс, значит, ей подходит `@staticmethod`, если хочется держать её рядом с классом, или обычная функция в модуле. `@classmethod` нужен, когда метод создаёт объекты или читает атрибуты класса, а статический метод тоже можно вызвать через объект.
```

## Итог
- Обычный метод получает объект (`self`), `@classmethod` — класс (`cls`), `@staticmethod` — ничего.
- `@classmethod` — для альтернативных конструкторов вроде `from_line` и `from_dict`; `cls(...)` вместо имени класса, и метод правильно работает в наследниках.
- Альтернативный конструктор — удобное место проверить внешние данные; имена по соглашению `from_...`.
- `@staticmethod` — функция, которая по смыслу живёт в классе; функция в модуле — тоже нормально.
- В Django запросы ко всей таблице идут через класс (`Book.objects`), действия с одной записью — через объект.

# dataclasses {#dataclasses}

## Зачем это
Многие классы просто хранят данные: книга, точка на карте, строка заказа, настройки. Для класса с четырьмя полями приходится писать `__init__` с четырьмя присваиваниями, `__repr__`, чтобы объект было видно при отладке, и `__eq__`, чтобы сравнивать по содержимому. Это два десятка строк шаблонного кода, и каждое новое поле нужно не забыть добавить в три места. Забыли в `__eq__`, и две разные книги вдруг стали «равны». Декоратор `@dataclass` из стандартной библиотеки пишет эти методы сам по одному списку полей.

## Пример: что написал декоратор
Поля перечисляют в теле класса с подсказками типов, теми же, что у функций в главе 4 (подробнее о подсказках в классах в следующем уроке).

```python
from dataclasses import dataclass, field

@dataclass
class Book:
    title: str
    author: str
    year: int | None = None
    tags: list[str] = field(default_factory=list)

    def is_classic(self):
        return self.year is not None and self.year < 1970

dune = Book("Дюна", "Фрэнк Герберт", 1965)
print(dune)
print(dune == Book("Дюна", "Фрэнк Герберт", 1965))
print(dune.is_classic())
dune.tags.append("фантастика")
print(Book("Солярис", "Станислав Лем").tags)
```

Что именно появилось в классе? Примерно то же, что пришлось бы написать руками:

```python static
class Book:
    def __init__(self, title: str, author: str, year: int | None = None,
                 tags: list[str] | None = None):
        self.title = title
        self.author = author
        self.year = year
        self.tags = tags if tags is not None else []   # новый список для каждой книги

    def __repr__(self):
        return f"Book(title={self.title!r}, author={self.author!r}, year={self.year!r}, tags={self.tags!r})"

    def __eq__(self, other):
        if other.__class__ is not self.__class__:
            return NotImplemented
        return (self.title, self.author, self.year, self.tags) == (
            other.title, other.author, other.year, other.tags)
```

Это не дословный код: настоящий `__init__` обходится без `None` и сам вызывает `list()` для каждой новой книги, но смысл тот же. Настоящую сигнатуру можно посмотреть:

```python
import inspect
from dataclasses import dataclass, field

@dataclass
class Book:
    title: str
    author: str
    year: int | None = None
    tags: list[str] = field(default_factory=list)

print(inspect.signature(Book))
```

`<factory>` и значит «значение по умолчанию создаётся заново при каждом вызове». Разберём руками `Book("Солярис", "Станислав Лем")`:

| Поле | Передано? | Значение |
|---|---|---|
| `title` | да, первым | `"Солярис"` |
| `author` | да, вторым | `"Станислав Лем"` |
| `year` | нет | `None` из значения по умолчанию |
| `tags` | нет | `default_factory` вызывает `list()` и даёт этой книге новый пустой список |

Поэтому «фантастика», добавленная в теги «Дюны», не появилась у «Соляриса». Это по-прежнему обычный класс: в нём можно писать свои методы (`is_classic`), свойства, классовые методы.

```vs
python: |
  from dataclasses import dataclass

  @dataclass
  class Point:
      x: int
      y: int

  a = Point(1, 2)
  print(a, a == Point(1, 2))
js: |
  const a = { x: 1, y: 2 };
  console.log(a, a === { x: 1, y: 2 }); // false: разные объекты

  // в TypeScript форму описывают отдельно:
  // type Point = { x: number; y: number };
note: |
  В JS для данных обычно берут литерал объекта, а сравнивать его приходится вручную или
  через библиотеку. dataclass объединяет описание формы (как `type` в TypeScript), создание
  объекта и сравнение по содержимому. Словари в Python тоже есть, но у dataclass есть имя
  класса, значения по умолчанию, понятный `repr` и подсказки в редакторе.
```

## Параметры декоратора и полей
Поведение настраивается параметрами:

- `field(default_factory=list)` — изменяемое значение по умолчанию, своё у каждого объекта.
- `@dataclass(frozen=True)` — объект нельзя изменить после создания (`FrozenInstanceError`). Зато он хешируемый: его можно положить в `set` и сделать ключом словаря.
- `@dataclass(order=True)` — добавляет `<`, `>` и остальные сравнения: поля сравниваются по порядку, как кортежи.
- `field(compare=False)` — поле не участвует в `==` и сортировке; `field(repr=False)` — не показывается в `repr` (удобно для паролей и токенов).
- `@dataclass(kw_only=True)` — все поля передаются только по имени.
- `@dataclass(slots=True)` — объект без словаря атрибутов, о нём ниже.

```python
from dataclasses import dataclass, field

@dataclass(order=True, frozen=True)
class Slot:
    day: int
    hour: int
    teacher: str = field(compare=False)

schedule = [Slot(2, 10, "Анна"), Slot(1, 18, "Борис"), Slot(1, 9, "Вера")]
print(sorted(schedule))
print(Slot(1, 9, "Вера") == Slot(1, 9, "Глеб"))
```

Руками: `order=True` сравнивает слоты как кортежи полей, участвующих в сравнении, то есть `(day, hour)`: `(2, 10)`, `(1, 18)`, `(1, 9)`. По первому числу вперёд выходят два слота первого дня, между ними решает час: 9 раньше 18. Учитель в сравнении не участвует, поэтому слоты Веры и Глеба в одно время «равны»: для расписания важно время, а не человек. Это тот же естественный порядок из урока о сортировке, только `__lt__` написал декоратор.

## Ловушки, от которых защищает dataclass
Помните общий список из урока про атрибуты класса? dataclass не даст на нём подорваться:

```python
from dataclasses import dataclass

try:
    @dataclass
    class Order:
        number: int
        items: list = []
except ValueError as error:
    print("ValueError:", error)
```

Сообщение `mutable default <class 'list'> for field items is not allowed: use default_factory` прямо говорит, что делать. Вторая ловушка — порядок полей. Поле без значения по умолчанию не может идти после поля со значением, как и параметры функции:

```python
from dataclasses import dataclass

try:
    @dataclass
    class Book:
        title: str
        year: int = 0
        author: str
except TypeError as error:
    print("TypeError:", error)

@dataclass(kw_only=True)
class Book2:
    title: str
    year: int = 0
    author: str

print(Book2(title="Дюна", author="Фрэнк Герберт"))
```

Ошибка `non-default argument 'author' follows default argument 'year'` возникает при создании класса, а не объекта: в `__init__` нельзя поставить обязательный параметр после необязательного. Решения два: переставить поля или сделать их только именованными через `kw_only=True`. Тогда порядок не важен, а вызовы читаются лучше.

## __post_init__: проверка после создания
dataclass пишет `__init__` сам, но иногда после присваиваний нужно что-то проверить или поправить. Для этого есть `__post_init__`: сгенерированный `__init__` вызывает его в самом конце.

```python
from dataclasses import dataclass

@dataclass
class Book:
    title: str
    year: int

    def __post_init__(self):
        self.title = self.title.strip()
        if self.year < 0:
            raise ValueError(f"год не может быть отрицательным: {self.year}")

print(Book("  Дюна ", 1965))
try:
    Book("Дюна", -5)
except ValueError as error:
    print("ValueError:", error)
```

## Вычисляемое поле: field(init=False) или @property
Иногда поле не передают, а вычисляют из других. Такое поле объявляют с `field(init=False)`: его нет среди параметров `__init__`, а значение кладёт `__post_init__`.

```python
from dataclasses import dataclass, field

@dataclass
class OrderLine:
    title: str
    price: int
    qty: int = 1
    total: int = field(init=False)

    def __post_init__(self):
        self.total = self.price * self.qty

line = OrderLine("Чай", 150, 3)
print(line)
line.qty = 5
print(line.total)       # всё ещё 450: поле посчитано один раз
```

Поле посчитано при создании и дальше живёт своей жизнью: после `line.qty = 5` сумма осталась 450. Это то же устаревание, что у `cached_property`. Если строку заказа меняют после создания, сумму лучше сделать свойством `@property def total(self)`, оно пересчитается при каждом обращении. Поле с `init=False` уместно в замороженных объектах или там, где значение нужно видеть в `repr` и `asdict`: свойства туда не попадают.

## slots=True и frozen: защита от опечаток и изменений
Обычный объект хранит атрибуты в словаре, поэтому опечатка `book.titel = "Дюна"` молча создаёт новый атрибут, а настоящий `title` остаётся старым. В dataclass опечатку не видно даже в `repr`: он показывает только объявленные поля. С `slots=True` словаря у объекта нет, места есть только под объявленные поля, и опечатка сразу становится ошибкой: `AttributeError: 'Book' object has no attribute 'titel' and no __dict__ for setting new attributes`. Заодно объект занимает меньше памяти: на нашей машине (CPython 3.14, 64 бита) книга с двумя полями заняла 48 байт против примерно 340 у обычной (объект плюс словарь). В тренажёре (32-битный Pyodide) числа другие, но соотношение похожее.

`frozen=True` запрещает присваивание полям, но заморозка неглубокая:

```python
from dataclasses import dataclass, field

@dataclass(frozen=True)
class Order:
    number: int
    items: list[str] = field(default_factory=list)

o = Order(1)
o.items.append("чай")       # список внутри по-прежнему изменяемый
print(o)
try:
    hash(o)
except TypeError as error:
    print("TypeError:", error)
```

Заменить `o.items` другим списком нельзя, а изменить сам список можно: заморожен объект, а не то, на что он ссылается. И хеш у такого объекта не посчитать, потому что внутри список. Для настоящей неизменяемости поля делают неизменяемыми: кортеж вместо списка, `frozenset` вместо множества.

## asdict и replace
Две функции из того же модуля пригодятся постоянно:

```python
import json
from dataclasses import dataclass, asdict, replace

@dataclass(frozen=True)
class Point:
    x: int
    y: int

p = Point(1, 2)
print(asdict(p))
print(json.dumps(asdict(p)))
print(replace(p, y=5), p)
```

`asdict` превращает объект в словарь, в том числе вложенные dataclass-объекты, и его можно отдать в `json.dumps`. `replace` создаёт копию с изменёнными полями: так «меняют» замороженные объекты, не трогая исходный.

:::note Это пригодится в Django
Модели Django выглядят похоже — поля объявлены в теле класса, остальное фреймворк
достраивает сам. Но это не dataclasses: там поля — объекты вроде `models.CharField(...)`.
А схемы Django Ninja (на основе pydantic) устроены почти как dataclass — с полями-подсказками типов.
:::

## Частые ошибки
- **`tags: list = []`.** dataclass не даст, нужен `field(default_factory=list)`.
- **Обязательное поле после необязательного.** Переставьте поля или включите `kw_only=True`.
- **Надежда на `frozen` для вложенных списков.** Заморозка неглубокая.
- **Надежда на проверку типов.** `Book("Дюна", year="давно")` создастся без ошибок: dataclass читает подсказки, но не проверяет их (об этом следующий урок).
- **dataclass вместо модели Django.** dataclass ничего не сохраняет в базу; для таблиц нужны модели.

:::think Когда хватит словаря, а когда стоит описать dataclass?
Словарь хорош для данных «в пути»: пришёл JSON, переложили, отдали дальше, ключи могут меняться. dataclass нужен, когда набор полей постоянный и данные живут в программе долго: у них есть имя, обязательные поля, значения по умолчанию, свои методы. Опечатку в `book["titel"]` словарь покажет только при запуске (`KeyError`), а `book.titel` редактор подчеркнёт ещё до запуска, потому что знает список полей. Хороший признак: если по коду гуляет словарь с одними и теми же пятью ключами, ему пора стать классом.
:::

````exercise
id: task-dataclass
type: code
title: Задачи в списке дел
prompt: |
  Опишите dataclass `Task` для списка дел:

  - поля по порядку: `priority: int`, `title: str`, `done: bool = False`,
    `tags: list[str]` — по умолчанию пустой список, свой у каждой задачи;
  - задачи сортируются по приоритету, при равном — по названию;
  - задачи равны, если у них одинаковые приоритет и название (`done` и `tags` не важны).

  ```python
  sorted([Task(2, "почта"), Task(1, "отчёт")])
  # [Task(priority=1, title='отчёт', done=False, tags=[]), Task(priority=2, ...)]
  ```
starter: |
  from dataclasses import dataclass, field

  @dataclass
  class Task:
      priority: int
      title: str
solution: |
  from dataclasses import dataclass, field

  @dataclass(order=True)
  class Task:
      priority: int
      title: str
      done: bool = field(default=False, compare=False)
      tags: list[str] = field(default_factory=list, compare=False)
check: |
  t = Task(2, "почта")
  assert repr(t) == "Task(priority=2, title='почта', done=False, tags=[])", (
      f"repr: ожидали \"Task(priority=2, title='почта', done=False, tags=[])\", получили {t!r}"
  )
  t.tags.append("работа")
  assert Task(3, "обед").tags == [], "У каждой задачи должен быть свой список tags: используйте field(default_factory=list)"
  tasks = [Task(2, "почта"), Task(1, "отчёт"), Task(2, "звонок"), Task(1, "бег", done=True)]
  result = [(x.priority, x.title) for x in sorted(tasks)]
  expected = [(1, "бег"), (1, "отчёт"), (2, "звонок"), (2, "почта")]
  assert result == expected, f"sorted: ожидали {expected}, получили {result}"
  assert Task(1, "бег", done=True) == Task(1, "бег"), "done не должен влиять на равенство: field(compare=False)"
  assert Task(1, "бег", tags=["спорт"]) == Task(1, "бег"), "tags не должны влиять на равенство"
  assert Task(1, "бег") != Task(2, "бег"), "Разный приоритет — разные задачи"
hints:
  - "Сортировку по полям включает `@dataclass(order=True)`: поля сравниваются по порядку, поэтому `priority` стоит первым."
  - "Чтобы поле не участвовало в сравнении, используйте `field(..., compare=False)`."
  - "`done: bool = field(default=False, compare=False)` и `tags: list[str] = field(default_factory=list, compare=False)`."
explain: |
  `order=True` сравнивает объекты как кортежи полей, участвующих в сравнении, — здесь
  `(priority, title)`. `compare=False` убирает `done` и `tags` и из `==`, и из сортировки.
  `default_factory=list` вызывает `list()` для каждой новой задачи, так что списки тегов
  не общие.
````

```exercise
id: predict-frozen
type: predict
title: Замороженная точка
prompt: Что напечатает этот код?
code: |
  from dataclasses import dataclass

  @dataclass(frozen=True)
  class Point:
      x: int
      y: int

  a = Point(1, 2)
  b = Point(1, 2)
  print(a == b, a is b)
  print(len({a, b}))
  print(a)
  try:
      a.x = 10
  except Exception as error:
      print(type(error).__name__)
answer: |
  True False
  1
  Point(x=1, y=2)
  FrozenInstanceError
explain: |
  dataclass сравнивает по содержимому, поэтому `a == b`, хотя это два разных объекта.
  `frozen=True` делает объект хешируемым, а равные объекты в множестве склеиваются в один.
  Изменить поле замороженного объекта нельзя — `FrozenInstanceError`.
```

```exercise
id: predict-default-factory
type: predict
title: Своя корзина у каждого
prompt: Что напечатает этот код?
code: |
  from dataclasses import dataclass, field

  @dataclass
  class Cart:
      owner: str
      items: list[str] = field(default_factory=list)

  a = Cart("Аня")
  b = Cart("Борис")
  a.items.append("чай")
  print(a)
  print(b.items)
  print(a == Cart("Аня", ["чай"]))
answer: |
  Cart(owner='Аня', items=['чай'])
  []
  True
explain: |
  `default_factory=list` создаёт новый список для каждой корзины, поэтому чай попал только к Ане. `repr` dataclass показывает имена полей, а `==` сравнивает поля по порядку: владелец и список товаров совпадают.
```

## Итог
- `@dataclass` пишет `__init__`, `__repr__` и `__eq__` по списку полей с подсказками; это обычный класс, в нём можно писать свои методы.
- Изменяемые значения по умолчанию — только через `field(default_factory=...)`; обязательные поля идут раньше необязательных или `kw_only=True`.
- `__post_init__` — проверка после создания; `slots=True` ловит опечатки в именах атрибутов.
- `frozen=True` — неизменяемый и хешируемый объект (заморозка неглубокая), `order=True` — сравнение по полям, `asdict` и `replace` — словарь и копия с изменениями.

# Подсказки типов в классах {#type-hints}

## Зачем это
В главе 4 подсказки типов стояли у функций. В классах они встречаются ещё чаще: на них построены dataclasses, схемы Django Ninja и pydantic. И здесь легко запутаться, потому что одна и та же запись `year: int` в одном месте лишь пометка для редактора, а в другом по ней работает код: строится `__init__`, проверяются данные из запроса. Этот урок о том, где подсказка просто подсказка, а где её кто-то читает, и кто именно.

## Формы подсказок
Коротко напомним формы подсказок и добавим те, что пригодятся с классами:

| Python | TypeScript | Смысл |
|---|---|---|
| `list[int]`, `dict[str, int]` | `number[]`, `Record<string, number>` | содержимое контейнеров |
| `tuple[str, int]` | `[string, number]` | кортеж фиксированной формы |
| `int \| None`, `Optional[int]` | `number \| null` | значение или `None` |
| `Any` (из `typing`) | `any` | что угодно |
| `Book`, `list[Book]` | `Book`, `Book[]` | свой класс — тоже тип |
| `Self` (из `typing`) | `this` | «объект этого же класса» |

`Optional[int]` — старая запись того же `int | None`, она часто встречается в чужом коде. Название обманчивое: `Optional` не значит «параметр можно не передавать», только «значение может быть `None`». Можно ли параметр не передавать, решает значение по умолчанию (`= None`), а не подсказка.

## Свой класс как тип
Свой класс указывают по имени. Внутри самого класса, пока он ещё не создан, раньше приходилось писать имя в кавычках (`-> "Book"`) или ставить в начале файла `from __future__ import annotations`. С Python 3.14 подсказки вычисляются лениво, только когда их кто-то попросит, и `-> Book` работает и так. В чужом коде вы встретите все три варианта, и все они значат одно и то же.

```python
from dataclasses import dataclass
from typing import Self

@dataclass
class Book:
    title: str
    year: int = 0

    @classmethod
    def untitled(cls) -> "Book":
        return cls("Без названия")

    def renamed(self, title: str) -> Self:
        return type(self)(title, self.year)

class Ebook(Book):
    pass

def newest(books: list[Book]) -> Book | None:
    return max(books, key=lambda b: b.year, default=None)

print(newest([Book("Дюна", 1965), Book("Солярис", 1961), Book.untitled()]))
print(newest([]))
print(Ebook("Дюна", 1965).renamed("Дюна. Мессия"))
```

Зачем `Self`, если можно написать `-> Book`? Посмотрите на последнюю строку: `renamed` у электронной книги вернул `Ebook`, потому что создаёт объект через `type(self)`. Подсказка `-> Book` сказала бы редактору «вернётся просто книга», и он перестал бы подсказывать методы `Ebook`. `Self` значит «вернётся объект того же класса, у которого вызвали метод», то есть ровно то, что делает код. `-> Book | None` у `newest` честно предупреждает: для пустого списка книги не будет, и вызывающий код должен это учесть.

## Подсказка в теле класса — не атрибут
В обычном классе запись `title: str` без значения ничего не создаёт:

```python
class Plain:
    title: str      # только подсказка: атрибута нет
    year: int = 0   # подсказка и атрибут класса

print(hasattr(Plain, "title"), Plain.year)
print(Plain.__annotations__)
```

Руками: строка `title: str` записывает в словарь `__annotations__` пару «title → str» и больше ничего. Строка `year: int = 0` делает две вещи: тоже пишет подсказку и создаёт атрибут класса со значением 0. dataclass же читает `__annotations__` и строит по нему поля и `__init__`. Это и есть ответ на вопрос «кто читает подсказки»: Python их только хранит, а пользуются ими библиотеки.

```vs
python: |
  from dataclasses import dataclass

  @dataclass
  class Book:
      title: str
      year: int | None = None

  print(Book.__annotations__)
  print(Book("Дюна", year="давно"))   # тип не проверяется
js: |
  interface Book {
    title: string;
    year?: number | null;
  }

  // интерфейс существует только при компиляции:
  // в работающем JS от него не остаётся ничего
  const book: Book = { title: "Дюна", year: 1965 };
note: |
  TypeScript стирает типы при сборке. Python, наоборот, хранит подсказки во время работы
  (`__annotations__`), и библиотеки могут их читать: dataclass строит по ним поля, pydantic
  и Django Ninja — проверку данных. Но сам Python их по-прежнему не проверяет: dataclass
  спокойно создал книгу с годом-строкой.
```

## Подсказки у атрибутов обычного класса
В обычном классе подсказки пишут у параметров `__init__`, а тип атрибута редактор выводит из присваивания: `self.owner = owner` с `owner: str` — значит, строка. Сложность одна: пустой контейнер. Из `self.items = []` нельзя понять, список чего это будет, и mypy так и говорит: `Need type annotation for "items" (hint: "items: list[<type>] = ...")`. Подсказку ставят прямо в присваивании:

```python static
class Cart:
    def __init__(self, owner: str) -> None:
        self.owner = owner
        self.items: list[str] = []

    def add(self, item: str) -> None:
        self.items.append(item)

cart = Cart("Аня")
cart.add(5)
# mypy: Argument 1 to "add" of "Cart" has incompatible type "int"; expected "str"  [arg-type]
```

`-> None` у `__init__` особенно важен, когда других параметров нет: `def __init__(self) -> None`. Функцию без единой подсказки mypy считает нетипизированной и её тело не проверяет вовсе.

## Кто проверяет подсказки
Проверяют подсказки два разных вида инструментов, и работают они в разное время.

**Статическая проверка, до запуска.** Программы mypy или pyright (она встроена в редактор VS Code через Pylance) читают код, не выполняя его, и сверяют типы:

```python static
from dataclasses import dataclass

@dataclass
class Book:
    title: str
    year: int | None = None

def find(books: list[Book], title: str) -> Book | None:
    for book in books:
        if book.title == title:
            return book
    return None

dune = find([Book("Дюна", 1965)], "Дюна")
print(dune.title)                       # строка 15
Book("Солярис", year="1961")            # строка 16
```

```text
$ mypy books.py
books.py:15: error: Item "None" of "Book | None" has no attribute "title"  [union-attr]
books.py:16: error: Argument "year" to "Book" has incompatible type "str"; expected "int | None"  [arg-type]
Found 2 errors in 1 file (checked 1 source file)
```

Это настоящий вывод mypy 2.4 (номера строк — по этому файлу). Первая ошибка ценная: `find` может вернуть `None`, а код сразу берёт `.title`. При запуске на этих данных всё сработает, книга найдётся, но в день, когда названия не окажется, программа упадёт с `AttributeError`. mypy нашёл это заранее. Исправление — проверка `if dune is not None:` перед обращением.

**Проверка во время работы.** Сам Python подсказки не проверяет: dataclass спокойно создаст книгу с годом-строкой. Проверку и преобразование данных по подсказкам делает библиотека pydantic, на ней построены схемы Django Ninja. В тренажёре этой главы pydantic не подключён, поэтому вот результат запуска на нашей машине (pydantic 2.14):

```python static
from pydantic import BaseModel, ValidationError

class BookIn(BaseModel):
    title: str
    year: int | None = None

print(BookIn(title="Дюна", year="1965").year)   # 1965 — строка превратилась в int

try:
    BookIn(title="Дюна", year="давно")
except ValidationError as error:
    print(error)
```

```text
1965
1 validation error for BookIn
year
  Input should be a valid integer, unable to parse string as an integer [type=int_parsing, input_value='давно', input_type=str]
    For further information visit https://errors.pydantic.dev/2.14/v/int_parsing
```

Строку `"1965"` pydantic превратил в число: из формы и из адресной строки всё приходит строками, и такое преобразование нужно постоянно. А `"давно"` числом стать не может, и ошибка точно говорит, какое поле и почему. Подсказка та же самая, `year: int | None`, но здесь по ней работает код.

:::trap Подсказка — не проверка
dataclass и обычные классы не превращают `"1965"` в число и не выбрасывают ошибку. Если
данные приходят снаружи (форма, JSON, файл), их проверяет код: вручную, через pydantic
или формы Django. Подсказки помогают редактору найти ошибку до запуска — и только.
:::

## TypedDict: форма словаря
Иногда данные остаются словарём (пришёл JSON, уходит JSON), но хочется, чтобы редактор знал его ключи. Для этого есть `TypedDict`:

```python static
from typing import TypedDict

class BookJSON(TypedDict):
    title: str
    year: int

data: BookJSON = {"title": "Дюна", "year": 1965}   # обычный dict
bad: BookJSON = {"title": "Дюна"}
# mypy: Missing key "year" for TypedDict "BookJSON"  [typeddict-item]
```

Во время работы это обычный словарь, `type(data)` — `dict`, и Python не возразит против `bad`. Проверку делает только mypy или редактор. Это ближайший аналог `interface` из TypeScript: описание формы без всякого кода во время работы.

## Подсказки в Django
Поля моделей Django — не подсказки, а объекты: `title = models.CharField(max_length=200)`. Django читает эти объекты и строит по ним таблицу, формы, админку. Поэтому редактору нужна помощь, чтобы понять, что `book.title` — строка: её дают пакеты django-stubs (о них в главе 4). А схемы Django Ninja — это модели pydantic, и там подсказки работают в полную силу:

```python static
from ninja import Schema

class BookOut(Schema):
    title: str
    year: int | None = None
```

По такой схеме Ninja проверит входящие данные, отдаст ответ в нужной форме и нарисует документацию API. Подробно об этом в главе 13.

## Частые ошибки
- **`Optional` как «необязательный параметр».** `Optional[int]` значит «может быть `None`». Чтобы параметр можно было не передавать, нужно значение по умолчанию.
- **Подсказка вместо атрибута.** `title: str` в теле обычного класса не создаёт атрибут, `Plain.title` даст `AttributeError`.
- **Подсказка вместо проверки.** Данные снаружи (форма, JSON, файл) проверяет код или pydantic, а не подсказки.
- **`-> Book` там, где вернётся наследник.** Для методов, возвращающих объект своего класса, есть `Self`.
- **Обращение к `Book | None` без проверки.** Ровно то, что ловит mypy: сначала `if book is not None`.

:::think Зачем Python хранит подсказки во время работы, если сам их не проверяет?
TypeScript стирает типы при сборке, потому что браузеру они не нужны. Python оставляет их в `__annotations__`, чтобы ими могли пользоваться библиотеки. Благодаря этому из одной записи `year: int | None = None` dataclass строит `__init__`, pydantic строит проверку данных, Ninja строит документацию API, а mypy и редактор находят ошибки до запуска. Сам Python в этой схеме просто склад: хранит подсказки и отдаёт их тем, кто спросит. Проверку он не делает, чтобы не замедлять каждый вызов функции.
:::

```exercise
id: predict-class-hints
type: predict
title: Подсказки в классах
prompt: Что напечатает этот код?
code: |
  from dataclasses import dataclass

  class Plain:
      title: str
      year: int = 0

  @dataclass
  class Book:
      title: str
      year: int = 0

  print(hasattr(Plain, "title"), Plain.year)
  print(list(Plain.__annotations__))
  b = Book("Дюна", year="1965")
  print(b.year + "!")
  print(Book.__annotations__["year"])
answer: |
  False 0
  ['title', 'year']
  1965!
  <class 'int'>
explain: |
  В обычном классе подсказка без значения не создаёт атрибут — она лишь записывается в
  `__annotations__`. dataclass строит поля по подсказкам, но типы не проверяет: `year`
  остался строкой, поэтому `+ "!"` склеил строки. Сама подсказка при этом — по-прежнему `int`.
```

```exercise
id: fill-hints
type: fill
title: Расставьте типы
prompt: |
  Заполните пропуски подсказками типов:

  - год книги может быть неизвестен;
  - `by_author` принимает список книг и возвращает словарь «автор → список названий».
starter: |
  from dataclasses import dataclass

  @dataclass
  class Book:
      title: str
      author: str
      year: ___ = None

  def by_author(books: ___) -> ___:
      result = {}
      for book in books:
          result.setdefault(book.author, []).append(book.title)
      return result
solution: |
  from dataclasses import dataclass

  @dataclass
  class Book:
      title: str
      author: str
      year: int | None = None

  def by_author(books: list[Book]) -> dict[str, list[str]]:
      result = {}
      for book in books:
          result.setdefault(book.author, []).append(book.title)
      return result
check: |
  from typing import get_type_hints, get_origin, get_args

  def _norm(hint):
      # list[str] и typing.List[str] приводим к одному виду: (list, (str,))
      origin = get_origin(hint)
      if origin is None:
          return hint
      return (origin, tuple(_norm(a) for a in get_args(hint)))

  try:
      year_hint = get_type_hints(Book)["year"]
  except NameError as error:
      raise AssertionError(f"Подсказка у year не распознаётся: {error}")
  assert set(get_args(year_hint)) == {int, type(None)}, f"year: ожидали int | None, получили {year_hint}"
  try:
      hints = get_type_hints(by_author)
  except NameError as error:
      raise AssertionError(f"Подсказки by_author не распознаются: {error}")
  assert _norm(hints.get("books")) == (list, (Book,)), f"books: ожидали list[Book], получили {hints.get('books')}"
  assert _norm(hints.get("return")) == (dict, (str, (list, (str,)))), (
      f"Результат: ожидали dict[str, list[str]], получили {hints.get('return')}"
  )
  books = [Book("Дюна", "Фрэнк Герберт", 1965), Book("Солярис", "Станислав Лем"), Book("Эдем", "Станислав Лем")]
  assert by_author(books) == {"Фрэнк Герберт": ["Дюна"], "Станислав Лем": ["Солярис", "Эдем"]}, "by_author должна по-прежнему работать"
hints:
  - "«Число или ничего» записывается через вертикальную черту. Свой класс в подсказке пишут просто по имени."
  - "Список книг — `list[Book]`, словарь «строка → список строк» — `dict[str, list[str]]`."
  - "Пропуски по порядку: `int | None`, `list[Book]`, `dict[str, list[str]]`."
explain: |
  Свой класс — такой же тип, как `int`: `list[Book]` значит «список книг». Подсказки можно
  вкладывать: `dict[str, list[str]]` описывает и ключи, и списки внутри. `int | None`
  честно говорит, что года может не быть, и редактор напомнит проверить его на `None`.
```

```exercise
id: quiz-optional
type: quiz
title: Что значит Optional
prompt: |
  В dataclass есть поле `year: Optional[int] = None`. Что из этого верно?
options:
  - "year может быть числом или None; если не передать, будет None"
  - "year можно не передавать, а если передать, Python проверит, что это int"
  - "year обязан быть int, а None запрещён"
  - "Python сам превратит строку \"1965\" в число"
answer: 0
explain: |
  `Optional[int]` — то же, что `int | None`: подсказка разрешает и число, и `None`. Не передавать поле можно благодаря `= None`, а не слову `Optional`. Проверять и преобразовывать типы Python не будет: это делает pydantic, а не dataclass.
```

## Итог
- Свой класс — тоже тип: `list[Book]`, `-> Book | None`; `Self` — «объект того же класса, у которого вызвали метод».
- Подсказка в теле обычного класса не создаёт атрибут, а только пишется в `__annotations__`; dataclass строит по подсказкам поля.
- Python подсказки хранит, но не проверяет; до запуска их проверяют mypy и редактор, во время работы — pydantic и схемы Django Ninja.
- `Optional[int]` значит «может быть `None`», а не «можно не передавать»; `TypedDict` описывает форму словаря.

# Босс главы: каталог библиотеки {#boss}

Соберём вместе всё из главы: dataclass, альтернативный конструктор, магические методы, свойство и сортировку. Задача большая, поэтому сначала план, а потом код по одному пункту с проверкой после каждого.

**Шаг 1. Книга.** `Book` уже объявлен как dataclass, осталось дописать `from_line`. Это классовый метод: разбить строку по `;`, у каждой части убрать пробелы, год и число экземпляров превратить в `int`, а в конце вызвать `cls(...)`, а не `Book(...)`, чтобы метод работал у наследников. Четвёртой части может не быть, тогда экземпляр один. Проверьте сразу: `print(Book.from_line("Дюна; Фрэнк Герберт; 1965"))` должен напечатать `Book(title='Дюна', author='Фрэнк Герберт', year=1965, copies=1)`.

**Шаг 2. Где хранить книги.** Каталогу нужно находить книгу по паре «название и автор», чтобы `add` мог увеличить число экземпляров у уже известной книги. Список пришлось бы каждый раз перебирать, а словарь с ключом-кортежем `(title, author)` отвечает на вопрос «есть ли такая книга» одной проверкой `in`. Создайте словарь в `__init__`, а не в теле класса: из урока про атрибуты вы знаете, что словарь в теле класса стал бы общим для всех каталогов.

**Шаг 3. Магические методы и свойство.** `len(catalog)` — это `__len__`, сумма `copies` по всем книгам. `str(catalog)` — это `__str__`, в нём число названий (сколько ключей в словаре) и число экземпляров (можно вызвать свой же `len(self)`). `titles` — свойство без сеттера: список названий без повторов, отсортированный. Две разные книги могут называться одинаково, поэтому сначала множество, потом `sorted`.

**Шаг 4. Порядок.** У книг нет одного естественного порядка, поэтому `oldest` сортирует с `key`: кортеж `(year, title)` значит «по году, при равном годе по названию». Срез `[:n]` вернёт первые `n`, и он не упадёт, если книг меньше.

Пограничные случаи, которые проверит тренажёр: пустой каталог (`0 назв., 0 экз.`), книга с тем же названием, но другим автором (это другая книга), лишние пробелы в строке и попытка присвоить `titles` (свойство только для чтения).

````exercise
id: boss-catalog
type: code
boss: true
title: Каталог библиотеки
prompt: |
  Напишите два класса.

  **`Book`** — dataclass с полями `title: str`, `author: str`, `year: int`, `copies: int = 1`
  и альтернативным конструктором:

  - `Book.from_line("Дюна; Фрэнк Герберт; 1965")` → `Book("Дюна", "Фрэнк Герберт", 1965)`;
  - четвёртая часть строки, если есть, — число экземпляров: `"Солярис; Станислав Лем; 1961; 3"`;
  - пробелы вокруг частей убираются; метод работает и в наследниках (`cls`).

  **`Catalog`** — каталог одной библиотеки:

  - `Catalog(name)`; у каждого каталога свой набор книг;
  - `add(book)` — если книга с тем же названием и автором уже есть, увеличивает её `copies`
    на `book.copies`, иначе добавляет книгу;
  - `len(catalog)` — сколько всего экземпляров;
  - свойство `titles` — отсортированный список названий (без повторов);
  - `oldest(n)` — `n` самых старых книг: по году, при равном годе — по названию;
  - `str(catalog)` → `"Городская: 3 назв., 5 экз."`.

  ```python
  city = Catalog("Городская")
  city.add(Book.from_line("Дюна; Фрэнк Герберт; 1965"))
  city.add(Book.from_line("Дюна; Фрэнк Герберт; 1965; 2"))
  len(city)   # 3
  str(city)   # 'Городская: 1 назв., 3 экз.'
  ```
starter: |
  from dataclasses import dataclass


  @dataclass
  class Book:
      title: str
      author: str
      year: int
      copies: int = 1


  class Catalog:
      def __init__(self, name):
          self.name = name
solution: |
  from dataclasses import dataclass


  @dataclass
  class Book:
      title: str
      author: str
      year: int
      copies: int = 1

      @classmethod
      def from_line(cls, line: str) -> "Book":
          parts = [part.strip() for part in line.split(";")]
          title, author, year = parts[0], parts[1], int(parts[2])
          copies = int(parts[3]) if len(parts) > 3 else 1
          return cls(title, author, year, copies)


  class Catalog:
      def __init__(self, name: str):
          self.name = name
          self._books: dict[tuple[str, str], Book] = {}

      def add(self, book: Book) -> None:
          key = (book.title, book.author)
          if key in self._books:
              self._books[key].copies += book.copies
          else:
              self._books[key] = book

      def __len__(self) -> int:
          return sum(book.copies for book in self._books.values())

      @property
      def titles(self) -> list[str]:
          return sorted({book.title for book in self._books.values()})

      def oldest(self, n: int) -> list[Book]:
          return sorted(self._books.values(), key=lambda b: (b.year, b.title))[:n]

      def __str__(self) -> str:
          return f"{self.name}: {len(self._books)} назв., {len(self)} экз."
check: |
  b = Book.from_line("Дюна; Фрэнк Герберт; 1965")
  assert b == Book("Дюна", "Фрэнк Герберт", 1965, 1), f"from_line('Дюна; Фрэнк Герберт; 1965'): получили {b!r}"
  b = Book.from_line("  Солярис ;Станислав Лем;  1961 ; 3 ")
  assert b == Book("Солярис", "Станислав Лем", 1961, 3), f"from_line с пробелами и копиями: получили {b!r}"

  class RareBook(Book):
      pass

  rare = RareBook.from_line("Аэлита; Алексей Толстой; 1923")
  assert type(rare) is RareBook, f"RareBook.from_line должен создавать RareBook, а создал {type(rare).__name__}: используйте cls"

  city = Catalog("Городская")
  city.add(Book.from_line("Дюна; Фрэнк Герберт; 1965"))
  city.add(Book.from_line("Солярис; Станислав Лем; 1961; 2"))
  city.add(Book.from_line("Дюна; Фрэнк Герберт; 1965; 2"))
  city.add(Book.from_line("Аэлита; Алексей Толстой; 1923"))
  city.add(Book.from_line("Дюна; Другой Автор; 1965"))
  assert len(city) == 7, f"Всего экземпляров: 3 «Дюны» Герберта + 2 «Соляриса» + 1 «Аэлита» + 1 другая «Дюна» = 7, получили {len(city)}"
  titles = city.titles
  assert titles == ["Аэлита", "Дюна", "Солярис"], f"titles: ожидали ['Аэлита', 'Дюна', 'Солярис'], получили {titles!r}"
  old = [(x.title, x.author) for x in city.oldest(3)]
  expected = [("Аэлита", "Алексей Толстой"), ("Солярис", "Станислав Лем"), ("Дюна", "Другой Автор")]
  assert old[:2] == expected[:2], f"oldest(3): первые две — {expected[:2]}, получили {old[:2]}"
  assert len(old) == 3 and old[2][0] == "Дюна", f"oldest(3): третьей должна быть одна из «Дюн» 1965 года, получили {old}"
  assert len(city.oldest(10)) == 4, f"oldest(10): в каталоге 4 разные книги, получили {len(city.oldest(10))}"
  assert str(city) == "Городская: 4 назв., 7 экз.", f"str: ожидали 'Городская: 4 назв., 7 экз.', получили {str(city)!r}"

  school = Catalog("Школьная")
  assert len(school) == 0 and school.titles == [], "У нового каталога не должно быть книг: заводите хранилище в __init__"
  assert str(school) == "Школьная: 0 назв., 0 экз.", f"Пустой каталог: ожидали 'Школьная: 0 назв., 0 экз.', получили {str(school)!r}"
  try:
      city.titles = []
  except AttributeError:
      pass
  else:
      raise AssertionError("titles должно быть свойством только для чтения (@property)")
hints:
  - "Начните с `from_line`: `@classmethod`, `line.split(\";\")`, `strip()` у каждой части, `int` для года и копий, в конце `return cls(...)`. Затем — `Catalog` по одному пункту, проверяя каждый."
  - "Книги в каталоге удобно хранить в словаре с ключом `(title, author)`: так `add` легко находит дубликат. Создайте словарь в `__init__` — не в теле класса. «Назв.» — это число ключей, `len` — сумма `copies`."
  - "`titles`: `@property` и `sorted({b.title for b in self._books.values()})`; `oldest`: `sorted(self._books.values(), key=lambda b: (b.year, b.title))[:n]`; `__str__`: `f\"{self.name}: {len(self._books)} назв., {len(self)} экз.\"`."
explain: |
  dataclass избавил `Book` от шаблонного кода, а `from_line` через `cls` работает и для
  `RareBook`. В каталоге словарь с ключом `(название, автор)` превращает поиск дубликата в одну
  проверку `in`, и он создаётся в `__init__`, поэтому каталоги не делят книги. `__len__`
  позволяет писать `len(city)`, `@property` делает `titles` вычисляемым и защищённым от
  записи, а ключ-кортеж в `sorted` задаёт порядок «по году, потом по названию».
````
