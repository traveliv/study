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

План главы. Сначала разберёмся, как класс Python превращается в таблицу и какие поля выбрать, чтобы не терять копейки и не путать «пусто» с «неизвестно». Потом — миграции: как изменение модели доезжает до базы на вашем ноутбуке, у коллеги и на сервере. Середина главы — запросы: создать, найти, изменить, удалить, фильтры, сортировка, массовые изменения. В конце — то, что отличает рабочий код от учебного: связи между таблицами, проблема N+1, подсчёты в базе и транзакции.

Мы постоянно будем заглядывать «под капот»: какой SQL Django отправляет в базу. Это главный навык работы с ORM. Код выглядит одинаково для пяти записей и для пяти миллионов, а SQL показывает, сколько работы на самом деле достанется базе.

Всё в главе проверено на Django 6.1.4 и Python 3.14. Тренажёр работает с SQLite, а в настоящих проектах чаще стоит PostgreSQL, поэтому каждый пример мы запустили и на PostgreSQL 16. Там, где базы ведут себя по-разному, показаны оба результата. Выводы команд `makemigrations` и `migrate` настоящие: мы прошли все шаги в учебном проекте.

# Модель — это таблица {#model}

## Зачем это
До компьютеров в библиотеке был каталог: ящики с карточками одинаковой формы. На каждой карточке одни и те же строки: название, автор, год, где стоит книга. Таблица в базе данных — тот же ящик. Строка таблицы — одна карточка, колонка — одна строка формы. Разница в том, что база следит за формой: в колонку «год» не получится записать слово, а обязательную колонку нельзя оставить пустой.

Модель Django — описание формы карточки классом Python. Из одного класса Django делает сразу несколько вещей: создаёт таблицу, проверяет значения, даёт способ читать и писать записи без SQL, а в следующих главах строит по нему админку и формы. В этом уроке посмотрим руками, какая таблица получается из класса, какой SQL уходит в базу, когда вы создаёте книгу, и почему у только что созданной книги ещё нет номера.

## Пример руками: каталог на бумаге
Запишем три книги и двух авторов в две таблицы, как сделали бы на листе бумаги.

Таблица авторов:

| id | name |
|---|---|
| 1 | Станислав Лем |
| 2 | Фрэнк Герберт |

Таблица книг:

| id | title | author_id | year | is_available |
|---|---|---|---|---|
| 1 | Солярис | 1 | 1961 | да |
| 2 | Эдем | 1 | 1959 | нет |
| 3 | Дюна | 2 | 1965 | да |

Три наблюдения, которые пригодятся во всей главе.

1. У каждой строки есть номер `id`. Названия могут совпадать (две разные «Дюны» в разных переводах), а номер — никогда. По номеру строку находят однозначно, поэтому его называют **первичным ключом** (primary key).
2. В книге записано не имя автора, а его номер `author_id`. Если издательство поправит имя на «Станислав Герман Лем», менять придётся одну строку в таблице авторов, а не все его книги. И опечатка в одной книге не создаст «второго Лема».
3. У колонок есть типы: `year` — целое число, `is_available` — да или нет, `title` — текст не длиннее какого-то предела.

Теперь опишем то же самое классами:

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

Код напечатает `Солярис 1 Станислав Лем True` и SQL-запрос, которым Django прочитает все книги. Заметьте: поле `id` мы не писали, Django добавил его сам. А поле `author` в таблице превратилось в колонку `author_id`.

## Какую таблицу построил Django
Таблицы в проекте создают миграции, а в тренажёре — `create_tables`. Внутри оба способа пользуются одним и тем же «редактором схемы» Django. Его можно попросить не выполнять SQL, а только собрать его. Так же работает команда `sqlmigrate`, с которой мы встретимся в уроке о миграциях:

```python django
from django.db import connection, models


class Author(models.Model):
    name = models.CharField(max_length=200)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)


with connection.schema_editor(collect_sql=True) as editor:
    editor.create_model(Author)
    editor.create_model(Book)
for line in editor.collected_sql:
    print(line)
```

Разберём таблицу книг по кусочкам:

| Кусок SQL | Откуда он взялся |
|---|---|
| `"id" integer NOT NULL PRIMARY KEY AUTOINCREMENT` | первичный ключ, Django добавил его сам; номера выдаёт база |
| `"title" varchar(200) NOT NULL` | `CharField(max_length=200)`; `NOT NULL`, потому что `null=True` не указан |
| `"author_id" bigint NOT NULL REFERENCES "lab_author" ("id")` | `ForeignKey`: к имени поля добавился `_id`, а база проверяет, что такой автор есть |
| `"year" integer unsigned NULL CHECK ("year" >= 0)` | `PositiveIntegerField(null=True)`: может быть пустым, но не меньше нуля |
| `"is_available" bool NOT NULL` | `BooleanField` |
| `CREATE INDEX … ("author_id")` | индекс по ссылке на автора Django создаёт сам: по ней часто ищут |

Обратите внимание на `default=True`: в таблице его нет. Значение по умолчанию подставляет Python, когда создаёт объект, и в базу уходит уже готовое `1`. Если нужно, чтобы значение подставляла сама база (например, строки вставляет другая программа), у поля есть отдельный параметр `db_default`.

В PostgreSQL тот же класс даст немного другой SQL: `"id" bigint … GENERATED BY DEFAULT AS IDENTITY`, `"year" integer NULL CHECK ("year" >= 0)`. Django сам переводит модель на язык вашей базы, поэтому код моделей от базы не зависит.

## Объект — это строка, которой ещё может не быть
`Book(...)` создаёт объект только в памяти Python. В базе его нет, и номера у него нет: `pk` (сокращение от primary key, здесь это то же, что `id`) равен `None`. Номер выдаёт база в момент сохранения:

```python django
from django.db import models
from django_lab import count_queries, create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)
    is_available = models.BooleanField(default=True)


create_tables(Book)
with count_queries() as q:
    book = Book(title="Солярис")
    print("до save:", book.pk)
    book.save()
    print("после save:", book.pk)
print(q.queries[0])
```

В базу ушёл один запрос:

```text
INSERT INTO "lab_book" ("title", "is_available") VALUES ('Солярис', 1) RETURNING "lab_book"."id"
```

`RETURNING` просит базу сразу сообщить, какой номер она выдала. Django записывает его в `book.pk`. Почему номер выдаёт база, а не Python? Потому что книги могут добавлять одновременно десять процессов на трёх серверах. Каждый знает только о своих книгах, и только база видит все вставки и может гарантировать, что номера не повторятся.

`Book.objects.create(title="Солярис")` — то же самое в одну строку: создать объект и сразу сохранить. `objects` — **менеджер**, через него идут все запросы к таблице. Подробно о нём — в уроке про CRUD.

Основные поля:

| Поле | В базе | Для чего |
|---|---|---|
| `CharField(max_length=200)` | `varchar(200)` | короткий текст: название, имя |
| `TextField()` | `text` | длинный текст без ограничения |
| `IntegerField()` | `integer` | целое число |
| `PositiveIntegerField()` | `integer` + `CHECK >= 0` | целое не меньше нуля |
| `BooleanField(default=True)` | `bool` | да/нет |
| `DateField()`, `DateTimeField()` | `date`, `datetime` | дата; дата и время |
| `DecimalField(max_digits=8, decimal_places=2)` | `decimal` | точные числа, деньги |
| `EmailField()`, `SlugField()` | `varchar(254)`, `varchar(50)` | строки с проверкой формата |
| `ForeignKey(...)` | `..._id` + внешний ключ | связь с другой моделью |

Типы в средней колонке — как их пишет SQLite в тренажёре. В PostgreSQL названия другие (`boolean`, `timestamp with time zone`, `numeric(8, 2)`), а смысл тот же.

Про `max_length`. В PostgreSQL и SQLite Django с версии 4.2 разрешает `CharField` без `max_length`, а для MySQL и Oracle он обязателен. Мы указываем его всегда: это и ограничение в базе, и подсказка для форм, и код не привязан к одной базе.

`__str__` — как объект выглядит в виде строки: в консоли, в админке, в сообщениях об ошибках. Без него вы увидите безликое `Book object (1)`, а в списке — `<Book: Book object (1)>`. С ним — `Солярис` и `<Book: Солярис>`.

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

## Где модель живёт в проекте
В проекте модели лежат в файле `models.py` приложения: `library/models.py`. Имя таблицы Django составляет из имени приложения и имени модели в нижнем регистре: `library_author`, `library_book`. В тренажёре приложение называется `lab`, поэтому таблицы `lab_author` и `lab_book`. Своё имя таблицы можно задать в `Meta` (`db_table = "books"`), но обычно это нужно только при работе со старой базой, которую создавали без Django.

Модель называют в единственном числе: `Book`, а не `Books`. Одна модель описывает одну карточку. Кроме того, Django строит подписи сам: из `Books` получится «books» в единственном и «bookss» во множественном числе — так и будет написано в админке.

## Частые ошибки
- **Число, которое не число.** Телефон, ISBN, почтовый индекс хранят в `CharField`. В `IntegerField` пропадут ведущие нули (индекс `012345` станет `12345`), а `+7` и дефисы записать не получится. Правило простое: если с значением не считают, это строка.
- **Имя автора внутри книги.** `author = models.CharField(...)` вместо `ForeignKey` кажется проще, но через месяц в базе будут «Лем», «С. Лем» и «Станислав Лем» — три автора вместо одного.
- **Модель без `__str__`.** Работает, но в админке и при отладке вместо названий будут `Book object (17)`.
- **Ожидать номер до сохранения.** `Book(title=...)` ещё не в базе, у него `pk is None`. Ссылаться на такой объект из другой записи нельзя: Django откажется сохранять связь с несохранённым объектом.

:::think Почему у книги хранится `author_id`, а не сам автор целиком?
Таблица — плоская: в клетке лежит одно значение, а не объект. Поэтому связь хранится как номер строки в другой таблице. Объект автора Django собирает, когда вы обращаетесь к `book.author`: берёт `author_id` и делает запрос к таблице авторов. Это удобно, но у удобства есть цена — лишний запрос. Как не платить её сотни раз подряд, разберём в уроке про N+1.
:::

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

```exercise
id: predict-columns
type: predict
django: true
prompt: Какие колонки будут у таблицы книг? Что напечатает код?
code: |
  from django.db import models


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE)
      year = models.PositiveIntegerField(null=True)


  print([field.column for field in Book._meta.fields])
  print(Book._meta.db_table)
answer: |
  ['id', 'title', 'author_id', 'year']
  lab_book
explain: |
  `_meta` — описание модели, которое Django собирает из класса. Первым идёт
  `id`: его Django добавил сам. Поле `author` хранится в колонке `author_id`,
  потому что в таблице лежит номер автора, а не объект. Имя таблицы — имя
  приложения (`lab`) и имя модели в нижнем регистре.
```

## Итог
- Модель — класс от `models.Model`, поле — колонка, `id` добавляется сам.
- Номер записи выдаёт база при `save()`; до этого `pk` равен `None`.
- `ForeignKey` хранит номер связанной записи в колонке `<поле>_id`.
- `default` подставляет Python, ограничения вроде `NOT NULL` и `CHECK` проверяет база.
- `__str__` — читаемое имя объекта; модель называют в единственном числе.

# Поля: деньги, даты, варианты, null и blank {#fields}

## Зачем это
Тип поля — это обещание: «здесь всегда будет число», «здесь деньги до копейки», «здесь момент создания записи». Неправильный тип не ломает программу сразу. Он ломает её тихо и потом: копейки теряются при сложении, у всех записей оказывается одно и то же время, в отчёте «пустых» подзаголовков то пять, то семь — смотря как считать.

В этом уроке четыре таких истории: деньги, даты, варианты из списка и два разных «пусто». Для каждой посмотрим, что идёт не так, и какое поле это предотвращает.

## Пример руками: почему 0.1 + 0.2 не равно 0.3
Попробуйте записать одну треть десятичной дробью: 0,333333… Сколько троек ни пиши, точно не получится. Сложите три такие записи, обрезанные до шести знаков: 0,333333 × 3 = 0,999999, а не 1.

С числом 0,1 в двоичной системе та же беда. Компьютер хранит `float` в двоичном виде, а 0,1 в двоичной системе — бесконечная дробь 0,000110011001100… Её обрезают, и в памяти лежит число чуть больше 0,1. При сложении маленькие ошибки накапливаются:

| Выражение | `float` | `Decimal` |
|---|---|---|
| `0.1 + 0.2` | `0.30000000000000004` | `0.3` |
| `0.1 + 0.2 == 0.3` | `False` | `True` |
| `1.1 * 3` | `3.3000000000000003` | `3.3` |

`Decimal` из модуля `decimal` считает в десятичной системе, как бухгалтер на бумаге. Проверим:

```python
from decimal import Decimal

print(0.1 + 0.2)
print(0.1 + 0.2 == 0.3)
print(1.1 * 3)
print(Decimal("0.1") + Decimal("0.2"))
print(Decimal("0.1") + Decimal("0.2") == Decimal("0.3"))
print(Decimal("1.1") * 3)
print(Decimal(0.1))
```

