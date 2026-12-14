---
id: classes
number: 6
title: Классы
summary: Классы, self, наследование, магические методы, property, dataclasses и подсказки типов — то, на чём построены модели и схемы Django.
part: course
---

Классы в Python похожи на классы в JavaScript, но устроены честнее: никакой магии с `this`,
никаких прототипов «под капотом», зато много соглашений. В Django почти всё — классы:
модели, формы, админка, схемы API. Эта глава даёт всё, что нужно, чтобы их читать и писать.

# Класс, __init__ и self {#first-class}

## Зачем это
Класс собирает данные и действия над ними в одном месте: книга знает своё название и умеет
себя описать, корзина хранит товары и считает итог. Из одного класса можно создать сколько
угодно объектов (экземпляров, instances).

## Как это устроено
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

Почему `self` явный? Потому что метод — это обычная функция, лежащая в классе.
Запись `book.describe()` Python превращает в `Book.describe(book)`: объект слева от точки
становится первым аргументом.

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

## Итог
- `class Book:` + `__init__(self, ...)` — как `class` + `constructor`; объект создают вызовом `Book(...)` без `new`.
- `self` явный: `book.describe()` — это `Book.describe(book)`.
- Связанный метод помнит свой объект: никаких `bind`.

# Атрибуты экземпляра и класса {#class-attributes}

## Зачем это
Иногда значение общее для всех объектов — например, срок выдачи книги. Его кладут в
класс, а не в каждый объект. Но здесь же прячется одна из самых коварных ловушек Python.

## Как это устроено
Атрибут, присвоенный в теле класса, принадлежит самому классу и виден всем экземплярам.
При чтении `obj.name` Python сначала ищет атрибут у объекта, потом — у класса.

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

## Итог
- Атрибут в теле класса — общий; атрибут через `self.` в `__init__` — у каждого объекта свой.
- Чтение ищет сначала у объекта, потом у класса; присваивание через объект создаёт свой атрибут.
- Списки и словари в теле класса — общие на всех. Заводите их в `__init__`.

# Наследование и super() {#inheritance}

## Зачем это
Электронная книга — тоже книга, но со своими особенностями. Наследование позволяет взять
готовый класс и изменить только то, что отличается. В Django вы наследуетесь постоянно:
`class Book(models.Model)`, `class BookAdmin(admin.ModelAdmin)`.

## Как это устроено
Родителя указывают в скобках. Дочерний класс получает все методы родителя и может их
переопределить, а `super()` даёт доступ к родительской версии.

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

Если в дочернем классе нет своего `__init__`, используется родительский. Метод родителя,
вызвавший `self.что-то`, получит версию дочернего класса — это и есть полиморфизм:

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

:::note Несколько родителей
Python разрешает наследоваться сразу от нескольких классов: `class BookList(LoginRequiredMixin, ListView)`.
В Django так подключают «примеси» (mixins) — маленькие классы, добавляющие одно умение,
например «только для вошедших». Порядок поиска методов при этом — слева направо.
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

## Итог
- `class Book(Item):` — наследование; `super().__init__(...)` и `super().method()` — версия родителя.
- Если забыть `super().__init__`, атрибутов родителя у объекта не будет.
- Метод родителя через `self` вызывает переопределённые методы потомка.

# Магические методы {#dunder}

## Зачем это
Как сделать, чтобы `print(book)` показывал название, а не `<__main__.Book object at 0x...>`,
а две одинаковые книги были равны через `==`? Для этого у класса есть специальные методы.

## Как это устроено
Методы с двойными подчёркиваниями по краям называют магическими или dunder-методами
(double underscore). Вы их не вызываете сами — их вызывает Python:

| Что вы пишете | Что вызывает Python |
|---|---|
| `print(b)`, `str(b)`, `f"{b}"` | `b.__str__()` |
| `repr(b)`, `b` внутри списка при печати | `b.__repr__()` |
| `a == b` | `a.__eq__(b)` |
| `len(b)`, `if b:` | `b.__len__()` |
| `a < b`, `sorted(...)` | `a.__lt__(b)` — в следующем уроке |

`__str__` — для людей, `__repr__` — для разработчика: по нему должно быть видно, что это
за объект, в идеале — как его создать.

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

