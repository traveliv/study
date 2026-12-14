---
id: ninja
number: 13
title: API на Django Ninja
summary: Как Django отдаёт JSON фронтенду на Next/React — с проверкой входных данных, схемами ответа, кодами ошибок и TS-типами из OpenAPI.
part: course
---

В прошлых главах «Библиотека» получила модели, админку и первые view с
`JsonResponse`. Теперь ей нужен настоящий API: фронтенд на Next.js или React
будет получать книги и создавать их через JSON. Строить его будем на
Django Ninja.

# Зачем API и что такое Ninja {#why-ninja}

## Зачем это
Фронтенд на Next/React живёт отдельно и говорит с бэкендом JSON-ом по HTTP.
API — это набор адресов, по которым он получает и меняет данные.

## Как это устроено
Можно писать view руками: разобрать `request.body`, проверить каждое поле,
превратить модели в словари, вернуть `JsonResponse`. На десяти адресах это
превращается в однообразный код, а документации для фронтенда всё равно нет.

**Django Ninja** — библиотека поверх Django: вы описываете адрес функцией с
аннотациями типов, а Ninja сам разбирает параметры, проверяет их, превращает
ответ в JSON и строит документацию OpenAPI. Под капотом — pydantic, о нём
в уроке про схемы.

```python django
from django.db import models
from ninja import NinjaAPI
from ninja.testing import TestClient
from django_lab import create_tables

class Author(models.Model):
    name = models.CharField(max_length=200)

class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)

create_tables(Author, Book)
bulgakov = Author.objects.create(name="Михаил Булгаков")
Book.objects.create(title="Мастер и Маргарита", author=bulgakov, year=1967)

api = NinjaAPI()

@api.get("/books/count")
def books_count(request):
    return {"count": Book.objects.count()}

client = TestClient(api)
response = client.get("/books/count")
print(response.status_code, response.json())
```

Функция возвращает обычный словарь — JSON из него делает Ninja. Первый
параметр всегда `request`, даже если он не нужен. `TestClient` вызывает API
без сервера, как supertest для Express: им мы будем проверять все задачи.

В настоящем проекте `api` подключают в `urls.py` одной строкой, и адрес
становится `http://localhost:8000/api/books/count`:

```python static
# config/urls.py
from django.contrib import admin
from django.urls import path

from .api import api

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", api.urls),
]
```

```vs
python: |
  # static
  api = NinjaAPI()

  @api.get("/books/count")
  def books_count(request):
      return {"count": Book.objects.count()}
js: |
  const app = express();

  app.get("/books/count", async (req, res) => {
    const count = await db.book.count();
    res.json({ count });
  });
note: |
  В Express вы вызываете res.json(), в Ninja просто возвращаете значение. Декоратор
  @api.get(...) делает то же, что app.get(path, handler): регистрирует функцию
  как обработчик адреса. В Next route handler путь задаёт расположение файла
  (app/api/books/count/route.ts), а здесь — строка в декораторе. async не нужен:
  код Django синхронный, каждый запрос обслуживает свой поток или процесс.
```

:::trap Ловушка для JS-разработчика
Забыли `request` в параметрах — и при первом же запросе получите
`TypeError: books_count() takes 0 positional arguments but 1 was given`.
Ninja всегда передаёт запрос первым аргументом, как Express — `req`.
:::

```exercise
id: quiz-why-ninja
type: quiz
prompt: Что Django Ninja делает за вас по сравнению с view на `JsonResponse`? Выберите все верные варианты.
options:
  - Превращает возвращённый словарь или список в JSON
  - Проверяет и приводит типы параметров по аннотациям
  - Строит описание API в формате OpenAPI
  - Сам пишет запросы к базе данных по названию функции
answer: [0, 1, 2]
explain: |
  Ninja берёт на себя «обвязку» HTTP: разбор, проверку, сериализацию и документацию.
  Что достать из базы, по-прежнему решаете вы — через ORM.
```

```exercise
id: stats-endpoint
type: code
title: Статистика библиотеки
django: true
prompt: |
  Добавьте в `api` адрес `GET /stats`. Он возвращает словарь:
  `books` — сколько всего книг, `available` — сколько из них доступно
  (`is_available=True`), `authors` — сколько авторов.

  Данные не создавайте: проверка заполнит базу сама.
starter: |
  from django.db import models
  from ninja import NinjaAPI
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

  create_tables(Author, Book)

  api = NinjaAPI()

  # Ваш адрес GET /stats
solution: |
  from django.db import models
  from ninja import NinjaAPI
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

  create_tables(Author, Book)

  api = NinjaAPI()

  @api.get("/stats")
  def stats(request):
      return {
          "books": Book.objects.count(),
          "available": Book.objects.filter(is_available=True).count(),
          "authors": Author.objects.count(),
      }
check: |
  from ninja.testing import TestClient

  Book.objects.all().delete()
  Author.objects.all().delete()
  a = Author.objects.create(name="Михаил Булгаков")
  b = Author.objects.create(name="Анна Ахматова")
  Book.objects.create(title="Мастер и Маргарита", author=a, year=1967)
  Book.objects.create(title="Белая гвардия", author=a, year=1925, is_available=False)
  Book.objects.create(title="Реквием", author=b)

  client = TestClient(api)
  try:
      r = client.get("/stats")
  except Exception as e:
      raise AssertionError(f"Адрес GET /stats не найден: {e}")
  assert r.status_code == 200, f"Ожидали код 200, получили {r.status_code}"
  expected = {"books": 3, "available": 2, "authors": 2}
  assert r.json() == expected, f"Ожидали {expected}, получили {r.json()!r}"
  Book.objects.all().delete()
  r = client.get("/stats")
  expected = {"books": 0, "available": 0, "authors": 2}
  assert r.json() == expected, f"Когда книг нет, ожидали {expected}, получили {r.json()!r}"
hints:
  - Нужна функция с декоратором `@api.get("/stats")` и параметром `request`.
  - "Счётчики — через ORM: `Book.objects.count()`, `Book.objects.filter(is_available=True).count()`, `Author.objects.count()`."
  - "Верните словарь: `return {\"books\": ..., \"available\": ..., \"authors\": ...}`."
explain: |
  Декоратор регистрирует функцию на адрес, а словарь, который она возвращает,
  Ninja превращает в JSON. Каждое значение считает отдельный `COUNT` в базе.
```

## Итог
- Django Ninja описывает API функциями с декораторами `@api.get`, `@api.post`…
- Функция получает `request` первым аргументом и просто возвращает данные.
- `api` подключают в `urls.py`: `path("api/", api.urls)`.
- `TestClient(api)` вызывает API без сервера — удобно для тестов.

# NinjaAPI и Router {#routers}

## Зачем это
Когда адресов десятки, их раскладывают по приложениям: книги отдельно,
авторы отдельно. Router — группа адресов с общим префиксом.

## Как это устроено
`NinjaAPI` — само API, оно одно на проект. `Router` — его часть: свои адреса
вы объявляете на роутере, а затем подключаете роутер к API с префиксом
через `add_router`.

```python django
from ninja import NinjaAPI, Router
from ninja.testing import TestClient

books_router = Router(tags=["Книги"])
authors_router = Router(tags=["Авторы"])

@books_router.get("/")
def list_books(request):
    return ["Мастер и Маргарита", "Белая гвардия"]

@books_router.get("/new")
def new_books(request):
    return ["Бег"]

@authors_router.get("/")
def list_authors(request):
    return ["Михаил Булгаков"]

api = NinjaAPI(title="Библиотека")
api.add_router("/books", books_router)
api.add_router("/authors", authors_router)

client = TestClient(api)
print(client.get("/books/").json())
print(client.get("/books/new").json())
print(client.get("/authors/").json())
```

Полный адрес складывается из трёх частей: префикс в `urls.py` (`api/`) +
префикс роутера (`/books`) + путь в декораторе (`/new`) =
`/api/books/new`. `tags` группируют адреса в документации.

Так это обычно разложено по файлам:

```text
config/
    urls.py      # path("api/", api.urls)
    api.py       # api = NinjaAPI(); api.add_router("/books", books_router)
library/
    api.py       # books_router = Router(); @books_router.get("/") ...
```

```python static
# config/api.py
from ninja import NinjaAPI

from library.api import router as books_router

api = NinjaAPI(title="Библиотека")
api.add_router("/books", books_router)
```

```vs
python: |
  # static
  router = Router()

  @router.get("/")
  def list_books(request): ...

  api.add_router("/books", router)
js: |
  const router = express.Router();

  router.get("/", listBooks);

  app.use("/books", router);
note: |
  Идея та же, что в Express: роутер собирает адреса, а при подключении получает
  префикс. Методы — get, post, put, patch, delete. Одна разница: в Ninja после
  первого обращения к api.urls (или первого запроса TestClient) API «замораживается»,
  и добавлять адреса уже нельзя. Поэтому все роутеры подключают при старте.
```

:::trap Ловушка: слеш в конце адреса
`/books/` и `/books` — разные адреса. Если объявлен только `/books/`, то
GET на `/books` Django перенаправит (301) на адрес со слешем, а POST упадёт с
ошибкой: при перенаправлении тело запроса потерялось бы. Выберите один стиль
и в `fetch` на фронтенде пишите адрес точно так же.
:::

```exercise
id: predict-methods
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from ninja import NinjaAPI, Router
  from ninja.testing import TestClient

  router = Router()

  @router.get("/")
  def list_books(request):
      return ["Мастер и Маргарита"]

  @router.post("/")
  def create_book(request):
      return {"created": True}

  api = NinjaAPI()
  api.add_router("/books", router)
  client = TestClient(api)

  print(client.get("/books/").json())
  print(client.post("/books/").json())
  print(client.put("/books/").status_code)
answer: |
  ['Мастер и Маргарита']
  {'created': True}
  405
explain: |
  На одном пути могут жить разные методы: GET и POST попадают в разные функции.
  Для PUT обработчика нет, поэтому ответ — 405 Method Not Allowed, а не 404:
  адрес существует, но этот метод на нём не поддерживается.
```

```exercise
id: fix-router
type: fix
title: Роутер не на месте
django: true
prompt: |
  Фронтенд ждёт два адреса: `GET /books/` — список книг и `POST /books/` —
  создание книги. Сейчас оба не работают как надо. Найдите и исправьте две ошибки.
starter: |
  from ninja import NinjaAPI, Router

  router = Router()

  @router.get("/")
  def list_books(request):
      return ["Мастер и Маргарита"]

  @router.get("/")
  def create_book(request):
      return {"created": True}

  api = NinjaAPI()
  api.add_router("/book", router)
solution: |
  from ninja import NinjaAPI, Router

  router = Router()

  @router.get("/")
  def list_books(request):
      return ["Мастер и Маргарита"]

  @router.post("/")
  def create_book(request):
      return {"created": True}

  api = NinjaAPI()
  api.add_router("/books", router)
check: |
  from ninja.testing import TestClient

  client = TestClient(api)

  def call(method, url):
      try:
          return getattr(client, method)(url)
      except Exception:
          raise AssertionError(f"{method.upper()} {url}: такого адреса нет. Проверьте префикс в add_router.")

  r = call("get", "/books/")
  assert r.status_code == 200, f"GET /books/: ожидали 200, получили {r.status_code}"
  assert r.json() == ["Мастер и Маргарита"], f"GET /books/ должен вернуть список книг, получили {r.json()!r}"
  r = call("post", "/books/")
  assert r.status_code == 200, f"POST /books/: ожидали 200, получили {r.status_code}. Каким методом объявлено создание?"
  assert r.json() == {"created": True}, f"POST /books/ должен создавать книгу, получили {r.json()!r}"
hints:
  - Одна ошибка в префиксе, другая — в методе одного из адресов.
  - Префикс должен быть `/books`, а создание — это POST, а не GET.
  - "Замените `@router.get(\"/\")` над `create_book` на `@router.post(\"/\")` и `\"/book\"` на `\"/books\"`."
explain: |
  Метод адреса задаёт декоратор: `get`, `post` и так далее. Полный путь складывается
  из префикса роутера и пути в декораторе, поэтому опечатка в префиксе ломает все
  адреса роутера сразу.
```

## Итог
- `NinjaAPI` — одно на проект, `Router` — группа адресов приложения.
- `api.add_router("/books", router)` добавляет префикс ко всем адресам роутера.
- Полный адрес = префикс в `urls.py` + префикс роутера + путь в декораторе.
- Слеш в конце адреса имеет значение: держитесь одного стиля.

# Параметры пути, query и тело {#params}

## Зачем это
Адрес `/books/5?available=true` несёт данные: номер книги и фильтр. Их надо
достать, превратить в нужные типы и проверить.

## Как это устроено
Ninja смотрит на параметры функции и сам решает, откуда их брать:

- имя есть в пути (`{book_id}`) — это **параметр пути**;
- простой тип (`int`, `str`, `bool`), которого нет в пути, — это
  **query-параметр** (`?year=1967`); со значением по умолчанию он
  необязательный, без него — обязательный;
- параметр-схема (класс `Schema`) — это **тело запроса** в JSON, о нём
  в следующем уроке.

Аннотация типа заодно приводит строку из URL к нужному типу и проверяет её.

```python django
from django.db import models
from ninja import NinjaAPI
from ninja.testing import TestClient
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)