Последняя строка — ловушка. `Decimal(0.1)` получает уже испорченное число `float` и честно показывает его до последней цифры: `0.1000000000000000055511151231257827021181583404541015625`. Поэтому `Decimal` создают из строки: `Decimal("0.1")`.

## Деньги — DecimalField
В модели деньги описывают так:

```python static
price = models.DecimalField(max_digits=8, decimal_places=2)   # до 999999.99
```

`max_digits` — сколько цифр всего, `decimal_places` — сколько из них после запятой. Восемь цифр, две после запятой — значит, до запятой остаётся шесть: максимум 999 999,99. Из базы такое поле приходит объектом `Decimal`, а не `float`.

Что будет, если записать больше знаков, чем разрешено?

```python django
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import models
from django_lab import create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)
    price = models.DecimalField(max_digits=8, decimal_places=2, default=0)


create_tables(Book)
book = Book.objects.create(title="Дюна", price=Decimal("199.999"))
book.refresh_from_db()
print(repr(book.price))

for price in ["199.999", "1234567.00"]:
    try:
        Book(title="Эдем", price=Decimal(price)).full_clean()
    except ValidationError as error:
        print(error.message_dict)
```

`save()` молча округлил 199,999 до `Decimal('200.00')`. Никакой ошибки — просто другая цена в базе. Проверку делает метод `full_clean()`: он отвечает по-русски, что знаков после запятой не больше двух, а цифр всего не больше восьми. Формы и админка вызывают эту проверку сами, а при `save()` из кода её нужно вызвать явно. К этой разнице «проверка отдельно, сохранение отдельно» мы ещё вернёмся.

## Даты: момент создания и последнего изменения
У многих таблиц есть две служебные колонки: когда запись создана и когда её меняли в последний раз.

```python static
from django.utils import timezone

created_at = models.DateTimeField(auto_now_add=True)    # момент создания, дальше не меняется
updated_at = models.DateTimeField(auto_now=True)        # момент последнего save()
taken_at = models.DateTimeField(default=timezone.now)   # по умолчанию «сейчас», но можно задать своё
```

`auto_now_add` и `auto_now` поле нельзя заполнить руками: Django подставит время сам. Если значение по умолчанию нужно, но менять его можно (например, библиотекарь вносит выдачу задним числом), — `default=timezone.now`.

Тонкость: `auto_now` обновляется в `save()`, а не в базе. Массовое `Book.objects.filter(...).update(title=...)` идёт мимо `save()`, и `updated_at` останется старым. Мы проверили это в тренажёре: после `update()` время последнего изменения не сдвинулось. Если поле должно обновляться и при `update()`, передайте его явно: `update(title=..., updated_at=timezone.now())`.

:::trap timezone.now со скобками
`default=timezone.now()` вызовет функцию один раз — при загрузке модуля, и
все записи получат время старта сервера. Передавайте саму функцию:
`default=timezone.now`. Та же история, что с `now=datetime.now()` в главе
о тестах.
:::

## Дата и время в базе
`DateField` хранит только дату (срок возврата книги), `DateTimeField` — момент времени (когда книгу выдали). В главе о датах мы разобрали, почему момент времени без часового пояса опасен: «10:00» в Москве и в Новосибирске — разные моменты. В проекте Django по умолчанию включено `USE_TZ = True`: моменты хранятся в UTC, а `timezone.now()` возвращает время с поясом.

Если передать в `DateTimeField` время без пояса, Django сохранит его, но предупредит. Мы проверили в тренажёре:

```python django
import datetime
import warnings

from django.db import models
from django_lab import create_tables


class Loan(models.Model):
    taken_at = models.DateTimeField()
    due = models.DateField()


create_tables(Loan)
with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    loan = Loan.objects.create(taken_at=datetime.datetime(2026, 12, 15, 10, 0), due=datetime.date(2026, 12, 29))
for warning in caught:
    print(warning.category.__name__, warning.message)
loan.refresh_from_db()
print(repr(loan.taken_at))
print(repr(loan.due))
```

Предупреждение `RuntimeWarning: DateTimeField Loan.taken_at received a naive datetime … while time zone support is active.` легко пропустить в логах, а данные уже записаны: Django посчитал «10:00» временем по поясу проекта (в тренажёре это UTC). Из базы момент вернулся с поясом `tzinfo=datetime.timezone.utc`. Дата `due` пояса не имеет и не требует. Правило из главы о датах действует и здесь: моменты времени создают через `timezone.now()` или с явным поясом.

## Изменяемое значение по умолчанию
Та же ловушка, что `tasks=[]` в главе о функциях: значение по умолчанию создаётся один раз. Для полей Django ловит её сам. Модель с `data = models.JSONField(default={})` не пройдёт проверку `check`:

```text
fields.E010 JSONField default should be a callable instead of an instance so that it's not shared between all field instances.
```

Правильно — передать функцию, которая каждый раз делает новый объект: `default=dict` или `default=list`.

## Варианты из списка: choices
Формат книги — бумажная или электронная. Хранить в базе удобно короткое значение (`"paper"`), а людям показывать подпись («Бумажная»). Для этого есть `TextChoices`:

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

Django добавил модели метод `get_format_display()`: он отдаёт подпись. `Book.Format.values` и `Book.Format.labels` дают списки значений и подписей.

**SlugField** — короткая строка для адресов: латиница, цифры, дефисы и подчёркивания (`/books/solaris/`).

Важная деталь: `choices` — это подсказка для форм и проверки, а не ограничение в базе. `save()` запишет любое значение:

```python django
from django.core.exceptions import ValidationError
from django.db import models
from django_lab import create_tables


class Book(models.Model):
    class Format(models.TextChoices):
        PAPER = "paper", "Бумажная"
        EBOOK = "ebook", "Электронная"

    title = models.CharField(max_length=200)
    format = models.CharField(max_length=10, choices=Format.choices, default=Format.PAPER)


create_tables(Book)
audio = Book.objects.create(title="Дюна", format="audio")
print(audio.format, audio.get_format_display())
try:
    audio.full_clean()
except ValidationError as error:
    print(error.message_dict)
```

Книга с форматом `audio` сохранилась, а `get_format_display()` вернул само значение: подписи для него нет. Ошибку нашёл только `full_clean()`: «Значения 'audio' нет среди допустимых вариантов.» Если нужно, чтобы чужое значение не пропустила сама база, добавляют ограничение `CheckConstraint` — о нём в следующем уроке.

## null и blank: два разных «можно не заполнять»
- `null=True` — база разрешает `NULL` в колонке.
- `blank=True` — проверка (формы, админка, `full_clean()`) разрешает пустое значение.

Четыре сочетания:

| | `blank=False` | `blank=True` |
|---|---|---|
| `null=False` | обязательное поле (так по умолчанию) | строка, где «пусто» — это `""` |
| `null=True` | в базе можно `NULL`, но в форме поле обязательное (редкий случай) | необязательное число или дата |

Почему для строк не ставят `null=True`? Тогда «пусто» можно записать двумя способами: `""` и `NULL`. Мы сделали так в тренажёре: одной книге записали подзаголовок `""`, другой — `None`. `filter(subtitle="")` нашёл одну книгу, `filter(subtitle__isnull=True)` — другую. Каждый запрос «книги без подзаголовка» пришлось бы писать под оба случая, и кто-нибудь обязательно забудет. Поэтому для строк — `blank=True` без `null`, «пусто» — это `""`. Для чисел и дат пустой строки не бывает, им — `null=True, blank=True`, как у `year` в нашей модели.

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

`title` без `blank=True` пустым быть не может: `{'title': ['Это поле не может быть пустым.']}`. А `subtitle` и `year` проверку прошли. `NULL` в SQL означает «неизвестно», а не «ноль» и не «пустая строка». У книги без года год не 0 — он просто не указан.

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

## Частые ошибки
- **Деньги во `float`.** Расхождения в копейках вылезут в отчётах. Деньги — `DecimalField`, а в коде — `Decimal("…")` из строки.
- **`default=timezone.now()` со скобками.** Время старта сервера у всех записей.
- **`null=True` у строкового поля.** Два вида «пусто», запросы находят половину.
- **Вера в `choices`.** Значение не из списка спокойно сохранится через `save()` или `update()`. Проверяет только `full_clean()` (и формы с админкой, которые его вызывают).
- **Изменяемый `default`.** `default={}` и `default=[]` — ошибка проверки; нужно `default=dict`.

:::think Почему `save()` не вызывает `full_clean()` сам?
Проверка дорогая и не всегда нужна. Код, который сохраняет тысячу строк из проверенного файла, не должен тратить время на сообщения «для людей». А часть проверок без контекста не сделать: форма знает, какие поля пользователь видел, а `save()` — нет. Поэтому в Django два уровня защиты: проверки для людей (`full_clean`, формы) и ограничения в базе (`NOT NULL`, `CHECK`, `UNIQUE`). Ограничения в базе срабатывают всегда, даже если код написан с ошибкой. Важное правило ставят на оба уровня.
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

```exercise
id: predict-decimal
type: predict
prompt: Что напечатает код?
code: |
  from decimal import Decimal

  print(0.1 * 3 == 0.3)
  print(Decimal("0.1") * 3 == Decimal("0.3"))
  print(Decimal(0.1) == Decimal("0.1"))
  print(Decimal("12.5").quantize(Decimal("0.01")))
answer: |
  False
  True
  False
  12.50
explain: |
  `0.1 * 3` во `float` даёт `0.30000000000000004`. `Decimal` из строк
  считает точно. `Decimal(0.1)` получает уже неточное двоичное число, и оно
  не равно десятичной `0.1`. `quantize` приводит число к нужному числу знаков
  после запятой: так цену показывают с копейками.
```

## Итог
- Деньги — `DecimalField` и `Decimal("…")` из строки, не `float`.
- `save()` не проверяет значения: лишние знаки округлит, чужой вариант из `choices` запишет. Проверяет `full_clean()`.
- `auto_now_add` — момент создания, `auto_now` — последнее сохранение (не при `update()`), `default=timezone.now` — без скобок.
- Изменяемый `default` — через функцию: `default=dict`.
- `null` — про базу, `blank` — про проверку; для строк только `blank=True`.

# Meta и миграции {#meta-migrations}

## Зачем это
Модели меняются вместе с приложением: появилось поле «год», формат книги, количество экземпляров. Каждое такое изменение нужно донести до базы — и не до одной. База есть у вас на ноутбуке, у коллеги, на тестовом сервере и на боевом. Все они должны получить одни и те же изменения, в одном порядке и ровно по одному разу, а данные в них не должны пострадать.

Этим занимаются миграции. А вложенный класс `Meta` задаёт настройки модели целиком: порядок по умолчанию, подписи, ограничения и индексы. Начнём с `Meta`, потом пройдём весь путь изменения модели с настоящими выводами команд: добавить поле, откатить, заполнить старые строки, переименовать смысл поля без потери данных и разрешить конфликт двух веток.

## Meta: настройки модели целиком
Вложенный класс `Meta` — настройки, не связанные с конкретным полем:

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

`ordering` с минусом — по убыванию: `["-year", "title"]`. Порядок по умолчанию добавляется к каждому запросу, где вы не указали свой (`ORDER BY` в SQL), поэтому на большой таблице для него нужен индекс. `indexes` создаёт индексы — «оглавление», по которому база быстро находит строки, не перебирая все. Подробно об индексах — в главе «База данных под нагрузкой» курса «Высокие нагрузки».

`UniqueConstraint` запрещает на уровне базы две одинаковые пары «название + автор»:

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

SQLite отвечает `UNIQUE constraint failed: lab_book.title, lab_book.author_id`, PostgreSQL — `duplicate key value violates unique constraint "unique_book_per_author"`. Тексты разные, а исключение одно — `IntegrityError`, его и ловят в коде.

`CheckConstraint` проверяет условие для каждой строки. Условие передают в параметре `condition`. В старых статьях встречается имя `check`: в Django 5.2 оно ещё работало с предупреждением, а в 6.0 его убрали, и теперь это `TypeError: … unexpected keyword argument 'check'`.

```python static
constraints = [
    models.CheckConstraint(condition=models.Q(copies__gte=0), name="copies_not_negative"),
]
```

## Пример руками: зачем нужны миграции
Представьте, что изменения базы вы передаёте коллегам запиской: «добавьте колонку year». Через месяц записок двадцать. Кто-то пропустил седьмую, кто-то выполнил пятую дважды, а на сервере никто не помнит, какие уже были. Нужны две вещи:

1. **Нумерованный список шагов.** Каждый шаг — файл в папке `migrations/`: `0001_initial.py`, `0002_book_year.py`… Файл знает, после какого шага он идёт.
2. **Журнал выполненного.** В каждой базе есть таблица `django_migrations`: какие шаги здесь уже сделаны. Вот её последние строки в нашем учебном проекте:

| id | app | name | applied |
|---|---|---|---|
| 18 | library | 0001_initial | 2026-12-15 17:56:16 |
| 19 | sessions | 0001_initial | 2026-12-15 17:56:16 |
| 20 | library | 0002_book_year | 2026-12-15 18:23:20 |

Команда `migrate` сравнивает список с журналом и выполняет только недостающие шаги, по порядку. Поэтому её можно запускать сколько угодно раз: лишнего она не сделает.

