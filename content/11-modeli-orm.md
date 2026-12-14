---
id: models-orm
number: 11
title: Модели и ORM
summary: Модели «Библиотеки», поля и миграции, запросы через QuerySet, связи между таблицами, N+1, агрегации и транзакции.
part: course
---

ORM (object-relational mapping) — способ работать с базой через классы и
объекты вместо SQL. В JS вы, возможно, пользовались Prisma или Drizzle;
Django ORM решает ту же задачу, но живёт внутри фреймворка: на тех же
моделях построены миграции, админка и формы.

В этой главе модели «Библиотеки» обретают форму: `Author`, `Book`, `Tag`.
Помните: в тренажёре таблицы называются `lab_…`, а создаёт их
`create_tables(...)` — в настоящем проекте это делают миграции.

# Модель — это таблица {#model}

## Зачем это
Описать данные один раз классом Python — и Django сам создаст таблицу,
будет проверять значения и даст удобный способ читать и писать записи.

## Как это устроено
Модель — класс, унаследованный от `models.Model`. Каждый атрибут-поле —
колонка таблицы. Первичный ключ `id` Django добавляет сам.

```python django
from django.db import models
from django_lab import create_tables, sql


class Author(models.Model):
    name = models.CharField(max_length=200)

    def __str__(self):
        return self.name


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)

    def __str__(self):
        return self.title


create_tables(Author, Book)
lem = Author.objects.create(name="Станислав Лем")
book = Book.objects.create(title="Солярис", author=lem, year=1961)
print(book, book.id, book.author, book.is_available)
print(sql(Book.objects.all()))
```

Основные поля:

| Поле | В базе | Для чего |
|---|---|---|
| `CharField(max_length=200)` | `varchar(200)` | короткий текст; `max_length` обязателен |
| `TextField()` | `text` | длинный текст без ограничения |
| `IntegerField()` | `integer` | целое число |
| `PositiveIntegerField()` | `integer` + `CHECK >= 0` | целое не меньше нуля |
| `BooleanField(default=True)` | `bool` | да/нет |
| `DateTimeField()` | `timestamp` | дата и время |
| `DecimalField(max_digits=8, decimal_places=2)` | `numeric(8, 2)` | точные числа, деньги |
| `ForeignKey(...)` | `..._id` + внешний ключ | связь с другой моделью |

`__str__` — как объект выглядит в виде строки: в консоли, в админке,
в сообщениях об ошибках. Без него вы увидите безликое `Book object (1)`.

```vs
python: |
  # static
  class Book(models.Model):
      title = models.CharField(max_length=200)
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)
js: |
  // schema.prisma
  model Book {
    id          Int     @id @default(autoincrement())
    title       String  @db.VarChar(200)
    year        Int?
    isAvailable Boolean @default(true)
  }
note: |
  В Prisma схема — отдельный язык, а клиент для запросов генерируется из неё.
  В Django модель — обычный класс Python: это и схема, и API для запросов
  сразу. id в Django не пишут — он добавляется сам.
```

```exercise
id: predict-pk
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)

      def __str__(self):
          return self.title


  create_tables(Book)
  book = Book(title="Дюна")
  print(book.pk)
  book.save()
  print(book.pk)
  print(book)
  print(Book.objects.all())
answer: |
  None
  1
  Дюна
  <QuerySet [<Book: Дюна>]>
explain: |
  `Book(...)` создаёт объект только в памяти: в базе его нет, и `pk`
  (первичный ключ, здесь это `id`) пока `None`. `save()` выполняет `INSERT`,
  и база выдаёт номер. При печати работают `__str__` и представление QuerySet.
```

```exercise
id: model-author-tag
type: code
title: Модели Author и Tag
django: true
prompt: |
  Опишите две модели «Библиотеки»:

  - `Author` с полем `name` — строка до 200 символов;
  - `Tag` с полем `name` — строка до 50 символов, **уникальная** (`unique=True`).

  У обеих моделей `__str__` должен возвращать `name`. Таблицы создавать
  не обязательно — проверка создаст их сама.
starter: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      ...


  class Tag(models.Model):
      ...
solution: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)

      def __str__(self):
          return self.name
check: |
  from django.db import IntegrityError, connection, transaction
  from django.db import models as m
  from django_lab import create_tables
  for model in (Author, Tag):
      names = [f.name for f in model._meta.get_fields()]
      assert "name" in names, f"У модели {model.__name__} нет поля name."
  field = Author._meta.get_field("name")
  assert isinstance(field, m.CharField) and field.max_length == 200, "Author.name: нужен CharField(max_length=200)."
  field = Tag._meta.get_field("name")
  assert isinstance(field, m.CharField) and field.max_length == 50, "Tag.name: нужен CharField(max_length=50)."
  assert field.unique, "Tag.name должно быть уникальным: unique=True."
  existing = connection.introspection.table_names()
  missing = [model for model in (Author, Tag) if model._meta.db_table not in existing]
  if missing:
      create_tables(*missing)
  author = Author.objects.create(name="Урсула Ле Гуин")
  assert str(author) == "Урсула Ле Гуин", f"str(author): ожидали «Урсула Ле Гуин», получили «{author}»"
  tag = Tag.objects.create(name="фэнтези")
  assert str(tag) == "фэнтези", f"str(tag): ожидали «фэнтези», получили «{tag}»"
  try:
      with transaction.atomic():
          Tag.objects.create(name="фэнтези")
  except IntegrityError:
      pass
  else:
      raise AssertionError("Второй тег «фэнтези» не должен сохраниться: имя тега уникально.")
hints:
  - "Поле — атрибут класса: `name = models.CharField(max_length=...)`."
  - "Уникальность задаётся параметром поля `unique=True`. `__str__` — метод, который возвращает `self.name`."
  - "`class Tag(models.Model):` / `name = models.CharField(max_length=50, unique=True)` / `def __str__(self): return self.name`."
explain: |
  Каждый атрибут-поле становится колонкой, `unique=True` — ограничением
  уникальности в базе: второй такой тег база не примет (`IntegrityError`).
  `__str__` делает объект читаемым в консоли и админке.
```

## Итог
- Модель — класс от `models.Model`, поле — колонка, `id` добавляется сам.
- `CharField` требует `max_length`, длинный текст — `TextField`.
- `Book(...)` живёт в памяти до `save()`; `objects.create(...)` создаёт и сохраняет сразу.
- `__str__` — читаемое имя объекта.

# Поля: деньги, даты, варианты, null и blank {#fields}

## Зачем это
Правильный тип поля избавляет от целого класса ошибок: копеек, потерянных
при сложении, «замёрзшего» времени и двух разных «пустых» значений.

## Как это устроено
**Деньги — DecimalField, не float.** `float` хранит числа в двоичном виде,
и `0.1 + 0.2` в нём не равно `0.3`. `Decimal` считает в десятичной системе,
как бухгалтер.

```python
from decimal import Decimal

print(0.1 + 0.2)
print(Decimal("0.1") + Decimal("0.2"))
```

```python static
price = models.DecimalField(max_digits=8, decimal_places=2)   # до 999999.99
```

**Дата и время.** `auto_now_add=True` — момент создания записи (дальше не
меняется), `auto_now=True` — момент последнего `save()`. Если значение
по умолчанию нужно, но менять его можно, — `default=timezone.now`
(функция без скобок: Django вызовет её при создании каждой записи).

```python static
from django.utils import timezone

created_at = models.DateTimeField(auto_now_add=True)
updated_at = models.DateTimeField(auto_now=True)
taken_at = models.DateTimeField(default=timezone.now)
```

**SlugField** — короткая строка для адресов: латиница, цифры, дефисы
(`/books/solaris/`). **Варианты** (choices) — через `TextChoices`:

```python django
from django.db import models
from django_lab import create_tables


class Book(models.Model):
    class Format(models.TextChoices):
        PAPER = "paper", "Бумажная"      # значение в базе, подпись для людей
        EBOOK = "ebook", "Электронная"

    title = models.CharField(max_length=200)
    slug = models.SlugField(max_length=200, blank=True)
    format = models.CharField(max_length=10, choices=Format.choices, default=Format.PAPER)


create_tables(Book)
book = Book.objects.create(title="Солярис", slug="solaris", format=Book.Format.EBOOK)
print(book.format, book.get_format_display())
print(Book.Format.choices)
```

**null и blank** — два разных «можно не заполнять»:

- `null=True` — база разрешает `NULL` в колонке;
- `blank=True` — проверка (формы, админка, `full_clean()`) разрешает
  пустое значение.

Для строк принято `blank=True` без `null`: «пусто» — это `""`. Для чисел
и дат, где пустой строки не бывает, — `null=True, blank=True`, как у
`year` в модели `Book` «Библиотеки».

```python django
from django.core.exceptions import ValidationError
from django.db import models


class Book(models.Model):
    title = models.CharField(max_length=200)
    subtitle = models.CharField(max_length=200, blank=True)
    year = models.PositiveIntegerField(null=True, blank=True)


book = Book(title="")
try:
    book.full_clean()          # проверка, как в админке
except ValidationError as error:
    print(error.message_dict)
```

```vs
python: |
  # static
  subtitle = models.CharField(max_length=200, blank=True)
  year = models.PositiveIntegerField(null=True, blank=True)
js: |
  // schema.prisma
  subtitle String @default("")
  year     Int?

  // проверка — отдельно, например zod
  const BookInput = z.object({ year: z.number().int().optional() });
note: |
  В Prisma необязательность одна — в схеме. В Django их две: null отвечает
  за базу, blank — за проверку ввода. Поэтому поле может быть необязательным
  в админке, но NOT NULL в базе, как subtitle с пустой строкой.
```

:::trap timezone.now со скобками
`default=timezone.now()` вызовет функцию один раз — при загрузке модуля, и
все записи получат время старта сервера. Передавайте саму функцию:
`default=timezone.now`. Та же история, что с `now=datetime.now()` в главе
о тестах.
:::

```exercise
id: quiz-null-blank
type: quiz
prompt: |
  У книги появляется необязательное поле «подзаголовок» (`CharField`).
  Как его правильно описать?
options:
  - "`models.CharField(max_length=200, blank=True)`"
  - "`models.CharField(max_length=200, null=True)`"
  - "`models.CharField(max_length=200, null=True, blank=True)`"
  - "`models.CharField(max_length=200, default=None)`"
answer: 0
explain: |
  Для строк Django советует одно «пустое» значение — пустую строку. `blank=True`
  разрешает не заполнять поле в формах и админке. С `null=True` пустым могли бы
  быть и `""`, и `NULL`, и запросы пришлось бы писать под оба случая.
```