create_tables(Book)
Book.objects.create(title="Мастер и Маргарита", year=1967)
Book.objects.create(title="Белая гвардия", year=1925, is_available=False)

api = NinjaAPI()

@api.get("/books/{book_id}")
def get_book(request, book_id: int):
    book = Book.objects.get(id=book_id)
    return {"id": book.id, "title": book.title}

@api.get("/books")
def search_books(request, available: bool | None = None, limit: int = 10):
    books = Book.objects.order_by("title")
    if available is not None:
        books = books.filter(is_available=available)
    return [book.title for book in books[:limit]]

client = TestClient(api)
print(client.get("/books/1").json())
print(client.get("/books").json())
print(client.get("/books?available=false").json())
print(client.get("/books?limit=1").json())
r = client.get("/books/abc")
print(r.status_code, r.json())
```

`/books/abc` даже не дошёл до функции: Ninja не смог сделать из `"abc"`
число и сразу ответил **422** со списком ошибок. В `loc` написано, где
ошибка: в пути (`path`), параметр `book_id`.

```vs
python: |
  # static
  @api.get("/books/{book_id}")
  def get_book(request, book_id: int):
      ...

  @api.get("/books")
  def search_books(request, available: bool | None = None, limit: int = 10):
      ...
js: |
  app.get("/books/:bookId", (req, res) => {
    const bookId = Number(req.params.bookId); // строка → число вручную
    if (Number.isNaN(bookId)) {
      return res.status(422).json({ detail: "bookId должен быть числом" });
    }
    // ...
  });

  app.get("/books", (req, res) => {
    const limit = Number(req.query.limit ?? 10);
    const available = req.query.available; // "true" | "false" | undefined — строки!
    // ...
  });
note: |
  В Express req.params и req.query — всегда строки, приводить и проверять их
  приходится вручную. В Ninja аннотация типа и есть приведение с проверкой, а при
  ошибке клиент получает 422 с описанием. Значение по умолчанию делает параметр
  необязательным, как ?? в JS.
```

:::trap Ловушка: строка "false"
В JS `Boolean("false")` — это `true`, и в Python `bool("false")` тоже `True`:
непустая строка истинна. Ninja разбирает query-параметр типа `bool` умнее:
`true/1/yes/on` превращаются в `True`, `false/0/no/off` — в `False`, всё
остальное даёт 422.
:::

:::note Кириллица и icontains в SQLite
Для поиска без учёта регистра в Django есть `title__icontains="..."`. В
PostgreSQL он работает с любыми буквами, а в SQLite (и в тренажёре)
регистр не различается только у латиницы: `"мастер"` не найдёт `"Мастер"`.
:::

```exercise
id: predict-query
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from ninja import NinjaAPI
  from ninja.testing import TestClient

  api = NinjaAPI()

  @api.get("/books")
  def books(request, available: bool = True, limit: int = 10):
      return {"available": available, "limit": limit}

  client = TestClient(api)
  print(client.get("/books").json())
  print(client.get("/books?available=no&limit=3").json())
  print(client.get("/books?limit=три").status_code)
answer: |
  {'available': True, 'limit': 10}
  {'available': False, 'limit': 3}
  422
explain: |
  Без параметров работают значения по умолчанию. Строку `"no"` Ninja понимает как
  `False`, `"3"` превращает в число 3. А `"три"` числом не сделать — это ошибка
  входных данных, ответ 422.
```

```exercise
id: author-books
type: code
title: Книги автора
django: true
prompt: |
  Напишите адрес `GET /authors/{author_id}/books`. Он возвращает список названий
  книг автора, отсортированный по году (`order_by("year")`).

  Необязательный query-параметр `year_from` (число) оставляет только книги, у
  которых год больше или равен ему (`year__gte`).

  Если автора нет, верните 404: функция `get_object_or_404(Author, id=author_id)`
  либо возвращает объект, либо бросает `Http404`, а Ninja превращает его в ответ 404.
starter: |
  from django.db import models
  from django.shortcuts import get_object_or_404
  from ninja import NinjaAPI
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

  create_tables(Author, Book)

  api = NinjaAPI()

  @api.get("/authors/{author_id}/books")
  def author_books(request):
      ...
solution: |
  from django.db import models
  from django.shortcuts import get_object_or_404
  from ninja import NinjaAPI
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

  create_tables(Author, Book)

  api = NinjaAPI()

  @api.get("/authors/{author_id}/books")
  def author_books(request, author_id: int, year_from: int | None = None):
      author = get_object_or_404(Author, id=author_id)
      books = author.books.order_by("year")
      if year_from is not None:
          books = books.filter(year__gte=year_from)
      return [book.title for book in books]