## Добавляем поле: полный путь
Добавили в модель `Book` поле `year = models.PositiveIntegerField(null=True, blank=True)`. Шаг первый — создать файл миграции:

```text
$ python manage.py makemigrations
Migrations for 'library':
  library/migrations/0002_book_year.py
    + Add field year to book
```

`makemigrations` сравнил модели с состоянием, которое записано в прошлых миграциях, и описал разницу. Сам файл — обычный Python. Его генерирует Django, но читать его стоит: так видно, что именно поменяется.

```python static
# library/migrations/0002_book_year.py
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("library", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="book",
            name="year",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
    ]
```

`dependencies` — после какого шага идёт этот. `operations` — что сделать. SQL в файле нет: его Django строит под вашу базу в момент применения. Посмотреть SQL заранее можно командой `sqlmigrate`:

```text
$ python manage.py sqlmigrate library 0002
BEGIN;
--
-- Add field year to book
--
ALTER TABLE "library_book" ADD COLUMN "year" integer unsigned NULL CHECK ("year" >= 0);
COMMIT;
```

Это SQLite. Для PostgreSQL та же миграция даёт `ALTER TABLE "library_book" ADD COLUMN "year" integer NULL CHECK ("year" >= 0);`. Шаг второй — применить:

```text
$ python manage.py migrate
Operations to perform:
  Apply all migrations: admin, auth, contenttypes, library, sessions
Running migrations:
  Applying library.0002_book_year... OK

$ python manage.py showmigrations library
library
 [X] 0001_initial
 [X] 0002_book_year
```

`[X]` — шаг выполнен в этой базе. Шаг можно и откатить: `migrate` с номером миграции возвращает базу к состоянию после неё.

```text
$ python manage.py migrate library 0001
Operations to perform:
  Target specific migration: 0001_initial, from library
Running migrations:
  Rendering model states... DONE
  Unapplying library.0002_book_year... OK
```

Колонка `year` удалена вместе с данными в ней, а в `showmigrations` у `0002_book_year` снова пустые скобки `[ ]`. Откат полезен в разработке, когда миграция вышла неудачной. На боевой базе откатывают редко и осторожно: удалённые данные назад не вернутся.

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

## Обязательное поле в заполненной таблице
Добавим обязательное поле `isbn = models.CharField(max_length=13)`, когда книги в базе уже есть. У старых строк значения нет, а `NULL` колонка не примет. `makemigrations` останавливается и спрашивает:

```text
$ python manage.py makemigrations
It is impossible to add a non-nullable field 'isbn' to book without specifying a default. This is because the database needs something to populate existing rows.
Please select a fix:
 1) Provide a one-off default now (will be set on all existing rows with a null value for this column)
 2) Quit and manually define a default value in models.py.
Select an option: 1
Please enter the default value as valid Python.
The datetime and django.utils.timezone modules are available, so it is possible to provide e.g. timezone.now as a value.
Type 'exit' to exit this prompt
>>> ""
Migrations for 'library':
  library/migrations/0003_book_isbn.py
    + Add field isbn to book
```

Мы выбрали первый вариант и ввели пустую строку `""`. В миграции это выглядит так: `field=models.CharField(default="", max_length=13), preserve_default=False`. Значение по умолчанию нужно только один раз — заполнить старые строки, в модели его нет. Интереснее SQL. PostgreSQL добавляет колонку с временным значением по умолчанию и тут же его убирает:

```text
ALTER TABLE "library_book" ADD COLUMN "isbn" varchar(13) DEFAULT '' NOT NULL;
ALTER TABLE "library_book" ALTER COLUMN "isbn" DROP DEFAULT;
```

SQLite так менять таблицу не умеет, и Django пересобирает её целиком: создаёт новую таблицу, копирует строки, удаляет старую и переименовывает новую.

```text
CREATE TABLE "new__library_book" (… "isbn" varchar(13) NOT NULL, …);
INSERT INTO "new__library_book" ("id", "title", "author_id", "year", "isbn") SELECT "id", "title", "author_id", "year", '' FROM "library_book";
DROP TABLE "library_book";
ALTER TABLE "new__library_book" RENAME TO "library_book";
```

На большой таблице такая операция идёт долго, поэтому SQL миграции полезно смотреть до того, как её выполнит сервер. В автоматической выкладке вопрос задать некому: `makemigrations --noinput` ответит `Field 'isbn' on model 'book' not migrated: it is impossible to add a non-nullable field without specifying a default.` и завершится с ошибкой.

## Миграция данных: когда меняется смысл поля
Бывает, что поле нужно не просто добавить, а заменить. Было `is_available` (да/нет), стало `copies` — сколько экземпляров на полке. Удалить старое и добавить новое — значит потерять данные. Делают в три шага, каждый отдельной миграцией:

1. добавить `copies = models.PositiveIntegerField(default=1)` — `makemigrations` создаёт `0005_book_copies`;
2. заполнить `copies` по старому полю — миграция данных `0006_fill_copies`;
3. удалить `is_available` — `0007_remove_book_is_available`.

Пустую миграцию для второго шага создаёт `python manage.py makemigrations library --empty -n fill_copies`, а код пишем сами:

```python static
# library/migrations/0006_fill_copies.py
from django.db import migrations


def fill_copies(apps, schema_editor):
    Book = apps.get_model("library", "Book")
    Book.objects.filter(is_available=False).update(copies=0)


class Migration(migrations.Migration):

    dependencies = [
        ("library", "0005_book_copies"),
    ]

    operations = [
        migrations.RunPython(fill_copies, migrations.RunPython.noop),
    ]
```

Почему `apps.get_model`, а не `from library.models import Book`? Миграция выполнится и через год, когда в модели уже не будет поля `is_available`. `apps.get_model` даёт модель такой, какой она была на этом шаге истории.

Второй аргумент `RunPython` — что делать при откате. Сначала мы его не написали, и откат упал (traceback сокращён):

```text
$ python manage.py migrate library 0005
  Unapplying library.0006_fill_copies...Traceback (most recent call last):
  …
django.db.migrations.exceptions.IrreversibleError: Operation <RunPython <function fill_copies at 0x7feb65402610>> in library.0006_fill_copies is not reversible
```

Здесь при откате делать нечего: колонку `copies` всё равно удалит откат шага `0005`. Для таких случаев есть `migrations.RunPython.noop` — «ничего не делать». С ним откат прошёл: `Unapplying library.0006_fill_copies... OK`. А после применения всех трёх шагов у «Солярис» `copies = 1`, у выданного «Эдема» — `0`.

## Когда что-то пошло не так
**Забыли `makemigrations`.** Поменяли модель и сразу запустили `migrate`:

```text
$ python manage.py migrate
Operations to perform:
  Apply all migrations: admin, auth, contenttypes, library, sessions
Running migrations:
  No migrations to apply.
  Your models in app(s): 'library' have changes that are not yet reflected in a migration, and so won't be applied.
  Run 'manage.py makemigrations' to make new migrations, and then re-run 'manage.py migrate' to apply them.
```

Если не заметить предупреждение, первый же запрос к книгам упадёт: `OperationalError: no such column: library_book.language` — модель ждёт колонку, которой в базе нет. Чтобы такое не уезжало на сервер, в автоматические проверки добавляют `python manage.py makemigrations --check --dry-run`: команда ничего не создаёт, но завершается с кодом 1, если модели и миграции разошлись.

**Две ветки — две миграции с одним номером.** Вы добавили поле `pages` и получили `0008_book_pages`, а коллега в своей ветке — `0008_author_country`. После слияния веток у списка два «последних» шага:

```text
$ python manage.py migrate
CommandError: Conflicting migrations detected; multiple leaf nodes in the migration graph: (0008_author_country, 0008_book_pages in library).
To fix them run 'python manage.py makemigrations --merge'

$ python manage.py makemigrations --merge
Merging library
  Branch 0008_author_country
    + Add field country to author
  Branch 0008_book_pages
    + Add field pages to book

Merging will only work if the operations printed above do not conflict
with each other (working on different fields or models)
Should these migration branches be merged? [y/N] y

Created new merge migration …/library/migrations/0009_merge_0008_author_country_0008_book_pages.py
```

Миграция слияния пустая: в ней только `dependencies` на обе ветки. Она соединяет два хвоста в один. Django честно предупреждает: слияние работает, если ветки трогали разные поля. Если обе меняли одно и то же поле, разбираться придётся руками.

:::trap Применённые миграции не правят
Миграцию, которая уже ушла на сервер или к коллегам, не редактируют и не
удаляют — сделайте новую. Если две ветки создали по своей `0003_…`,
Django попросит `makemigrations --merge`.
:::

## Частые ошибки
- **Миграцию не закоммитили.** Модель в git есть, файла миграции нет — у коллеги и на сервере таблица не совпадёт с моделью.
- **`makemigrations` на сервере.** Миграции создают у себя и коммитят, на сервере их только применяют. Иначе у каждого сервера появится своя история.
- **Импорт модели в миграции данных.** `from library.models import Book` работает сегодня и ломается, когда модель изменится. Только `apps.get_model`.
- **Откат на боевой базе как отмена.** Откат удаляет колонки с данными. Ошибку в применённой миграции исправляют новой миграцией.

:::think Почему миграции хранят операции на Python, а не готовый SQL?
Один и тот же проект работает с разными базами: в тренажёре и тестах — SQLite, на сервере — PostgreSQL. Мы видели, что одно и то же «добавить поле» в них выглядит совсем по-разному: одна строка `ALTER TABLE` против пересборки таблицы. Описание на Python Django переводит на язык конкретной базы в момент применения. А ещё по операциям Django восстанавливает, как выглядела модель на каждом шаге: на этом построен `apps.get_model`.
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

```exercise
id: quiz-unapplied-changes
type: quiz
prompt: |
  Вы добавили поле в модель и запустили `python manage.py migrate`. Команда
  ответила: `No migrations to apply. Your models in app(s): 'library' have
  changes that are not yet reflected in a migration`. Что делать?
options:
  - "Выполнить `makemigrations`, проверить созданный файл и снова `migrate`"
  - "Ничего: поле появится в базе при следующем запуске сервера"
  - "Добавить колонку в базу руками через SQL"
  - "Удалить папку `migrations` и создать миграции заново"
answer: 0
explain: |
  `migrate` применяет только готовые файлы миграций, а файла для нового поля
  ещё нет. Его создаёт `makemigrations`. Колонка, добавленная руками, не
  попадёт в историю миграций, и у коллег и на сервере её не будет. А удалённая
  папка `migrations` ломает историю во всех базах, где миграции уже применены.
```

## Итог
- `Meta`: `ordering`, `verbose_name`, `constraints` (`UniqueConstraint`, `CheckConstraint(condition=…)`), `indexes`.
- Миграция — шаг в нумерованном списке; таблица `django_migrations` помнит выполненные шаги.
- `makemigrations` — создать файл, `sqlmigrate` — посмотреть SQL, `migrate` — применить или откатить, `showmigrations` — что выполнено.
- Обязательное поле в заполненной таблице требует значения для старых строк.
- Смысл поля меняют в три шага; в миграции данных — `apps.get_model` и `reverse_code`.
- Применённые миграции не правят; конфликт веток решает `makemigrations --merge`.

# Создать, найти, изменить, удалить {#crud}

## Зачем это
Любая работа с данными сводится к четырём действиям: создать запись, прочитать, изменить и удалить. По первым буквам английских слов их называют CRUD (create, read, update, delete). Каталог библиотеки — это CRUD: поступила книга, читатель её нашёл, книгу выдали, списали ветхий экземпляр.

У Django ORM на каждое действие есть короткий способ. Но за каждым коротким способом стоит SQL-запрос, и от того, какой именно, зависит, не потеряются ли данные, когда двое работают с одной записью. В этом уроке пройдём все четыре действия, посмотрим на SQL каждого и разберём самую частую ошибку — изменение, которое тихо затирает чужое.

## Пример руками: что уходит в базу
Мы выполнили в тренажёре пять действий с одной книгой и записали каждый запрос:

| Код на Python | SQL, который ушёл в базу |
|---|---|
| `Book.objects.create(title="Эдем")` | `INSERT INTO "lab_book" ("title", "year", "is_available") VALUES ('Эдем', NULL, 1) RETURNING "lab_book"."id"` |
| `Book.objects.get(pk=1)` | `SELECT … FROM "lab_book" WHERE "lab_book"."id" = 1 LIMIT 21` |
| `book.year = 1959; book.save()` | `UPDATE "lab_book" SET "title" = 'Эдем', "year" = 1959, "is_available" = 1 WHERE "lab_book"."id" = 1` |
| `book.save(update_fields=["is_available"])` | `UPDATE "lab_book" SET "is_available" = 0 WHERE "lab_book"."id" = 1` |
| `book.delete()` | `DELETE FROM "lab_book" WHERE "lab_book"."id" IN (1)` |

Два места здесь неожиданные.

Первое — `LIMIT 21` в `get()`. Вы просили одну запись, зачем двадцать одна? `get()` должен сообщить об ошибке, если подходящих записей несколько, и при этом сказать, сколько их. Считать миллион совпадений ради сообщения дорого, поэтому Django берёт не больше 21 строки. Две — сообщение «it returned 2!», двадцать одна и больше — «it returned more than 20!».