`NotImplemented` — специальное значение «не умею сравнивать с таким типом». Python тогда
попробует сравнение с другой стороны, а если и там не выйдет, `==` даст `False`.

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

:::trap Определили __eq__ — потеряли хеш
Если в классе есть `__eq__`, но нет `__hash__`, Python делает объекты нехешируемыми: их
нельзя положить в `set` или сделать ключом словаря (`TypeError: unhashable type`).
Это защита: равные объекты обязаны иметь одинаковый хеш. Нужен хеш — определите
`__hash__`, например `return hash((self.title, self.author))`, или возьмите
`@dataclass(frozen=True)` из урока о dataclasses.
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

## Итог
- `__str__` — для людей (`print`, f-строки), `__repr__` — для разработчика (списки, отладка).
- `__eq__` задаёт `==`, `__len__` — `len()` и истинность; для чужих типов возвращайте `NotImplemented`.
- Без `__eq__` объекты равны, только если это один и тот же объект.

# Сравнение и сортировка {#ordering}

## Зачем это
Отсортировать задачи по приоритету, версии — по номеру, книги — по году. В главе 3 вы
сортировали числа и строки и передавали `key`. Свои объекты Python сравнить не умеет,
пока вы не объясните ему, что значит «меньше».

## Как это устроено
Без подсказки `sorted` не знает, как сравнить две задачи:

```python error
class Task:
    def __init__(self, title, priority):
        self.title = title
        self.priority = priority

sorted([Task("почта", 2), Task("отчёт", 1)])
```

`sorted()`, `min()`, `max()` и `list.sort()` сравнивают элементы оператором `<`, то есть
методом `__lt__` (less than). Определите его — и объекты можно сортировать.

```python
class Task:
    def __init__(self, title, priority):
        self.title = title
        self.priority = priority

    def __repr__(self):
        return f"Task({self.title!r}, {self.priority})"

    def __lt__(self, other):
        return self.priority < other.priority

tasks = [Task("почта", 2), Task("отчёт", 1), Task("обед", 3)]
print(sorted(tasks))
print(min(tasks), max(tasks))
```

`max` спрашивает «больше ли?», и хотя `__gt__` не определён, Python переворачивает
сравнение: `a > b` — это `b < a`. Поэтому одного `__lt__` хватает для `sorted`, `min` и `max`.

`__lt__` задаёт «естественный» порядок объекта. Для разового порядка — по названию,
по убыванию — по-прежнему передают `key`, и он важнее `__lt__`. С объектами в ключе
обычно берут атрибуты, а несколько полей собирают в кортеж:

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

Если кроме `<` нужны `<=` и `>=`, не пишите их вручную: декоратор
`functools.total_ordering` достроит их из `__eq__` и `__lt__`.

```python
from functools import total_ordering

@total_ordering
class Task:
    def __init__(self, title, priority):
        self.title = title
        self.priority = priority

    def __eq__(self, other):
        return self.priority == other.priority

    def __lt__(self, other):
        return self.priority < other.priority

print(Task("a", 1) <= Task("b", 1), Task("a", 3) >= Task("b", 2))
```

:::trap Сравнение с чужим типом
`__lt__` из примера сломается на `Task("a", 1) < 5`: у числа нет `priority`, и вылетит
`AttributeError`. Как и в `__eq__`, для чужого типа возвращайте `NotImplemented` — тогда
Python выдаст понятную ошибку `TypeError: '<' not supported between instances of 'Task' and 'int'`.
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

## Итог
- `sorted`, `min`, `max` используют `<`, то есть `__lt__`; `total_ordering` достроит `<=` и `>=`.
- `key=` важнее `__lt__`: им задают разовый порядок, кортеж в ключе — сортировка по нескольким полям.
- Для чужих типов в методах сравнения возвращайте `NotImplemented`.

# @property и приватность {#property}

## Зачем это
Нужно, чтобы цену нельзя было сделать отрицательной, а «цена с НДС» считалась сама.
В JS для этого есть `get` и `set`, в Python — `@property`.

## Как это устроено
`@property` превращает метод в атрибут «только для чтения»: обращение `p.price_with_vat`
вызывает метод без скобок. Сеттер добавляют декоратором `@имя.setter`.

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