```exercise
id: fix-fields
type: fix
title: Поля с подвохом
django: true
prompt: |
  В модели три ошибки. Исправьте их:

  1. `subtitle` — необязательная строка, «пусто» должно храниться как `""`, а не `NULL`.
  2. `price` — деньги: `DecimalField` до 999999.99 (`max_digits=8`, `decimal_places=2`),
     по умолчанию 0.
  3. `added_at` по умолчанию должен получать момент создания **каждой** записи.
starter: |
  from django.db import models
  from django.utils import timezone


  class Book(models.Model):
      title = models.CharField(max_length=200)
      subtitle = models.CharField(max_length=200, null=True)
      price = models.FloatField(default=0)
      added_at = models.DateTimeField(default=timezone.now())
solution: |
  from django.db import models
  from django.utils import timezone


  class Book(models.Model):
      title = models.CharField(max_length=200)
      subtitle = models.CharField(max_length=200, blank=True)
      price = models.DecimalField(max_digits=8, decimal_places=2, default=0)
      added_at = models.DateTimeField(default=timezone.now)
check: |
  from decimal import Decimal
  from django.db import models as m
  from django_lab import create_tables
  subtitle = Book._meta.get_field("subtitle")
  assert not subtitle.null, "subtitle: для строк не нужен null=True — пусто хранится как пустая строка."
  assert subtitle.blank, "subtitle должен быть необязательным: blank=True."
  price = Book._meta.get_field("price")
  assert isinstance(price, m.DecimalField), "price: для денег нужен DecimalField, а не FloatField."
  assert (price.max_digits, price.decimal_places) == (8, 2), f"price: ожидали max_digits=8, decimal_places=2, получили {price.max_digits}, {price.decimal_places}"
  added_at = Book._meta.get_field("added_at")
  assert callable(added_at.default), "added_at: передайте в default саму функцию timezone.now, без скобок."
  create_tables(Book)
  book = Book.objects.create(title="Дюна", price=Decimal("199.90"))
  book.refresh_from_db()
  assert book.price == Decimal("199.90"), f"Цена должна сохраниться точно: ожидали 199.90, получили {book.price!r}"
  assert Book.objects.create(title="Солярис").subtitle == "", "Пустой подзаголовок должен быть пустой строкой."
hints:
  - "Для `subtitle` замените `null=True` на `blank=True`."
  - "`price = models.DecimalField(max_digits=8, decimal_places=2, default=0)`."
  - "У `added_at` уберите скобки: `default=timezone.now` — Django вызовет функцию сам при создании записи."
explain: |
  `blank=True` делает строку необязательной, не вводя второго «пустого»
  значения `NULL`. `DecimalField` хранит деньги точно. А `timezone.now` без
  скобок — это функция, которую Django вызывает для каждой новой записи;
  со скобками все записи получили бы время запуска сервера.
```

```exercise
id: predict-choices
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      class Format(models.TextChoices):
          PAPER = "paper", "Бумажная"
          EBOOK = "ebook", "Электронная"

      title = models.CharField(max_length=200)
      format = models.CharField(max_length=10, choices=Format.choices, default=Format.PAPER)


  create_tables(Book)
  solaris = Book.objects.create(title="Солярис", format=Book.Format.EBOOK)
  print(solaris.format)
  print(solaris.get_format_display())
  print(solaris.format == "ebook")
  print(Book.objects.create(title="Дюна").get_format_display())
answer: |
  ebook
  Электронная
  True
  Бумажная
explain: |
  В базе хранится значение (`"ebook"`), а `get_format_display()` — метод,
  который Django добавляет полям с choices, — отдаёт подпись для людей.
  Варианты TextChoices — это строки, поэтому сравнение с `"ebook"` истинно.
  Вторая книга получила формат по умолчанию.
```

## Итог
- Деньги — `DecimalField`, не `float`.
- `auto_now_add` — момент создания, `auto_now` — последнее сохранение, `default=timezone.now` — без скобок.
- Варианты — `TextChoices` и `get_<поле>_display()`.
- `null` — про базу, `blank` — про проверку; для строк только `blank=True`.

# Meta и миграции {#meta-migrations}

## Зачем это
Модели меняются вместе с приложением. Нужно задать порядок, подписи и
ограничения — и аккуратно донести каждое изменение до базы на всех серверах.

## Как это устроено
Вложенный класс `Meta` — настройки модели, не связанные с конкретным полем:

```python static
class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        ordering = ["title"]                      # порядок по умолчанию
        verbose_name = "книга"                    # подписи в админке
        verbose_name_plural = "книги"
        constraints = [
            models.UniqueConstraint(fields=["title", "author"], name="unique_book_per_author"),
        ]
        indexes = [models.Index(fields=["year"])]
```

`ordering` с минусом — по убыванию: `["-year", "title"]`. `UniqueConstraint`
запрещает на уровне базы две одинаковые пары «название + автор»:

```python django
from django.db import IntegrityError, models
from django_lab import create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")

    class Meta:
        ordering = ["title"]
        constraints = [
            models.UniqueConstraint(fields=["title", "author"], name="unique_book_per_author"),
        ]


create_tables(Author, Book)
lem = Author.objects.create(name="Станислав Лем")
Book.objects.create(title="Эдем", author=lem)
Book.objects.create(title="Солярис", author=lem)
print([book.title for book in Book.objects.all()])
try:
    Book.objects.create(title="Солярис", author=lem)
except IntegrityError as error:
    print("IntegrityError:", error)
```

**Миграции** — файлы, которые описывают, как привести базу к текущим
моделям. Поменяли модель — сгенерировали миграцию — применили:

```text
$ python manage.py makemigrations
Migrations for 'library':
  library/migrations/0002_book_description.py
    + Add field description to book

$ python manage.py migrate
Operations to perform:
  Apply all migrations: admin, auth, contenttypes, library, sessions
Running migrations:
  Applying library.0002_book_description... OK
```

Сам файл миграции — тоже Python. Его генерирует Django, но читать его
стоит: так видно, что именно поменяется.

```python static
# library/migrations/0002_book_description.py
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("library", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="book",
            name="description",
            field=models.TextField(blank=True),
        ),
    ]
```

`python manage.py sqlmigrate library 0002` покажет SQL, который выполнится,
`showmigrations` — что уже применено. Django записывает применённые
миграции в таблицу `django_migrations` и не выполняет их повторно.

```vs
python: |
  # static
  # 1. изменили модель в models.py
  # 2. python manage.py makemigrations   — файл миграции
  # 3. python manage.py migrate          — изменения в базе
js: |
  // 1. изменили schema.prisma
  // 2. npx prisma migrate dev   — SQL-файл миграции + применение
  // 3. на сервере: npx prisma migrate deploy
note: |
  Prisma пишет миграцию в виде SQL и сразу применяет её в разработке.
  В Django это два шага, а миграция — Python-описание операций (AddField,
  CreateModel), из которого Django сам строит SQL под вашу базу. Файлы
  миграций в обоих случаях коммитят в git вместе с изменением модели.
```

:::trap Обязательное поле в непустой таблице
Добавили `isbn = models.CharField(max_length=13)` без значения по умолчанию,
а книги в базе уже есть? `makemigrations` спросит, чем заполнить старые строки:

```text
It is impossible to add a non-nullable field 'isbn' to book without specifying a default.
Please select a fix:
 1) Provide a one-off default now (will be set on all existing rows with a null value for this column)
 2) Quit and manually define a default value in models.py.
```

Либо дайте `default`, либо сделайте поле необязательным, либо заполните
старые строки отдельной миграцией данных.
:::

:::trap Применённые миграции не правят
Миграцию, которая уже ушла на сервер или к коллегам, не редактируют и не
удаляют — сделайте новую. Если две ветки создали по своей `0003_…`,
Django попросит `makemigrations --merge`.
:::

```exercise
id: fill-meta
type: fill
title: Порядок и уникальность
django: true
prompt: |
  Заполните пропуски в `Meta`:

  - по умолчанию книги сортируются от новых к старым (по `year` по убыванию),
    а при одинаковом годе — по `title`;
  - пара «название + автор» уникальна.
starter: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

      class Meta:
          ordering = ___
          constraints = [
              models.UniqueConstraint(fields=___, name="unique_book_per_author"),
          ]


  create_tables(Author, Book)
solution: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

      class Meta:
          ordering = ["-year", "title"]
          constraints = [
              models.UniqueConstraint(fields=["title", "author"], name="unique_book_per_author"),
          ]


  create_tables(Author, Book)
check: |
  from django.db import IntegrityError, transaction
  assert list(Book._meta.ordering) == ["-year", "title"], f"ordering: ожидали ['-year', 'title'], получили {list(Book._meta.ordering)}"
  lem = Author.objects.create(name="Станислав Лем")
  strug = Author.objects.create(name="Аркадий и Борис Стругацкие")
  Book.objects.create(title="Солярис", author=lem, year=1961)
  Book.objects.create(title="Эдем", author=lem, year=1959)
  Book.objects.create(title="Возвращение со звёзд", author=lem, year=1961)
  Book.objects.create(title="Пикник на обочине", author=strug, year=1972)
  got = [book.title for book in Book.objects.all()]
  expected = ["Пикник на обочине", "Возвращение со звёзд", "Солярис", "Эдем"]
  assert got == expected, f"Порядок по умолчанию: ожидали {expected}, получили {got}"
  Book.objects.create(title="Солярис", author=strug, year=1961)
  try:
      with transaction.atomic():
          Book.objects.create(title="Солярис", author=lem, year=1961)
  except IntegrityError:
      pass
  else:
      raise AssertionError("Вторая книга «Солярис» того же автора не должна сохраниться.")
hints:
  - "`ordering` — список имён полей; минус перед именем означает «по убыванию»."
  - "`fields` у `UniqueConstraint` — список полей, которые вместе должны быть уникальны."
  - "`ordering = [\"-year\", \"title\"]` и `fields=[\"title\", \"author\"]`."
explain: |
  `ordering` применяется ко всем запросам, где порядок не задан явно.
  `UniqueConstraint` — ограничение в самой базе: одинаковое название у разных
  авторов допустимо, а у одного автора — нет.
```

```exercise
id: order-migrations
type: order
prompt: Расставьте по порядку шаги, чтобы новое поле модели попало в базу на сервере.
items:
  - Изменить модель в models.py
  - python manage.py makemigrations
  - Прочитать созданный файл миграции
  - python manage.py migrate у себя
  - Закоммитить модель вместе с файлом миграции
  - На сервере после выкладки выполнить python manage.py migrate
explain: |
  Миграция создаётся один раз — у того, кто менял модель, и едет в git вместе
  с моделью. Все остальные (коллеги, сервер) её только применяют.
```

```exercise
id: quiz-after-pull
type: quiz
prompt: |
  Вы сделали `git pull`, и в нём пришёл файл `library/migrations/0003_tag.py`
  от коллеги. Что выполнить?
options:
  - "`python manage.py migrate`"
  - "`python manage.py makemigrations`"
  - "Сначала `makemigrations`, потом `migrate`"
  - Ничего, Django применит миграцию сам при запуске
answer: 0
explain: |
  Миграция уже создана — её нужно только применить. `makemigrations` здесь
  ничего не найдёт (или, хуже, создаст лишнюю миграцию, если вы успели
  поменять модели сами). Сам Django при запуске миграции не применяет,
  `runserver` лишь предупредит о неприменённых.
```

## Итог
- `Meta`: `ordering`, `verbose_name`, `constraints`, `indexes`.
- `makemigrations` — файл миграции, `migrate` — изменения в базе; файлы миграций — в git.
- Обязательное поле в заполненной таблице требует значения для старых строк.
- Применённые миграции не правят — создают новые.

# Создать, найти, изменить, удалить {#crud}

## Зачем это
Любая работа с данными — это создание, чтение, изменение и удаление
записей (CRUD). У Django ORM на каждое действие есть короткий способ.

## Как это устроено
Запросы начинаются с **менеджера** `objects` — он есть у класса модели:

```python django
from django.db import models
from django_lab import create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)