Второе — `save()` записывает **все** поля, а не только изменённое. Мы поменяли только год, а в запросе есть и название, и `is_available`. Django не следит, какие атрибуты вы трогали: он просто записывает объект целиком. Чем это опасно, увидим через пару разделов.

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

`delete()` возвращает кортеж: сколько строк удалено всего и сколько каждой модели — `(1, {'lab.Book': 1})`. Если у записи есть зависимые (например, отзывы о книге), в словаре появятся и они. Об этом — в уроке про связи.

## get(): ровно одна запись
`get()` возвращает ровно одну запись. Если ничего не нашлось — исключение `Book.DoesNotExist`, если нашлось несколько — `Book.MultipleObjectsReturned`. У каждой модели свои классы этих исключений, и тексты у них понятные:

```text
DoesNotExist: Book matching query does not exist.
MultipleObjectsReturned: get() returned more than one Book -- it returned 2!
```

Поэтому `get()` используют, когда запись обязана быть одна: по `pk` или по уникальному полю. Когда записи может не быть, удобнее `filter(...).first()`: он вернёт `None` вместо исключения. А во view, как вы помните из прошлой главы, есть `get_object_or_404`: то же `get()`, только вместо `DoesNotExist` получается ответ 404.

Все `DoesNotExist` наследуют общий класс `django.core.exceptions.ObjectDoesNotExist`. Если в одном месте нужно поймать «не нашлось» для любой модели, ловят его.

## Пример руками: потерянное изменение
Теперь опасность `save()`. Библиотекарь и читатель открыли карточку одной книги почти одновременно. Каждый получил свой объект Python — свою копию данных.

| Шаг | Библиотекарь | Читатель | В базе |
|---|---|---|---|
| 1 | прочитал: год пуст, книга свободна | | год `NULL`, свободна |
| 2 | | прочитал: год пуст, книга свободна | год `NULL`, свободна |
| 3 | вписал год 1959, `save()` | | год 1959, свободна |
| 4 | | взял книгу, `save()` | год `NULL`, выдана |

На шаге 4 читатель сохранил объект целиком, включая старый пустой год из своей копии. Изменение библиотекаря исчезло без единой ошибки. Проверим:

```python django
from django.db import models
from django_lab import create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)


create_tables(Book)
Book.objects.create(title="Эдем")

librarian = Book.objects.get(pk=1)
reader = Book.objects.get(pk=1)
librarian.year = 1959
librarian.save()
reader.is_available = False
reader.save()
print("год после двух save():", Book.objects.get(pk=1).year)

Book.objects.filter(pk=1).update(year=None, is_available=True)
librarian = Book.objects.get(pk=1)
reader = Book.objects.get(pk=1)
librarian.year = 1959
librarian.save(update_fields=["year"])
reader.is_available = False
reader.save(update_fields=["is_available"])
book = Book.objects.get(pk=1)
print("с update_fields:", book.year, book.is_available)
```

Первая строка вывода — `год после двух save(): None`. С `update_fields` каждый записал только своё поле, и оба изменения на месте: `1959 False`. Правило: если код меняет одно-два поля у записи, которую могут править и другие, передавайте `update_fields`. От двух людей, которые меняют **одно и то же** поле, это не спасает — для этого есть `F()` и блокировки, о них в следующих уроках.

## Найти или создать
`get_or_create(name=...)` ищет запись по условию и создаёт её, если не нашёл. Возвращает пару: объект и `True`, если он только что создан. Поля, которые нужны только при создании, передают в `defaults`:

```python static
book, created = Book.objects.get_or_create(title="Эдем", defaults={"year": 1959})
```

Если «Эдема» нет, он создастся с годом 1959. Если есть — вернётся как есть, и `defaults` не используются. Внутри это `SELECT`, а если ничего не нашлось — `INSERT` в транзакции. Есть тонкость: между `SELECT` и `INSERT` другой процесс может успеть создать такую же запись. Защищает от дубля только уникальное ограничение в базе на поля поиска. С ним второй `INSERT` упадёт, Django поймает ошибку и вернёт уже созданную запись.

Родственник — `update_or_create(title=..., defaults={...})`: найти и обновить поля из `defaults` или создать. Для синхронизации с внешним каталогом это ровно то, что нужно.

Ещё один полезный метод — `refresh_from_db()`: перечитать объект из базы. Он нужен, когда запись могли изменить в обход этого объекта, например массовым `update()`.

## Удалить или спрятать
`delete()` стирает строку навсегда. Для книги, которую списали, это часто не то, что нужно: у неё была история выдач, и отчёт «сколько раз брали “Солярис” в прошлом году» после удаления посчитать уже нельзя. Поэтому во многих проектах записи не удаляют, а прячут — «мягкое удаление» (soft delete). В модель добавляют поле `deleted_at = models.DateTimeField(null=True, blank=True)`, а «удаление» становится обычным изменением: `book.deleted_at = timezone.now()` и `save(update_fields=["deleted_at"])`. Списки же показывают только `filter(deleted_at__isnull=True)`.

У мягкого удаления своя цена: каждый запрос должен помнить про фильтр, а уникальные поля мешают создать новую запись с тем же значением. Выбирают по смыслу данных: черновик или опечатку удаляют по-настоящему, а то, на что ссылается история, — прячут.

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

## Частые ошибки
- **`get()` там, где записи может не быть.** Необработанный `DoesNotExist` во view превращается в ответ 500. Либо `filter(...).first()` и проверка на `None`, либо `get_object_or_404`.
- **Ссылка на несохранённый объект.** `Book.objects.create(title="X", author=Author(name="Новый"))` — автора ещё нет в базе, у него нет номера. Django остановит это: `ValueError: save() prohibited to prevent data loss due to unsaved related object 'author'.`
- **`save()` без `update_fields` в конкурентном коде.** Затирает чужие изменения других полей.
- **`get_or_create` без уникального ограничения.** При одновременных запросах возможны дубли.

:::think Почему Django не следит сам, какие поля вы изменили, и не пишет только их?
Так можно было бы сделать, и некоторые ORM так делают. Но слежка стоит памяти и времени на каждом объекте, а главное, создаёт ложное чувство безопасности. Даже при записи только изменённых полей два человека, которые меняют одно и то же поле, всё равно затрут друг друга. Django выбрал простое и предсказуемое поведение: `save()` записывает объект целиком, а когда важно, что именно записать, вы говорите это явно — `update_fields`, `update()` с `F()` или блокировкой.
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

```exercise
id: predict-get-or-create
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  create_tables(Author)
  lem, created_1 = Author.objects.get_or_create(name="Станислав Лем")
  again, created_2 = Author.objects.get_or_create(name="Станислав Лем")
  other, created_3 = Author.objects.get_or_create(name="Фрэнк Герберт")
  print(created_1, created_2, created_3, again.pk)
answer: |
  True False True 1
explain: |
  В первый раз Лема в базе нет, и `get_or_create` его создаёт: `True`.
  Во второй раз находит уже созданного и возвращает его: `False`, номер тот же —
  1. Герберта ещё нет, поэтому снова `True`.
```

## Итог
- Запросы — через менеджер класса: `Book.objects`.
- `create()` — создать и сохранить; `Book(...)` + `save()` — то же в два шага.
- `get()` — ровно одна запись, иначе `DoesNotExist` или `MultipleObjectsReturned`; если записи может не быть — `filter().first()`.
- `save()` записывает все поля; `update_fields` записывает только указанные и не затирает чужое.
- `get_or_create` и `update_or_create` — без дублей, если на поля поиска есть уникальное ограничение.

# QuerySet: фильтры и ленивость {#queryset}

## Зачем это
Почти все запросы к базе — выборки: книги автора, свободные книги, книги этого года. Строить их в Django просто. Сложнее понимать, **когда** Django на самом деле идёт в базу и сколько строк при этом забирает. Две строки кода, которые выглядят одинаково, могут отличаться в тысячу раз по работе для базы: одна спрашивает «есть ли хоть одна книга», другая загружает все книги, чтобы ответить на тот же вопрос.

В этом уроке разберём, что такое QuerySet, почему он «ленивый», какие действия запускают запрос, и проверим каждое правило счётчиком запросов.

## Пример руками: заказ в ресторане
Официант записывает заказ: суп, потом без лука, потом ещё хлеб. Пока он пишет, кухня ничего не готовит — заказ можно менять сколько угодно. Готовить начинают, когда заказ отдали на кухню.

QuerySet — такой заказ. `Book.objects.filter(...)` записывает условие, `.exclude(...)` дописывает ещё одно, `.order_by(...)` — порядок. Запроса к базе пока нет. Он уходит, когда понадобились сами данные. Вот какие действия что делают:

| Действие | Запрос к базе |
|---|---|
| `Book.objects.all()`, `.filter()`, `.exclude()`, `.order_by()` | нет, только запись условий |
| срез `qs[1:3]` | нет, добавит `LIMIT` и `OFFSET` к будущему запросу |
| `for book in qs`, `list(qs)` | да, один раз; дальше результат хранится в `qs` |
| `len(qs)`, `bool(qs)`, `if qs:` | да, загружает **все** подходящие строки |
| `print(qs)` | да, но только первые 21 строку |
| `qs[0]` у ещё не выполненного QuerySet | да, `LIMIT 1`, и так каждый раз |
| `qs.count()`, `qs.exists()`, `qs.first()` | да, отдельный короткий запрос при каждом вызове |

## Как это устроено
`Book.objects.all()`, `.filter(...)`, `.exclude(...)` возвращают **QuerySet** — описание запроса. Методы можно цеплять, каждый возвращает новый QuerySet, а старый не меняется. Условия в одном `filter()` соединяются через И.

Проверим ленивость счётчиком запросов `count_queries` из тренажёра:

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

Построение — ноль запросов, цикл — один. Функция `sql()` из тренажёра показывает запрос, не выполняя его. В настоящем проекте то же самое даёт `print(qs.query)`.

## Проверяем таблицу
Каждую строку таблицы выше мы проверили. Вот самые неочевидные:

```python django
from django.db import models
from django_lab import count_queries, create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)


create_tables(Book)
for title in ["Дюна", "Солярис", "Эдем"]:
    Book.objects.create(title=title)
qs = Book.objects.order_by("title")

with count_queries() as q:
    print(qs)
print("печать:", q.count, q.queries[0][-8:])

with count_queries() as q:
    first = qs[0]
    again = qs[0]
print("qs[0] дважды:", q.count)

with count_queries() as q:
    titles = list(qs)
    first = qs[0]
print("list, потом qs[0]:", q.count)

with count_queries() as q:
    page = qs[1:3]
print("срез:", q.count)
print([book.title for book in page])

try:
    qs[-1]
except ValueError as error:
    print("ValueError:", error)
```

Что видно из вывода:

- `print(qs)` сделал запрос с `LIMIT 21`. Печать — для людей, и Django не тащит из базы миллион строк ради неё. Если строк больше двадцати, в конце будет `'...(remaining elements truncated)...'`.
- `qs[0]` дважды — **два** запроса. Пока QuerySet не выполнен целиком, каждое обращение по индексу — новый `SELECT … LIMIT 1`.
- После `list(qs)` результат лежит в кеше QuerySet, и `qs[0]` берёт его из памяти: один запрос на всё.
- Срез ничего не выполнил: он стал частью будущего запроса (`LIMIT 2 OFFSET 1`). Запрос ушёл, когда мы прошли по `page` циклом.
- Отрицательный индекс не поддерживается: `Negative indexing is not supported.` В SQL нет «последней строки» без сортировки, поэтому последний элемент берут через `order_by("-…")[0]` или `last()`.

## Короткие способы спросить базу
- `count()` — `SELECT COUNT(*) …`, не загружая записи;
- `exists()` — `SELECT 1 AS "a" … LIMIT 1`: есть ли хоть одна;
- `first()` / `last()` — первая или последняя запись или `None`. Без сортировки Django сортирует по `id`: `ORDER BY "lab_book"."id" ASC LIMIT 1`, для `last()` — `DESC`;
- `get(...)` — ровно одна запись.

Мы сравнили три способа узнать, есть ли книги новее 1960 года. `exists()` — `SELECT 1 … LIMIT 1`, база останавливается на первой найденной строке. `count()` — база считает, но строки не передаёт. `len(qs)` — полный `SELECT` всех колонок всех подходящих книг, а Python создаёт объект на каждую строку только для того, чтобы их посчитать.

Выполненный QuerySet запоминает результат: повторный цикл по **тому же** объекту не идёт в базу. А новый `Book.objects.filter(...)` — это новый запрос, даже если он записан так же. Для огромных выборок, которые нужно пройти один раз (выгрузка в файл), есть `qs.iterator()`: строки приходят порциями и не копятся в памяти.

## exclude и пустые значения
У `exclude` есть особенность, связанная с `NULL`. В SQL сравнение с `NULL` даёт не «да» и не «нет», а «неизвестно»: `NULL = 1965` — неизвестно, и `NOT (NULL = 1965)` — тоже неизвестно. Строки с «неизвестно» в результат не попадают. Если бы Django переводил `exclude(year=1965)` в простое `WHERE NOT (year = 1965)`, книга без года пропала бы из обоих списков: и из «вышедших в 1965», и из «всех остальных».