check: |
  from ninja.testing import TestClient

  Book.objects.all().delete()
  Author.objects.all().delete()
  a = Author.objects.create(name="Михаил Булгаков")
  b = Author.objects.create(name="Анна Ахматова")
  Book.objects.create(title="Мастер и Маргарита", author=a, year=1967)
  Book.objects.create(title="Белая гвардия", author=a, year=1925)
  Book.objects.create(title="Бег", author=a, year=1928)
  Book.objects.create(title="Реквием", author=b, year=1963)

  client = TestClient(api)
  r = client.get(f"/authors/{a.id}/books")
  assert r.status_code == 200, f"Ожидали код 200, получили {r.status_code}: {r.content[:200]!r}"
  expected = ["Белая гвардия", "Бег", "Мастер и Маргарита"]
  assert r.json() == expected, f"Ожидали книги по году {expected}, получили {r.json()!r}"
  r = client.get(f"/authors/{a.id}/books?year_from=1928")
  expected = ["Бег", "Мастер и Маргарита"]
  assert r.json() == expected, f"С year_from=1928 ожидали {expected}, получили {r.json()!r}"
  r = client.get(f"/authors/{b.id}/books")
  assert r.json() == ["Реквием"], f"У второго автора ожидали ['Реквием'], получили {r.json()!r}"
  r = client.get("/authors/999/books")
  assert r.status_code == 404, f"Для несуществующего автора ожидали 404, получили {r.status_code}"
  r = client.get(f"/authors/{a.id}/books?year_from=давно")
  assert r.status_code == 422, f"year_from=давно — не число, ожидали 422, получили {r.status_code}"
hints:
  - "В функцию нужно добавить два параметра: `author_id: int` (он есть в пути) и `year_from` со значением по умолчанию `None`."
  - "`year_from: int | None = None`. Книги автора — `author.books.order_by(\"year\")`, фильтр — `.filter(year__gte=year_from)`."
  - "Внутри: `author = get_object_or_404(Author, id=author_id)`, затем запрос книг, фильтр под `if year_from is not None:` и `return [book.title for book in books]`."
explain: |
  `author_id` совпадает с `{author_id}` в пути, поэтому Ninja берёт его из адреса.
  `year_from` в пути нет, поэтому это query-параметр, а `= None` делает его
  необязательным. Неверные типы Ninja отсекает сам ответом 422.
```

## Итог
- Имя из `{...}` в пути — параметр пути; простой тип вне пути — query-параметр.
- Значение по умолчанию делает query-параметр необязательным.
- Аннотация типа приводит строку к типу; если не вышло — ответ 422.
- `bool` в query понимает `true/false/1/0/yes/no/on/off`.

# Schema: проверка входных данных {#schemas}

## Зачем это
Форма на фронтенде отправляет JSON с новой книгой. До записи в базу надо
убедиться, что название есть, а год — число в разумных пределах.

## Как это устроено
**Schema** описывает форму данных классом с аннотациями. Это модель
**pydantic** — библиотеки, которая проверяет данные по типам. Параметр-схема
в функции означает «возьми тело запроса и проверь его».

```python django
from django.db import models
from ninja import NinjaAPI, Schema, Field
from ninja.testing import TestClient
from django_lab import create_tables

class Author(models.Model):
    name = models.CharField(max_length=200)

class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)

create_tables(Author, Book)
Author.objects.create(name="Михаил Булгаков")

class BookIn(Schema):
    title: str = Field(min_length=1, max_length=200)
    author_id: int
    year: int | None = Field(default=None, ge=1450, le=2100)

api = NinjaAPI()

@api.post("/books")
def create_book(request, payload: BookIn):
    print("Пришло:", payload.model_dump())
    book = Book.objects.create(**payload.model_dump())
    return {"id": book.id, "title": book.title}

client = TestClient(api)
r = client.post("/books", json={"title": "Бег", "author_id": 1, "year": "1928"})
print(r.status_code, r.json())
r = client.post("/books", json={"author_id": 1, "year": 3000})
print(r.status_code)
for error in r.json()["detail"]:
    print(error["loc"], error["msg"])
```

- `Field(...)` добавляет ограничения: длину строки, границы числа.
- `int | None = None` — поле можно не присылать или прислать `null`.
- `payload.model_dump()` превращает схему в словарь, а `**` раскладывает его
  в именованные аргументы `create(...)`. В старом коде встречается
  `payload.dict()` — это то же самое.
- Ошибки приходят списком: `loc` — где (`body` → `payload` → поле), `msg` — что не так.

Для своих правил есть валидатор поля:

```python django
from ninja import Schema
from pydantic import ValidationError, field_validator

class BookIn(Schema):
    title: str

    @field_validator("title")
    @classmethod
    def clean_title(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Название не может быть пустым")
        return value

print(BookIn(title="  Бег  ").title)
try:
    BookIn(title="   ")
except ValidationError as error:
    print(error.errors()[0]["msg"])
```

Валидатор получает значение и возвращает его (можно изменённым) или бросает
`ValueError` — тогда клиент получит 422 с вашим текстом.

```vs
python: |
  # static
  class BookIn(Schema):
      title: str = Field(min_length=1, max_length=200)
      author_id: int
      year: int | None = Field(default=None, ge=1450, le=2100)
js: |
  const BookIn = z.object({
    title: z.string().min(1).max(200),
    author_id: z.number().int(),
    year: z.number().int().min(1450).max(2100).nullish(),
  });
  type BookIn = z.infer<typeof BookIn>;
note: |
  В TS тип для компилятора и проверка zod во время работы — две вещи, их связывает
  z.infer. В Python аннотации доступны во время выполнения, и pydantic читает их
  сам: одно описание — и тип, и проверка. Отличие в строгости: pydantic по
  умолчанию превращает "1928" в 1928, а zod строку отклонит (если не z.coerce).
  Строгий режим в pydantic тоже есть: Field(strict=True).
```

:::trap Ловушка: изменяемое значение по умолчанию
В обычной функции `def f(tags=[])` — ловушка: список один на все вызовы. В
схеме `tags: list[str] = []` безопасно: pydantic делает копию значения по
умолчанию для каждого объекта.
:::

```exercise
id: fill-book-in
type: fill
title: Схема новой книги
django: true
prompt: |
  Заполните пропуски `___`: название — от 1 до 200 символов, год необязательный
  и не больше 2100, адрес берёт тело запроса из схемы и сохраняет книгу.
starter: |
  from django.db import models
  from ninja import NinjaAPI, Schema, Field
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

  create_tables(Author, Book)

  class BookIn(Schema):
      title: str = Field(___=1, max_length=200)
      author_id: int
      year: int | None = Field(default=___, le=2100)

  api = NinjaAPI()

  @api.post("/books")
  def create_book(request, payload: ___):
      book = Book.objects.create(**payload.___())
      return {"id": book.id, "title": book.title, "year": book.year}
solution: |
  from django.db import models
  from ninja import NinjaAPI, Schema, Field
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

  create_tables(Author, Book)

  class BookIn(Schema):
      title: str = Field(min_length=1, max_length=200)
      author_id: int
      year: int | None = Field(default=None, le=2100)

  api = NinjaAPI()

  @api.post("/books")
  def create_book(request, payload: BookIn):
      book = Book.objects.create(**payload.model_dump())
      return {"id": book.id, "title": book.title, "year": book.year}
check: |
  from ninja.testing import TestClient

  Book.objects.all().delete()
  Author.objects.all().delete()
  a = Author.objects.create(name="Михаил Булгаков")
  client = TestClient(api)
  r = client.post("/books", json={"title": "Бег", "author_id": a.id, "year": 1928})
  assert r.status_code == 200, f"Верные данные: ожидали 200, получили {r.status_code}: {r.content[:300]!r}"
  assert r.json()["title"] == "Бег" and r.json()["year"] == 1928, f"Ожидали книгу «Бег» 1928 года, получили {r.json()!r}"
  r = client.post("/books", json={"title": "Белая гвардия", "author_id": a.id})
  assert r.status_code == 200, f"Год необязателен: без него ожидали 200, получили {r.status_code}"
  assert r.json()["year"] is None, f"Без года ожидали year=None, получили {r.json()!r}"
  r = client.post("/books", json={"title": "", "author_id": a.id})
  assert r.status_code == 422, f"Пустое название: ожидали 422, получили {r.status_code}"
  r = client.post("/books", json={"title": "Из будущего", "author_id": a.id, "year": 2500})
  assert r.status_code == 422, f"Год 2500: ожидали 422, получили {r.status_code}"
  assert Book.objects.count() == 2, f"В базе должно быть 2 книги, а их {Book.objects.count()}"
hints:
  - Минимальная длина строки в `Field` называется так же, как в zod `.min()`, только полностью.
  - "Пропуски: `min_length`, `None`, имя класса схемы и метод, который превращает схему в словарь."
  - "`Field(min_length=1, ...)`, `Field(default=None, le=2100)`, `payload: BookIn`, `payload.model_dump()`."
explain: |
  Аннотация `payload: BookIn` говорит Ninja взять JSON из тела и проверить его
  схемой. `default=None` делает год необязательным, а `model_dump()` отдаёт
  проверенные данные словарём для `create(**...)`.
```

```exercise
id: tag-in
type: code
title: Новый тег
django: true
prompt: |
  Сделайте `POST /tags`, который принимает схему `TagIn` с одним полем `name`.
  Валидатор поля приводит имя к единому виду:

  - нижний регистр (`.lower()`);
  - слова разделяются одним дефисом, пробелы по краям исчезают:
    `"  Научная   Фантастика "` → `"научная-фантастика"`;
  - пустое имя или длиннее 50 символов (после очистки) — ошибка `ValueError`.

  Адрес возвращает `{"id": ..., "name": ..., "created": true}` для нового тега
  и `"created": false`, если такой тег уже был: `Tag.objects.get_or_create(name=...)`
  возвращает пару `(тег, создан_ли)`.
starter: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from pydantic import field_validator
  from django_lab import create_tables

  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)

  create_tables(Tag)

  class TagIn(Schema):
      name: str

  api = NinjaAPI()

  @api.post("/tags")
  def create_tag(request, payload: TagIn):
      tag = Tag.objects.create(name=payload.name)
      return {"id": tag.id, "name": tag.name}