create_tables(Author, Book)

# создать
lem = Author.objects.create(name="Станислав Лем")
eden = Book(title="Эдем", author=lem)        # пока только в памяти
eden.save()                                  # INSERT

# найти одну запись
book = Book.objects.get(pk=eden.pk)

# изменить
book.year = 1959
book.save()                                  # UPDATE всех полей
book.is_available = False
book.save(update_fields=["is_available"])    # UPDATE только этого поля

# найти или создать
author, created = Author.objects.get_or_create(name="Станислав Лем")
print(author.pk == lem.pk, created)

# удалить
print(book.delete())
print(Book.objects.count())
```

`get()` возвращает ровно одну запись. Если ничего не нашлось — исключение
`Book.DoesNotExist`, если нашлось несколько — `Book.MultipleObjectsReturned`.
У каждой модели свои классы этих исключений.

```vs
python: |
  # static
  book = Book.objects.create(title="Эдем", author=lem)
  book = Book.objects.get(pk=1)
  book.year = 1959
  book.save()
  book.delete()
js: |
  const book = await prisma.book.create({ data: { title: "Эдем", authorId: 1 } });
  const found = await prisma.book.findUnique({ where: { id: 1 } });
  await prisma.book.update({ where: { id: 1 }, data: { year: 1959 } });
  await prisma.book.delete({ where: { id: 1 } });
note: |
  Django ORM синхронный: никакого await, вызов сразу ходит в базу. Изменение —
  через атрибуты объекта и save(), а не через отдельный update с where.
  (Асинхронные версии тоже есть — acreate(), aget() — но в обычных views
  они не нужны.)
```

:::trap objects — у класса, не у объекта
`book.objects.all()` даст `AttributeError: Manager isn't accessible via Book
instances`. Запросы — всегда через класс: `Book.objects…`.
:::

:::trap Изменили, но не сохранили
`book.year = 1960` меняет только объект в памяти. Пока не вызван `save()`,
база ничего не знает. А другие объекты той же записи не обновятся сами —
у них `refresh_from_db()`.
:::

```exercise
id: predict-refresh
type: predict
django: true
prompt: Два объекта указывают на одну запись. Что напечатает код?
code: |
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      year = models.PositiveIntegerField(null=True)


  create_tables(Book)
  book = Book.objects.create(title="Дюна", year=1965)
  same = Book.objects.get(pk=book.pk)

  book.year = 1966
  print(same.year)
  book.save()
  print(same.year)
  same.refresh_from_db()
  print(same.year)
  print(Book.objects.filter(year=1966).count())
answer: |
  1965
  1965
  1966
  1
explain: |
  `book` и `same` — два разных объекта Python, каждый со своей копией данных.
  `save()` записывает изменение в базу, но `same` об этом не знает, пока не
  перечитает запись через `refresh_from_db()`.
```

```exercise
id: crud-functions
type: code
title: Учёт книг
django: true
prompt: |
  Напишите три функции:

  - `add_book(title, author_name, year=None)` — создаёт книгу. Автора с
    таким именем берёт существующего или создаёт нового. Возвращает книгу.
  - `mark_taken(book_id)` — отмечает книгу выданной (`is_available=False`),
    сохраняет и возвращает её.
  - `remove_book(book_id)` — удаляет книгу и возвращает `True`; если книги
    нет — возвращает `False`.
starter: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)


  create_tables(Author, Book)


  def add_book(title, author_name, year=None):
      ...


  def mark_taken(book_id):
      ...


  def remove_book(book_id):
      ...
solution: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)


  create_tables(Author, Book)


  def add_book(title, author_name, year=None):
      author, _ = Author.objects.get_or_create(name=author_name)
      return Book.objects.create(title=title, author=author, year=year)


  def mark_taken(book_id):
      book = Book.objects.get(pk=book_id)
      book.is_available = False
      book.save(update_fields=["is_available"])
      return book


  def remove_book(book_id):
      try:
          book = Book.objects.get(pk=book_id)
      except Book.DoesNotExist:
          return False
      book.delete()
      return True
check: |
  dune = add_book("Дюна", "Фрэнк Герберт", 1965)
  assert isinstance(dune, Book) and dune.pk, "add_book должна вернуть сохранённую книгу."
  children = add_book("Дети Дюны", "Фрэнк Герберт")
  assert Author.objects.count() == 1, f"Автор с тем же именем должен переиспользоваться, а авторов стало {Author.objects.count()}"
  assert children.author_id == dune.author_id, "Обе книги должны быть у одного автора."
  assert Book.objects.get(pk=children.pk).year is None, "Без year год книги должен быть None."
  assert Book.objects.get(pk=dune.pk).year == 1965, "Год книги не сохранился."
  add_book("Солярис", "Станислав Лем", 1961)
  assert Author.objects.count() == 2, "Для нового имени нужен новый автор."
  taken = mark_taken(dune.pk)
  assert isinstance(taken, Book), "mark_taken должна вернуть книгу."
  assert Book.objects.get(pk=dune.pk).is_available is False, "После mark_taken книга в базе должна быть is_available=False — не забыли save()?"
  assert Book.objects.get(pk=children.pk).is_available is True, "mark_taken не должна трогать другие книги."
  assert remove_book(children.pk) is True, "remove_book для существующей книги должна вернуть True."
  assert not Book.objects.filter(pk=children.pk).exists(), "Книга должна удалиться из базы."
  assert remove_book(children.pk) is False, "remove_book для несуществующей книги должна вернуть False."
  assert Book.objects.count() == 2, f"Остальные книги должны остаться, а их {Book.objects.count()}"
hints:
  - "Для автора подойдёт `Author.objects.get_or_create(name=...)` — она возвращает пару (объект, создан ли)."
  - "`mark_taken`: `get(pk=...)`, поменять атрибут, `save()`. `remove_book`: поймать `Book.DoesNotExist`."
  - "`author, _ = Author.objects.get_or_create(name=author_name)` / `return Book.objects.create(title=title, author=author, year=year)`."
explain: |
  `get_or_create` избавляет от дублей авторов. Изменение атрибута становится
  изменением в базе только после `save()`. `get()` бросает `DoesNotExist`, и
  его удобно превратить в понятный ответ — здесь в `False`.
```

## Итог
- Запросы — через менеджер класса: `Book.objects`.
- `create()` — создать и сохранить; `Book(...)` + `save()` — то же в два шага.
- `get()` — ровно одна запись, иначе `DoesNotExist` или `MultipleObjectsReturned`.
- Изменение — атрибут + `save()`; `get_or_create` — без дублей.

# QuerySet: фильтры и ленивость {#queryset}

## Зачем это
Почти все запросы к базе — выборки. Нужно уметь их строить и понимать,
**когда** Django на самом деле идёт в базу: от этого зависит скорость.

## Как это устроено
`Book.objects.all()`, `.filter(...)`, `.exclude(...)` возвращают **QuerySet** —
описание запроса. Методы можно цеплять, каждый возвращает новый QuerySet.
Условия в одном `filter()` соединяются через И.

QuerySet **ленивый**: пока вы его только строите, запроса нет. Он
выполняется, когда нужны данные — цикл, `list()`, `len()`, `bool()`, печать.
Проверим счётчиком запросов `count_queries` из тренажёра:

```python django
from django.db import models
from django_lab import count_queries, create_tables, sql


class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True)
    is_available = models.BooleanField(default=True)


create_tables(Book)
Book.objects.create(title="Дюна", year=1965)
Book.objects.create(title="Солярис", year=1961, is_available=False)
Book.objects.create(title="Эдем", year=1959)

with count_queries() as q:
    qs = Book.objects.filter(is_available=True).exclude(year=1959)
print("построили запрос:", q.count)
print(sql(qs))

with count_queries() as q:
    titles = [book.title for book in qs]
print("прошли циклом:", q.count, titles)
```

Короткие способы спросить базу:

- `count()` — `SELECT COUNT(*)`, не загружая записи;
- `exists()` — `SELECT 1 … LIMIT 1`: есть ли хоть одна;
- `first()` / `last()` — первая или последняя запись (или `None`);
- `get(...)` — ровно одна запись.

Выполненный QuerySet запоминает результат: повторный цикл по **тому же**
объекту не идёт в базу. А новый `Book.objects.filter(...)` — это новый
запрос.

```vs
python: |
  # static
  qs = Book.objects.filter(is_available=True)   # запроса ещё нет
  qs = qs.exclude(year=1959)                     # всё ещё нет
  for book in qs:                                # вот теперь SELECT
      print(book.title)
js: |
  // Prisma: запрос уходит сразу при await
  const books = await prisma.book.findMany({
    where: { isAvailable: true, NOT: { year: 1959 } },
  });

  // Knex: билдер ленивый, выполняется на await
  const query = knex("books").where({ is_available: true });
  const rows = await query;