Python-стиль: начинайте с обычных публичных атрибутов. Понадобилась проверка или
вычисление — превратите атрибут в `property`, и внешний код не изменится: `p.price` как был,
так и остался. Поэтому методы `get_price()` / `set_price()` «на всякий случай» в Python
не пишут.

Теперь о приватности. В Python нет настоящих приватных атрибутов, есть соглашения:

```python
class Account:
    def __init__(self, owner):
        self.owner = owner      # публичный
        self._balance = 0       # «внутренний»: снаружи трогать не принято
        self.__history = []     # имя будет искажено

acc = Account("Аня")
print(acc._balance)             # работает: это только соглашение
print(acc._Account__history)    # и это работает: искажение — не защита
```

- `_name` — «внутреннее, не для внешнего кода». Python ничего не запрещает, но редакторы
  и линтеры предупредят, а коллеги поймут намёк.
- `__name` — Python переименует атрибут в `_Класс__name` (name mangling). Это защищает от
  случайного совпадения имён в наследниках, а не от доступа.

В JS `#private` недоступен снаружи на уровне языка. В Python принято доверять: «все мы
здесь взрослые люди» (we are all consenting adults here).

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

## Итог
- `@property` — геттер, `@имя.setter` — сеттер; значение храните в `_имя`.
- Начинайте с обычных атрибутов, `property` вводите, когда понадобится, — снаружи ничего не изменится.
- `_name` — «внутреннее» по соглашению, `__name` — искажение имени; настоящего `#private` нет.

# @classmethod и @staticmethod {#classmethod}

## Зачем это
Иногда объект удобнее создать не из готовых значений, а из строки, словаря или файла.
Для таких «альтернативных конструкторов» есть `@classmethod`. А вспомогательную функцию,
которой не нужен ни объект, ни класс, можно положить в класс через `@staticmethod`.

## Как это устроено
- Обычный метод получает объект — `self`.
- `@classmethod` получает класс — по соглашению `cls`. Вызов `cls(...)` создаёт объект.
- `@staticmethod` не получает ничего лишнего: это просто функция внутри класса.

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

Вы уже пользовались такими методами: `date.fromisoformat("2026-05-14")` и
`dict.fromkeys(["a", "b"], 0)` — альтернативные конструкторы. В Django вы постоянно
обращаетесь к классу, а не к объекту: `Book.objects.filter(...)`, `User.objects.create_user(...)`.

:::tip Когда что
Нужен доступ к данным объекта — обычный метод. Нужно создать объект или прочитать атрибут
класса — `@classmethod`. Функция просто логически относится к классу — `@staticmethod`
(или обычная функция в модуле: в Python это тоже нормально).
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

## Итог
- `@classmethod` получает класс (`cls`) — для альтернативных конструкторов вроде `from_line`.
- `@staticmethod` не получает ни объекта, ни класса — просто функция внутри класса.
- `cls(...)` вместо имени класса — и метод правильно работает в наследниках.

# dataclasses {#dataclasses}

## Зачем это
Многие классы просто хранят данные: книга, точка на карте, строка заказа. Писать для них
`__init__`, `__repr__` и `__eq__` вручную скучно. Декоратор `@dataclass` сгенерирует их сам.

## Как это устроено
Поля перечисляют в теле класса с подсказками типов — теми же, что у функций в главе 4
(подробнее о подсказках в классах — в следующем уроке).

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

Декоратор написал `__init__` с параметрами в порядке полей, `__repr__` с именами полей и
`__eq__`, который сравнивает поля по порядку. Это по-прежнему обычный класс: можно
добавлять методы и `@property`.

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

Полезные параметры:

- `field(default_factory=list)` — изменяемое значение по умолчанию. Написать `tags: list = []`
  dataclass не даст (`ValueError: mutable default ... use default_factory`) — защита от
  ловушки с общим списком.
- `@dataclass(frozen=True)` — объект нельзя изменить после создания (`FrozenInstanceError`).
  Зато он хешируемый: его можно положить в `set` и сделать ключом словаря.
- `@dataclass(order=True)` — добавляет `<`, `>` и остальные сравнения: поля сравниваются
  по порядку, как кортежи.
- `field(compare=False)` — поле не участвует в `==` и сортировке; `field(repr=False)` — не
  показывается в `repr`.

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