solution: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from pydantic import field_validator
  from django_lab import create_tables

  class Tag(models.Model):
      name = models.CharField(max_length=50, unique=True)

  create_tables(Tag)

  class TagIn(Schema):
      name: str

      @field_validator("name")
      @classmethod
      def clean_name(cls, value):
          value = "-".join(value.lower().split())
          if not value:
              raise ValueError("Имя тега не может быть пустым")
          if len(value) > 50:
              raise ValueError("Имя тега длиннее 50 символов")
          return value

  api = NinjaAPI()

  @api.post("/tags")
  def create_tag(request, payload: TagIn):
      tag, created = Tag.objects.get_or_create(name=payload.name)
      return {"id": tag.id, "name": tag.name, "created": created}
check: |
  from ninja.testing import TestClient

  Tag.objects.all().delete()
  client = TestClient(api)

  def post(name):
      try:
          return client.post("/tags", json={"name": name})
      except Exception as e:
          raise AssertionError(f"Адрес POST /tags не найден: {e}")

  r = post("  Научная   Фантастика ")
  assert r.status_code == 200, f"Ожидали 200, получили {r.status_code}: {r.content[:300]!r}"
  first = r.json()
  assert first.get("name") == "научная-фантастика", f"Ожидали имя 'научная-фантастика', получили {first.get('name')!r}"
  assert first.get("created") is True, f"Новый тег: ожидали created=True, получили {first!r}"
  r = post("НАУЧНАЯ фантастика")
  assert r.status_code == 200, f"Повтор тега: ожидали 200, получили {r.status_code}: {r.content[:300]!r}"
  second = r.json()
  assert second.get("created") is False and second.get("id") == first.get("id"), f"Такой тег уже есть: ожидали тот же id и created=False, получили {second!r}"
  assert Tag.objects.count() == 1, f"В базе должен быть один тег, а их {Tag.objects.count()}"
  r = post("классика")
  assert r.json().get("name") == "классика", f"Ожидали 'классика', получили {r.json()!r}"
  r = post("    ")
  assert r.status_code == 422, f"Имя из пробелов: ожидали 422, получили {r.status_code}"
  assert r.json()["detail"][0]["loc"][-1] == "name", f"Ошибка должна указывать на поле name, получили {r.json()!r}"
  r = post("я" * 51)
  assert r.status_code == 422, f"Имя из 51 символа: ожидали 422, получили {r.status_code}"
hints:
  - "Нужен `@field_validator(\"name\")` с `@classmethod`, а в адресе — `get_or_create` вместо `create`."
  - "`value.lower().split()` режет строку по любым пробелам и выбрасывает пустые куски, а `\"-\".join(...)` склеивает слова дефисом."
  - "В валидаторе: `value = \"-\".join(value.lower().split())`, затем две проверки с `raise ValueError(...)` и `return value`. В адресе: `tag, created = Tag.objects.get_or_create(name=payload.name)`."
explain: |
  Валидатор чистит данные до того, как они попадут в функцию: в адресе уже
  гарантированно нормальное имя, поэтому «Фантастика» и «фантастика » не
  создадут двух тегов. `get_or_create` возвращает существующий тег вместо дубля.
```

## Итог
- `Schema` — класс pydantic: аннотации — это и тип, и проверка.
- `Field(min_length=..., ge=..., le=...)` — ограничения, `= None` — необязательное поле.
- Свои правила — `@field_validator`; `ValueError` превращается в 422 с вашим текстом.
- `payload.model_dump()` — проверенные данные словарём.

# Схема ответа {#response}

## Зачем это
Фронтенду нужна предсказуемая форма ответа, а вам — гарантия, что лишние поля
модели (служебные, секретные) случайно не уйдут наружу.

## Как это устроено
`response=` в декораторе задаёт схему ответа. Можно вернуть модель или
QuerySet: Ninja прочитает у объектов атрибуты с именами полей схемы и
отдаст только их. Список — `response=list[BookOut]`.

```python django
from django.db import models
from ninja import NinjaAPI, Schema, Field
from ninja.testing import TestClient
from django_lab import create_tables, count_queries

class Author(models.Model):
    name = models.CharField(max_length=200)

class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)

create_tables(Author, Book)
bulgakov = Author.objects.create(name="Михаил Булгаков")
for title, year in [("Мастер и Маргарита", 1967), ("Белая гвардия", 1925), ("Бег", None)]:
    Book.objects.create(title=title, author=bulgakov, year=year)

class AuthorOut(Schema):
    id: int
    name: str

class BookOut(Schema):
    id: int
    title: str
    year: int | None
    author: AuthorOut
    author_name: str = Field(alias="author.name")
    label: str

    @staticmethod
    def resolve_label(obj):
        year = obj.year or "год неизвестен"
        return f"{obj.title} ({year})"

api = NinjaAPI()

@api.get("/books", response=list[BookOut])
def list_books(request):
    return Book.objects.order_by("id")

@api.get("/books-fast", response=list[BookOut])
def list_books_fast(request):
    return Book.objects.select_related("author").order_by("id")

client = TestClient(api)
for book in client.get("/books").json():
    print(book)

with count_queries() as q:
    client.get("/books")
print("Запросов без select_related:", q.count)
with count_queries() as q:
    client.get("/books-fast")
print("Запросов с select_related:", q.count)
```

- Поле `is_available` есть в модели, но не в схеме — в ответ оно не попало.
- `author: AuthorOut` — вложенная схема: Ninja прочитает `book.author` и
  разложит его по полям `AuthorOut`.
- `Field(alias="author.name")` — взять значение по пути через точку.
- `resolve_<поле>` — вычисляемое поле: статический метод получает объект
  (здесь книгу) и возвращает значение.

Для простых случаев есть **ModelSchema** — она берёт типы полей из модели:

```python static
from ninja import ModelSchema

class BookOut(ModelSchema):
    class Meta:
        model = Book
        fields = ["id", "title", "year"]
```

Перечисляйте поля явно. С `fields = "__all__"` каждое новое поле модели
(например, `internal_note`) само уедет в API.

```vs
python: |
  # static
  @api.get("/books", response=list[BookOut])
  def list_books(request):
      return Book.objects.select_related("author")
js: |
  type BookOut = { id: number; title: string; year: number | null; author_name: string };

  app.get("/books", async (req, res) => {
    const books = await db.book.findMany({ include: { author: true } });
    const out: BookOut[] = books.map((b) => ({
      id: b.id, title: b.title, year: b.year, author_name: b.author.name,
    }));
    res.json(out);
  });
note: |
  В TS тип ответа не проверяется во время работы: map приходится писать руками, и
  лишнее поле легко «протечёт». Ninja проверяет ответ по схеме и отдаёт только её
  поля. Платите вы за это тем, что ответ проходит через pydantic.
```

:::trap Ловушка: N+1 в схемах
Схема читает `obj.author` у каждой книги, и без подготовки это отдельный
запрос на каждую — пример выше это показывает. `select_related("author")`
сводит всё к одному запросу с JOIN. Для ManyToMany (например, `obj.tags.all()`
в `resolve_tags`) то же делает `prefetch_related("tags")`.
:::

:::trap Ловушка: ошибка в схеме ответа — это 500
Если данные не подходят под схему ответа (например, `year: int`, а у книги
`year=None`), клиент получит **500**, а не 422. 422 — «клиент прислал плохие
данные», 500 — «сервер нарушил своё же обещание».
:::

```exercise
id: fix-book-out
type: fix
title: Список книг падает
django: true
prompt: |
  `GET /books` отвечает 500. Причин две: у некоторых книг нет года, а поле
  `author` должно быть строкой с именем автора, но туда попадает объект.
  Исправьте схему так, чтобы ответ был, например, таким:
  `{"id": 1, "title": "Бег", "year": null, "author": "Михаил Булгаков"}`.