note: |
  QuerySet похож на билдер Knex: его собирают по частям и передают дальше,
  а выполняется он, когда понадобились данные. Только вместо await
  выполнение запускают цикл, list(), len() или печать.
```

:::trap if qs и len(qs) загружают все записи
`if Book.objects.filter(...):` и `len(qs)` выполняют полный `SELECT` и
создают объект на каждую строку. Если нужен только ответ «есть ли» или
«сколько» — `exists()` и `count()`.
:::

```exercise
id: predict-lazy
type: predict
django: true
prompt: Сколько запросов к базе случится в каждом блоке?
code: |
  from django.db import models
  from django_lab import count_queries, create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)


  create_tables(Book)
  Book.objects.create(title="Дюна")
  Book.objects.create(title="Солярис")

  with count_queries() as q:
      qs = Book.objects.filter(is_available=True).order_by("title")
  print(q.count)

  with count_queries() as q:
      first_pass = [book.title for book in qs]
      second_pass = [book.title for book in qs]
  print(q.count)

  with count_queries() as q:
      Book.objects.count()
      Book.objects.count()
  print(q.count)
answer: |
  0
  1
  2
explain: |
  Построение QuerySet не трогает базу. Первый цикл выполнил запрос и
  сохранил результат в `qs`, второй взял его из памяти. А два вызова
  `Book.objects.count()` — два новых запроса: каждый раз QuerySet создаётся
  заново.
```

```exercise
id: fix-exists-count
type: fix
title: Не тащите всё из базы
django: true
prompt: |
  Функции работают правильно, но каждая загружает из базы **все** подходящие
  книги, хотя нужен только ответ «есть ли» и число. Перепишите их так, чтобы
  база отвечала сама: `has_available` — через `exists()`, `available_count` —
  через `count()`.
starter: |
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)


  create_tables(Book)


  def has_available():
      return len(Book.objects.filter(is_available=True)) > 0


  def available_count():
      return len(Book.objects.filter(is_available=True))
solution: |
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)


  create_tables(Book)


  def has_available():
      return Book.objects.filter(is_available=True).exists()


  def available_count():
      return Book.objects.filter(is_available=True).count()
check: |
  from django_lab import count_queries
  assert has_available() is False, "В пустой библиотеке has_available() должна вернуть False."
  assert available_count() == 0, "В пустой библиотеке available_count() должна вернуть 0."
  Book.objects.create(title="Дюна")
  Book.objects.create(title="Солярис")
  Book.objects.create(title="Эдем", is_available=False)
  with count_queries() as q:
      result = has_available()
  assert result is True, f"has_available(): ожидали True, получили {result!r}"
  assert q.count == 1 and "LIMIT 1" in q.queries[0], "has_available должна спрашивать базу через exists(): SELECT … LIMIT 1."
  with count_queries() as q:
      result = available_count()
  assert result == 2, f"available_count(): ожидали 2, получили {result!r}"
  assert q.count == 1 and "COUNT(" in q.queries[0], "available_count должна считать в базе через count(): SELECT COUNT(*)."
hints:
  - "У QuerySet есть методы, которые сразу спрашивают базу о нужном."
  - "`exists()` возвращает `True` или `False`, `count()` — число."
  - "`return Book.objects.filter(is_available=True).exists()` и то же с `.count()`."
explain: |
  `len(qs)` выполняет полный `SELECT` и создаёт объект на каждую строку —
  при тысячах книг это заметно. `exists()` превращается в `SELECT 1 … LIMIT 1`,
  `count()` — в `SELECT COUNT(*)`: база отвечает одним числом.
```

## Итог
- `filter`, `exclude`, `all` возвращают ленивый QuerySet; методы цепляются.
- Запрос уходит при цикле, `list()`, `len()`, `bool()`, печати.
- Для «есть ли» — `exists()`, для «сколько» — `count()`.
- Выполненный QuerySet кеширует результат; новый QuerySet — новый запрос.

# Lookups, сортировка и values {#lookups}

## Зачем это
«Книги до 1970 года», «название содержит…», «авторы из списка» — условия
сложнее равенства. Их задают lookups.

## Как это устроено
Lookup пишется через **двойное подчёркивание** после имени поля:
`поле__условие=значение`.

| Lookup | Смысл | SQL |
|---|---|---|
| `year=1965` (`year__exact`) | равно | `= 1965` |
| `title__icontains="дюн"` | содержит, без учёта регистра | `LIKE '%дюн%'` |
| `title__startswith="Дю"` | начинается с | `LIKE 'Дю%'` |
| `year__gt`, `__gte`, `__lt`, `__lte` | больше, ≥, меньше, ≤ | `>`, `>=`, `<`, `<=` |
| `year__in=[1961, 1965]` | одно из | `IN (…)` |
| `year__range=(1960, 1969)` | в диапазоне | `BETWEEN` |
| `year__isnull=True` | пусто | `IS NULL` |
| `taken_at__year=2026` | год даты | извлечение года |
| `author__name="Лем"` | поле связанной модели | `JOIN` |

`order_by("-year", "title")` — сортировка (минус — по убыванию), срез
`[:10]` — `LIMIT 10`. Вместо объектов можно получить только данные:
`values()` — словари, `values_list()` — кортежи, `values_list(..., flat=True)`
— плоский список.

```python django
from django.db import models
from django_lab import create_tables, sql


class Author(models.Model):
    name = models.CharField(max_length=200)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)


create_tables(Author, Book)
lem = Author.objects.create(name="Станислав Лем")
herbert = Author.objects.create(name="Фрэнк Герберт")
Book.objects.create(title="Солярис", author=lem, year=1961)
Book.objects.create(title="Эдем", author=lem, year=1959)
Book.objects.create(title="Дюна", author=herbert, year=1965)
Book.objects.create(title="Дети Дюны", author=herbert, year=1976)

old = Book.objects.filter(year__lt=1970, author__name__startswith="Станислав").order_by("year")
print(list(old.values_list("title", flat=True)))
print(list(Book.objects.filter(title__contains="Дюн").values("title", "year")))
print(Book.objects.order_by("-year").values_list("title", "year")[:2])
print(sql(old))
```

```vs
python: |
  # static
  Book.objects.filter(
      title__icontains="дюн",
      year__gte=1960,
      author__name__in=["Фрэнк Герберт", "Станислав Лем"],
  ).order_by("-year")
js: |
  await prisma.book.findMany({
    where: {
      title: { contains: "дюн", mode: "insensitive" },
      year: { gte: 1960 },
      author: { name: { in: ["Фрэнк Герберт", "Станислав Лем"] } },
    },
    orderBy: { year: "desc" },
  });
note: |
  Вложенные объекты Prisma в Django сплющены в имена через __: title__icontains,
  author__name__in. Это обычные именованные аргументы Python, поэтому условия
  легко собирать в словарь и передавать как filter(**conditions).
```

:::trap Сравнение не пишут оператором
`Book.objects.filter(year > 1960)` не сработает: Python сначала попытается
вычислить `year > 1960` и упадёт с `NameError`. Условие — только
именованный аргумент: `filter(year__gt=1960)`.
:::

:::trap icontains и кириллица в SQLite
В SQLite (и в тренажёре) `icontains` и `iexact` не различают регистр только
для латиницы: `title__icontains="дюн"` не найдёт «Дюна». В PostgreSQL
кириллица работает правильно. В тренажёре пишите
поисковую строку в том же регистре, что в данных.
:::

```exercise
id: predict-values
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)


  create_tables(Author, Book)
  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  Book.objects.create(title="Солярис", author=lem, year=1961)
  Book.objects.create(title="Эдем", author=lem, year=1959)
  Book.objects.create(title="Дюна", author=herbert, year=1965)

  print(list(Book.objects.order_by("-year").values_list("title", flat=True)))
  print(Book.objects.filter(year__lt=1962).order_by("year").values("title", "author__name").first())
  print(list(Book.objects.order_by("title").values_list("title", "year")[:2]))
answer: |
  ['Дюна', 'Солярис', 'Эдем']
  {'title': 'Эдем', 'author__name': 'Станислав Лем'}
  [('Дюна', 1965), ('Солярис', 1961)]
explain: |
  `flat=True` даёт плоский список значений одного поля. `values()` возвращает
  словари, и через `author__name` можно взять поле связанной модели.
  `values_list` с несколькими полями даёт кортежи, а срез `[:2]` становится
  `LIMIT 2`.
```

```exercise
id: lookups-queries
type: code
title: Запросы к каталогу
django: true
prompt: |
  Напишите функции. Каждая возвращает **список** названий и делает
  **один** запрос, а фильтрует и сортирует база:

  - `older_than(year)` — книги, вышедшие раньше `year`, по возрастанию года;
  - `search(text)` — книги, в названии которых есть `text` без учёта
    регистра, по алфавиту;
  - `by_authors(names)` — книги авторов из списка имён, по алфавиту;
  - `without_year()` — книги без года, по алфавиту.
starter: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)


  create_tables(Author, Book)


  def older_than(year):
      ...


  def search(text):
      ...


  def by_authors(names):
      ...


  def without_year():
      ...
solution: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)


  create_tables(Author, Book)


  def older_than(year):
      return list(Book.objects.filter(year__lt=year).order_by("year").values_list("title", flat=True))


  def search(text):
      return list(Book.objects.filter(title__icontains=text).order_by("title").values_list("title", flat=True))


  def by_authors(names):
      return list(Book.objects.filter(author__name__in=names).order_by("title").values_list("title", flat=True))


  def without_year():
      return list(Book.objects.filter(year__isnull=True).order_by("title").values_list("title", flat=True))