```python django
from django.db import models
from django_lab import create_tables, sql


class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True, blank=True)


create_tables(Book)
Book.objects.create(title="Дюна", year=1965)
Book.objects.create(title="Солярис", year=1961)
Book.objects.create(title="Без года")
print(sorted(Book.objects.exclude(year=1965).values_list("title", flat=True)))
print(sql(Book.objects.exclude(year=1965)))
print(Book.objects.filter(year__gt=1960).count(), Book.objects.exclude(year__gt=1960).count())
```

Django дописал условие сам: `WHERE NOT ("lab_book"."year" = 1965 AND "lab_book"."year" IS NOT NULL)`. Поэтому «Без года» попала в `exclude`, а `filter` и `exclude` с одним условием вместе дают все книги: 2 + 1 = 3. Если вы пишете SQL руками, эту ловушку придётся обходить самим.

## Свои методы QuerySet
Условие «книга свободна» встречается в каталоге, в поиске, в отчётах. Если писать `filter(is_available=True)` в каждом месте, однажды правило поменяется («свободна, если есть хоть один экземпляр»), и половину мест забудут поправить. Правило выносят в метод своего QuerySet — один раз:

```python django
from django.db import models
from django_lab import count_queries, create_tables, sql


class BookQuerySet(models.QuerySet):
    def available(self):
        return self.filter(is_available=True)

    def published_before(self, year):
        return self.filter(year__lt=year)


class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True)
    is_available = models.BooleanField(default=True)

    objects = BookQuerySet.as_manager()


create_tables(Book)
Book.objects.create(title="Дюна", year=1965)
Book.objects.create(title="Солярис", year=1961, is_available=False)
Book.objects.create(title="Эдем", year=1959)

with count_queries() as q:
    old_free = Book.objects.available().published_before(1962).order_by("title")
    titles = [book.title for book in old_free]
print(titles, q.count)
print(sql(old_free))
```

`as_manager()` делает из QuerySet менеджер `objects`, и методы можно цеплять в любом порядке: `Book.objects.available().published_before(1962)`. Благодаря ленивости два метода дали один запрос с обоими условиями через `AND`. Код читается как фраза, а правило «свободна» живёт в одном месте.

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

## Частые ошибки
- **`if qs:` для проверки «есть ли».** Загружает все строки. Нужен `qs.exists()`.
- **`len(qs)` для подсчёта.** То же самое; нужен `qs.count()`. Исключение — когда записи всё равно будут показаны: тогда `list(qs)` и `len()` от списка обойдутся одним запросом.
- **`qs[0]` в цикле.** Каждый раз новый запрос. Сохраните объект в переменную или выполните QuerySet один раз через `list()`.
- **Надежда на кеш у нового QuerySet.** `Book.objects.filter(...)` в двух местах — два запроса, даже если условия одинаковые.

:::think Зачем QuerySet сделан ленивым? Не проще ли выполнять запрос сразу?
Ленивость позволяет собирать запрос по частям в разных местах кода. View берёт `Book.objects.filter(is_available=True)`, функция поиска добавляет условие по названию, пагинация — срез `[20:40]`. В базу уходит один запрос со всеми условиями и `LIMIT`, а не три запроса, каждый из которых тащит всю таблицу. Цена — нужно понимать, в какой момент запрос выполняется. Для этого и нужна таблица в начале урока.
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

```exercise
id: predict-qs-index
type: predict
django: true
prompt: Сколько запросов к базе случится в каждом блоке?
code: |
  from django.db import models
  from django_lab import count_queries, create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)


  create_tables(Book)
  for title in ["Дюна", "Солярис", "Эдем"]:
      Book.objects.create(title=title)
  qs = Book.objects.order_by("title")

  with count_queries() as q:
      a = qs[0]
      b = qs[0]
  print(q.count)

  with count_queries() as q:
      books = list(qs)
      a = qs[0]
      b = qs[0]
  print(q.count)
answer: |
  2
  1
explain: |
  Пока QuerySet не выполнен целиком, каждое `qs[0]` — отдельный запрос
  `SELECT … LIMIT 1`. После `list(qs)` результат лежит в кеше QuerySet,
  и обращения по индексу берут его из памяти.
```

## Итог
- `filter`, `exclude`, `all`, `order_by` и срезы возвращают ленивый QuerySet; методы цепляются.
- Запрос уходит при цикле, `list()`, `len()`, `bool()`, печати, `qs[0]`.
- Для «есть ли» — `exists()`, для «сколько» — `count()`.
- Выполненный QuerySet кеширует результат; новый QuerySet — новый запрос.
- `exclude` учитывает `NULL`: `filter` и `exclude` с одним условием вместе дают все строки.

# Lookups, сортировка и values {#lookups}

## Зачем это
Посетитель каталога редко ищет «книгу номер 7». Он спрашивает: книги до 1970 года, в названии есть «дюн», книги Лема или Герберта, книги без указанного года, книги, выданные в прошлом году. Это условия сложнее равенства, и в Django их задают **lookups** — приставками к имени поля.

В уроке переведём вопросы людей в lookups и SQL, разберём сортировку, а потом две вещи, на которых спотыкаются при переезде с SQLite на PostgreSQL: регистр русских букв и место пустых значений в сортировке. Закончим тем, как получить из базы не объекты, а только нужные данные.

## Пример руками: от вопроса к условию
| Вопрос | Lookup | Условие в SQL |
|---|---|---|
| книги до 1970 года | `year__lt=1970` | `"year" < 1970` |
| вышли в 1960-х | `year__range=(1960, 1969)` | `"year" BETWEEN 1960 AND 1969` |
| в названии есть «Дюн» | `title__contains="Дюн"` | `"title" LIKE '%Дюн%'` |
| название начинается с «Не» | `title__startswith="Не"` | `"title" LIKE 'Не%'` |
| год 1959 или 1964 | `year__in=[1959, 1964]` | `"year" IN (1959, 1964)` |
| год не указан | `year__isnull=True` | `"year" IS NULL` |
| добавлены в 2025 году | `added__year=2025` | `"added" BETWEEN '2025-01-01' AND '2025-12-31'` |
| книги автора по имени | `author__name="Станислав Лем"` | `JOIN` таблицы авторов и `"name" = …` |

Правило записи одно: имя поля, два подчёркивания, имя условия. Без условия подразумевается `exact` — равенство: `year=1965` то же, что `year__exact=1965`. Через двойное подчёркивание можно идти и по связям: `author__name__startswith="Станислав"` — «у автора книги имя начинается со “Станислав”».

## Как это устроено
Полный список частых lookups:

| Lookup | Смысл | SQL |
|---|---|---|
| `year=1965` (`year__exact`) | равно | `= 1965` |
| `title__icontains="дюн"` | содержит, без учёта регистра | `LIKE '%дюн%'` |
| `title__startswith="Дю"` | начинается с | `LIKE 'Дю%'` |
| `year__gt`, `__gte`, `__lt`, `__lte` | больше, ≥, меньше, ≤ | `>`, `>=`, `<`, `<=` |
| `year__in=[1961, 1965]` | одно из | `IN (…)` |
| `year__range=(1960, 1969)` | в диапазоне, концы включены | `BETWEEN` |
| `year__isnull=True` | пусто | `IS NULL` |
| `taken_at__year=2026` | год даты | диапазон дат |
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

В SQL видно, как `author__name__startswith` превратился в `INNER JOIN "lab_author"` и условие `LIKE Станислав%`. Функция `sql()` вставляет значения прямо в текст для наглядности. На самом деле Django передаёт значения в базу отдельно от текста запроса — поэтому SQL-инъекция через `filter()` невозможна.

## Год даты и индексы
`added__year=2025` выглядит так, будто база будет вычислять год у каждой строки. Мы посмотрели SQL — Django поступил умнее:

```text
WHERE "lab_book"."added" BETWEEN 2025-01-01 AND 2025-12-31
```

Условие «дата между первым и последним днём года» база может проверить по индексу на колонке `added`, не трогая остальные строки. А «год от даты равен 2025» пришлось бы вычислять для каждой строки таблицы. Так что `__year` — не только удобно, но и быстро.

## Регистр и русские буквы
`icontains` и `iexact` ищут без учёта регистра. Но то, как это сделать, решает база, и тут SQLite и PostgreSQL расходятся. Мы записали в таблицу книги «Дюна» и «Dune» и поискали обе в разном регистре:

| Поиск | SQLite (тренажёр) | PostgreSQL |
|---|---|---|
| `title__icontains="Дюн"` | 1 | 1 |
| `title__icontains="дюн"` | 0 | 1 |
| `title__icontains="ДЮН"` | 0 | 1 |
| `title__icontains="dun"` | 1 | 1 |
| `title__iexact="дюна"` | 0 | 1 |

Разницу объясняет SQL. SQLite получает `LIKE %дюн% ESCAPE '\'`, а его `LIKE` без учёта регистра сравнивает только латиницу. PostgreSQL получает `UPPER("lab_book"."title"::text) LIKE UPPER(%дюн%)`: обе стороны переводятся в верхний регистр, а `UPPER` в PostgreSQL знает кириллицу.

## Сортировка и пустые значения
Где окажется книга без года, если сортировать по году? SQL-стандарт оставил это базам, и они решили по-разному. Три книги: «Солярис» (1961), «Эдем» (1959), «Дюна» без года.

| Сортировка | SQLite | PostgreSQL |
|---|---|---|
| `order_by("year")` | Дюна, Эдем, Солярис | Эдем, Солярис, Дюна |
| `order_by("-year")` | Солярис, Эдем, Дюна | Дюна, Солярис, Эдем |

SQLite считает `NULL` меньше любого числа, PostgreSQL — больше. Код, который в тренажёре показывал «самую старую книгу» через `order_by("year").first()`, на PostgreSQL вернёт другую книгу. Если место пустых значений важно, скажите это явно:

```python static
from django.db.models import F

Book.objects.order_by(F("year").asc(nulls_last=True))    # ORDER BY "year" ASC NULLS LAST
```

С `nulls_last=True` обе базы дали одинаковый порядок: Эдем, Солярис, Дюна.

## Только нужные данные: values и values_list
Объект модели — удобная, но тяжёлая вещь: на каждую строку Python создаёт экземпляр класса со всеми полями. Если нужны два поля для JSON-ответа или списка названий, берите только их:

- `values("title", "year")` — словари `{'title': 'Дюна', 'year': 1965}`;
- `values_list("title", "year")` — кортежи `('Дюна', 1965)`;
- `values_list("title", flat=True)` — плоский список `['Дюна', 'Солярис']`.

В SQL тоже уходят только эти колонки. Цена — нет методов модели и `__str__`: это уже данные, а не объекты.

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

## Частые ошибки
- **Поиск по-русски в тренажёре.** `icontains` в SQLite не понимает регистр кириллицы. Пишите строку поиска в том же регистре, что в данных, или помните, что на PostgreSQL результат будет другим.
- **«Последняя книга» через сортировку по колонке с `NULL`.** Результат зависит от базы. Укажите `nulls_last` или отфильтруйте пустые.
- **Одно подчёркивание вместо двух.** `year_gt=1960` Django поймёт как поле `year_gt`, которого нет, и ответит `FieldError: Cannot resolve keyword 'year_gt' into field. Choices are: id, title, year` — с перечнем настоящих полей.
- **`values()` там, где нужны объекты.** У словаря нет `book.author` и методов модели.

:::think Почему lookups записывают через двойное подчёркивание, а не, например, `filter(year > 1960)`?
`filter()` — обычная функция Python, и ей можно передать только значения. Выражение `year > 1960` Python вычислил бы до вызова функции, а переменной `year` нет. Именованный аргумент `year__gt=1960` — просто строка-ключ и значение. Django разбирает ключ по `__`: поле, связь, условие. Это ещё и позволяет собирать условия в словарь и передавать их пачкой: `filter(**conditions)`.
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

```exercise
id: quiz-range
type: quiz
prompt: Какой запрос найдёт книги, вышедшие с 1960 по 1969 год включительно?
options:
  - "`Book.objects.filter(year__range=(1960, 1969))`"
  - "`Book.objects.filter(year__gt=1960, year__lt=1969)`"
  - "`Book.objects.filter(year__in=(1960, 1969))`"
  - "`Book.objects.filter(year__range=(1960, 1970))`"
answer: 0
explain: |
  `range` превращается в `BETWEEN 1960 AND 1969`, и оба конца входят в
  диапазон. `gt` и `lt` — строгие сравнения: книги 1960 и 1969 года не
  попадут. `in` ищет ровно два года из списка, а не всё между ними.
  Диапазон до 1970 захватит и книги 1970 года.
```

## Итог
- Lookups: `поле__условие` — `icontains`, `gte`, `lt`, `in`, `range`, `isnull`, `year`; через связи — `author__name`.
- `order_by("-year")` — сортировка, `[:10]` — `LIMIT`; место `NULL` задают `nulls_last`.
- В SQLite `icontains` не понимает регистр кириллицы, в PostgreSQL — понимает.
- `values()` — словари, `values_list(flat=True)` — плоский список, в SQL только нужные колонки.