:::note Это пригодится в Django
Модели Django выглядят похоже — поля объявлены в теле класса, остальное фреймворк
достраивает сам. Но это не dataclasses: там поля — объекты вроде `models.CharField(...)`.
А схемы Django Ninja (на основе pydantic) устроены почти как dataclass — с полями-подсказками типов.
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

## Итог
- `@dataclass` генерирует `__init__`, `__repr__` и `__eq__` по списку полей.
- Изменяемые значения по умолчанию — только через `field(default_factory=...)`.
- `frozen=True` — неизменяемый и хешируемый объект, `order=True` — сравнение и сортировка по полям.

# Подсказки типов в классах {#type-hints}

## Зачем это
В главе 4 подсказки типов стояли у функций. В классах они встречаются ещё чаще: на них
построены dataclasses, схемы Django Ninja и pydantic. Важно понимать, где подсказка — лишь
пометка для редактора, а где по ней работает код.

## Как это устроено
Коротко напомним формы подсказок и добавим те, что пригодятся с классами:

| Python | TypeScript | Смысл |
|---|---|---|
| `list[int]`, `dict[str, int]` | `number[]`, `Record<string, number>` | содержимое контейнеров |
| `tuple[str, int]` | `[string, number]` | кортеж фиксированной формы |
| `int \| None`, `Optional[int]` | `number \| null` | значение или `None` |
| `Any` (из `typing`) | `any` | что угодно |
| `Book`, `list[Book]` | `Book`, `Book[]` | свой класс — тоже тип |
| `Self` (из `typing`) | `this` | «объект этого же класса» |

`Optional[int]` — старая запись того же `int | None`, она часто встречается в чужом коде.
`Optional` не значит «параметр можно не передавать» — только «значение может быть `None`».

Свой класс указывают по имени. Внутри самого класса, пока он ещё не создан, раньше
приходилось писать имя в кавычках (`-> "Book"`) или ставить в начале файла
`from __future__ import annotations`. С Python 3.14 подсказки вычисляются лениво, и
`-> Book` работает и так, но в чужом коде вы встретите все три варианта.

```python
from dataclasses import dataclass
from typing import Self

@dataclass
class Book:
    title: str
    year: int | None = None

    @classmethod
    def untitled(cls) -> "Book":
        return cls("Без названия")

    def renamed(self, title: str) -> Self:
        return type(self)(title, self.year)

def newest(books: list[Book]) -> Book | None:
    dated = [b for b in books if b.year is not None]
    return max(dated, key=lambda b: b.year, default=None)

print(newest([Book("Дюна", 1965), Book("Солярис", 1961), Book.untitled()]))
print(Book("Дюна", 1965).renamed("Дюна. Мессия"))
```

Подсказка в теле класса — это не атрибут. В обычном классе `title: str` без значения
ничего не создаёт; dataclass же читает такие подсказки и строит по ним поля и `__init__`.

```python
class Plain:
    title: str      # только подсказка: атрибута нет
    year: int = 0   # подсказка и атрибут класса

print(hasattr(Plain, "title"), Plain.year)
print(Plain.__annotations__)
```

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

Проверку и преобразование по подсказкам делает pydantic — на нём построены схемы Django
Ninja. В тренажёре этой главы pydantic не подключён, поэтому вот результат запуска:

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
# 1 validation error for BookIn
# year
#   Input should be a valid integer, unable to parse string as an integer
```

:::trap Подсказка — не проверка
dataclass и обычные классы не превращают `"1965"` в число и не выбрасывают ошибку. Если
данные приходят снаружи (форма, JSON, файл), их проверяет код: вручную, через pydantic
или формы Django. Подсказки помогают редактору найти ошибку до запуска — и только.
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

## Итог
- Свой класс — тоже тип: `list[Book]`, `-> Book | None`; `Self` — «объект этого класса».
- Подсказка в теле обычного класса не создаёт атрибут; dataclass строит по подсказкам поля.
- Python подсказки не проверяет; проверяют и преобразуют данные pydantic и Django Ninja.

# Босс главы: каталог библиотеки {#boss}

Соберём вместе dataclass, альтернативный конструктор, магические методы, свойство и сортировку.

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