check: |
  from django_lab import count_queries
  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  simmons = Author.objects.create(name="Дэн Симмонс")
  strug = Author.objects.create(name="Аркадий и Борис Стругацкие")
  Book.objects.create(title="Солярис", author=lem, year=1961)
  Book.objects.create(title="Эдем", author=lem, year=1959)
  Book.objects.create(title="Дюна", author=herbert, year=1965)
  Book.objects.create(title="Дети Дюны", author=herbert, year=1976)
  Book.objects.create(title="Hyperion", author=simmons, year=1989)
  Book.objects.create(title="Понедельник начинается в субботу", author=strug)
  Book.objects.create(title="Стажёры", author=strug)

  def run(name, func, *args):
      with count_queries() as q:
          result = func(*args)
      assert isinstance(result, list), f"{name} должна вернуть список, а вернула {type(result).__name__}"
      assert q.count == 1, f"{name}: ожидали один запрос к базе, было {q.count}"
      assert "WHERE" in q.queries[0], f"{name}: фильтровать должна база — используйте filter() с lookup."
      return result

  got = run("older_than", older_than, 1965)
  assert got == ["Эдем", "Солярис"], f"older_than(1965): ожидали ['Эдем', 'Солярис'], получили {got}"
  got = run("older_than", older_than, 1959)
  assert got == [], f"older_than(1959): книга 1959 года не раньше 1959-го, ожидали [], получили {got}"
  got = run("search", search, "Дюн")
  assert got == ["Дети Дюны", "Дюна"], f"search('Дюн'): ожидали ['Дети Дюны', 'Дюна'], получили {got}"
  got = run("search", search, "hyper")
  assert got == ["Hyperion"], f"search('hyper'): поиск без учёта регистра должен найти 'Hyperion', получили {got}"
  got = run("by_authors", by_authors, ["Станислав Лем", "Дэн Симмонс"])
  assert got == ["Hyperion", "Солярис", "Эдем"], f"by_authors: ожидали ['Hyperion', 'Солярис', 'Эдем'], получили {got}"
  got = run("without_year", without_year)
  assert got == ["Понедельник начинается в субботу", "Стажёры"], f"without_year: ожидали книги Стругацких без года, получили {got}"
hints:
  - "Нужные lookups: `year__lt`, `title__icontains`, `author__name__in`, `year__isnull`."
  - "Список названий удобно получить так: `list(qs.order_by(...).values_list(\"title\", flat=True))`."
  - "`return list(Book.objects.filter(year__lt=year).order_by(\"year\").values_list(\"title\", flat=True))` — остальные по тому же образцу."
explain: |
  Lookups превращаются в условия `WHERE`, `order_by` — в `ORDER BY`, а
  `values_list(..., flat=True)` забирает из базы только названия. Вся работа
  делается одним SQL-запросом, без загрузки лишних объектов.
```

## Итог
- Lookups: `поле__условие` — `icontains`, `gte`, `lt`, `in`, `isnull`, `year`; через связи — `author__name`.
- `order_by("-year")` — сортировка, `[:10]` — `LIMIT`.
- `values()` — словари, `values_list(flat=True)` — плоский список.
- В SQLite `icontains` не понимает регистр кириллицы, в PostgreSQL — понимает.

# Массовые операции, Q и F {#bulk-q-f}

## Зачем это
Отметить выданными все книги автора, найти «то или это», уменьшить счётчик
без гонок — всё это должно делаться одним запросом в базе, а не циклом
в Python.

## Как это устроено
**update() и delete() у QuerySet** меняют все подходящие строки одним
SQL-запросом и возвращают, сколько строк затронуто:

```python django
from django.db import models
from django.db.models import F, Q
from django_lab import count_queries, create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)
    copies = models.PositiveIntegerField(default=1)   # поле только для этого урока


create_tables(Author, Book)
lem = Author.objects.create(name="Станислав Лем")
herbert = Author.objects.create(name="Фрэнк Герберт")
for title, year in [("Солярис", 1961), ("Эдем", 1959), ("Непобедимый", 1964)]:
    Book.objects.create(title=title, author=lem, year=year)
dune = Book.objects.create(title="Дюна", author=herbert, year=1965, copies=3)

with count_queries() as q:
    for book in Book.objects.filter(author=lem):      # медленно: 1 + N запросов
        book.is_available = False
        book.save()
print("циклом:", q.count)

with count_queries() as q:
    changed = Book.objects.filter(author=lem).update(is_available=True)
print("update():", q.count, "изменено", changed)

# Q — «или» и «не»
old_or_herbert = Book.objects.filter(Q(year__lt=1960) | Q(author__name="Фрэнк Герберт"))
print(sorted(old_or_herbert.values_list("title", flat=True)))
print(Book.objects.filter(~Q(author=lem)).count())

# F — значение колонки в самой базе
Book.objects.filter(pk=dune.pk).update(copies=F("copies") - 1)
dune.refresh_from_db()
print(dune.copies)
```

- **Q** — условие-объект. Их соединяют `|` (ИЛИ), `&` (И) и отрицают `~`.
  Обычные именованные аргументы в `filter()` — это всегда И.
- **F("поле")** — ссылка на колонку. `update(copies=F("copies") - 1)`
  превращается в `SET copies = copies - 1`: база вычитает сама, и два
  одновременных запроса не затрут друг друга. Ещё F сравнивает поля между
  собой: `filter(copies__gt=F("reserved"))`.

`QuerySet.update()` не вызывает `save()` у объектов: `auto_now` не
обновится, переопределённый `save()` не сработает.

```vs
python: |
  # static
  Book.objects.filter(author=lem).update(is_available=False)
  Book.objects.filter(Q(year__lt=1960) | Q(author__name="Фрэнк Герберт"))
  Book.objects.filter(pk=5).update(copies=F("copies") - 1)
js: |
  await prisma.book.updateMany({ where: { authorId: 1 }, data: { isAvailable: false } });
  await prisma.book.findMany({
    where: { OR: [{ year: { lt: 1960 } }, { author: { name: "Фрэнк Герберт" } }] },
  });
  await prisma.book.update({ where: { id: 5 }, data: { copies: { decrement: 1 } } });
note: |
  OR в Prisma — массив условий, в Django — объекты Q через |.
  decrement в Prisma и F("copies") - 1 в Django решают одну задачу:
  вычисление происходит в базе, а не в коде.
```

:::trap Прочитать, изменить, записать
`book.copies = book.copies - 1; book.save()` — гонка: два запроса прочитали
3, оба записали 2, а выдали две книги. `update(copies=F("copies") - 1)`
выполняет вычитание внутри базы атомарно.
:::

```exercise
id: quiz-q-or
type: quiz
prompt: Какой запрос найдёт книги, вышедшие до 1950 года, **или** книги Лема?
options:
  - "`Book.objects.filter(Q(year__lt=1950) | Q(author__name=\"Станислав Лем\"))`"
  - "`Book.objects.filter(year__lt=1950, author__name=\"Станислав Лем\")`"
  - "`Book.objects.filter(year__lt=1950).filter(author__name=\"Станислав Лем\")`"
  - "`Book.objects.exclude(year__gte=1950, author__name=\"Станислав Лем\")`"
answer: 0
explain: |
  Несколько аргументов в одном `filter()` и цепочка `filter().filter()`
  соединяют условия через И. Для «или» нужны объекты `Q` и оператор `|`.
```

```exercise
id: bulk-q-f
type: code
title: Один запрос вместо цикла
django: true
prompt: |
  Напишите три функции, каждая — **одним** запросом к базе:

  - `close_author(name)` — отмечает все книги автора выданными
    (`is_available=False`) и возвращает число изменённых книг;
  - `take_copy(book_id)` — уменьшает `copies` на 1, но только если
    экземпляров больше нуля. Возвращает `True`, если экземпляр выдан, иначе `False`.
    Используйте `F`;
  - `find(text)` — список названий книг, где `text` есть в названии **или**
    в имени автора (`icontains`), по алфавиту. Используйте `Q`.
starter: |
  from django.db import models
  from django.db.models import F, Q
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      is_available = models.BooleanField(default=True)
      copies = models.PositiveIntegerField(default=1)


  create_tables(Author, Book)


  def close_author(name):
      ...


  def take_copy(book_id):
      ...


  def find(text):
      ...
solution: |
  from django.db import models
  from django.db.models import F, Q
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      is_available = models.BooleanField(default=True)
      copies = models.PositiveIntegerField(default=1)


  create_tables(Author, Book)


  def close_author(name):
      return Book.objects.filter(author__name=name).update(is_available=False)


  def take_copy(book_id):
      updated = Book.objects.filter(pk=book_id, copies__gt=0).update(copies=F("copies") - 1)
      return updated == 1


  def find(text):
      condition = Q(title__icontains=text) | Q(author__name__icontains=text)
      return list(Book.objects.filter(condition).order_by("title").values_list("title", flat=True))
check: |
  from django_lab import count_queries
  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  solaris = Book.objects.create(title="Солярис", author=lem, copies=2)
  Book.objects.create(title="Эдем", author=lem)
  Book.objects.create(title="Глас Господа", author=lem)
  dune = Book.objects.create(title="Дюна", author=herbert, copies=1)
  Book.objects.create(title="Мир Дюны", author=herbert)

  with count_queries() as q:
      changed = close_author("Станислав Лем")
  assert changed == 3, f"close_author: ожидали 3 изменённые книги, получили {changed!r}"
  assert q.count == 1, f"close_author: ожидали один запрос (update у QuerySet), было {q.count}"
  assert Book.objects.filter(author=lem, is_available=True).count() == 0, "Все книги Лема должны стать выданными."
  assert Book.objects.filter(author=herbert, is_available=True).count() == 2, "Книги других авторов трогать нельзя."

  with count_queries() as q:
      result = take_copy(dune.pk)
  assert result is True, f"take_copy для книги с 1 экземпляром: ожидали True, получили {result!r}"
  assert q.count == 1, f"take_copy: ожидали один запрос (update с F), было {q.count}"
  dune.refresh_from_db()
  assert dune.copies == 0, f"После выдачи должно остаться 0 экземпляров, а осталось {dune.copies}"
  result = take_copy(dune.pk)
  assert result is False, f"Экземпляров нет — take_copy должна вернуть False, вернула {result!r}"
  dune.refresh_from_db()
  assert dune.copies == 0, "Число экземпляров не должно уходить ниже нуля."
  assert take_copy(solaris.pk) is True and Book.objects.get(pk=solaris.pk).copies == 1, "У «Соляриса» было 2 экземпляра — должен остаться 1."

  with count_queries() as q:
      got = find("Дюн")
  assert q.count == 1, f"find: ожидали один запрос, было {q.count}"
  assert got == ["Дюна", "Мир Дюны"], f"find('Дюн'): ожидали ['Дюна', 'Мир Дюны'], получили {got}"
  got = find("Лем")
  assert got == ["Глас Господа", "Солярис", "Эдем"], f"find('Лем'): ожидали книги Лема по имени автора, получили {got}"
hints:
  - "`close_author`: `filter(author__name=name).update(...)` — `update` возвращает число строк."
  - "`take_copy`: отфильтруйте по `pk` и `copies__gt=0`, затем `update(copies=F(\"copies\") - 1)`. Вернулось 1 — значит выдали."
  - "`find`: `Q(title__icontains=text) | Q(author__name__icontains=text)` внутри `filter()`, затем `order_by` и `values_list`."