# Массовые операции, Q и F {#bulk-q-f}

## Зачем это
Три задачи из жизни библиотеки. Автор отозвал права, и все его книги нужно снять с выдачи. Читатель ищет книги «до 1950 года или Лема». Последний экземпляр «Дюны» пытаются выдать два библиотекаря одновременно. Во всех трёх случаях можно написать цикл на Python, и во всех трёх это будет либо медленно, либо неправильно.

Правильно — отдать работу базе: изменить все строки одним запросом, собрать условие «или» в один `WHERE`, вычесть экземпляр внутри базы, а не в памяти Python. В этом уроке три инструмента для этого: массовые `update()` и `delete()`, объекты `Q` и выражения `F`.

## Пример руками: последний экземпляр
У «Дюны» три экземпляра. Два библиотекаря выдают её одновременно, и код у обоих такой: прочитать книгу, вычесть единицу, сохранить.

| Шаг | Библиотекарь А | Библиотекарь Б | В базе |
|---|---|---|---|
| 1 | прочитал `copies = 3` | | 3 |
| 2 | | прочитал `copies = 3` | 3 |
| 3 | `3 - 1`, записал 2 | | 2 |
| 4 | | `3 - 1`, записал 2 | 2 |

Выдали две книги, а на полке по данным осталось две из трёх. Это **гонка** (race condition): результат зависит от того, как переплелись шаги двух процессов. На ноутбуке с одним пользователем её не увидеть, а на сервере с десятками запросов в секунду она случается регулярно. Мы воспроизвели её в тренажёре: два объекта одной книги, у каждого вычли единицу, каждый сохранили — в базе 2 вместо 1.

Решение — вычитать не в Python, а в базе: «уменьши то, что сейчас лежит в колонке, на единицу». Тогда второй запрос вычтет из уже уменьшенного значения: 3 → 2 → 1.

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

Цикл с `save()` для трёх книг — четыре запроса (один `SELECT` и три `UPDATE`), а для тысячи книг — тысяча один. `update()` — всегда один.

## F(): вычитание внутри базы
Вот SQL, который получился из `update(copies=F("copies") - 1)`:

```text
UPDATE "lab_book" SET "copies" = ("lab_book"."copies" - 1) WHERE "lab_book"."id" = 1
```

База выполняет такой `UPDATE` для строки целиком: прочитать значение, вычесть, записать — без перерыва, в который мог бы вклиниться другой запрос. Два одновременных запроса выстроятся в очередь, и результат будет 1, а не 2. В тренажёре после двух таких выдач у «Солярис» из трёх экземпляров осталась одна.

А как не выдать книгу, которой нет? Условие ставят в тот же запрос: `filter(pk=book_id, copies__gt=0).update(copies=F("copies") - 1)`. `update()` возвращает число изменённых строк: 1 — экземпляр был и выдан, 0 — выдавать нечего. Проверка и изменение происходят в одном запросе, и между ними никто не вклинится.

`F` можно присвоить и полю объекта: `book.copies = F("copies") - 1`, потом `book.save()`. В Django 6.1 на SQLite и PostgreSQL после `save()` в `book.copies` сразу лежит новое число: Django дописывает в `UPDATE` команду `RETURNING "lab_book"."copies"` и забирает результат из базы. В старых версиях было иначе. Мы проверили на Django 5.2: после `save()` в поле оставалось выражение `<CombinedExpression: F(copies) - Value(1)>`, и второй `save()` вычитал единицу ещё раз. В старых статьях поэтому советуют вызывать `refresh_from_db()` после такого `save()`. В Django 6.1 это уже не обязательно, но и не вредно.

## update() и delete() идут мимо save()
`QuerySet.update()` не вызывает `save()` у объектов: `auto_now` не
обновится, переопределённый `save()` не сработает. То же с `delete()`: метод `delete()`, если вы переопределили его в модели, при массовом удалении не вызывается (а вот каскадное удаление связанных записей работает). Если в `save()` модели живёт важная логика — например, пересчёт поля, — массовое `update()` её обойдёт. Такую логику лучше держать в отдельной функции, которую вызывают оба пути, или повторить в `update()` явно.

## Массовое создание: bulk_create
Сто книг из файла поставщика можно создать циклом с `create()` — это сто запросов `INSERT`. А можно одним:

```python static
books = Book.objects.bulk_create([Book(title=f"Книга {i}") for i in range(1, 101)])
```

Мы сравнили в тренажёре: цикл с `create()` — 100 запросов, `bulk_create` — 1, и у всех ста объектов после него есть `pk` (SQLite и PostgreSQL возвращают номера через `RETURNING`). Для изменения многих уже загруженных объектов есть `bulk_update(books, ["copies"])`: в тренажёре 100 книг обновились одним `UPDATE`. Как и `update()`, оба метода не вызывают `save()` каждого объекта.

## Q: «или», «и», «не»
Обычные аргументы `filter(a=1, b=2)` и цепочка `filter(a=1).filter(b=2)` — это всегда И. Для «или» нужен `Q`:

```python static
Book.objects.filter(Q(year__lt=1950) | Q(author__name="Станислав Лем"))
Book.objects.filter(Q(year__lt=1960) & ~Q(title="Эдем"))     # до 1960, но не «Эдем»
```

Ловушка: Python-слово `or` вместо оператора `|`. Мы проверили на трёх книгах: `filter(Q(year__lt=1960) | Q(title="Дюна"))` нашёл 2 книги, а `filter(Q(year__lt=1960) or Q(title="Дюна"))` — 1. Ошибки нет, просто неправильный ответ. Слово `or` не объединяет условия: оно возвращает первый «истинный» операнд, а непустой объект `Q` всегда истинный. Второе условие молча выброшено. Со словом `and` похожая история, только наоборот: оно возвращает второй операнд, и теряется первое условие. Для `Q` — только `|`, `&` и `~`.

Условия можно собирать заранее в словарь и передавать пачкой: `filter(**{"year__gte": 1960, "title__startswith": "Д"})`. Так удобно строить поиск по фильтрам, которые выбрал пользователь.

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

## Частые ошибки
- **Цикл с `save()` вместо `update()`.** Медленно и при этом не защищает от гонки.
- **`or` и `and` вместо `|` и `&` в `Q`.** Одно из условий молча выбрасывается.
- **Проверка отдельно от изменения.** `if book.copies > 0:` и потом `update()` — между ними может пройти чужой запрос. Условие должно быть в том же `filter()`, что и `update()`.
- **Ожидание, что `update()` обновит `updated_at`.** Не обновит: `auto_now` работает только в `save()`.

:::think Если `F()` так хорош, почему не делать через него вообще всё?
`F()` решает задачи, где новое значение вычисляется из старого простой формулой: прибавить, вычесть, скопировать из другой колонки. Но часто решение зависит от данных из нескольких мест: выдать книгу, если у читателя меньше пяти книг и нет долгов. Это уже несколько запросов, и между ними может что-то измениться. Для таких случаев нужны транзакции и блокировки строк — о них в последнем уроке главы.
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

```exercise
id: predict-q-or
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models
  from django.db.models import Q
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      year = models.PositiveIntegerField()


  create_tables(Book)
  Book.objects.create(title="Дюна", year=1965)
  Book.objects.create(title="Солярис", year=1961)
  Book.objects.create(title="Эдем", year=1959)

  print(Book.objects.filter(Q(year__lt=1960) | Q(title="Дюна")).count())
  print(Book.objects.filter(Q(year__lt=1960) or Q(title="Дюна")).count())
answer: |
  2
  1
explain: |
  Оператор `|` объединяет два условия в одно `OR`: подходят «Эдем» (до 1960)
  и «Дюна». Слово `or` работает по-другому: возвращает первый истинный
  операнд, а непустой `Q` всегда истинный. В `filter()` попало только
  `Q(year__lt=1960)` — один «Эдем».
```

## Итог
- `QuerySet.update()` / `delete()` — один запрос на все строки, без `save()` и `auto_now`.
- `bulk_create` и `bulk_update` — много объектов одним запросом.
- `F("поле")` — значение колонки в базе: атомарные счётчики, проверка и изменение в одном запросе.
- `Q` — условия с `|` (или), `&` (и), `~` (не); слова `or` и `and` с `Q` не работают.
- Читать-менять-сохранять в Python — риск гонки; считайте в базе.

# Связи: ForeignKey и ManyToMany {#relations}

## Зачем это
У книги есть автор, у автора — много книг, у книги — много тегов, у тега — много книг. Данные в жизни связаны, а таблица плоская: в клетке лежит одно значение. Связи — способ уложить такие данные в плоские таблицы и потом ходить между ними, не собирая данные руками: `book.author.name`, `author.books.all()`, `tag.books.count()`.

В этом уроке разберём три вида связей, посмотрим, какие таблицы и колонки за ними стоят, и решим главный вопрос любой связи: что делать с книгами, если удалили их автора.

## Пример руками: три вида связей
**Многие к одному.** У многих книг один автор. В таблице книг колонка `author_id` хранит номер автора — мы видели это в первом уроке. Связь живёт на стороне «многих»: у книги одна клетка для автора, а у автора нет клетки для книг — их находят поиском `WHERE author_id = 1`.

**Один к одному.** У пользователя сайта один читательский билет, у билета один пользователь. Это та же колонка-ссылка, только с запретом повторов: `OneToOneField`. Обычно так к готовой модели добавляют дополнительные данные, не трогая её саму. Пример — профиль пользователя в главе о пользователях.

**Многие ко многим.** У книги много тегов, у тега много книг. Одной колонкой тут не обойтись: в клетку книги не положить список тегов. Нужна третья таблица — таблица пар «книга — тег»:

| id | book_id | tag_id | что значит |
|---|---|---|---|
| 1 | 1 | 1 | «Солярис» — фантастика |
| 2 | 1 | 2 | «Солярис» — классика |
| 3 | 3 | 1 | «Дюна» — фантастика |

Теги «Солярис» — все строки, где `book_id = 1`. Книги с тегом «фантастика» — все строки, где `tag_id = 1`. Django создаёт такую таблицу сам: для модели `Book` с полем `tags` в тренажёре появилась таблица `lab_book_tags` с колонками `id`, `book_id`, `tag_id`.

## Как это устроено
**ForeignKey** — «многие к одному»: у многих книг один автор. В таблице
книг появляется колонка `author_id`.

```python static
class Book(models.Model):
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    tags = models.ManyToManyField("Tag", blank=True, related_name="books")
```

- `book.author` — объект автора (запрос к базе при первом обращении, дальше он запомнен);
  `book.author_id` — просто число, без запроса.
- `related_name="books"` — имя обратной связи: `author.books.all()`.
  Без него было бы `author.book_set`.
- `on_delete` — что делать с книгами, если удалили автора. Подробно — ниже.

**ManyToManyField** — «многие ко многим». Промежуточную таблицу Django создаёт сам, а работать с ней можно как с набором:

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

`solaris.tags.add(fantasy, classic)` — один запрос, сколько бы тегов ни было. В SQLite это `INSERT OR IGNORE INTO "lab_book_tags" ("book_id", "tag_id") VALUES (1, 1), (1, 2)`, в PostgreSQL — `INSERT … ON CONFLICT DO NOTHING`. «Игнорировать повтор» означает, что повторное `add` того же тега не создаст вторую пару и не упадёт с ошибкой.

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

## Имена обратных связей
Если `related_name` не задан, обратная связь называется по имени модели с `_set`: у автора появится `author.book_set`. Мы проверили: `lem.book_set.count()` дал 2. Работает, но читается хуже, чем `lem.books`.

Хуже, когда у книги две ссылки на авторов: `author` и `editor` (редактор перевода). Обеим Django захочет дать обратное имя `book_set`. Мы добавили в учебный проект `editor = models.ForeignKey(Author, on_delete=models.SET_NULL)` без `related_name` и запустили проверку:

```text
$ python manage.py check
SystemCheckError: System check identified some issues:

ERRORS:
library.Book.author: (fields.E304) Reverse accessor 'Author.book_set' for 'library.Book.author' clashes with reverse accessor for 'library.Book.editor'.
	HINT: Add or change a related_name argument to the definition for 'library.Book.author' or 'library.Book.editor'.
library.Book.editor: (fields.E304) Reverse accessor 'Author.book_set' for 'library.Book.editor' clashes with reverse accessor for 'library.Book.author'.
	HINT: Add or change a related_name argument to the definition for 'library.Book.editor' or 'library.Book.author'.
library.Book.editor: (fields.E320) Field specifies on_delete=SET_NULL, but cannot be null.
	HINT: Set null=True argument on the field, or change the on_delete rule.

System check identified 3 issues (0 silenced).
```

Две ошибки E304 — один и тот же конфликт имён, увиденный с двух сторон. Решение из подсказки: дать связям разные `related_name`, например `books` и `edited_books`. Третья ошибка — про `on_delete`, разберём её в следующем разделе. Такие проверки Django выполняет при `runserver`, `migrate` и других командах, так что ошибка в модели не доедет до базы.