starter: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

  create_tables(Author, Book)

  class BookOut(Schema):
      id: int
      title: str
      year: int
      author: str

      @staticmethod
      def resolve_author(obj):
          return obj.author

  api = NinjaAPI()

  @api.get("/books", response=list[BookOut])
  def list_books(request):
      return Book.objects.select_related("author").order_by("id")
solution: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

  create_tables(Author, Book)

  class BookOut(Schema):
      id: int
      title: str
      year: int | None
      author: str

      @staticmethod
      def resolve_author(obj):
          return obj.author.name

  api = NinjaAPI()

  @api.get("/books", response=list[BookOut])
  def list_books(request):
      return Book.objects.select_related("author").order_by("id")
check: |
  from ninja.testing import TestClient

  Book.objects.all().delete()
  Author.objects.all().delete()
  a = Author.objects.create(name="Михаил Булгаков")
  b1 = Book.objects.create(title="Мастер и Маргарита", author=a, year=1967)
  b2 = Book.objects.create(title="Бег", author=a)
  r = TestClient(api).get("/books")
  assert r.status_code == 200, f"Ожидали 200, получили {r.status_code}. Проверьте типы полей схемы."
  expected = [
      {"id": b1.id, "title": "Мастер и Маргарита", "year": 1967, "author": "Михаил Булгаков"},
      {"id": b2.id, "title": "Бег", "year": None, "author": "Михаил Булгаков"},
  ]
  assert r.json() == expected, f"Ожидали {expected}, получили {r.json()!r}"
hints:
  - Посмотрите на поле `year` модели — может ли там быть пусто? И что возвращает `resolve_author`?
  - "`year` должен допускать `None`, а `resolve_author` — возвращать строку, а не объект `Author`."
  - "`year: int | None` и `return obj.author.name`."
explain: |
  Схема ответа — обещание фронтенду. `int | None` честно говорит, что года может
  не быть (в TS это станет `number | null`), а `resolve_author` должен вернуть
  значение того типа, что объявлен в поле, — строку.
```

```exercise
id: authors-out
type: code
title: Авторы с подсчётом книг
django: true
prompt: |
  Сделайте `GET /authors` со схемой ответа `list[AuthorOut]`, где у автора есть
  `id`, `name` и два вычисляемых поля:

  - `books_count` — сколько у автора книг;
  - `available_titles` — названия его доступных книг (`is_available=True`) по алфавиту.

  Авторы в ответе — по имени (`order_by("name")`).
starter: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

  create_tables(Author, Book)

  class AuthorOut(Schema):
      id: int
      name: str

  api = NinjaAPI()
solution: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

  create_tables(Author, Book)

  class AuthorOut(Schema):
      id: int
      name: str
      books_count: int
      available_titles: list[str]

      @staticmethod
      def resolve_books_count(obj):
          return obj.books.count()

      @staticmethod
      def resolve_available_titles(obj):
          books = obj.books.filter(is_available=True).order_by("title")
          return [book.title for book in books]

  api = NinjaAPI()

  @api.get("/authors", response=list[AuthorOut])
  def list_authors(request):
      return Author.objects.order_by("name")
check: |
  from ninja.testing import TestClient

  Book.objects.all().delete()
  Author.objects.all().delete()
  a = Author.objects.create(name="Михаил Булгаков")
  b = Author.objects.create(name="Анна Ахматова")
  c = Author.objects.create(name="Иван Бунин")
  Book.objects.create(title="Мастер и Маргарита", author=a)
  Book.objects.create(title="Белая гвардия", author=a, is_available=False)
  Book.objects.create(title="Бег", author=a)
  Book.objects.create(title="Реквием", author=b, is_available=False)
  try:
      r = TestClient(api).get("/authors")
  except Exception as e:
      raise AssertionError(f"Адрес GET /authors не найден: {e}")
  assert r.status_code == 200, f"Ожидали 200, получили {r.status_code}: {r.content[:300]!r}"
  expected = [
      {"id": b.id, "name": "Анна Ахматова", "books_count": 1, "available_titles": []},
      {"id": c.id, "name": "Иван Бунин", "books_count": 0, "available_titles": []},
      {"id": a.id, "name": "Михаил Булгаков", "books_count": 3, "available_titles": ["Бег", "Мастер и Маргарита"]},
  ]
  assert r.json() == expected, f"Ожидали {expected}, получили {r.json()!r}"
hints:
  - Добавьте в `AuthorOut` два поля с типами и для каждого — `@staticmethod def resolve_<имя>(obj)`.
  - "`obj` — автор. Его книги — `obj.books` (related_name). Количество — `.count()`, доступные — `.filter(is_available=True).order_by(\"title\")`."
  - "`books_count: int`, `available_titles: list[str]`, а адрес: `@api.get(\"/authors\", response=list[AuthorOut])` с `return Author.objects.order_by(\"name\")`."
explain: |
  Ninja вызывает `resolve_*` для каждого объекта и подставляет результат в поле.
  Здесь это запросы на каждого автора; для большого списка такие числа лучше
  считать одним запросом через `annotate(books_count=Count("books"))`.
```

## Итог
- `response=BookOut` / `list[BookOut]` — форма ответа; лишние поля модели не уходят.
- Вложенная схема, `Field(alias="author.name")` и `resolve_*` — для связанных и вычисляемых полей.
- `ModelSchema` берёт типы из модели; поля перечисляйте явно.
- Не подошёл ответ под схему — 500; помните про `select_related` и `prefetch_related`.

# Коды ответа и ошибки {#errors}

## Зачем это
Фронтенду мало знать, что «что-то не так»: по коду ответа он решает, показать
форму входа, сообщение «не найдено» или «книгу уже взяли».

## Как это устроено
Если у адреса несколько возможных ответов, перечислите их словарём
`{код: схема}` и возвращайте пару `код, данные`:

```python django
from django.db import models
from ninja import NinjaAPI, Schema
from ninja.errors import HttpError
from ninja.testing import TestClient
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)
    is_available = models.BooleanField(default=True)

create_tables(Book)
Book.objects.create(title="Мастер и Маргарита", is_available=False)

class BookOut(Schema):
    id: int
    title: str

class ErrorOut(Schema):
    detail: str

class BookUnavailable(Exception):
    pass

api = NinjaAPI()

@api.exception_handler(BookUnavailable)
def on_book_unavailable(request, exc):
    return api.create_response(request, {"detail": str(exc)}, status=409)

@api.get("/books/{book_id}", response={200: BookOut, 404: ErrorOut})
def get_book(request, book_id: int):
    book = Book.objects.filter(id=book_id).first()
    if book is None:
        return 404, {"detail": "Книга не найдена"}
    return book

@api.post("/books", response={201: BookOut})
def create_book(request):
    return 201, Book.objects.create(title="Бег")

@api.post("/books/{book_id}/take")
def take_book(request, book_id: int):
    book = Book.objects.filter(id=book_id).first()
    if book is None:
        raise HttpError(404, "Книга не найдена")
    if not book.is_available:
        raise BookUnavailable("Книгу уже взяли")
    return {"ok": True}

client = TestClient(api)
for method, url in [("get", "/books/1"), ("get", "/books/99"), ("post", "/books"),
                    ("post", "/books/99/take"), ("post", "/books/1/take")]:
    r = getattr(client, method)(url)
    print(method.upper(), url, r.status_code, r.json())
```

Три способа ответить ошибкой:

- `return 404, {...}` — код должен быть в `response={...}`;
- `raise HttpError(404, "текст")` — удобно из глубины кода, ответ `{"detail": "текст"}`;
- своё исключение + `@api.exception_handler(...)` — для ошибок предметной области:
  код бизнес-логики ничего не знает про HTTP, а перевод в 409 живёт в одном месте.

Что Ninja делает сам: ошибка входных данных → 422, `Http404`
(в том числе из `get_object_or_404`) → 404, не вошёл → 401, любое другое
исключение → 500.

| Код | Когда |
|-----|-------|
| 200 / 201 | всё хорошо / создали новый объект |
| 400 | запрос понятен, но по смыслу неверен |
| 401 | не вошёл в систему |
| 403 | вошёл, но нельзя |
| 404 | такого нет |
| 409 | конфликт с текущим состоянием (книгу уже взяли) |
| 422 | данные не прошли проверку схемы |
| 500 | ошибка на сервере |

```vs
python: |
  # static
  class BookUnavailable(Exception):
      pass

  @api.exception_handler(BookUnavailable)
  def on_book_unavailable(request, exc):
      return api.create_response(request, {"detail": str(exc)}, status=409)
js: |
  class BookUnavailable extends Error {}

  app.use((err, req, res, next) => {
    if (err instanceof BookUnavailable) {
      return res.status(409).json({ detail: err.message });
    }
    next(err);
  });
note: |
  Обработчик исключений в Ninja — аналог error middleware в Express, только
  привязан к классу исключения: Ninja сам выберет нужный обработчик по типу
  ошибки (с учётом наследования), а цепочки next(err) нет.
```

```exercise
id: quiz-500
type: quiz
prompt: |
  У адреса `response=BookOut`, где `year: int`. Функция вернула книгу с
  `year=None`. Какой код ответа получит фронтенд?