explain: |
  `update()` у QuerySet — один `UPDATE` на все строки сразу. Условие
  `copies__gt=0` вместе с `F("copies") - 1` превращает проверку и
  вычитание в один атомарный запрос: база не даст уйти ниже нуля даже при
  одновременных выдачах. `Q` с `|` даёт условие «или».
```

## Итог
- `QuerySet.update()` / `delete()` — один запрос на все строки, без `save()`.
- `Q` — условия с `|` (или), `&` (и), `~` (не).
- `F("поле")` — значение колонки в базе: атомарные счётчики и сравнение полей.
- Читать-менять-сохранять в Python — риск гонки; считайте в базе.

# Связи: ForeignKey и ManyToMany {#relations}

## Зачем это
У книги есть автор, у автора — много книг, у книги — много тегов. Связи
позволяют ходить между моделями, не собирая данные руками.

## Как это устроено
**ForeignKey** — «многие к одному»: у многих книг один автор. В таблице
книг появляется колонка `author_id`.

```python static
class Book(models.Model):
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    tags = models.ManyToManyField("Tag", blank=True, related_name="books")
```

- `book.author` — объект автора (запрос к базе при первом обращении);
  `book.author_id` — просто число, без запроса.
- `related_name="books"` — имя обратной связи: `author.books.all()`.
  Без него было бы `author.book_set`.
- `on_delete` — что делать с книгами, если удалили автора:
  `CASCADE` — удалить и их, `PROTECT` — запретить удаление автора
  (`ProtectedError`), `SET_NULL` — обнулить ссылку (нужно `null=True`).

**ManyToManyField** — «многие ко многим»: у книги много тегов, у тега много
книг. Django создаёт промежуточную таблицу `library_book_tags` сам.

```python django
from django.db import models
from django_lab import create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)


class Tag(models.Model):
    name = models.CharField(max_length=50, unique=True)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    tags = models.ManyToManyField(Tag, blank=True, related_name="books")


create_tables(Author, Tag, Book)
lem = Author.objects.create(name="Станислав Лем")
solaris = Book.objects.create(title="Солярис", author=lem, year=1961)
lem.books.create(title="Эдем", year=1959)          # автор подставится сам

fantasy = Tag.objects.create(name="фантастика")
classic = Tag.objects.create(name="классика")
solaris.tags.add(fantasy, classic)                  # связать
solaris.tags.remove(classic)                        # отвязать
print([tag.name for tag in solaris.tags.all()])
print([book.title for book in fantasy.books.all()])
print(sorted(lem.books.values_list("title", flat=True)))

# фильтры через связи — в обе стороны
print(Book.objects.filter(tags__name="фантастика").count())
print(Author.objects.filter(books__year__lt=1960).distinct().count())
```

Ещё у ManyToMany есть `set([...])` — заменить набор целиком — и `clear()`.
Если у связи есть свои данные (например, когда тег поставлен), промежуточную
модель описывают сами и указывают `through`:

```python static
class BookTag(models.Model):
    book = models.ForeignKey(Book, on_delete=models.CASCADE)
    tag = models.ForeignKey(Tag, on_delete=models.CASCADE)
    added_at = models.DateTimeField(auto_now_add=True)


class Book(models.Model):
    tags = models.ManyToManyField(Tag, through="BookTag", related_name="books")
```

```vs
python: |
  # static
  class Book(models.Model):
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")

  lem.books.all()
js: |
  // schema.prisma
  model Book {
    authorId Int
    author   Author @relation(fields: [authorId], references: [id], onDelete: Cascade)
  }
  model Author {
    books Book[]
  }

  await prisma.author.findUnique({ where: { id: 1 } }).books();
note: |
  В Prisma обе стороны связи описывают в схеме. В Django связь объявляется
  один раз, в модели с ForeignKey, а обратная сторона появляется сама — под
  именем из related_name.
```

:::trap CASCADE удаляет молча
`author.delete()` с `on_delete=models.CASCADE` удалит и все его книги, и их
связи с тегами. Для важных данных выбирайте `PROTECT` — тогда удалить
автора с книгами не получится.
:::

:::trap Повторы при фильтре через связь
`Author.objects.filter(books__year__lt=1960)` вернёт автора столько раз,
сколько у него подходящих книг: это `JOIN`. Добавьте `.distinct()`.
:::

```exercise
id: predict-cascade
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      tags = models.ManyToManyField(Tag, blank=True, related_name="books")


  create_tables(Author, Tag, Book)
  lem = Author.objects.create(name="Станислав Лем")
  solaris = lem.books.create(title="Солярис")
  lem.books.create(title="Эдем")
  fantasy = Tag.objects.create(name="фантастика")
  solaris.tags.add(fantasy)

  print(lem.books.count(), fantasy.books.count())
  lem.delete()
  print(Book.objects.count(), Tag.objects.count(), fantasy.books.count())
answer: |
  2 1
  0 1 0
explain: |
  `CASCADE` удалил вместе с автором обе его книги и их связи с тегами. Сам тег
  остался: он не принадлежит книге, удалилась только строка в промежуточной
  таблице.
```

```exercise
id: relations-code
type: code
title: Авторы, книги, теги
django: true
prompt: |
  Напишите функции:

  - `titles_by(author)` — названия книг автора по алфавиту (через `related_name`);
  - `tag_book(book, *names)` — ставит книге теги с такими именами (тег без
    записи в базе нужно создать) и возвращает отсортированный список **всех**
    имён тегов книги;
  - `books_with_tag(name)` — названия книг с этим тегом по алфавиту;
  - `authors_before(year)` — имена авторов, у которых есть книга раньше `year`,
    без повторов, по алфавиту.
starter: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      tags = models.ManyToManyField(Tag, blank=True, related_name="books")


  create_tables(Author, Tag, Book)


  def titles_by(author):
      ...


  def tag_book(book, *names):
      ...


  def books_with_tag(name):
      ...


  def authors_before(year):
      ...
solution: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      tags = models.ManyToManyField(Tag, blank=True, related_name="books")


  create_tables(Author, Tag, Book)


  def titles_by(author):
      return list(author.books.order_by("title").values_list("title", flat=True))


  def tag_book(book, *names):
      for name in names:
          tag, _ = Tag.objects.get_or_create(name=name)
          book.tags.add(tag)
      return sorted(book.tags.values_list("name", flat=True))


  def books_with_tag(name):
      return list(Book.objects.filter(tags__name=name).order_by("title").values_list("title", flat=True))


  def authors_before(year):
      authors = Author.objects.filter(books__year__lt=year).distinct().order_by("name")
      return list(authors.values_list("name", flat=True))
check: |
  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  Author.objects.create(name="Урсула Ле Гуин")
  solaris = Book.objects.create(title="Солярис", author=lem, year=1961)
  eden = Book.objects.create(title="Эдем", author=lem, year=1959)
  dune = Book.objects.create(title="Дюна", author=herbert, year=1965)
  got = titles_by(lem)
  assert list(got) == ["Солярис", "Эдем"], f"titles_by(Лем): ожидали ['Солярис', 'Эдем'], получили {got!r}"
  got = tag_book(solaris, "фантастика", "классика")
  assert got == ["классика", "фантастика"], f"tag_book: ожидали ['классика', 'фантастика'], получили {got!r}"
  got = tag_book(dune, "фантастика")
  assert got == ["фантастика"], f"tag_book(dune): ожидали ['фантастика'], получили {got!r}"
  assert Tag.objects.count() == 2, f"Существующий тег не нужно создавать заново, а тегов стало {Tag.objects.count()}"
  got = tag_book(solaris, "Лем")
  assert got == ["Лем", "классика", "фантастика"], f"tag_book должна вернуть все теги книги, получили {got!r}"
  got = books_with_tag("фантастика")
  assert list(got) == ["Дюна", "Солярис"], f"books_with_tag('фантастика'): ожидали ['Дюна', 'Солярис'], получили {got!r}"
  assert list(books_with_tag("детектив")) == [], "Для тега без книг ожидали пустой список."
  got = authors_before(1966)
  assert list(got) == ["Станислав Лем", "Фрэнк Герберт"], f"authors_before(1966): ожидали ['Станислав Лем', 'Фрэнк Герберт'] без повторов, получили {got!r}"
  got = authors_before(1960)
  assert list(got) == ["Станислав Лем"], f"authors_before(1960): ожидали ['Станислав Лем'], получили {got!r}"
hints:
  - "Обратная связь: `author.books`; связь с тегами: `book.tags`; книги тега — фильтр `tags__name`."
  - "Тег «найти или создать» — `Tag.objects.get_or_create(name=name)`, привязать — `book.tags.add(tag)`."
  - "`authors_before`: `Author.objects.filter(books__year__lt=year).distinct().order_by(\"name\")`."
explain: |
  `related_name` даёт короткий путь от автора к книгам и от тега к книгам,
  а двойное подчёркивание (`tags__name`, `books__year__lt`) — фильтр через
  связь. `distinct()` убирает повторы, которые появляются из-за `JOIN`.
```

## Итог
- `ForeignKey` — «многие к одному», `on_delete` решает судьбу книг при удалении автора.
- `related_name` — имя обратной связи: `author.books.all()`.
- `ManyToManyField` — `add`, `remove`, `set`, `clear`; своя промежуточная модель — через `through`.
- Фильтры через связи — `author__name`, `tags__name`; при `JOIN` помогает `distinct()`.

# N+1: select_related и prefetch_related {#n-plus-one}

## Зачем это
Список из 100 книг с авторами легко превращается в 101 запрос к базе.
Страница тормозит, хотя код выглядит невинно. Это проблема N+1.

## Как это устроено
Обращение к `book.author` догружает автора отдельным запросом. В цикле по
N книгам — 1 запрос за книгами + N за авторами.

- `select_related("author")` — забирает авторов **в том же запросе** через
  `JOIN`. Для `ForeignKey` и `OneToOne`.
- `prefetch_related("tags")` — **вторым запросом** забирает все теги для
  всех книг сразу и раскладывает по книгам в Python. Для `ManyToMany` и
  обратных связей (`author.books`).

```python django
from django.db import models
from django_lab import count_queries, create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)


class Tag(models.Model):
    name = models.CharField(max_length=50, unique=True)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    tags = models.ManyToManyField(Tag, blank=True, related_name="books")


create_tables(Author, Tag, Book)
fantasy = Tag.objects.create(name="фантастика")
for i in range(5):
    author = Author.objects.create(name=f"Автор {i}")
    book = Book.objects.create(title=f"Книга {i}", author=author)
    book.tags.add(fantasy)