## on_delete: что будет с книгами
Удалили автора. Что делать с его книгами? Ответ нужно выбрать для каждой связи, поэтому `on_delete` обязателен: без него `ForeignKey(Author)` падает с `TypeError: ForeignKey.__init__() missing 1 required positional argument: 'on_delete'`.

| Вариант | Что происходит | Когда выбирать |
|---|---|---|
| `CASCADE` | книги удаляются вместе с автором | зависимые данные без самостоятельного смысла: отзывы к книге |
| `PROTECT` | удалить автора нельзя, пока есть книги: `ProtectedError` | важные данные, удаление должно быть осознанным |
| `SET_NULL` | у книг ссылка обнуляется | ссылка необязательна; поле должно быть с `null=True` |
| `RESTRICT` | как `PROTECT`, но разрешает удаление, если книги и так удаляются каскадом по другой связи | редкие сложные схемы |

Посмотрим на `PROTECT` и `CASCADE` вместе. У автора книги под защитой, у книги — отзывы, которые удаляются каскадом:

```python django
from django.db import models
from django.db.models import ProtectedError
from django_lab import count_queries, create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.PROTECT, related_name="books")


class Review(models.Model):
    book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="reviews")
    text = models.CharField(max_length=200)


create_tables(Author, Book, Review)
lem = Author.objects.create(name="Лем")
book = Book.objects.create(title="Солярис", author=lem)
Review.objects.create(book=book, text="Отлично")
Review.objects.create(book=book, text="Сложно")
try:
    lem.delete()
except ProtectedError as error:
    print("ProtectedError:", error.args[0])
with count_queries() as q:
    print(book.delete())
for query in q.queries:
    print(query)
print(lem.delete())
```

Автора удалить не дали: `Cannot delete some instances of model 'Author' because they are referenced through protected foreign keys: 'Book.author'.` А удаление книги вернуло `(3, {'lab.Review': 2, 'lab.Book': 1})`: Django сам нашёл и удалил оба отзыва. Порядок запросов показывает, как: в одной транзакции сначала `DELETE` отзывов, потом книги. После этого автор без книг удаляется спокойно.

Теперь понятна и третья ошибка из проверки выше. `SET_NULL` обнуляет ссылку, а колонка без `null=True` не примет `NULL`. Django ловит это противоречие заранее: E320 и подсказка «поставьте `null=True` или выберите другое правило».

## Фильтры через связи и повторы
`Book.objects.filter(tags__name="фантастика")` и `Author.objects.filter(books__year__lt=1960)` ходят по связям через двойное подчёркивание. В SQL это `JOIN`:

```text
SELECT "lab_author"."id", "lab_author"."name" FROM "lab_author"
INNER JOIN "lab_book" ON ("lab_author"."id" = "lab_book"."author_id")
WHERE "lab_book"."title" LIKE С% ESCAPE '\'
```

`JOIN` склеивает автора с каждой его подходящей книгой, поэтому автор с двумя подходящими книгами вернётся дважды. Мы проверили: у Лема две книги, запрос авторов с условием, которому подходят обе, вернул два объекта, а с `.distinct()` — один.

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

## Частые ошибки
- **`CASCADE` по привычке.** Для важных данных выбирайте `PROTECT`: удаление должно быть осознанным решением, а не побочным эффектом.
- **`book.author.id` вместо `book.author_id`.** Результат тот же, но первый вариант может стоить запроса к базе ради числа, которое уже есть в книге.
- **Две связи на одну модель без `related_name`.** Ошибка `fields.E304` при запуске.
- **Повторы после фильтра через «многие».** Нужен `.distinct()`.

:::think Почему связь «многие ко многим» нельзя хранить списком номеров в одной колонке, например `tags = "1,2"`?
Хранить можно, но тогда база перестаёт помогать. Найти книги с тегом 2 — значит разбирать строку в каждой строке таблицы, индекс не поможет. База не проверит, что тег 2 существует, и не удалит его номер из книг, когда тег удалят. Отдельная таблица пар даёт всё это даром: индексы по `book_id` и `tag_id`, проверку ссылок и каскадное удаление пар. Поэтому реляционные базы и устроены вокруг таблиц-связей.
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

```exercise
id: predict-related-id
type: predict
django: true
prompt: Сколько запросов к базе понадобится? Что напечатает код?
code: |
  from django.db import models
  from django_lab import count_queries, create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE)


  create_tables(Author, Book)
  lem = Author.objects.create(name="Станислав Лем")
  Book.objects.create(title="Солярис", author=lem)

  book = Book.objects.get(title="Солярис")
  with count_queries() as q:
      print(book.author_id)
  print(q.count)
  with count_queries() as q:
      print(book.author.name)
      print(book.author.name)
  print(q.count)
answer: |
  1
  0
  Станислав Лем
  Станислав Лем
  1
explain: |
  Номер автора лежит в самой книге, в колонке `author_id`, поэтому
  `book.author_id` обходится без запроса. Объект автора Django загружает
  при первом обращении к `book.author` и запоминает в книге: второе
  обращение берёт его из памяти.
```

## Итог
- `ForeignKey` — «многие к одному», `OneToOneField` — «один к одному», `ManyToManyField` — «многие ко многим» через таблицу пар.
- `related_name` — имя обратной связи: `author.books.all()`; без него — `author.book_set`.
- `on_delete`: `CASCADE` удаляет зависимые, `PROTECT` запрещает удаление, `SET_NULL` обнуляет ссылку.
- ManyToMany — `add`, `remove`, `set`, `clear`; своя промежуточная модель — через `through`.
- Фильтры через связи — `JOIN`; при связи «многие» помогает `distinct()`.

# N+1: select_related и prefetch_related {#n-plus-one}

## Зачем это
Страница каталога показывает 100 книг с авторами. Код простой: цикл по книгам, у каждой `book.author.name`. На ноутбуке с десятью книгами всё летает. На сервере со ста книгами страница открывается секунду, с тысячей — несколько секунд, и никакой ошибки в логах нет.

Причина — проблема N+1: один запрос за списком и ещё по запросу на каждую строку. Это самая частая причина медленных страниц в проектах с ORM, в любом языке. В этом уроке посчитаем её руками, измерим, сколько она стоит, и разберём два инструмента Django, которые её убирают.

## Пример руками: откуда берётся N+1
В каталоге три книги разных авторов. Пройдём цикл по шагам и запишем каждый запрос:

| Шаг кода | Запрос к базе |
|---|---|
| `for book in Book.objects.all():` | 1. `SELECT … FROM book` — все три книги, у каждой только `author_id` |
| книга 1: `book.author.name` | 2. `SELECT … FROM author WHERE id = 1` |
| книга 2: `book.author.name` | 3. `SELECT … FROM author WHERE id = 2` |
| книга 3: `book.author.name` | 4. `SELECT … FROM author WHERE id = 3` |

Один запрос за книгами (это «1») и по запросу на каждую из N книг. Для 100 книг — 101 запрос, для 1000 — 1001. Каждый отдельный запрос быстрый, но их много, и у каждого есть накладные расходы: отправить, дождаться, разобрать ответ.

Если бы мы писали SQL руками, мы бы так не сделали. Мы бы попросили базу склеить книги с авторами одним запросом (`JOIN`) или сначала взяли бы все книги, а потом всех нужных авторов одним запросом `WHERE id IN (1, 2, 3)`. Ровно эти два способа Django и предлагает.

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

## Что внутри: JOIN и IN
`select_related("author")` превращается в один запрос:

```text
SELECT "lab_book"."id", "lab_book"."title", "lab_book"."author_id", "lab_author"."id", "lab_author"."name"
FROM "lab_book" INNER JOIN "lab_author" ON ("lab_book"."author_id" = "lab_author"."id")
```

Из каждой строки ответа Django собирает два объекта: книгу и её автора, и сразу кладёт автора в книгу. Обращение к `book.author` запроса уже не делает.

`prefetch_related` работает иначе. Для трёх авторов и их книг мы получили два запроса:

```text
SELECT "lab_author"."id", "lab_author"."name" FROM "lab_author"
SELECT "lab_book"."id", "lab_book"."title", "lab_book"."author_id" FROM "lab_book" WHERE "lab_book"."author_id" IN (1, 2, 3)
```

Сначала все авторы, потом все их книги одним запросом с `IN`, а раскладывает книги по авторам уже Python. Почему не `JOIN`? У автора много книг. `JOIN` повторил бы данные автора в каждой строке с его книгой, а с двумя связями «многие» строк стало бы произведение: 10 книг × 5 тегов = 50 строк на одного автора. Два коротких запроса дешевле.

## Сколько это стоит: замер
Мы создали 100 авторов и 1000 книг и прочитали все книги с именами авторов двумя способами. Время — среднее из пяти прогонов на нашей учебной машине; на вашей числа будут другими, но соотношение похожее.

| База | Без оптимизации | `select_related` |
|---|---|---|
| SQLite в памяти | 1001 запрос, около 140 мс | 1 запрос, около 5 мс |
| PostgreSQL 16 на той же машине | 1001 запрос, 350–460 мс | 1 запрос, около 6 мс |

Разница в десятки раз, а в настоящем проекте она ещё больше. Здесь база стояла на той же машине. На сервере она обычно на соседней, и каждый запрос добавляет путь по сети туда и обратно. Если он занимает полмиллисекунды (это оценка, а не замер), тысяча запросов добавит ещё полсекунды к ответу — для одной страницы одного посетителя.

## Когда что выбрать
- С каждой книгой связан **один** объект (`book.author`, `profile.user`) — `select_related`, один запрос с `JOIN`.
- С каждой книгой связано **много** объектов (`book.tags`, `author.books`) — `prefetch_related`, отдельный запрос с `IN`.
- Можно вместе: `select_related("author").prefetch_related("tags")`.
- Через несколько связей — двойное подчёркивание: `select_related("author__country")`, `prefetch_related("books__tags")`.

Если связанные записи нужно отфильтровать или отсортировать, `prefetch_related` принимает объект `Prefetch` со своим QuerySet. `to_attr` кладёт результат в отдельный атрибут-список:

```python static
from django.db.models import Prefetch

authors = Author.objects.prefetch_related(
    Prefetch("books", queryset=Book.objects.filter(title__startswith="К"), to_attr="k_books")
)
for author in authors:
    print(author.name, len(author.k_books))      # без новых запросов
```

Мы проверили: для трёх авторов это 2 запроса. Тот же подсчёт через `author.books.filter(...)` внутри цикла дал 5 — по запросу на каждого автора сверх двух.

## Как найти N+1 в проекте
N+1 не даёт ошибок, поэтому её ищут специально.

- **Тесты, которые считают запросы.** В тренажёре это `count_queries`, в тестах Django — `self.assertNumQueries(2)` или `CaptureQueriesContext`, в pytest-django — фикстура `django_assert_num_queries`. Тест падает, если кто-то добавил в шаблон `book.author.name` без `select_related`.
- **django-debug-toolbar.** Панель в браузере показывает все запросы страницы и подсвечивает повторяющиеся.
- **Лог запросов.** При `DEBUG = True` логгер `django.db.backends` на уровне `DEBUG` выводит каждый SQL-запрос. Одинаковые запросы, которые отличаются только номером, — признак N+1.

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

## Частые ошибки
- **`select_related` для обратной связи.** `Author.objects.select_related("books")` падает при выполнении: `FieldError: Invalid field name(s) given in select_related: 'books'. Choices are: (none)`. `select_related` умеет только связи, где с объектом связан один объект. Для `books` — `prefetch_related`.
- **Оптимизация в одном месте, обращение в другом.** View сделал `select_related("author")`, а шаблон показывает `book.publisher.name`. Для каждой связи, которую трогает шаблон, нужна своя подгрузка.
- **`only()` и `defer()` без понимания.** `Book.objects.only("title")` загружает только названия. Обращение к другому полю в цикле — снова N+1: мы получили 4 запроса для трёх книг, когда прочитали у каждой `year`.
- **Фильтр внутри цикла.** `book.tags.filter(...)` — новый запрос на каждую книгу, даже после `prefetch_related`.

:::think Почему Django не подгружает связи заранее сам, раз это так важно?
Django не знает, какие связи вам понадобятся. Если подгружать все, то список книг для выпадающего меню, где нужно только название, потащит авторов, теги, отзывы и издательства. Это тоже тормоза, только с другой стороны. Поэтому по умолчанию грузится только сама таблица, а что ещё нужно, решает код, который знает, что будет показывать. В Prisma выбрали то же самое: связанные данные приходят, только если их попросили через `include`.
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

```exercise
id: predict-n1-count
type: predict
django: true
prompt: Сколько запросов к базе случится в каждом блоке?
code: |
  from django.db import models
  from django_lab import count_queries, create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE)


  create_tables(Author, Book)
  for i in range(3):
      author = Author.objects.create(name=f"Автор {i}")
      Book.objects.create(title=f"Книга {i}a", author=author)
      Book.objects.create(title=f"Книга {i}b", author=author)

  with count_queries() as q:
      names = [book.author.name for book in Book.objects.all()]
  print(q.count)

  with count_queries() as q:
      names = [book.author.name for book in Book.objects.select_related("author")]
  print(q.count)
answer: |
  7
  1
explain: |
  Книг шесть. Без оптимизации — один запрос за книгами и по запросу за
  автором каждой книги: 1 + 6 = 7. Даже если автор у двух книг общий,
  каждая книга загружает его заново. С `select_related` авторы приходят
  в том же запросе через `JOIN`.
```