options:
  - "200 — Ninja подставит 0"
  - "422 — данные не прошли проверку"
  - "500 — сервер нарушил собственную схему"
  - "404 — года не нашлось"
answer: 2
explain: |
  422 означает «клиент прислал неверные данные». Здесь клиент ни при чём: ответ
  не совпал со схемой по вине сервера, поэтому это 500. Исправлять надо схему
  (`int | None`) или данные.
```

```exercise
id: take-errors
type: code
title: Взять книгу
django: true
prompt: |
  Сделайте `POST /books/{book_id}/take`:

  - книги нет — 404 и `{"detail": "Книга не найдена"}`;
  - книга недоступна — бросьте своё исключение `BookUnavailable` и
    обработчиком `@api.exception_handler` превратите его в 409 и
    `{"detail": "Книгу уже взяли"}`;
  - иначе сделайте книгу недоступной, сохраните и верните 200 и
    `{"id": ..., "title": ..., "is_available": false}`.
starter: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from ninja.errors import HttpError
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

  create_tables(Book)

  class BookOut(Schema):
      id: int
      title: str
      is_available: bool

  class BookUnavailable(Exception):
      pass

  api = NinjaAPI()

  @api.post("/books/{book_id}/take", response=BookOut)
  def take_book(request, book_id: int):
      book = Book.objects.get(id=book_id)
      return book
solution: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from ninja.errors import HttpError
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

  create_tables(Book)

  class BookOut(Schema):
      id: int
      title: str
      is_available: bool

  class BookUnavailable(Exception):
      pass

  api = NinjaAPI()

  @api.exception_handler(BookUnavailable)
  def on_book_unavailable(request, exc):
      return api.create_response(request, {"detail": "Книгу уже взяли"}, status=409)

  @api.post("/books/{book_id}/take", response=BookOut)
  def take_book(request, book_id: int):
      book = Book.objects.filter(id=book_id).first()
      if book is None:
          raise HttpError(404, "Книга не найдена")
      if not book.is_available:
          raise BookUnavailable()
      book.is_available = False
      book.save()
      return book
check: |
  from ninja.testing import TestClient

  Book.objects.all().delete()
  book = Book.objects.create(title="Мастер и Маргарита")
  client = TestClient(api)

  r = client.post(f"/books/{book.id}/take")
  assert r.status_code == 200, f"Первый раз книгу можно взять: ожидали 200, получили {r.status_code}"
  assert r.json() == {"id": book.id, "title": "Мастер и Маргарита", "is_available": False}, f"Получили {r.json()!r}"
  book.refresh_from_db()
  assert book.is_available is False, "Книга должна стать недоступной в базе — не забыли save()?"
  r = client.post(f"/books/{book.id}/take")
  assert r.status_code == 409, f"Второй раз ожидали 409, получили {r.status_code}"
  assert r.json() == {"detail": "Книгу уже взяли"}, f"Ожидали {{'detail': 'Книгу уже взяли'}}, получили {r.json()!r}"
  r = client.post("/books/999/take")
  assert r.status_code == 404, f"Для несуществующей книги ожидали 404, получили {r.status_code}"
  assert r.json() == {"detail": "Книга не найдена"}, f"Ожидали {{'detail': 'Книга не найдена'}}, получили {r.json()!r}"
  assert "exception_handler" in SOURCE, "Сделайте 409 через своё исключение и @api.exception_handler"
hints:
  - "`Book.objects.get` бросает исключение, если книги нет; удобнее `filter(id=book_id).first()` и проверка на `None`."
  - "Для 404 — `raise HttpError(404, \"Книга не найдена\")`. Для 409 — `raise BookUnavailable()` и обработчик `@api.exception_handler(BookUnavailable)`."
  - "Обработчик: `return api.create_response(request, {\"detail\": \"Книгу уже взяли\"}, status=409)`. После проверок — `book.is_available = False`, `book.save()`, `return book`."
explain: |
  `HttpError` сразу задаёт код и текст. Своё исключение отделяет правило
  «нельзя взять занятую книгу» от HTTP: его можно бросить из любой функции, а
  в 409 его превращает один обработчик на всё API.
```

## Итог
- Несколько кодов ответа — `response={200: ..., 404: ...}` и `return код, данные`.
- `raise HttpError(код, "текст")` даёт `{"detail": "текст"}`.
- Ошибки предметной области — своё исключение и `@api.exception_handler`.
- 401 — не вошёл, 403 — нельзя, 409 — конфликт, 422 — плохие данные, 500 — ошибка сервера.

# Вход и пагинация {#auth-pagination}

## Зачем это
Брать книги и смотреть свои выдачи может только вошедший читатель. А каталог
из тысяч книг нельзя отдавать одним ответом — нужны страницы.

## Как это устроено
Защита адреса — параметр `auth`. `django_auth` проверяет обычную сессию
Django (cookie `sessionid`), подробно о ней — в следующей главе.

```python django
from django.contrib.auth.models import User
from ninja import NinjaAPI, Router
from ninja.security import django_auth
from ninja.testing import TestClient

api = NinjaAPI()

@api.get("/me", auth=django_auth)
def me(request):
    return {"username": request.user.username, "is_staff": request.user.is_staff}

loans_router = Router(auth=django_auth)  # защищены все адреса роутера

@loans_router.get("/")
def my_loans(request):
    return []

@loans_router.get("/rules", auth=None)  # а этот открыт всем
def rules(request):
    return {"max_books": 3}

api.add_router("/loans", loans_router)

client = TestClient(api)
anna = User.objects.create_user("anna", password="secret")
print(client.get("/me").status_code, client.get("/me").json())
print(client.get("/me", user=anna).json())
print(client.get("/loans/").status_code, client.get("/loans/rules").json())
```

- Анонимный запрос получает **401** `{"detail": "Unauthorized"}`, функция не вызывается.
- Внутри — `request.user` (пользователь Django) и `request.auth` (то, что
  вернула проверка; для `django_auth` — тот же пользователь).
- `auth` можно задать адресу, роутеру (`Router(auth=...)`) или всему API
  (`NinjaAPI(auth=...)`); `auth=None` открывает отдельный адрес.
- Для cookie-входа Ninja сам проверяет CSRF на POST/PUT/DELETE (глава 14).
  Для токенов в заголовке есть `HttpBearer` и `APIKeyHeader`.
- В `TestClient` вошедшего пользователя передают так: `client.get(url, user=anna)`.

Пагинация — декоратор `@paginate`. Функция возвращает весь QuerySet, а Ninja
режет его и добавляет общее количество:

```python django
from django.db import models
from ninja import NinjaAPI, Schema
from ninja.pagination import paginate, LimitOffsetPagination
from ninja.testing import TestClient
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)

create_tables(Book)
for number in range(1, 8):
    Book.objects.create(title=f"Том {number}")

class BookOut(Schema):
    id: int
    title: str

api = NinjaAPI()

@api.get("/books", response=list[BookOut])
@paginate(LimitOffsetPagination)
def list_books(request):
    return Book.objects.order_by("id")

client = TestClient(api)
print(client.get("/books?limit=2&offset=4").json())
```

Ответ — `{"items": [...], "count": 7}`: фронтенду хватает этого, чтобы нарисовать
страницы. `@paginate` ставят **под** `@api.get`, ближе к функции. Есть и
`PageNumberPagination` с параметром `?page=2`.

```vs
python: |
  # static
  @api.get("/books", response=list[BookOut])
  @paginate(LimitOffsetPagination)
  def list_books(request):
      return Book.objects.order_by("id")
js: |
  app.get("/books", async (req, res) => {
    const limit = Number(req.query.limit ?? 100);
    const offset = Number(req.query.offset ?? 0);
    const [items, count] = await Promise.all([
      db.book.findMany({ orderBy: { id: "asc" }, skip: offset, take: limit }),
      db.book.count(),
    ]);
    res.json({ items, count });
  });
note: |
  Декоратор делает то, что в Express пишут руками: читает limit/offset, режет
  выборку (в SQL это LIMIT/OFFSET) и считает общее количество. Порядок
  декораторов важен: декораторы применяются снизу вверх, и @paginate должен
  обернуть функцию раньше, чем её зарегистрирует @api.get.
```

:::trap Ловушка: страницы без сортировки
Без `order_by` база не обещает порядок строк: одна и та же книга может попасть
на две страницы, а другая — ни на одну. Для пагинации порядок обязателен.
:::

```exercise
id: quiz-401-403
type: quiz
prompt: |
  Читательница вошла в систему и открывает `/api/admin/stats`, доступный только
  сотрудникам (`is_staff`). Какой код ответа правильный?
options:
  - "401 Unauthorized"
  - "403 Forbidden"
  - "404 Not Found"
  - "422 Unprocessable Content"
answer: 1
explain: |
  401 — «мы не знаем, кто вы, войдите». Здесь пользователь известен, но прав нет —
  это 403. (Иногда отвечают 404, чтобы скрыть сам факт существования адреса, но
  стандартный ответ — 403.)