with count_queries() as q:
    rows = [(book.title, book.author.name) for book in Book.objects.all()]
print("без оптимизации:", q.count)

with count_queries() as q:
    rows = [(book.title, book.author.name) for book in Book.objects.select_related("author")]
print("select_related:", q.count)

with count_queries() as q:
    rows = [
        (book.title, book.author.name, [tag.name for tag in book.tags.all()])
        for book in Book.objects.select_related("author").prefetch_related("tags")
    ]
print("select + prefetch:", q.count)
print(q.queries[-1])
```

Число запросов больше не зависит от числа книг: 5 книг или 5000 — всё
равно 2 запроса.

```vs
python: |
  # static
  books = Book.objects.select_related("author").prefetch_related("tags")
  for book in books:
      print(book.title, book.author.name, [t.name for t in book.tags.all()])
js: |
  const books = await prisma.book.findMany({
    include: { author: true, tags: true },
  });
  for (const book of books) {
    console.log(book.title, book.author.name, book.tags.map((t) => t.name));
  }
note: |
  В Prisma связанные данные не подгружаются сами — без include их просто
  нет, и N+1 приходится писать явно. В Django связи доступны всегда, но
  догружаются по одной; select_related и prefetch_related — аналог include,
  который нужно не забыть.
```

:::trap Фильтр внутри цикла ломает prefetch
`book.tags.all()` берёт заранее загруженные теги, а `book.tags.filter(...)` —
это новый запрос для каждой книги. Если нужен фильтр, задайте его заранее:
`prefetch_related(Prefetch("tags", queryset=Tag.objects.filter(...)))`.
:::

```exercise
id: quiz-select-prefetch
type: quiz
prompt: В каких случаях нужен `prefetch_related`, а не `select_related`?
options:
  - "Показать у каждой книги её автора (`book.author`)"
  - "Показать у каждой книги все её теги (`book.tags`)"
  - "Показать у каждого автора все его книги (`author.books`)"
answer: [1, 2]
explain: |
  `select_related` делает `JOIN` и подходит, когда с каждой строкой связана
  одна запись (`ForeignKey`). Когда записей много — теги книги, книги
  автора — `JOIN` размножил бы строки, поэтому `prefetch_related` делает
  отдельный запрос и раскладывает результат сам.
```

```exercise
id: fix-n-plus-one
type: fix
title: Каталог за два запроса
django: true
prompt: |
  Функция `catalog()` возвращает книги с авторами и тегами, но делает
  1 + 2N запросов. Добавьте в запрос `select_related` и `prefetch_related`,
  чтобы запросов было не больше двух при любом числе книг. Результат
  функции меняться не должен.
starter: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      tags = models.ManyToManyField(Tag, blank=True, related_name="books")


  create_tables(Author, Tag, Book)


  def catalog():
      result = []
      for book in Book.objects.order_by("title"):
          result.append({
              "title": book.title,
              "author": book.author.name,
              "tags": sorted(tag.name for tag in book.tags.all()),
          })
      return result
solution: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      tags = models.ManyToManyField(Tag, blank=True, related_name="books")


  create_tables(Author, Tag, Book)


  def catalog():
      result = []
      books = Book.objects.select_related("author").prefetch_related("tags").order_by("title")
      for book in books:
          result.append({
              "title": book.title,
              "author": book.author.name,
              "tags": sorted(tag.name for tag in book.tags.all()),
          })
      return result
check: |
  from django_lab import count_queries
  fantasy = Tag.objects.create(name="фантастика")
  classic = Tag.objects.create(name="классика")
  for i in range(6):
      author = Author.objects.create(name=f"Автор {i}")
      book = Book.objects.create(title=f"Книга {i}", author=author)
      if i % 2 == 0:
          book.tags.add(fantasy, classic)
  with count_queries() as q:
      rows = catalog()
  assert len(rows) == 6, f"Ожидали 6 книг, получили {len(rows)}"
  assert rows[0] == {"title": "Книга 0", "author": "Автор 0", "tags": ["классика", "фантастика"]}, f"Первая книга не совпадает: {rows[0]!r}"
  assert rows[1] == {"title": "Книга 1", "author": "Автор 1", "tags": []}, f"Вторая книга не совпадает: {rows[1]!r}"
  assert q.count <= 2, f"catalog() делает {q.count} запросов, а нужно не больше 2."
hints:
  - "Автор у книги один (`ForeignKey`), тегов много (`ManyToMany`) — им нужны разные методы."
  - "`select_related(\"author\")` — для автора, `prefetch_related(\"tags\")` — для тегов."
  - "`Book.objects.select_related(\"author\").prefetch_related(\"tags\").order_by(\"title\")`."
explain: |
  `select_related("author")` приносит авторов в том же запросе через `JOIN`,
  `prefetch_related("tags")` — одним дополнительным запросом все теги сразу.
  Цикл и `book.tags.all()` остались прежними — они просто берут уже
  загруженные данные.
```

## Итог
- N+1: обращение к связи в цикле — по запросу на каждую строку.
- `select_related` — `JOIN` для `ForeignKey`/`OneToOne`, один запрос.
- `prefetch_related` — отдельный запрос для `ManyToMany` и обратных связей.
- Проверяйте число запросов: в тренажёре `count_queries`, в проекте — django-debug-toolbar или логи.

# Агрегации и транзакции {#aggregate-atomic}

## Зачем это
«Сколько книг у каждого автора» и «выдать книгу так, чтобы данные не
остались наполовину изменёнными» — типичные задачи, которые база решает
лучше Python.

## Как это устроено
**aggregate()** считает по всей выборке и возвращает словарь.
**annotate()** добавляет вычисленное поле **каждому** объекту — как
`GROUP BY` в SQL. По аннотации можно фильтровать и сортировать.

```python django
from django.db import models, transaction
from django.db.models import Count, Max, Min, Q
from django_lab import count_queries, create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)


create_tables(Author, Book)
lem = Author.objects.create(name="Станислав Лем")
herbert = Author.objects.create(name="Фрэнк Герберт")
Author.objects.create(name="Урсула Ле Гуин")
Book.objects.create(title="Солярис", author=lem, year=1961)
Book.objects.create(title="Эдем", author=lem, year=1959, is_available=False)
Book.objects.create(title="Дюна", author=herbert, year=1965)

print(Book.objects.aggregate(first=Min("year"), last=Max("year"), total=Count("id")))

with count_queries() as q:
    authors = Author.objects.annotate(
        total=Count("books"),
        available=Count("books", filter=Q(books__is_available=True)),
    ).order_by("-total", "name")
    for author in authors:
        print(author.name, author.total, author.available)
print("запросов:", q.count)

print(list(Author.objects.annotate(total=Count("books")).filter(total=0).values_list("name", flat=True)))
```

**Транзакции.** `transaction.atomic()` — блок «всё или ничего»: если внутри
вылетело исключение, все изменения в базе откатываются.

```python django
from django.db import models, transaction
from django_lab import create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)
    is_available = models.BooleanField(default=True)


create_tables(Book)
dune = Book.objects.create(title="Дюна")


def take_books(ids):
    with transaction.atomic():
        for book_id in ids:
            changed = Book.objects.filter(pk=book_id, is_available=True).update(is_available=False)
            if not changed:
                raise ValueError(f"Книгу {book_id} выдать нельзя")


try:
    take_books([dune.pk, 999])
except ValueError as error:
    print(error)
dune.refresh_from_db()
print("Дюна свободна:", dune.is_available)   # первая выдача откатилась
```

`atomic` работает и как декоратор: `@transaction.atomic` над функцией. Если
нужно, чтобы две выдачи одной книги не прошли одновременно, внутри
транзакции строки блокируют через `select_for_update()`.

```vs
python: |
  # static
  Author.objects.annotate(total=Count("books")).order_by("-total")

  with transaction.atomic():
      ...
js: |
  await prisma.author.findMany({
    include: { _count: { select: { books: true } } },
  });

  await prisma.$transaction(async (tx) => {
    // ...
  });
note: |
  _count в Prisma и annotate(Count(...)) в Django считают связанные записи
  в базе. Транзакция в Prisma — функция с отдельным клиентом tx, в Django —
  блок with: все запросы внутри него автоматически идут в одной транзакции.
```

:::trap Исключение ловят снаружи atomic
Если поймать исключение **внутри** блока `atomic` и продолжить, Django не
узнает об ошибке и попытается сохранить половину изменений. Ловите ошибку
снаружи блока — как в примере выше.
:::

```exercise
id: predict-atomic
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models, transaction
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)


  create_tables(Book)
  Book.objects.create(title="Дюна")
  Book.objects.create(title="Солярис")


  def close_all(fail):
      with transaction.atomic():
          Book.objects.update(is_available=False)
          if fail:
              raise ValueError("сбой")


  try:
      close_all(fail=True)
  except ValueError:
      print("ошибка")
  print(Book.objects.filter(is_available=True).count())
  close_all(fail=False)
  print(Book.objects.filter(is_available=True).count())
answer: |
  ошибка
  2
  0
explain: |
  В первый раз `update()` выполнился, но исключение вылетело внутри
  `atomic`, и транзакция откатилась — обе книги снова свободны. Во второй
  раз блок завершился без ошибки, и изменения сохранились.
```

```exercise
id: author-stats
type: code
title: Статистика авторов
django: true
prompt: |
  Напишите функции:

  - `author_stats()` — список кортежей `(имя, всего_книг, доступных_книг)`
    по всем авторам, включая авторов без книг. Сортировка: по числу книг
    по убыванию, при равенстве — по имени. **Один** запрос к базе.
  - `prolific(min_books)` — имена авторов, у которых не меньше `min_books`
    книг, по алфавиту.
starter: |
  from django.db import models
  from django.db.models import Count, Q
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      is_available = models.BooleanField(default=True)


  create_tables(Author, Book)


  def author_stats():
      ...


  def prolific(min_books):
      ...
solution: |
  from django.db import models
  from django.db.models import Count, Q
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      is_available = models.BooleanField(default=True)


  create_tables(Author, Book)


  def author_stats():
      authors = Author.objects.annotate(
          total=Count("books"),
          available=Count("books", filter=Q(books__is_available=True)),
      ).order_by("-total", "name")
      return list(authors.values_list("name", "total", "available"))


  def prolific(min_books):
      authors = Author.objects.annotate(total=Count("books")).filter(total__gte=min_books)
      return list(authors.order_by("name").values_list("name", flat=True))