## Итог
- N+1: обращение к связи в цикле — по запросу на каждую строку.
- `select_related` — `JOIN` для `ForeignKey`/`OneToOne`, один запрос.
- `prefetch_related` — отдельный запрос с `IN` для `ManyToMany` и обратных связей; `Prefetch` — с фильтром.
- На 1000 книг разница — десятки раз; в проекте с базой на другой машине — ещё больше.
- Проверяйте число запросов: в тренажёре `count_queries`, в тестах `assertNumQueries`, в браузере django-debug-toolbar.

# Агрегации и транзакции {#aggregate-atomic}

## Зачем это
Два вопроса, с которыми приходят к любой базе. Первый — подсчёты: сколько книг у каждого автора, сколько страниц во всём фонде, какой автор самый плодовитый. Загрузить всё в Python и посчитать циклом можно, но база сделает это быстрее и не станет передавать тысячи строк ради одного числа.

Второй — надёжность. Выдача книги — это несколько изменений: уменьшить число экземпляров, записать выдачу, отметить читателя. Если на середине случится ошибка, данные не должны остаться наполовину изменёнными: экземпляр списан, а выдачи нет. В этом уроке разберём подсчёты в базе (`aggregate` и `annotate`) и транзакции — блоки «всё или ничего».

## Пример руками: группировка
Три книги двух авторов, а у третьего автора, Новичка, книг пока нет совсем:

| Книга | Автор | Страниц |
|---|---|---|
| Солярис | Лем | 320 |
| Эдем | Лем | 280 |
| Дюна | Герберт | 700 |

Вопрос «сколько книг у каждого автора» база решает так: склеивает авторов с их книгами, раскладывает получившиеся строки по стопкам — по стопке на автора — и считает каждую стопку. Стопки называются группами, а операция — `GROUP BY`. Автор без книг тоже должен попасть в ответ с нулём, поэтому склейка нужна такая, которая не выбрасывает авторов без пары: `LEFT OUTER JOIN`.

| Автор | Строки после склейки | Книг |
|---|---|---|
| Герберт | Дюна | 1 |
| Лем | Солярис, Эдем | 2 |
| Новичок | — (пусто) | 0 |

## aggregate и annotate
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

Ключи словаря `aggregate()` задаёте вы (`first=`, `last=`). Без имени Django составит его сам: `Sum("pages")` даст ключ `pages__sum`.

Посмотрим на SQL аннотации. Это ровно то, что мы делали руками:

```text
SELECT "lab_author"."id", "lab_author"."name", COUNT("lab_book"."id") AS "n"
FROM "lab_author" LEFT OUTER JOIN "lab_book" ON ("lab_author"."id" = "lab_book"."author_id")
GROUP BY "lab_author"."id", "lab_author"."name"
```

А фильтр по аннотации `annotate(n=Count("books")).filter(n__gte=2)` становится условием `HAVING COUNT("lab_book"."id") >= 2`. `WHERE` отбирает строки до группировки, `HAVING` — группы после неё. Django сам решает, куда поставить условие.

Группировать можно и по полю: `Book.objects.values("author__name").annotate(total=Sum("pages"))` дал в тренажёре `[{'author__name': 'Герберт', 'total': 700}, {'author__name': 'Лем', 'total': 600}]`. `values()` перед `annotate()` говорит: «группируй по этим полям».

## Пустая выборка: None вместо нуля
Сколько страниц в книгах толще 1000 страниц, если таких нет? `Sum` по пустой выборке возвращает `None`, а не 0. Это правило SQL: сумма ничего — «неизвестно». `Count` по пустой выборке честно даёт 0. Мы проверили: `aggregate(total=Sum("pages"))` вернул `{'total': None}`.

Код `total + 10` на таком результате упадёт с `TypeError`. Ноль по умолчанию задают параметром `default`: `Sum("pages", default=0)` даёт `{'total': 0}`. То же делает функция `Coalesce(Sum("pages"), 0)` — её можно встретить в старом коде.

## Ловушка: два подсчёта через разные связи
Хотим для каждого автора число книг и число отзывов на его книги. У Лема две книги: у «Солярис» три отзыва, у «Эдема» один. Пишем:

```python static
Author.objects.annotate(n_books=Count("books"), n_reviews=Count("books__reviews"))
```

Тренажёр ответил: у Лема 4 книги и 4 отзыва. Книг стало вдвое больше! Разберём руками. Чтобы посчитать отзывы, база склеивает книги с отзывами:

| Автор | Книга | Отзыв |
|---|---|---|
| Лем | Солярис | отзыв 1 |
| Лем | Солярис | отзыв 2 |
| Лем | Солярис | отзыв 3 |
| Лем | Эдем | отзыв 4 |

Четыре строки. `COUNT` книг считает строки, где есть книга, — тоже четыре: «Солярис» посчитан трижды. Исправление — считать разные книги: `Count("books", distinct=True)`. С ним тренажёр дал 2 книги и 4 отзыва. Правило: если в одном `annotate` две связи «многие», нужен `distinct=True` (а для сумм — отдельные подзапросы).

## Транзакции: всё или ничего
`transaction.atomic()` — блок «всё или ничего»: если внутри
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

`atomic` работает и как декоратор: `@transaction.atomic` над функцией.

Транзакция работает вместе с ограничениями базы. Перевод денег между счетами: прибавить одному, вычесть у другого. `CheckConstraint` из урока о миграциях запрещает отрицательный баланс, а `transaction.on_commit` откладывает отправку письма до момента, когда изменения точно сохранены:

```python django
from django.db import IntegrityError, models, transaction
from django.db.models import F
from django_lab import count_queries, create_tables


class Account(models.Model):
    name = models.CharField(max_length=50)
    balance = models.IntegerField()

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(balance__gte=0), name="balance_not_negative"),
        ]


create_tables(Account)
anna = Account.objects.create(name="Анна", balance=100)
boris = Account.objects.create(name="Борис", balance=0)
sent = []


def transfer(amount):
    with transaction.atomic():
        Account.objects.filter(pk=boris.pk).update(balance=F("balance") + amount)
        transaction.on_commit(lambda: sent.append(f"письмо о переводе {amount}"))
        Account.objects.filter(pk=anna.pk).update(balance=F("balance") - amount)


try:
    transfer(150)
except IntegrityError as error:
    print("IntegrityError:", error)
print(list(Account.objects.values_list("name", "balance").order_by("name")), sent)

with count_queries() as q:
    transfer(50)
print(list(Account.objects.values_list("name", "balance").order_by("name")), sent)
for query in q.queries:
    print(query)
```

Перевод 150 начался: Борису прибавили. Потом у Анны получилось бы −50, и база отказала: `CHECK constraint failed: balance_not_negative` (PostgreSQL пишет `new row for relation "lab_account" violates check constraint "balance_not_negative"`). Транзакция откатилась целиком: у Бориса снова 0, а письмо не ушло — список `sent` пуст. Перевод 50 прошёл: в запросах видно `BEGIN`, два `UPDATE` и `COMMIT`, и только после `COMMIT` сработал `on_commit`.

Зачем `on_commit`? Письмо, отправленное внутри транзакции, уйдёт, даже если транзакция потом откатится. Человек получит «перевод выполнен», а денег нет. Всё, что выходит за пределы базы (письма, задачи в очередь, запросы к чужим сервисам), запускают после `COMMIT`. В главе о фоновых задачах мы будем ставить так задачи Celery.

## Ошибка внутри atomic
Если поймать ошибку базы **внутри** блока `atomic` и продолжить работать, Django остановит вас:

```python django
from django.db import IntegrityError, models, transaction
from django_lab import create_tables


class Tag(models.Model):
    name = models.CharField(max_length=50, unique=True)


create_tables(Tag)
Tag.objects.create(name="классика")
try:
    with transaction.atomic():
        Tag.objects.create(name="фантастика")
        try:
            Tag.objects.create(name="классика")
        except IntegrityError as error:
            print("поймали внутри:", error)
        print(Tag.objects.count())
except Exception as error:
    print("снаружи:", type(error).__name__, error)
print("тегов:", Tag.objects.count())
```

Ответ: `TransactionManagementError: An error occurred in the current transaction. You can't execute queries until the end of the 'atomic' block.` Транзакция уже сломана: база отказала в одной из команд, и продолжать «как ни в чём не бывало» нельзя. Вся транзакция откатилась, тегов по-прежнему один.

Если ошибка в одной операции ожидаема и её нужно пережить, эту операцию оборачивают во вложенный `atomic`. Он создаёт точку сохранения (`SAVEPOINT`): при ошибке база откатывается только до неё, а внешняя транзакция продолжается. Мы проверили: с вложенным `atomic` вокруг повторного тега в запросах появились `SAVEPOINT` и `ROLLBACK TO SAVEPOINT`, «фантастика» сохранилась, тегов стало два.

## Блокировка строк: select_for_update
`F()` спасает, когда изменение — простая формула. А если решение сложнее: «выдать книгу, если у читателя меньше пяти книг»? Между проверкой и изменением может вклиниться другой запрос. Тогда строки блокируют на время транзакции:

```python static
with transaction.atomic():
    book = Book.objects.select_for_update().get(pk=book_id)   # SELECT … FOR UPDATE
    if book.copies > 0 and reader_can_take(reader):
        book.copies -= 1
        book.save(update_fields=["copies"])
```

`FOR UPDATE` говорит базе: эту строку меняю я. Второй процесс, который попросит ту же строку с `select_for_update`, будет ждать, пока первая транзакция не завершится, а потом прочитает уже новое значение. Две особенности мы проверили. В PostgreSQL `select_for_update` вне `atomic` даёт `TransactionManagementError: select_for_update cannot be used outside of a transaction.` А SQLite блокировок строк не умеет, и Django просто убирает `FOR UPDATE` из запроса — поэтому в тренажёре такой код работает, но ничего не блокирует.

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

## Частые ошибки
- **Подсчёт в Python.** `len(author.books.all())` для каждого автора — это N+1 и передача всех книг. `annotate(Count("books"))` — один запрос.
- **`Sum` без `default`.** На пустой выборке — `None` и `TypeError` дальше в коде.
- **Два `Count` через связи «многие».** Числа умножаются; нужен `distinct=True`.
- **Письмо внутри транзакции.** Уходит даже при откате. Нужен `transaction.on_commit`.
- **Ловить ошибку базы внутри `atomic` и продолжать.** `TransactionManagementError`; ожидаемую ошибку оборачивают во вложенный `atomic`.

:::think Почему бы не обернуть в `atomic` вообще каждый запрос к сайту?
В Django так можно: настройка `ATOMIC_REQUESTS = True` оборачивает каждый view в транзакцию. Это удобно и безопасно для простых проектов. Цена — транзакция держится всё время, пока работает view, включая медленные запросы к чужим сервисам, а с ней держатся и блокировки. На нагруженном сайте это очереди и тормоза. Поэтому чаще транзакцию ставят точечно — вокруг тех изменений, которые должны пройти вместе, и делают её как можно короче.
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

```exercise
id: predict-on-commit
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models, transaction
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)


  create_tables(Book)
  log = []


  def add_book(title, fail):
      with transaction.atomic():
          Book.objects.create(title=title)
          transaction.on_commit(lambda: log.append(f"письмо: {title}"))
          if fail:
              raise ValueError("сбой")


  add_book("Дюна", fail=False)
  try:
      add_book("Эдем", fail=True)
  except ValueError:
      pass
  print(Book.objects.count())
  print(log)
answer: |
  1
  ['письмо: Дюна']
explain: |
  Первая транзакция завершилась, и после `COMMIT` сработал `on_commit`.
  Во второй исключение откатило создание «Эдема», а отложенное письмо
  отменилось вместе с транзакцией: о книге, которой нет, никто не узнает.
```

## Итог
- `aggregate()` — итог по всей выборке, `annotate()` — поле для каждого объекта (`GROUP BY`); фильтр по аннотации — `HAVING`.
- `Sum` по пустой выборке — `None`; `default=0` это исправляет.
- Две связи «многие» в одном `annotate` умножают строки — `Count(..., distinct=True)`.
- `transaction.atomic()` — всё или ничего; ошибку базы ловят снаружи блока или во вложенном `atomic`.
- Письма и внешние вызовы — через `transaction.on_commit`.
- Одновременные изменения одной записи — `select_for_update()` внутри транзакции (в SQLite он ничего не блокирует).

# Босс главы: каталог на ORM {#boss}

Соберите всё вместе: фильтры и lookups, связи, N+1, аннотации и транзакцию.

Задача похожа на настоящий кусок «Библиотеки»: функции, на которых потом построят страницу каталога, отчёт для библиотекаря и выдачу книги. Перед тем как писать, прикиньте для каждой функции, сколько запросов к базе она сделает и не прячется ли в ней N+1. Хорошее решение не зависит от числа книг: на пяти книгах и на пяти тысячах запросов одинаково мало.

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