```

```exercise
id: me-and-pages
type: code
title: Кабинет и каталог
django: true
prompt: |
  Сделайте два адреса:

  - `GET /me` — только для вошедших (`auth=django_auth`), возвращает
    `{"username": ..., "is_staff": ...}`;
  - `GET /books` — открытый каталог со схемой `list[BookOut]` и пагинацией
    `LimitOffsetPagination`, книги по названию (`order_by("title")`).
starter: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from ninja.pagination import paginate, LimitOffsetPagination
  from ninja.security import django_auth
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)

  create_tables(Book)

  class BookOut(Schema):
      id: int
      title: str

  api = NinjaAPI()

  @api.get("/me")
  def me(request):
      return {"username": request.user.username, "is_staff": request.user.is_staff}

  @api.get("/books", response=list[BookOut])
  def list_books(request):
      return Book.objects.order_by("title")
solution: |
  from django.db import models
  from ninja import NinjaAPI, Schema
  from ninja.pagination import paginate, LimitOffsetPagination
  from ninja.security import django_auth
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)

  create_tables(Book)

  class BookOut(Schema):
      id: int
      title: str

  api = NinjaAPI()

  @api.get("/me", auth=django_auth)
  def me(request):
      return {"username": request.user.username, "is_staff": request.user.is_staff}

  @api.get("/books", response=list[BookOut])
  @paginate(LimitOffsetPagination)
  def list_books(request):
      return Book.objects.order_by("title")
check: |
  from django.contrib.auth.models import User
  from ninja.testing import TestClient

  Book.objects.all().delete()
  for title in ["Бег", "Реквием", "Белая гвардия", "Мастер и Маргарита"]:
      Book.objects.create(title=title)
  User.objects.filter(username__in=["anna", "boris"]).delete()
  anna = User.objects.create_user("anna", password="x")
  boris = User.objects.create_user("boris", password="x", is_staff=True)
  client = TestClient(api)

  r = client.get("/me")
  assert r.status_code == 401, f"Без входа /me должен отвечать 401, а ответил {r.status_code}"
  r = client.get("/me", user=anna)
  assert r.status_code == 200 and r.json() == {"username": "anna", "is_staff": False}, f"Для anna получили {r.status_code} {r.json()!r}"
  r = client.get("/me", user=boris)
  assert r.json() == {"username": "boris", "is_staff": True}, f"Для boris получили {r.json()!r}"

  r = client.get("/books?limit=2&offset=1")
  assert r.status_code == 200, f"Каталог должен быть открыт: ожидали 200, получили {r.status_code}"
  data = r.json()
  assert isinstance(data, dict) and "items" in data, f"Ожидали ответ с пагинацией {{'items': [...], 'count': ...}}, получили {data!r}"
  titles = [b["title"] for b in data["items"]]
  assert titles == ["Белая гвардия", "Мастер и Маргарита"], f"limit=2&offset=1: ожидали ['Белая гвардия', 'Мастер и Маргарита'], получили {titles!r}"
  assert data["count"] == 4, f"count — все книги, ожидали 4, получили {data['count']!r}"
hints:
  - "Нужны две правки: параметр `auth` у `/me` и декоратор пагинации у `/books`."
  - "`@api.get(\"/me\", auth=django_auth)`; для каталога — `@paginate(LimitOffsetPagination)` между `@api.get(...)` и `def`."
  - "Порядок: сначала строка `@api.get(\"/books\", response=list[BookOut])`, под ней `@paginate(LimitOffsetPagination)`, под ней функция."
explain: |
  `auth=django_auth` не пускает анонимов ещё до вызова функции. `@paginate`
  оборачивает функцию: читает `limit`/`offset`, режет QuerySet и добавляет `count`.
  Сам адрес при этом возвращает весь QuerySet — резать вручную не нужно.
```

## Итог
- `auth=django_auth` — вход по сессии Django; аноним получает 401.
- `auth` задают адресу, роутеру или всему API; `auth=None` открывает адрес.
- `@paginate(LimitOffsetPagination)` под `@api.get` даёт `{"items", "count"}`.
- Для пагинации всегда нужен `order_by`.

# Документация и TS-типы {#openapi}

## Зачем это
Фронтенд должен знать адреса, параметры и форму ответов. Ninja описывает API
в формате OpenAPI, а из этого описания можно получить типы TypeScript.

## Как это устроено
Ninja строит описание из ваших функций и схем. В проекте у него два адреса:

- `/api/docs` — страница Swagger UI: все адреса, схемы, кнопка «попробовать»;
- `/api/openapi.json` — то же самое в машинном виде (стандарт OpenAPI 3.1).

В тренажёре сервера нет, но описание можно получить прямо из `api`:

```python django
from ninja import NinjaAPI, Schema

class BookIn(Schema):
    title: str
    year: int | None = None

class BookOut(Schema):
    id: int
    title: str
    year: int | None

api = NinjaAPI(title="Библиотека")

@api.get("/books/{book_id}", response=BookOut)
def get_book(request, book_id: int):
    ...

@api.post("/books", response=BookOut)
def create_book(request, payload: BookIn):
    ...

schema = api.get_openapi_schema(path_prefix="/api/")
print(list(schema["paths"]))
print(schema["components"]["schemas"]["BookOut"])
```

Из этого JSON генератор **openapi-typescript** делает файл типов:

```bash
npx openapi-typescript http://localhost:8000/api/openapi.json -o src/api/schema.d.ts
```

```ts
import type { components } from "./api/schema";

type BookOut = components["schemas"]["BookOut"];
// { id: number; title: string; year: number | null }

const res = await fetch("/api/books/1");
const book: BookOut = await res.json();
```

С клиентом **openapi-fetch** типизированы даже адреса и параметры:

```ts
import createClient from "openapi-fetch";
import type { paths } from "./api/schema";

const api = createClient<paths>({ baseUrl: "http://localhost:8000" });

const { data, error } = await api.GET("/api/books/{book_id}", {
  params: { path: { book_id: 1 } },
});
// data: BookOut | undefined — опечатка в адресе или параметре не скомпилируется
```

Генерацию удобно оформить скриптом в `package.json` фронтенда и запускать
после каждого изменения схем:

```bash
npm pkg set scripts.api:types="openapi-typescript http://localhost:8000/api/openapi.json -o src/api/schema.d.ts"
npm run api:types
```

```vs
python: |
  # static
  class BookIn(Schema):
      title: str
      year: int | None = None
js: |
  // так эту схему опишет openapi-typescript
  BookIn: {
    title: string;
    year?: number | null;
  };
note: |
  Имя класса схемы становится именем типа в components["schemas"], поэтому
  называйте схемы осмысленно: BookIn, BookOut. Поле без значения по умолчанию
  — обязательное, поле с = None — необязательное (year?) и допускает null.
```

:::tip Документация в продакшене
Страницу `/api/docs` можно закрыть: `NinjaAPI(docs_url=None)` или пускать
только сотрудников — `NinjaAPI(docs_decorator=staff_member_required)`.
:::

```exercise
id: predict-openapi
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from ninja import NinjaAPI, Schema

  class BookIn(Schema):
      title: str
      author_id: int
      year: int | None = None
      tags: list[str] = []

  api = NinjaAPI()

  @api.post("/books")
  def create_book(request, payload: BookIn):
      return {"ok": True}

  schema = api.get_openapi_schema(path_prefix="/api/")
  print(list(schema["paths"]))
  print(schema["components"]["schemas"]["BookIn"]["required"])
answer: |
  ['/api/books']
  ['title', 'author_id']
explain: |
  Обязательны только поля без значения по умолчанию. В TS-типах `year` и `tags`
  станут необязательными: `year?: number | null`, `tags?: string[]`.
```

```exercise
id: order-types
type: order
prompt: Вы переименовали поле в схеме `BookOut`. Расставьте по порядку, как изменение доходит до фронтенда.
items:
  - Меняете класс BookOut в Python
  - Django перезапускается и отдаёт новый /api/openapi.json
  - Запускаете npm run api:types (openapi-typescript)
  - TypeScript подсвечивает места, где используется старое имя поля
  - Исправляете компоненты фронтенда
explain: |
  Источник правды — схемы в Python. Типы TS генерируются из них, поэтому
  расхождение бэкенда и фронтенда ловит компилятор, а не пользователь.
```

## Итог
- `/api/docs` — интерактивная документация, `/api/openapi.json` — машинное описание.
- `npx openapi-typescript .../openapi.json -o schema.d.ts` — типы TS из схем Python.
- Поле со значением по умолчанию становится необязательным (`year?`).
- Перегенерируйте типы после каждого изменения схем.

# Босс главы: API библиотеки {#boss}

Соберите API каталога целиком: роутер, схемы входа и ответа, коды ошибок и
вход для действия «взять книгу».

```exercise
id: boss-library-api
type: code
boss: true
title: API каталога
django: true
prompt: |
  Модели уже есть. Создайте `router` и подключите его к `api` с префиксом `/books`.

  **Схемы**
  - `BookIn`: `title` (пробелы по краям обрезаются, пустое — ошибка, до 200
    символов), `author_id: int`, `year: int | None = None` (от 1450 до 2100).
  - `BookOut`: `id`, `title`, `year`, `is_available`, `author_name` (имя
    автора).
  - `ErrorOut`: `detail: str`.

  **Адреса**
  - `GET /books/` — список `BookOut` по названию; необязательные фильтры
    `author_id: int` и `available: bool`.
  - `GET /books/{book_id}` — книга или 404 `{"detail": "Книга не найдена"}`.
  - `POST /books/` — создаёт книгу, отвечает 201 и `BookOut`; если автора нет —
    404 `{"detail": "Автор не найден"}`; плохие данные — 422 (это сделает Ninja).
  - `POST /books/{book_id}/take` — только для вошедших (`django_auth`):
    нет книги — 404 `{"detail": "Книга не найдена"}`, книга недоступна — 409
    `{"detail": "Книгу уже взяли"}`, иначе книга становится недоступной и
    возвращается `BookOut`.