check: |
  from django_lab import count_queries
  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  strug = Author.objects.create(name="Аркадий и Борис Стругацкие")
  Author.objects.create(name="Урсула Ле Гуин")
  for title, available in [("Солярис", True), ("Эдем", False), ("Непобедимый", True)]:
      Book.objects.create(title=title, author=lem, is_available=available)
  for title, available in [("Дюна", False), ("Мессия Дюны", True)]:
      Book.objects.create(title=title, author=herbert, is_available=available)
  for title in ["Пикник на обочине", "Трудно быть богом"]:
      Book.objects.create(title=title, author=strug)
  with count_queries() as q:
      stats = author_stats()
  expected = [
      ("Станислав Лем", 3, 2),
      ("Аркадий и Борис Стругацкие", 2, 2),
      ("Фрэнк Герберт", 2, 1),
      ("Урсула Ле Гуин", 0, 0),
  ]
  assert [tuple(row) for row in stats] == expected, f"author_stats(): ожидали {expected}, получили {stats!r}"
  assert q.count == 1, f"author_stats() делает {q.count} запросов, а нужен один — используйте annotate."
  got = prolific(2)
  assert list(got) == ["Аркадий и Борис Стругацкие", "Станислав Лем", "Фрэнк Герберт"], f"prolific(2): получили {got!r}"
  got = prolific(3)
  assert list(got) == ["Станислав Лем"], f"prolific(3): ожидали ['Станислав Лем'], получили {got!r}"
hints:
  - "`annotate(total=Count(\"books\"))` добавит каждому автору число книг."
  - "Для доступных — `Count(\"books\", filter=Q(books__is_available=True))`. Потом `order_by(\"-total\", \"name\")` и `values_list`."
  - "`prolific`: `annotate(total=Count(\"books\")).filter(total__gte=min_books).order_by(\"name\")`."
explain: |
  `annotate` превращается в `GROUP BY` с `COUNT`: база посчитала книги всех
  авторов одним запросом, включая авторов без книг (у них 0). `filter`
  с условием в `Count` считает только доступные, а фильтр по аннотации
  становится `HAVING`.
```

## Итог
- `aggregate()` — итог по всей выборке, `annotate()` — поле для каждого объекта.
- `Count("books", filter=Q(...))` — подсчёт с условием; по аннотации можно фильтровать.
- `transaction.atomic()` — всё или ничего; исключение ловят снаружи блока.
- Одновременные изменения одной записи — `select_for_update()` внутри транзакции.

# Босс главы: каталог на ORM {#boss}

Соберите всё вместе: фильтры и lookups, связи, N+1, аннотации и транзакцию.

```exercise
id: boss-orm-catalog
type: code
title: Каталог на ORM
boss: true
django: true
prompt: |
  Модели «Библиотеки» уже описаны. Напишите четыре функции:

  1. `available_titles(tag=None)` — названия доступных книг по алфавиту.
     Если передан `tag` — только книги с тегом с таким именем.
  2. `author_report()` — список словарей `{"name", "books", "available"}`
     по всем авторам: сколько у автора книг и сколько из них доступно.
     Сортировка: по `books` по убыванию, затем по имени. **Один** запрос.
  3. `catalog_page(page, size=2)` — страница каталога (страницы с 1),
     книги по алфавиту, каждая — `{"title", "author", "tags"}`, где `author` —
     имя, а `tags` — отсортированный список имён тегов. **Не больше двух**
     запросов при любом `size`.
  4. `give_out(book_ids)` — выдаёт все книги из списка (`is_available=False`).
     Если хоть одной книги нет или она уже выдана — бросает `ValueError`,
     и **ни одна** книга не меняется. Возвращает число выданных книг.
starter: |
  from django.db import models, transaction
  from django.db.models import Count, Q
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)
      tags = models.ManyToManyField("Tag", blank=True, related_name="books")

      def __str__(self):
          return self.title


  create_tables(Author, Tag, Book)


  def available_titles(tag=None):
      ...


  def author_report():
      ...


  def catalog_page(page, size=2):
      ...


  def give_out(book_ids):
      ...
solution: |
  from django.db import models, transaction
  from django.db.models import Count, Q
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)
      tags = models.ManyToManyField("Tag", blank=True, related_name="books")

      def __str__(self):
          return self.title


  create_tables(Author, Tag, Book)


  def available_titles(tag=None):
      books = Book.objects.filter(is_available=True)
      if tag is not None:
          books = books.filter(tags__name=tag)
      return list(books.order_by("title").values_list("title", flat=True))


  def author_report():
      authors = Author.objects.annotate(
          books_count=Count("books"),
          available_count=Count("books", filter=Q(books__is_available=True)),
      ).order_by("-books_count", "name")
      return [
          {"name": a.name, "books": a.books_count, "available": a.available_count}
          for a in authors
      ]


  def catalog_page(page, size=2):
      start = (page - 1) * size
      books = (
          Book.objects.select_related("author")
          .prefetch_related("tags")
          .order_by("title")[start:start + size]
      )
      return [
          {
              "title": book.title,
              "author": book.author.name,
              "tags": sorted(tag.name for tag in book.tags.all()),
          }
          for book in books
      ]


  def give_out(book_ids):
      with transaction.atomic():
          for book_id in book_ids:
              changed = Book.objects.filter(pk=book_id, is_available=True).update(is_available=False)
              if not changed:
                  raise ValueError(f"Книгу {book_id} выдать нельзя")
      return len(book_ids)
check: |
  from django_lab import count_queries
  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  strug = Author.objects.create(name="Аркадий и Борис Стругацкие")
  Author.objects.create(name="Урсула Ле Гуин")
  fantasy = Tag.objects.create(name="фантастика")
  classic = Tag.objects.create(name="классика")
  solaris = Book.objects.create(title="Солярис", author=lem, year=1961)
  eden = Book.objects.create(title="Эдем", author=lem, year=1959, is_available=False)
  invincible = Book.objects.create(title="Непобедимый", author=lem, year=1964)
  dune = Book.objects.create(title="Дюна", author=herbert, year=1965)
  picnic = Book.objects.create(title="Пикник на обочине", author=strug, year=1972)
  solaris.tags.add(fantasy, classic)
  eden.tags.add(fantasy)
  dune.tags.add(fantasy)
  picnic.tags.add(classic)

  got = available_titles()
  assert list(got) == ["Дюна", "Непобедимый", "Пикник на обочине", "Солярис"], f"available_titles(): получили {got!r}"
  got = available_titles("фантастика")
  assert list(got) == ["Дюна", "Солярис"], f"available_titles('фантастика'): ожидали ['Дюна', 'Солярис'] (Эдем выдан), получили {got!r}"
  assert list(available_titles("детектив")) == [], "Для тега без книг ожидали пустой список."

  with count_queries() as q:
      report = author_report()
  expected = [
      {"name": "Станислав Лем", "books": 3, "available": 2},
      {"name": "Аркадий и Борис Стругацкие", "books": 1, "available": 1},
      {"name": "Фрэнк Герберт", "books": 1, "available": 1},
      {"name": "Урсула Ле Гуин", "books": 0, "available": 0},
  ]
  assert list(report) == expected, f"author_report(): ожидали {expected}, получили {report!r}"
  assert q.count == 1, f"author_report() делает {q.count} запросов, а нужен один."

  with count_queries() as q:
      page = catalog_page(1)
  assert q.count <= 2, f"catalog_page делает {q.count} запросов, а нужно не больше двух."
  expected = [
      {"title": "Дюна", "author": "Фрэнк Герберт", "tags": ["фантастика"]},
      {"title": "Непобедимый", "author": "Станислав Лем", "tags": []},
  ]
  assert list(page) == expected, f"catalog_page(1): ожидали {expected}, получили {page!r}"
  page = catalog_page(2)
  expected = [
      {"title": "Пикник на обочине", "author": "Аркадий и Борис Стругацкие", "tags": ["классика"]},
      {"title": "Солярис", "author": "Станислав Лем", "tags": ["классика", "фантастика"]},
  ]
  assert list(page) == expected, f"catalog_page(2): ожидали {expected}, получили {page!r}"
  page = catalog_page(1, size=5)
  assert [row["title"] for row in page] == ["Дюна", "Непобедимый", "Пикник на обочине", "Солярис", "Эдем"], "catalog_page(1, size=5): ожидали все пять книг по алфавиту."
  assert list(catalog_page(4)) == [], "Страница за концом каталога должна быть пустой."

  try:
      give_out([dune.pk, eden.pk])
  except ValueError:
      pass
  else:
      raise AssertionError("give_out с уже выданным «Эдемом» должна бросить ValueError.")
  dune.refresh_from_db()
  assert dune.is_available, "После ошибки в give_out «Дюна» должна остаться доступной — все изменения откатываются."
  try:
      give_out([solaris.pk, 9999])
  except ValueError:
      pass
  else:
      raise AssertionError("give_out с несуществующей книгой должна бросить ValueError.")
  solaris.refresh_from_db()
  assert solaris.is_available, "После ошибки «Солярис» должен остаться доступным."
  assert give_out([dune.pk, solaris.pk]) == 2, "give_out должна вернуть число выданных книг."
  assert not Book.objects.get(pk=dune.pk).is_available and not Book.objects.get(pk=solaris.pk).is_available, "Обе книги должны стать выданными."
hints:
  - "`available_titles` — `filter(is_available=True)`, при теге ещё `filter(tags__name=tag)`, затем `order_by(\"title\").values_list(\"title\", flat=True)`. `author_report` — `annotate` с двумя `Count`, второй с `filter=Q(books__is_available=True)`."
  - "`catalog_page`: `select_related(\"author\")`, `prefetch_related(\"tags\")`, `order_by(\"title\")` и срез `[start:start + size]`, где `start = (page - 1) * size`."
  - "`give_out`: внутри `with transaction.atomic():` для каждого id выполните `Book.objects.filter(pk=book_id, is_available=True).update(is_available=False)`; вернулся 0 — `raise ValueError(...)`. Исключение откатит всё, что успели изменить."
explain: |
  Фильтры через связь (`tags__name`) и `values_list` отдают ровно нужные
  данные. `annotate` с `Count` считает всё в одном `GROUP BY`-запросе, срез
  QuerySet становится `LIMIT/OFFSET`, а `select_related` и
  `prefetch_related` держат число запросов постоянным. `transaction.atomic`
  гарантирует «всё или ничего»: первая книга уже помечена выданной, но
  исключение на второй откатывает и её.
```