starter: |
  from django.db import models
  from ninja import NinjaAPI, Router, Schema, Field
  from ninja.security import django_auth
  from pydantic import field_validator
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

  create_tables(Author, Book)

  # Схемы BookIn, BookOut, ErrorOut

  router = Router()

  # Адреса роутера

  api = NinjaAPI()
solution: |
  from django.db import models
  from ninja import NinjaAPI, Router, Schema, Field
  from ninja.security import django_auth
  from pydantic import field_validator
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

  create_tables(Author, Book)

  class BookIn(Schema):
      title: str = Field(max_length=200)
      author_id: int
      year: int | None = Field(default=None, ge=1450, le=2100)

      @field_validator("title")
      @classmethod
      def clean_title(cls, value):
          value = value.strip()
          if not value:
              raise ValueError("Название не может быть пустым")
          return value

  class BookOut(Schema):
      id: int
      title: str
      year: int | None
      is_available: bool
      author_name: str = Field(alias="author.name")

  class ErrorOut(Schema):
      detail: str

  NOT_FOUND = {"detail": "Книга не найдена"}

  router = Router()

  def books_qs():
      return Book.objects.select_related("author")

  @router.get("/", response=list[BookOut])
  def list_books(request, author_id: int | None = None, available: bool | None = None):
      books = books_qs().order_by("title")
      if author_id is not None:
          books = books.filter(author_id=author_id)
      if available is not None:
          books = books.filter(is_available=available)
      return books

  @router.get("/{book_id}", response={200: BookOut, 404: ErrorOut})
  def get_book(request, book_id: int):
      book = books_qs().filter(id=book_id).first()
      if book is None:
          return 404, NOT_FOUND
      return book

  @router.post("/", response={201: BookOut, 404: ErrorOut})
  def create_book(request, payload: BookIn):
      if not Author.objects.filter(id=payload.author_id).exists():
          return 404, {"detail": "Автор не найден"}
      book = Book.objects.create(**payload.model_dump())
      return 201, book

  @router.post("/{book_id}/take", auth=django_auth, response={200: BookOut, 404: ErrorOut, 409: ErrorOut})
  def take_book(request, book_id: int):
      book = books_qs().filter(id=book_id).first()
      if book is None:
          return 404, NOT_FOUND
      if not book.is_available:
          return 409, {"detail": "Книгу уже взяли"}
      book.is_available = False
      book.save()
      return book

  api = NinjaAPI()
  api.add_router("/books", router)
check: |
  from django.contrib.auth.models import User
  from ninja.testing import TestClient

  Book.objects.all().delete()
  Author.objects.all().delete()
  a = Author.objects.create(name="Михаил Булгаков")
  b = Author.objects.create(name="Анна Ахматова")
  master = Book.objects.create(title="Мастер и Маргарита", author=a, year=1967)
  guard = Book.objects.create(title="Белая гвардия", author=a, year=1925, is_available=False)
  requiem = Book.objects.create(title="Реквием", author=b)

  client = TestClient(api)

  def call(method, url, **kw):
      try:
          return getattr(client, method)(url, **kw)
      except Exception as e:
          raise AssertionError(f"{method.upper()} {url}: адрес не найден ({e}). Проверьте префикс /books и пути в декораторах.")

  def body(r):
      try:
          return r.json()
      except Exception:
          return r.content[:300]

  r = call("get", "/books/")
  assert r.status_code == 200, f"GET /books/: ожидали 200, получили {r.status_code}: {body(r)!r}"
  titles = [x["title"] for x in r.json()]
  assert titles == ["Белая гвардия", "Мастер и Маргарита", "Реквием"], f"Список должен быть по названию, получили {titles!r}"
  expected = {"id": master.id, "title": "Мастер и Маргарита", "year": 1967, "is_available": True,
              "author_name": "Михаил Булгаков"}
  assert r.json()[1] == expected, f"Книга в списке: ожидали {expected}, получили {r.json()[1]!r}"
  assert r.json()[2]["year"] is None, f"Книга без года: ожидали year=None, получили {r.json()[2]!r}"

  r = call("get", f"/books/?author_id={b.id}")
  assert [x["title"] for x in r.json()] == ["Реквием"], f"Фильтр author_id: получили {body(r)!r}"
  r = call("get", "/books/?available=false")
  assert [x["title"] for x in r.json()] == ["Белая гвардия"], f"Фильтр available=false: получили {body(r)!r}"

  r = call("get", f"/books/{master.id}")
  assert r.status_code == 200 and r.json() == expected, f"GET /books/{{id}}: получили {r.status_code} {body(r)!r}"
  r = call("get", "/books/999")
  assert r.status_code == 404 and r.json() == {"detail": "Книга не найдена"}, f"Несуществующая книга: получили {r.status_code} {body(r)!r}"

  r = call("post", "/books/", json={"title": "  Бег ", "author_id": a.id, "year": 1928})
  assert r.status_code == 201, f"POST /books/: ожидали 201, получили {r.status_code}: {body(r)!r}"
  created = r.json()
  assert created["title"] == "Бег" and created["author_name"] == "Михаил Булгаков" and created["is_available"] is True, f"Новая книга: получили {created!r}"
  assert Book.objects.filter(id=created["id"], title="Бег").exists(), "Книга «Бег» должна появиться в базе"
  r = call("post", "/books/", json={"title": "Книга", "author_id": 999})
  assert r.status_code == 404 and r.json() == {"detail": "Автор не найден"}, f"Несуществующий автор: получили {r.status_code} {body(r)!r}"
  r = call("post", "/books/", json={"title": "   ", "author_id": a.id})
  assert r.status_code == 422, f"Пустое название: ожидали 422, получили {r.status_code}"
  r = call("post", "/books/", json={"title": "Книга", "author_id": a.id, "year": 3000})
  assert r.status_code == 422, f"Год 3000: ожидали 422, получили {r.status_code}"

  r = call("post", f"/books/{requiem.id}/take")
  assert r.status_code == 401, f"Взять книгу без входа: ожидали 401, получили {r.status_code}"
  User.objects.filter(username="anna").delete()
  anna = User.objects.create_user("anna", password="x")
  r = call("post", f"/books/{requiem.id}/take", user=anna)
  assert r.status_code == 200, f"Вошедшая читательница берёт книгу: ожидали 200, получили {r.status_code}: {body(r)!r}"
  assert r.json()["is_available"] is False, f"После выдачи is_available должен быть False, получили {body(r)!r}"
  requiem.refresh_from_db()
  assert requiem.is_available is False, "В базе книга должна стать недоступной"
  r = call("post", f"/books/{requiem.id}/take", user=anna)
  assert r.status_code == 409 and r.json() == {"detail": "Книгу уже взяли"}, f"Повторная выдача: получили {r.status_code} {body(r)!r}"
  r = call("post", "/books/999/take", user=anna)
  assert r.status_code == 404 and r.json() == {"detail": "Книга не найдена"}, f"Выдача несуществующей книги: получили {r.status_code} {body(r)!r}"
hints:
  - "Идите по слоям: сначала три схемы (в `BookIn` — `@field_validator` для title, в `BookOut` — `Field(alias=\"author.name\")`), потом адреса на `router`, в конце `api.add_router(\"/books\", router)`."
  - "Несколько кодов — `response={200: BookOut, 404: ErrorOut}` и `return 404, {\"detail\": ...}`. Создание — `response={201: BookOut, 404: ErrorOut}` и `return 201, book`. Для выдачи добавьте `auth=django_auth` и код 409."
  - "Каркас выдачи: `book = Book.objects.filter(id=book_id).first()`; `if book is None: return 404, {...}`; `if not book.is_available: return 409, {...}`; `book.is_available = False`; `book.save()`; `return book`. Список: `qs = Book.objects.order_by(\"title\")` и фильтры под `if ... is not None`."
explain: |
  Ninja делает тяжёлую работу по сигнатурам: путь, query и тело разбираются по
  аннотациям, `BookIn` отсекает плохие данные ответом 422, `BookOut` решает, что
  уйдёт наружу, а `response={...}` описывает все исходы — это же попадёт в
  OpenAPI и в TS-типы фронтенда. `auth=django_auth` закрывает выдачу для
  анонимов ещё до вызова функции.
```
