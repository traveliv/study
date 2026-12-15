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

К концу главы у «Библиотеки» будет каталог, который умеет отдавать список книг страницами, показывать одну книгу, принимать новую и проверять её поля, выдавать книгу только вошедшему читателю и отвечать понятными кодами ошибок. А фронтенд получит типы TypeScript, сгенерированные из кода Python, без ручного переписывания.

Глава идёт тем же путём, каким запрос идёт через сервер. Сначала — что такое API и чем Ninja помогает по сравнению с ручным `JsonResponse`. Потом адреса и роутеры, затем данные, которые приходят в запросе: путь, query-строка и тело. Дальше — что уходит обратно: схема ответа и коды ошибок. В конце — вход, страницы и документация для фронтенда.

Код в уроках запускается прямо в тренажёре: там настоящие Django 6.1, Ninja 1.8 и pydantic 2.12. Выводы в тексте — то, что напечатал этот код. Где показан вывод настоящего проекта или другого инструмента (например, генератора типов TypeScript), это сказано рядом.

# Зачем API и что такое Ninja {#why-ninja}

## Зачем это
Фронтенд на Next/React живёт отдельно и говорит с бэкендом JSON-ом по HTTP.
API — это набор адресов, по которым он получает и меняет данные.

Страница каталога в браузере — это программа на JavaScript. Книг в ней нет: они лежат в базе на сервере, и браузер подключиться к базе не может. И не должен: иначе любой посетитель прочитал бы или стёр всё, что там есть. Поэтому между ними стоит Django. Фронтенд просит: «дай список книг», «вот новая книга, сохрани». Django проверяет просьбу, идёт в базу и отвечает данными.

Набор таких просьб вместе с правилами — какой адрес, какой метод, что прислать и что придёт в ответ — и называют API (application programming interface, программный интерфейс). Хороший API похож на меню в кафе: гостю не нужно знать, как устроена кухня. Достаточно знать, что можно заказать и что принесут.

## Пример руками: один запрос и один ответ
Каталог хочет показать строчку «В библиотеке 1 книга». Для этого JavaScript вызывает `fetch("/api/books/count")`. Браузер отправляет на сервер текст такого вида (здесь и ниже показаны не все заголовки):

```text
GET /api/books/count HTTP/1.1
Host: localhost:8000
Accept: application/json
```

Сервер отвечает тоже текстом:

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"count": 1}
```

Разберём по частям:

| Часть | Значение | Что означает |
|---|---|---|
| метод | `GET` | «прочитать», ничего не меняя |
| путь | `/api/books/count` | какой ресурс нужен |
| код ответа | `200` | всё прошло хорошо |
| `Content-Type` | `application/json; charset=utf-8` | в теле JSON в кодировке UTF-8 |
| тело | `{"count": 1}` | сами данные |

Фронтенд вызывает `await res.json()` и получает объект `{ count: 1 }`. Дальше это обычные данные JavaScript: `data.count` подставляется в строку на странице.

Вся работа бэкенда здесь — превратить запрос в ответ: понять, какой адрес спросили, достать число из базы, упаковать его в JSON и поставить правильные заголовки. Код `200` и заголовок `Content-Type` в таблице не придуманы: чуть ниже такой адрес на Ninja отвечает ровно так.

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

## Сравним: тот же адрес руками
Чтобы увидеть, что именно Ninja берёт на себя, напишем адрес создания книги без него — на чистом Django, как в главе «Django: старт». Фронтенд присылает JSON, view разбирает тело, создаёт книгу и отвечает `JsonResponse`. Отправим четыре тела: правильное, без названия, с годом-словом и вовсе не JSON.

```python django
import json

from django.db import models
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_POST
from django_lab import client, create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True, blank=True)

create_tables(Book)

@require_POST
def create_book(request):
    data = json.loads(request.body)
    book = Book.objects.create(title=data["title"], year=data.get("year"))
    return JsonResponse({"id": book.id, "title": book.title}, status=201)

c = client([path("books/", create_book)])
bodies = ['{"title": "Бег", "year": 1928}', '{"year": 1928}',
          '{"title": "Бег", "year": "давно"}', 'не json']
for body in bodies:
    try:
        r = c.post("/books/", body, content_type="application/json")
        print(r.status_code, r.json())
    except Exception as error:
        print("500:", type(error).__name__, error)
```

Правильный запрос прошёл: `201 {'id': 1, 'title': 'Бег'}`. Три остальных уронили view исключением: `KeyError 'title'`, `ValueError Field 'year' expected a number but got 'давно'.` и `JSONDecodeError`. Тестовый клиент показывает само исключение, а настоящий сервер вместо него ответил бы фронтенду кодом 500 — «на сервере что-то сломалось». Если рядом с выводом появился длинный текст с `Internal Server Error` и traceback — это журнал сервера: Django записывает туда каждую ошибку 500, как runserver в терминале.

Хуже всего то, что фронтенд не узнаёт, что именно не так. Какое поле виновато? Что исправить? Чтобы ответить по-человечески, перед `create` нужно проверить, что `title` есть и это строка, что `year` — число, обернуть `json.loads` в `try`, собрать ошибки в список и вернуть его с понятным кодом. Это ещё строк двадцать — на один адрес. А адресов в каталоге будет десяток.

Теперь то же на Ninja:

```python django
from django.db import models
from ninja import NinjaAPI, Schema
from ninja.testing import TestClient
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True, blank=True)

create_tables(Book)

class BookIn(Schema):
    title: str
    year: int | None = None

api = NinjaAPI()

@api.post("/books")
def create_book(request, payload: BookIn):
    book = Book.objects.create(**payload.model_dump())
    return {"id": book.id, "title": book.title}

client = TestClient(api)
for body in [{"title": "Бег", "year": 1928}, {"year": 1928}, {"title": "Бег", "year": "давно"}]:
    r = client.post("/books", json=body)
    print(r.status_code, r.json())
```

Класс `BookIn` описывает, какое тело ожидается. Пока тело не прошло проверку, функция даже не вызывается: вместо падения клиент получает код 422 и список ошибок с точным адресом каждой — `body` → `payload` → `title`. Фронтенд может по нему подсветить нужное поле формы. Подробно про схемы — в четвёртом уроке, а код `201 Created` для новой книги вернём в уроке про коды ответа. Посчитаем, что Ninja сделал за нас:

| Работа | Руками | Ninja |
|---|---|---|
| найти функцию по адресу и методу | `path()` и `@require_POST` | `@api.post("/books")` |
| разобрать JSON | `json.loads(request.body)` | сам |
| проверить поля и типы | своими `if` | по аннотациям `BookIn` |
| ответить на плохие данные | писать самим | 422 со списком ошибок |
| превратить ответ в JSON | `JsonResponse(...)` | вернуть словарь |
| описать API для фронтенда | отдельный документ | страница `/api/docs` сама |

## Что внутри `api.urls`
Ninja — не отдельный сервер и не магия. Он строит обычные адреса Django, такие же, какие вы писали в `urls.py` в главе «Django: старт». Посмотрим на них:

```python django
from django.urls import path, reverse
from ninja import NinjaAPI
from django_lab import client

api = NinjaAPI()

@api.get("/books/count")
def books_count(request):
    return {"count": 0}

patterns, app_name, namespace = api.urls
print([str(p.pattern) for p in patterns])
print(app_name, namespace)

c = client([path("api/", api.urls)])
print(reverse("api-1.0.0:books_count"))
r = c.get("/api/books/count")
print(r.status_code, r["Content-Type"], r.content)
```

`api.urls` — тройка, которую понимает `path()`: список адресов, имя приложения `ninja` и пространство имён `api-1.0.0` (из версии API, по умолчанию 1.0.0). Кроме нашего `books/count` Ninja добавил два своих адреса: `openapi.json` — описание API и `docs` — страницу документации (о них последний урок). Пустая строка — корень API. Каждому адресу дано имя по имени функции, поэтому работает `reverse`, как для обычных view.

Здесь `client(...)` — настоящий тестовый клиент Django: запрос проходит через middleware и таблицу адресов, как на сервере. Код ответа и `Content-Type` — те самые, что в таблице из примера руками. Путь запроса через сервер теперь можно проследить целиком:

1. Django получает запрос и пропускает его через middleware: сессии, CSRF, пользователь.
2. Таблица адресов находит строку `api/books/count` — её создал Ninja.
3. View Ninja выбирает вашу функцию по методу, разбирает и проверяет параметры.
4. Вызывается ваша функция.
5. Ninja превращает результат в JSON и собирает `HttpResponse`.
6. Ответ проходит middleware в обратную сторону и уходит клиенту.

## Что Ninja делает с тем, что вернула функция
Результат функции Ninja превращает в JSON почти так же, как `JsonResponse`. Отсюда правила:

| Функция вернула | В ответе |
|---|---|
| словарь | JSON-объект `{...}` |
| список | JSON-массив `[...]` |
| строку `"привет"` | JSON-строку `"привет"` |
| `Decimal("450.00")` | строку `"450.00"` |
| `datetime` в поясе UTC | строку `"2026-12-15T10:00:00Z"` |
| готовый `HttpResponse` или `JsonResponse` | его же, без изменений |
| объект модели `Book` | ошибку 500 |

```python django
import datetime as dt
from decimal import Decimal

from django.db import models
from django.http import JsonResponse
from ninja import NinjaAPI
from ninja.testing import TestClient
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)

create_tables(Book)
Book.objects.create(title="Бег")

api = NinjaAPI()

@api.get("/price")
def price(request):
    return {"price": Decimal("450.00"),
            "added_at": dt.datetime(2026, 12, 15, 10, 0, tzinfo=dt.UTC)}

@api.get("/created")
def created(request):
    return JsonResponse({"ok": True}, status=201)

@api.get("/book")
def book(request):
    return Book.objects.first()

client = TestClient(api)
print(client.get("/price").content)
r = client.get("/created")
print(r.status_code, r.json())
r = client.get("/book")
print(r.status_code, r.content.decode().strip().splitlines()[-1])
```

Деньги пришли строкой `"450.00"`. Если бы они ушли JSON-числом, в JavaScript получилось бы число с плавающей точкой, а такие числа теряют копейки при сложении: `0.1 + 0.2` там равно `0.30000000000000004`. Строка хранит значение точно, а фронтенд сам решает, как его показать. Дата пришла в формате ISO 8601 с `Z` на конце — так обозначают UTC. `new Date("2026-12-15T10:00:00Z")` в браузере поймёт её правильно и покажет в поясе читателя.

Готовый `JsonResponse` Ninja пропустил как есть, вместе с кодом 201. А объект модели в JSON превращать отказался: какие поля книги можно показывать наружу, а какие нет, он не знает. В DEBUG Ninja отвечает 500 и кладёт в тело текст ошибки (traceback), последняя строка которого на экране: `TypeError: Object of type Book is not JSON serializable`. Правильный способ вернуть модель — схема ответа, ей посвящён пятый урок.

Кириллицу Ninja, как и `JsonResponse`, по умолчанию записывает кодами вида «обратная косая черта, буква u и четыре цифры» (подробно — в главе «Django: старт»). Это законный JSON, но читать его в `curl` и журналах неудобно. Ninja позволяет заменить рендерер — объект, который превращает данные в текст ответа:

```python django
from ninja import NinjaAPI
from ninja.renderers import JSONRenderer
from ninja.testing import TestClient

class UTF8Renderer(JSONRenderer):
    json_dumps_params = {"ensure_ascii": False}

api = NinjaAPI(renderer=UTF8Renderer())

@api.get("/title")
def title(request):
    return {"title": "Бег"}

print(TestClient(api).get("/title").content.decode())
```

## TestClient и настоящий запрос
`TestClient(api)` быстрый и удобный, но это не браузер и даже не настоящий запрос Django. Он вызывает view Ninja напрямую: middleware не работает, таблица адресов не участвует, а `request.user` — подделка. Проверим:

```python django
from django.urls import path
from ninja import NinjaAPI
from ninja.testing import TestClient
from django_lab import client

api = NinjaAPI()

@api.get("/whoami")
def whoami(request):
    return {"request": type(request).__name__, "user": type(request.user).__name__}

print(TestClient(api).get("/whoami").json())
c = client([path("api/", api.urls)])
print(c.get("/api/whoami").json())
```

В `TestClient` пользователь — `Mock`, заглушка из `unittest.mock` (глава «Тесты»): на любой вопрос она отвечает новой заглушкой и никогда не падает. Через настоящий клиент Django запрос прошёл middleware, и `request.user` стал ленивым объектом `SimpleLazyObject`: за ним стоит пользователь из сессии, а без входа — анонимный. Правило простое: логику API проверяйте через `TestClient`, а всё, что зависит от middleware — вход по сессии, CSRF, слеш в конце адреса, — настоящим клиентом Django.

## Частые ошибки
- **Забыли `request`.** Первый аргумент Ninja передаёт всегда; без параметра для него — `TypeError ... takes 0 positional arguments but 1 was given` и ответ 500.
- **Вернули объект модели без схемы.** `Object of type Book is not JSON serializable`, ответ 500. Нужна схема ответа `response=...`.
- **Посчитали деньги на фронтенде как числа.** `Decimal` приходит строкой. В JavaScript `"450.00" + 1` — это строка `"450.001"`, а не 451.
- **Проверяли вход только через `TestClient`.** Он не запускает middleware: тесты проходят, а в браузере POST получает 403 от проверки CSRF. Такие сценарии проверяют клиентом Django.

:::think Почему наш view на `JsonResponse` ответил бы 500, а Ninja на те же данные отвечает 422?
500 означает «сломался сервер»: код не ожидал таких данных и упал на `data["title"]`. Клиент из этого ответа ничего не узнаёт — непонятно, что исправлять, и повторять запрос бессмысленно. 422 означает «запрос понят, но данные не прошли проверку», и в теле сказано, какое поле не так. Ninja проверяет данные до вызова функции, поэтому плохой ввод не доходит до кода, который мог бы на нём упасть.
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

```exercise
id: predict-first-api
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from ninja import NinjaAPI
  from ninja.testing import TestClient

  api = NinjaAPI()

  @api.get("/info")
  def info(request):
      return {"books": 3, "tags": ["классика", "фантастика"], "open": True}

  client = TestClient(api)
  r = client.get("/info")
  print(r.status_code)
  print(r.json())
  print(r.json()["tags"][1])
answer: |
  200
  {'books': 3, 'tags': ['классика', 'фантастика'], 'open': True}
  фантастика
explain: |
  Словарь стал JSON-объектом, список — массивом, `True` — JSON-значением `true`.
  `r.json()` разбирает JSON обратно в словарь Python, поэтому `True` снова
  `True`, а `["tags"][1]` — второй элемент списка.
```

## Итог
- Django Ninja описывает API функциями с декораторами `@api.get`, `@api.post`…
- Функция получает `request` первым аргументом и просто возвращает данные.
- `api` подключают в `urls.py`: `path("api/", api.urls)` — это обычные адреса Django.
- Плохие данные Ninja отсекает до вызова функции: ответ 422 со списком ошибок.
- `Decimal` и даты уходят строками; объект модели без схемы — ошибка 500.
- `TestClient(api)` вызывает API без сервера и без middleware.

# NinjaAPI и Router {#routers}

## Зачем это
Когда адресов десятки, их раскладывают по приложениям: книги отдельно,
авторы отдельно. Router — группа адресов с общим префиксом.

Через полгода у «Библиотеки» будут книги, авторы, отзывы, выдачи и пользователи — по пять-шесть адресов на каждое. Сорок функций в одном файле — как все вещи в одном ящике: найти можно, но долго, а два разработчика постоянно правят одно и то же место. Роутер решает это так же, как папки: адреса книг живут в приложении `library`, адреса выдач — в приложении `loans`, и у каждой группы свой префикс.

## Пример руками: как складывается адрес
Полный адрес собирается из трёх кусков, как матрёшка:

| `urls.py` | префикс роутера | путь в декораторе | полный адрес |
|---|---|---|---|
| `api/` | `/books` | `/` | `/api/books/` |
| `api/` | `/books` | `/new` | `/api/books/new` |
| `api/` | `/books` | `/{book_id}` | `/api/books/7` для книги 7 |
| `api/` | `/authors` | `/` | `/api/authors/` |
| `api/` | нет, адрес на самом `api` | `/stats` | `/api/stats` |

В третьей строке `{book_id}` — место для значения: в настоящем адресе туда подставится номер книги, и Ninja передаст его в функцию параметром (об этом следующий урок). Последняя строка показывает, что адрес можно объявить прямо на `api`, без роутера: так удобно для пары служебных адресов.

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

Каждое приложение знает только свои адреса и не знает, под каким префиксом его подключат. Это удобно: если завтра каталог переедет с `/api/books` на `/api/catalog`, поменяется одна строка в `config/api.py`, а код приложения останется прежним.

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

## Методы: один адрес, разные действия
На одном пути живут разные действия, и различает их метод HTTP. Большинство API следуют одной договорённости (её называют REST):

| Метод и адрес | Действие | Пример в «Библиотеке» |
|---|---|---|
| `GET /api/books/` | список | каталог |
| `POST /api/books/` | создать | новая книга из формы |
| `GET /api/books/7` | одна запись | карточка книги |
| `PUT /api/books/7` | заменить целиком | форма редактирования |
| `PATCH /api/books/7` | изменить часть полей | переключатель «доступна» |
| `DELETE /api/books/7` | удалить | кнопка «Списать» |

В Ninja у каждого метода свой декоратор: `.get`, `.post`, `.put`, `.patch`, `.delete`. Если адрес есть, а метода на нём нет, ответ — `405 Method Not Allowed`. Одной функции можно отдать несколько методов через `@router.api_operation(["GET", "POST"], "/path")`, но обычно понятнее две отдельные функции.

GET не должен ничего менять. Браузеры и промежуточные серверы считают его безопасным: могут повторить запрос или взять ответ из кеша, а поисковый робот пройдёт по любой ссылке. Адрес «взять книгу» на GET однажды выдаст книгу роботу.

## Роутеры подключают при старте
Ninja строит таблицу адресов один раз — при первом обращении к `api.urls`, то есть когда Django читает `urls.py`. После этого API «замораживается»:

```python django
from ninja import NinjaAPI, Router

api = NinjaAPI()

@api.get("/books")
def list_books(request):
    return []

urls = api.urls  # так делает Django, когда читает urls.py

late = Router()

@late.get("/")
def late_view(request):
    return []

try:
    api.add_router("/late", late)
except Exception as error:
    print(type(error).__name__, error)

try:
    @api.get("/later")
    def later(request):
        return []
except Exception as error:
    print(type(error).__name__, error)
```

Обе попытки закончились ошибкой `ConfigError`: роутер нельзя подключить, а адрес нельзя добавить, после того как адреса построены. Ninja ругается громко, и это хорошо: иначе адрес молча не появился бы. Поэтому все `add_router` пишут в одном месте — `config/api.py` — на верхнем уровне модуля, а не внутри функций.

Тише и коварнее другая ошибка: роутер объявили в `loans/api.py`, а `add_router` для него забыли. Никакой ошибки при старте не будет — адресов просто нет, и фронтенд получает 404. Если новый адрес «не находится», первым делом проверьте, подключён ли его роутер.

## Две версии API рядом
Иногда формат ответа нужно поменять, а старые клиенты ещё ходят по-старому. Например, мобильное приложение, которое обновили не все читатели, ждёт от `/books` список названий, а новому каталогу нужен объект с количеством. Ломать старый адрес нельзя, поэтому рядом поднимают вторую версию API со своим префиксом:

```python django
from django.urls import path, reverse
from ninja import NinjaAPI
from django_lab import client

api_v1 = NinjaAPI(version="1.0.0")
api_v2 = NinjaAPI(version="2.0.0")

@api_v1.get("/books")
def books_v1(request):
    return ["Бег"]

@api_v2.get("/books")
def books_v2(request):
    return {"items": ["Бег"], "count": 1}

c = client([path("api/v1/", api_v1.urls), path("api/v2/", api_v2.urls)])
print(api_v1.urls[2], api_v2.urls[2])
print(c.get("/api/v1/books").json())
print(c.get("/api/v2/books").json())
print(reverse("api-2.0.0:books_v2"))
```

У каждой версии своё пространство имён (`api-1.0.0` и `api-2.0.0`) и своя документация. Старые клиенты продолжают ходить в `/api/v1/`, новые — в `/api/v2/`. Когда старыми версиями перестанут пользоваться (это видно по журналам запросов), первую версию удаляют. Пока API нужен только вашему собственному фронтенду, который выкладывается вместе с бэкендом, версии обычно не нужны: фронтенд и бэкенд меняются одновременно.

:::trap Ловушка: слеш в конце адреса
`/books/` и `/books` — разные адреса. Если объявлен только `/books/`, то
GET на `/books` Django перенаправит (301) на адрес со слешем, а POST упадёт с
ошибкой: при перенаправлении тело запроса потерялось бы. Выберите один стиль
и в `fetch` на фронтенде пишите адрес точно так же.
:::

## Слеш в конце: что происходит на самом деле
Проверим ловушку настоящим клиентом Django. `TestClient` здесь не подойдёт: перенаправление делает middleware `CommonMiddleware`, а `TestClient` middleware не запускает.

```python django
from django.urls import path
from ninja import NinjaAPI, Router
from django_lab import client

router = Router()

@router.get("/")
def list_books(request):
    return ["Бег"]

@router.post("/")
def create_book(request):
    return {"created": True}

api = NinjaAPI()
api.add_router("/books", router)
c = client([path("api/", api.urls)])

r = c.get("/api/books")
print(r.status_code, r["Location"])
try:
    c.post("/api/books")
except RuntimeError as error:
    print(error)
```

GET Django исправил сам: ответил `301` с адресом `/api/books/`, и браузер повторит запрос по новому адресу. POST так не исправить: при перенаправлении тело запроса потерялось бы. Поэтому в DEBUG Django бросает `RuntimeError` с длинной подсказкой «You called this URL via POST, but the URL doesn't end in a slash…», а без DEBUG фронтенд получит 500.

Отдельная история — Next.js, который пересылает запросы `/api/...` на Django через `rewrites`. Next по умолчанию убирает слеш в конце адреса (ответ 308), а Django его добавляет (ответ 301), и браузер ходит по кругу, пока не сдастся. Мы проверяли это на Next.js 16.5: помогает только пара настроек вместе — `skipTrailingSlashRedirect` и адрес назначения со слешем:

```ts
// next.config.ts
const nextConfig = {
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: "http://backend:8000/api/:path*/" }];
  },
};

export default nextConfig;
```

Проще всего не попадать в эту ловушку вовсе: выбрать один стиль адресов на весь проект и держаться его и в Ninja, и во `fetch`.

## Частые ошибки
- **Роутер не подключили.** Адреса нет, ответ 404, а при старте никакой ошибки.
- **Две функции с одним методом и путём.** Мы объявили два `@router.get("/")` подряд: отвечала первая функция, вторая молча не вызывалась ни разу. Так обычно выглядит ошибка копирования: скопировали `list_books`, переименовали в `create_book`, а декоратор `get` поменять забыли.
- **Опечатка в префиксе.** `add_router("/book", ...)` вместо `"/books"` — и все адреса роутера живут не там, где их ищет фронтенд.
- **Разный стиль слешей.** В Ninja `"/books/"`, во `fetch` — `"/api/books"`: GET спасёт перенаправление, POST упадёт.
- **Изменение данных через GET.** Запрос, который что-то меняет, должен быть POST, PUT, PATCH или DELETE.

:::think Почему `PUT` на `/api/books/` даёт 405, а не 404?
404 означает «такого адреса нет». А адрес есть: на нём живут GET и POST, просто PUT на нём никто не обрабатывает. 405 честнее: «адрес правильный, а метод нет». Мы проверили это настоящим клиентом Django — вместе с кодом 405 Ninja прислал заголовок `Allow` со списком методов, которые на этом адресе работают. Фронтенду и разработчику сразу видно, что исправлять: метод, а не адрес.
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

```exercise
id: quiz-full-url
type: quiz
prompt: |
  В `urls.py` написано `path("api/", api.urls)`, роутер подключён как
  `api.add_router("/authors", router)`, а функция объявлена с
  `@router.get("/{author_id}/books")`. По какому адресу фронтенд получит
  книги автора с номером 7?
options:
  - "/api/authors/7/books"
  - "/authors/7/books"
  - "/api/7/books"
  - "/api/authors/books/7"
answer: 0
explain: |
  Адрес складывается из трёх частей по порядку: `api/` из `urls.py`,
  `/authors` из `add_router` и `/{author_id}/books` из декоратора, где на месте
  `{author_id}` стоит 7.
```

## Итог
- `NinjaAPI` — одно на проект, `Router` — группа адресов приложения.
- `api.add_router("/books", router)` добавляет префикс ко всем адресам роутера.
- Полный адрес = префикс в `urls.py` + префикс роутера + путь в декораторе.
- Метод выбирает действие: GET читает, POST создаёт, PUT и PATCH меняют, DELETE удаляет; метода нет — 405.
- Все роутеры подключают до первого обращения к `api.urls`.
- Слеш в конце адреса имеет значение: держитесь одного стиля.

# Параметры пути, query и тело {#params}

## Зачем это
Адрес `/books/5?available=true` несёт данные: номер книги и фильтр. Их надо
достать, превратить в нужные типы и проверить.

Фронтенд передаёт данные тремя способами. Номер книги — частью пути: `/books/5`. Фильтры и настройки списка — в query-строке после знака вопроса: `?available=true&limit=3`. Большие данные, например новую книгу целиком, — в теле запроса, JSON-ом. И важная деталь: в адресе всё — текст. `5` в пути — строка из одного символа «5», а не число. Кто-то должен превратить её в число и решить, что делать, если там окажется «abc».

## Пример руками: разбираем адрес по кусочкам
Пусть на сервере две функции: `get_book(request, book_id: int)` по адресу `/books/{book_id}` и `search_books(request, available: bool | None = None, limit: int = 10)` по адресу `/books`. Посмотрим, что получат функции из разных адресов:

| Кусок адреса | Пришло строкой | Где Ninja его ищет | Что получит функция |
|---|---|---|---|
| `/api/books/5` | `"5"` | путь `/books/{book_id}` | `book_id = 5`, число |
| `?available=false` | `"false"` | query, аннотация `bool` | `available = False` |
| `&limit=3` | `"3"` | query, аннотация `int` | `limit = 3` |
| нет `limit` | — | значение по умолчанию | `limit = 10` |
| `/api/books/abc` | `"abc"` | путь, но `int` не получился | функция не вызвана, ответ 422 |

А если в query кириллица? В адресе могут быть только символы ASCII, поэтому браузер кодирует буквы процентами (глава «Текст: от ASCII до эмодзи» курса Computer Science): `?q=Бег` уходит как `?q=%D0%91%D0%B5%D0%B3`, по два байта UTF-8 на букву. Django раскодирует это сам, и функция получит обычную строку `"Бег"`.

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

Обратите внимание на `available: bool | None = None`. Три состояния здесь нужны по делу: `True` — только доступные, `False` — только выданные, `None` — фильтра нет, показать все. Если бы мы написали `available: bool = True`, получить список всех книг стало бы невозможно.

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

## Что Ninja считает true и false
Мы перебрали значения параметра `available: bool` и получили вот что:

| Значение в адресе | Результат |
|---|---|
| `true`, `True`, `1`, `yes`, `on`, `t`, `y` | `True` |
| `false`, `0`, `no`, `off`, `f`, `n` | `False` |
| `да`, пустое `?available=`, `2` | 422: `Input should be a valid boolean, unable to interpret input` |

Фронтенду удобнее всего отправлять `true` и `false` — ровно то, что даёт `String(true)` в JavaScript и что получается, когда `URLSearchParams` превращает булево значение в строку.

## Обязательные и необязательные
Значение по умолчанию решает, обязателен ли параметр. Но есть тонкость с пустым значением:

| Объявление | Параметра нет | `?year=` (пусто) | `?year=1967` |
|---|---|---|---|
| `year: int` | 422 `Field required` | 422 `int_parsing` | `1967` |
| `year: int = 0` | `0` | 422 `int_parsing` | `1967` |
| `year: int \| None = None` | `None` | 422 `int_parsing` | `1967` |

Средний столбец удивляет: пустое значение — это не «параметра нет», а пустая строка, и числом она не становится ни при каком объявлении. Так бывает, когда фронтенд собирает адрес из полей формы, а одно поле пустое. Лечится это на стороне фронтенда — не отправлять пустые значения:

```ts
const params = new URLSearchParams();
if (yearFrom) params.set("year_from", yearFrom); // пустую строку пропускаем
if (onlyAvailable) params.set("available", "true");
const res = await fetch(`/api/books?${params}`);
```

## Границы значений
Аннотация отвечает за тип, а `Query` добавляет ограничения. Первый аргумент `Query` — значение по умолчанию:

```python django
from ninja import NinjaAPI, Query
from ninja.testing import TestClient

api = NinjaAPI()

@api.get("/books")
def list_books(request, limit: int = Query(10, ge=1, le=100)):
    return {"limit": limit}

client = TestClient(api)
print(client.get("/books").json())
print(client.get("/books?limit=100").json())
for bad in ["0", "1000"]:
    error = client.get(f"/books?limit={bad}").json()["detail"][0]
    print(bad, error["type"], error["msg"])
```

`ge` — «больше или равно» (greater or equal), `le` — «меньше или равно» (less or equal). Зачем верхняя граница? Без неё любой может запросить `?limit=1000000`, и сервер честно начнёт собирать миллион книг в один ответ. Одна такая ссылка — и рабочий процесс сервера занят на секунды, а другие читатели ждут. Мы вернёмся к этому в уроке про страницы.

## Списки и группы параметров
Список нужен, когда один параметр повторяется: `?tag=фантастика&tag=классика`. Группа — когда фильтров много и их удобно держать в одной схеме:

```python django
from ninja import NinjaAPI, Query, Schema
from ninja.testing import TestClient

class BookFilter(Schema):
    q: str | None = None
    year_from: int | None = None
    available: bool = True

api = NinjaAPI()

@api.get("/tags")
def tags(request, tag: list[str] = Query(None)):
    return {"tag": tag}

@api.get("/search")
def search(request, filters: Query[BookFilter]):
    return filters.model_dump()

client = TestClient(api)
print(client.get("/tags?tag=фантастика&tag=классика").json())
print(client.get("/tags").json())
print(client.get("/search?q=Лем&year_from=1960").json())
print(client.get("/search?year_from=давно").json()["detail"][0]["loc"])
```

Без `Query(None)` Ninja принял бы `list[str]` за тело запроса: списки и схемы по умолчанию ищутся в JSON. `Query[BookFilter]` говорит то же самое для схемы: «поля этой схемы — query-параметры, а не тело». Функция получает один объект `filters` вместо пяти отдельных параметров, а ошибки по-прежнему указывают на конкретный параметр: `['query', 'year_from']`.

## Имя в пути должно совпасть с параметром
Ninja связывает `{...}` в пути и параметр функции только по имени. Разойдутся имена — разойдётся и смысл:

```python django
from ninja import NinjaAPI
from ninja.testing import TestClient

api = NinjaAPI()

@api.get("/books/{id}")
def get_book(request, book_id: int):
    return {"book_id": book_id}

client = TestClient(api)
print(client.get("/books/5").json())
print(client.get("/books/5?book_id=7").json())
```

Для Ninja `book_id` — обычный параметр, которого нет в пути, а значит, обязательный query-параметр. Поэтому `/books/5` получает 422 «Field required» для `['query', 'book_id']`, а `5` из пути не достаётся никому. Ninja заметил расхождение ещё при объявлении функции и вывел предупреждение: `Field(s) ('id',) are in the view path, but were not found in the view signature.` В выводе сервера предупреждения легко пропустить — читайте их.

## Заголовки и тип прямо в пути
Кроме пути, query и тела, данные приходят в заголовках. `user_agent: str = Header(None)` получит значение заголовка `User-Agent`. На практике чаще всего читают `Authorization` с токеном, но для него в Ninja есть готовые классы входа — о них урок «Вход и пагинация».

Тип можно указать и прямо в пути, как в Django: `"/items/{int:item_id}"`. Тогда адрес `/items/abc` вообще не совпадёт с шаблоном, и Django ответит 404 — до Ninja запрос не дойдёт. Мы проверили это настоящим клиентом. Какой ответ лучше? 404 говорит «такого нет», 422 — «адрес верный, значение плохое». Для номера книги оба честные, но держитесь одного варианта во всём API.

:::note Кириллица и icontains в SQLite
Для поиска без учёта регистра в Django есть `title__icontains="..."`. В
PostgreSQL он работает с любыми буквами, а в SQLite (и в тренажёре)
регистр не различается только у латиницы: `"мастер"` не найдёт `"Мастер"`.
:::

## Частые ошибки
- **Разные имена в пути и в функции.** `{id}` в пути и `book_id` в функции — и номер из пути теряется.
- **Пустые параметры с фронтенда.** `?year=` — это 422, а не «без фильтра».
- **Нет верхней границы у `limit`.** Один запрос может заставить сервер собирать всю таблицу.
- **`bool` из строки своими руками.** `bool("false")` в Python — `True`: непустая строка истинна. Пусть строку разбирает Ninja.
- **Секреты в query-строке.** Адрес с query попадает в журналы сервера и историю браузера. Пароли и токены отправляют в теле или в заголовках.

:::think Почему `?year=` с пустым значением даёт 422, а не `None`?
Для сервера `?year=` и отсутствие `year` — разные вещи: в первом случае параметр пришёл, и его значение — пустая строка. Превратить её в `None` значило бы угадывать: может, фронтенд хотел сбросить фильтр, а может, сломалось поле формы. Ninja не угадывает и сообщает об ошибке. Если пустая строка должна означать «без фильтра», это решение принимают явно: на фронтенде не отправлять пустой параметр или на сервере объявить его строкой и разобрать самим.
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

```exercise
id: quiz-param-source
type: quiz
prompt: |
  Функция `def books(request, author_id: int, sort: str = "title")` объявлена
  с путём `"/authors/{author_id}/books"`. Откуда Ninja возьмёт `sort`?
options:
  - "Из пути, как и author_id"
  - "Из query-строки: /authors/7/books?sort=year"
  - "Из тела запроса в JSON"
  - "Из заголовка Sort"
answer: 1
explain: |
  `author_id` есть в пути, поэтому он параметр пути. `sort` — простой тип
  `str`, которого в пути нет, значит, это query-параметр. Значение по
  умолчанию делает его необязательным: без `?sort=` функция получит `"title"`.
```

## Итог
- Имя из `{...}` в пути — параметр пути; простой тип вне пути — query-параметр.
- Значение по умолчанию делает query-параметр необязательным; пустое `?x=` — не «нет параметра», а пустая строка.
- Аннотация типа приводит строку к типу; если не вышло — ответ 422.
- `bool` в query понимает `true/false/1/0/yes/no/on/off`.
- `Query(..., ge=, le=)` — границы, `list[str]` с `Query` — повторяющийся параметр, `Query[Schema]` — группа фильтров.

# Schema: проверка входных данных {#schemas}

## Зачем это
Форма на фронтенде отправляет JSON с новой книгой. До записи в базу надо
убедиться, что название есть, а год — число в разумных пределах.

Проверять приходится всегда, даже если фронтенд ваш и форма сама не даёт ввести глупость. Запрос на сервер может отправить кто угодно и чем угодно: `curl`, скрипт, старая версия приложения, браузер с отключённой проверкой формы. Правило бэкенда звучит так: всё, что пришло снаружи, — непроверенное, пока его не проверил сервер. Схема — место, где эта проверка описана один раз и целиком.

## Пример руками: какие данные пройдут
Возьмём схему новой книги из этого урока: название от 1 до 200 символов, номер автора, необязательный год от 1450 до 2100. Мы отправили в неё разные тела и записали, что получилось:

| Что прислали | Что вышло |
|---|---|
| `{"title": "Бег", "author_id": 1, "year": 1928}` | всё как есть |
| `"author_id": "1", "year": "1928"` | `1` и `1928`: строки с цифрами стали числами |
| `"year": 1928.0` | `1928`: дробная часть нулевая |
| `"year": "1928.0"` | `1928`: тоже |
| `"year": 1928.5` | ошибка `int_from_float`: дробную часть не выбрасывают молча |
| `"author_id": true` | `1` |
| `"year": null` | `None`: поле разрешает `null` |
| `"title": 123` | ошибка `string_type`: число строкой не становится |
| `"title": ""` | ошибка `string_too_short` |
| лишнее поле `"rating": 5` | молча отброшено |
| без `title` и `"year": 3000` | сразу две ошибки: `missing` и `less_than_equal` |

Видна логика. По умолчанию pydantic работает в «мягком» режиме (lax): он превращает значение в нужный тип, если это можно сделать без потерь. `"1928"` → `1928` — без потерь. `1928.5` → `1928` — потеря, поэтому ошибка. А вот `true` → `1` удивляет: в Python `bool` — разновидность `int`, и мягкий режим это принимает. Ниже покажем, как сделать проверку строже.

И ещё: ошибки собираются все сразу, а не до первой. Форма на фронтенде может подсветить все неверные поля за один ответ, а не заставлять пользователя исправлять их по одному.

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

`**payload.model_dump()` работает, только пока имена полей схемы совпадают с именами полей модели: `author_id` у модели есть (это столбец внешнего ключа), поэтому `create(author_id=1)` проходит. Если в схеме появится поле, которого у модели нет, например `tags`, `create` упадёт с `TypeError`. Тогда поля передают явно: `Book.objects.create(title=payload.title, ...)`.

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

## Строгий режим и лишние поля
Мягкий режим удобен, но иногда нужна строгость. Её включают двумя настройками:

```python django
from ninja import Schema, Field
from pydantic import ConfigDict, ValidationError

class StrictBookIn(Schema):
    model_config = ConfigDict(extra="forbid")
    title: str
    year: int = Field(strict=True)

for data in [{"title": "Бег", "year": 1928},
             {"title": "Бег", "year": "1928"},
             {"title": "Бег", "year": 1928, "rating": 5}]:
    try:
        print(StrictBookIn(**data))
    except ValidationError as error:
        for e in error.errors():
            print(e["loc"], e["type"], e["msg"])
```

`Field(strict=True)` отказывается превращать строку `"1928"` в число: ошибка `int_type`. `extra="forbid"` запрещает лишние поля: `rating` даёт ошибку `extra_forbidden` вместо молчаливого отбрасывания.

Когда это нужно? Запрет лишних полей ловит опечатки во фронтенде: прислали `autor_id` вместо `author_id` — в мягком режиме поле молча выбросят, и ошибка всплывёт только как «`author_id` обязателен», а со строгим режимом сервер прямо скажет, что `autor_id` лишнее. Строгие типы полезны, когда клиент — другая программа и путаница строк и чисел говорит об ошибке в ней. Для форм из браузера обычно хватает мягкого режима.

Этот код запускает схему без API: `StrictBookIn(**data)` проверяет данные прямо в Python. Ошибка — исключение `ValidationError` из pydantic, а `error.errors()` — тот самый список, который Ninja отдал бы клиенту в `detail`.

## Свои правила: валидатор поля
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

Обратите внимание на вывод: pydantic добавляет к вашему тексту приставку `Value error, `. Через Ninja клиент получит такую ошибку: `{'type': 'value_error', 'loc': ['body', 'payload', 'title'], 'msg': 'Value error, Название не может быть пустым', 'ctx': {'error': 'Название не может быть пустым'}}`. Чистый текст без приставки лежит в `ctx.error` — его удобно показывать пользователю.

## Правило на несколько полей
Валидатор поля видит только своё поле. Если правило связывает два поля — «год начала не больше года конца», — нужен валидатор всей модели:

```python django
from ninja import NinjaAPI, Schema
from ninja.testing import TestClient
from pydantic import model_validator

class YearRange(Schema):
    year_from: int
    year_to: int

    @model_validator(mode="after")
    def check_order(self):
        if self.year_from > self.year_to:
            raise ValueError("year_from больше year_to")
        return self

api = NinjaAPI()

@api.post("/range")
def year_range(request, payload: YearRange):
    return payload.model_dump()

client = TestClient(api)
print(client.post("/range", json={"year_from": 1960, "year_to": 1990}).json())
print(client.post("/range", json={"year_from": 2000, "year_to": 1990}).json())
```

`mode="after"` значит «после проверки отдельных полей»: внутри валидатора `self.year_from` и `self.year_to` уже числа. Ошибка в этом случае привязана не к полю, а ко всему телу: `loc` равен `['body', 'payload']`.

## Как фронтенд читает ошибки
Ответ 422 устроен одинаково для всех адресов, поэтому разбирают его один раз, общей функцией. Последний элемент `loc` — имя поля, его и подсвечивают в форме:

```ts
type ApiError = { loc: (string | number)[]; msg: string; ctx?: { error?: string } };

function fieldErrors(detail: ApiError[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const error of detail) {
    const field = String(error.loc.at(-1));
    result[field] = error.ctx?.error ?? error.msg;
  }
  return result;
}

const res = await fetch("/api/books", { method: "POST", body: JSON.stringify(form) });
if (res.status === 422) {
  const { detail } = await res.json();
  setErrors(fieldErrors(detail)); // { title: "Field required", year: "..." }
}
```

Тексты pydantic английские. Для русскоязычной формы их обычно переводят на фронтенде по полю `type` (`missing` → «Заполните поле», `string_too_short` → «Слишком коротко») или пишут свои сообщения в валидаторах.

## Частичное обновление: PATCH
Переключатель «доступна» меняет одно поле книги. Отправлять ради этого книгу целиком неудобно, поэтому есть PATCH: «вот поля, которые меняются, остальные не трогай». Но как отличить «поле не прислали» от «прислали `null`»? У схемы есть `model_dump(exclude_unset=True)` — только поля, которые реально пришли:

```python django
from django.db import models
from ninja import NinjaAPI, Schema
from ninja.testing import TestClient
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True, blank=True)

create_tables(Book)
Book.objects.create(title="Мастер и Маргарита", year=1967)

class BookPatch(Schema):
    title: str | None = None
    year: int | None = None

api = NinjaAPI()

@api.patch("/books/{book_id}")
def patch_book(request, book_id: int, payload: BookPatch):
    book = Book.objects.get(id=book_id)
    changes = payload.model_dump(exclude_unset=True)
    print("пришло:", changes, "| всё:", payload.model_dump())
    for field, value in changes.items():
        setattr(book, field, value)
    book.save()
    return {"title": book.title, "year": book.year}

client = TestClient(api)
print(client.patch("/books/1", json={"year": 1966}).json())
print(client.patch("/books/1", json={"year": None}).json())
```

В первом запросе пришёл только `year`, и `exclude_unset` вернул `{'year': 1966}`, хотя полный `model_dump()` содержит ещё и `'title': None`. Если бы мы взяли полный словарь, название книги стёрлось бы в `None`. Во втором запросе `null` пришёл явно — и год честно сбросился. Название при этом осталось «Мастер и Маргарита».

## Если пришёл не JSON
Тело, которое вообще не разбирается как JSON, до схемы не доходит. Ninja отвечает `400` и пишет причину: `{"detail": "Cannot parse request body (Expecting value: line 1 column 1 (char 0))"}`. Мы получили этот ответ, отправив в адрес с `BookIn` строку «не json». Код 400 здесь честнее, чем 422: проверять нечего, сам запрос сломан.

:::trap Ловушка: изменяемое значение по умолчанию
В обычной функции `def f(tags=[])` — ловушка: список один на все вызовы. В
схеме `tags: list[str] = []` безопасно: pydantic делает копию значения по
умолчанию для каждого объекта.
:::

## Частые ошибки
- **Полный `model_dump()` в PATCH.** Все неприсланные поля превращаются в `None` и затирают данные. Нужен `exclude_unset=True`.
- **Ожидание, что лишнее поле вызовет ошибку.** По умолчанию оно молча отбрасывается. Если важно ловить опечатки — `extra="forbid"`.
- **`**payload.model_dump()` при разных полях схемы и модели.** `create()` получит неизвестный аргумент и упадёт.
- **Показ `msg` пользователю как есть.** Там английский текст и приставка `Value error, `. Для интерфейса берите `ctx.error` или переводите по `type`.
- **Проверка только на фронтенде.** Запрос может прийти не из вашей формы.

:::think Почему `"year": "1928"` проходит, а `"year": 1928.5` — нет?
Мягкий режим pydantic превращает значение в нужный тип, только если при этом ничего не теряется. Из строки `"1928"` число получается целиком. А из `1928.5` целое число получится, только если выбросить `.5`, — это уже искажение данных, и pydantic не берёт такое решение на себя. Тот же принцип работает и дальше: `"abc"` в число не превращается вообще, `123` в строку не превращается, хотя технически мог бы, — чтобы число по ошибке не попало туда, где ждут текст.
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

```exercise
id: predict-coercion
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from ninja import Schema

  class BookIn(Schema):
      title: str
      year: int | None = None

  print(BookIn(title="Бег", year="1928").year + 1)
  print(BookIn(title="Бег", rating=5).model_dump())
answer: |
  1929
  {'title': 'Бег', 'year': None}
explain: |
  Строку `"1928"` мягкий режим превратил в число без потерь, поэтому `+ 1`
  складывает числа, а не строки. Лишнее поле `rating` по умолчанию молча
  отброшено, а неприсланный `year` получил значение по умолчанию `None`.
```

## Итог
- `Schema` — класс pydantic: аннотации — это и тип, и проверка.
- `Field(min_length=..., ge=..., le=...)` — ограничения, `= None` — необязательное поле.
- Мягкий режим приводит типы без потерь; `strict=True` и `extra="forbid"` делают проверку строже.
- Свои правила — `@field_validator` и `@model_validator`; `ValueError` превращается в 422 с вашим текстом после `Value error, `.
- `payload.model_dump()` — проверенные данные словарём; для PATCH — `exclude_unset=True`.

# Схема ответа {#response}

## Зачем это
Фронтенду нужна предсказуемая форма ответа, а вам — гарантия, что лишние поля
модели (служебные, секретные) случайно не уйдут наружу.

Модель и ответ API — разные вещи. В модели книги есть всё, что нужно библиотеке: внутренняя заметка «списать в 2027», дата закупки, номер полки. Читателю из этого нужна малая часть. А в модели пользователя есть хеш пароля, который не должен покидать сервер ни при каких обстоятельствах. Схема ответа — это список того, что можно показывать. Всё, чего в нём нет, наружу не уйдёт, даже если завтра в модели появятся новые поля.

## Пример руками: что уйдёт наружу
У книги в базе такие поля, а схема `BookOut` перечисляет только часть:

| Поле модели `Book` | Значение | Есть в `BookOut`? | В ответе |
|---|---|---|---|
| `id` | 1 | да | `"id": 1` |
| `title` | Мастер и Маргарита | да | `"title": "Мастер и Маргарита"` |
| `year` | 1967 | да | `"year": 1967` |
| `author` | объект автора | да, как `AuthorOut` | `"author": {"id": 1, "name": "Михаил Булгаков"}` |
| `is_available` | True | нет | — |
| `internal_note` | списать в 2027 | нет | — |

Схема работает как трафарет: Ninja берёт объект книги, по каждому полю схемы читает одноимённый атрибут и складывает результат в ответ. Остальные атрибуты он не трогает вовсе. Связанный объект `author` раскладывается по своему трафарету — вложенной схеме `AuthorOut`.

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

Посмотрите на числа запросов в конце вывода: 4 без `select_related` и 1 с ним. Первый запрос достаёт книги, а дальше схема для каждой книги читает `book.author` — и каждое чтение уходит в базу отдельным запросом. Три книги — три лишних запроса. Это та самая проблема N+1 из главы «Модели и ORM», только спрятанная в схеме: в коде функции нет ни одного обращения к автору.

## Списки внутри ответа: prefetch_related
С тегами книги то же самое, только связь «многие ко многим». Вычисляемое поле `tags` собирает имена тегов, и без подготовки каждая книга снова идёт в базу отдельно:

```python django
from django.db import models
from ninja import NinjaAPI, Schema
from ninja.testing import TestClient
from django_lab import create_tables, count_queries

class Tag(models.Model):
    name = models.CharField(max_length=50)

class Book(models.Model):
    title = models.CharField(max_length=200)
    tags = models.ManyToManyField(Tag, related_name="books")

create_tables(Tag, Book)
classic, sf, drama = [Tag.objects.create(name=n) for n in ["классика", "фантастика", "пьеса"]]
for title, tags in [("Мастер и Маргарита", [classic]), ("Солярис", [sf, classic]), ("Бег", [drama])]:
    Book.objects.create(title=title).tags.set(tags)

class BookOut(Schema):
    id: int
    title: str
    tags: list[str]

    @staticmethod
    def resolve_tags(obj):
        return sorted(tag.name for tag in obj.tags.all())

api = NinjaAPI()

@api.get("/books", response=list[BookOut])
def list_books(request):
    return Book.objects.order_by("id")

@api.get("/books-fast", response=list[BookOut])
def list_books_fast(request):
    return Book.objects.prefetch_related("tags").order_by("id")

client = TestClient(api)
print(client.get("/books-fast").json()[1])
with count_queries() as q:
    client.get("/books")
print("без prefetch_related:", q.count)
with count_queries() as q:
    client.get("/books-fast")
print("с prefetch_related:", q.count)
print(q.queries[1])
```

Без подготовки — 4 запроса: один за книгами и по одному за тегами каждой. С `prefetch_related("tags")` — 2, и второй виден целиком: теги всех трёх книг одним запросом с `WHERE "lab_book_tags"."book_id" IN (1, 2, 3)`. Django сам разложит теги по книгам, и `obj.tags.all()` внутри `resolve_tags` уже не пойдёт в базу. На странице из ста книг разница — 101 запрос против двух.

Правило для схем ответа такое: посмотрите на поля схемы и найдите те, что ходят по связям. Внешний ключ (`author`, `author.name`) — `select_related`, «многие ко многим» и обратные связи (`tags`, `books`) — `prefetch_related`. Готовят QuerySet в функции, а не в схеме: схема получает уже подготовленные объекты.

## Утечка, от которой спасает схема
Самый короткий путь вернуть объект без схемы — превратить его в словарь функцией `model_to_dict`. Посмотрим, что она сделает с пользователем:

```python django
from django.contrib.auth.models import User
from django.forms.models import model_to_dict

anna = User.objects.create_user("anna", password="secret-pass")
data = model_to_dict(anna)
print(sorted(data))
print(data["password"][:4], "...")
```

В словарь попали все поля, включая `password` — хеш пароля, `is_superuser` и списки прав. Адрес `/me`, который возвращает `model_to_dict(request.user)`, отдал бы это любому вошедшему пользователю. Хеш — не сам пароль, но по нему пароль можно подбирать без ограничений, у себя на компьютере (подробно — в следующей главе про пользователей). В тренажёре хеш начинается с `md5`, потому что там ради скорости включён быстрый алгоритм; в настоящем проекте он начинается с `pbkdf2_sha256`.

Со схемой ответа такой ошибки не бывает по устройству:

```python static
class MeOut(Schema):
    id: int
    username: str
    is_staff: bool

@api.get("/me", response=MeOut, auth=django_auth)
def me(request):
    return request.user  # уйдут только id, username и is_staff
```

Схема — это белый список. Безопасное поведение получается само, а чтобы что-то показать, это нужно явно дописать.

## ModelSchema: типы из модели
Для простых случаев есть **ModelSchema** — она берёт типы полей из модели:

```python static
from ninja import ModelSchema

class BookOut(ModelSchema):
    class Meta:
        model = Book
        fields = ["id", "title", "year"]
```

Перечисляйте поля явно. С `fields = "__all__"` каждое новое поле модели
(например, `internal_note`) само уедет в API. Мы проверили: у модели с полем `internal_note` схема с `"__all__"` отдала наружу `'internal_note': 'списать в 2027'`, а внешний ключ — номером: `'author': 1`.

## Деньги, даты и пустые поля в ответе
Схема определяет и то, как значения выглядят в JSON. Мы вернули книги через схему с полями `price: Decimal` и `added_at: datetime` и получили для книги без года:

```text
{"id": 2, "title": "Бег", "year": null, "price": "0.00", "added_at": "2026-12-15T10:00:00Z"}
```

Цена — строка, дата — строка ISO с `Z`, а отсутствующий год — `null`: поле в ответе есть всегда, даже пустое. Это удобно для TypeScript: тип `year: number | null` честно говорит, что проверить на `null` нужно. Если пустые поля в ответе не нужны, их убирают параметром декоратора `exclude_none=True`: тогда у «Бега» ключа `year` в ответе не будет вовсе. Но и тип на фронтенде тогда станет другим: поле может отсутствовать.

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

## Как выглядит ошибка схемы ответа
Проверим ловушку на деле: схема обещает `year: int`, а у книги «Бег» года нет.

```python django
from django.db import models
from ninja import NinjaAPI, Schema
from ninja.testing import TestClient
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)
    year = models.PositiveIntegerField(null=True, blank=True)

create_tables(Book)
Book.objects.create(title="Мастер и Маргарита", year=1967)
Book.objects.create(title="Бег", year=None)

class BookOut(Schema):
    id: int
    year: int

api = NinjaAPI()

@api.get("/books", response=list[BookOut])
def list_books(request):
    return Book.objects.order_by("id")

r = TestClient(api).get("/books")
lines = r.content.decode().strip().splitlines()
print(r.status_code)
print(lines[-3])
print(lines[-2].strip())
```

Ответ 500, а в тексте ошибки — точный адрес проблемы: `response.1.year`, то есть второй элемент списка (счёт с нуля), поле `year`, и причина: `Input should be a valid integer [type=int_type, input_value=None, input_type=NoneType]`. Первая книга при этом была в порядке, но ответ не отдаётся по частям: одна плохая запись — и весь список превращается в ошибку. Такие ошибки находят тестами на данных с пустыми полями, а не в продакшене.

## Частые ошибки
- **`fields = "__all__"` в ModelSchema.** Новое служебное поле модели само уходит в API.
- **`model_to_dict` вместо схемы.** В ответ попадают хеши паролей и служебные поля.
- **Связанные объекты без `select_related`.** Схема тихо делает запрос на каждую строку.
- **Схема строже данных.** `year: int` при `null=True` в модели — 500 на первой книге без года.
- **Одна схема на вход и выход.** У `BookIn` нет `id`, а у `BookOut` есть; сервер сам решает `is_available`. Отдельные схемы честнее описывают, что клиент может прислать и что получит.

:::think Зачем отдельные `BookIn` и `BookOut`, если поля почти совпадают?
Они описывают разные обещания. `BookIn` — что клиент может прислать: без `id` (номер даёт база), без `is_available` (книгу делает недоступной выдача, а не форма). `BookOut` — что клиент получит: с `id`, с именем автора, без служебных полей. Если слить их в одну схему, клиент сможет прислать `id` или `is_available`, а сервер — случайно что-то отдать. Почти одинаковые поля — небольшая цена за то, что каждая граница описана точно.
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

```exercise
id: predict-response-fields
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from ninja import NinjaAPI, Schema
  from ninja.testing import TestClient

  class BookOut(Schema):
      id: int
      title: str

  api = NinjaAPI()

  @api.get("/book", response=BookOut)
  def book(request):
      return {"id": 1, "title": "Бег", "secret": "не показывать"}

  print(TestClient(api).get("/book").json())
answer: |
  {'id': 1, 'title': 'Бег'}
explain: |
  Схема ответа работает как белый список и для словарей, и для моделей: в
  ответ попадают только поля `BookOut`. Ключ `secret` молча отброшен.
```

## Итог
- `response=BookOut` / `list[BookOut]` — форма ответа; лишние поля модели не уходят.
- Вложенная схема, `Field(alias="author.name")` и `resolve_*` — для связанных и вычисляемых полей.
- `ModelSchema` берёт типы из модели; поля перечисляйте явно.
- `Decimal` и даты приходят строками, пустое поле — `null`; `exclude_none=True` убирает пустые.
- Не подошёл ответ под схему — 500; помните про `select_related` и `prefetch_related`.

# Коды ответа и ошибки {#errors}

## Зачем это
Фронтенду мало знать, что «что-то не так»: по коду ответа он решает, показать
форму входа, сообщение «не найдено» или «книгу уже взяли».

Код ответа — это первое, что видит фронтенд, ещё до разбора тела. По нему строится вся ветка обработки: 401 — перенаправить на вход, 404 — показать «такой книги нет», 409 — сообщить «книгу только что взяли» и обновить карточку, 422 — подсветить поля формы, 500 — извиниться и предложить попробовать позже. Если сервер на всё отвечает 200 с текстом ошибки внутри или на всё — 500, фронтенду остаётся гадать по тексту.

## Пример руками: что видит читательница
Пройдём по одному сценарию — читательница открывает карточку книги и нажимает «Взять». Что должно прийти с сервера в каждом случае:

| Ситуация | Код | Что делает фронтенд |
|---|---|---|
| книга есть, всё хорошо | 200 | показывает карточку |
| книги с таким номером нет | 404 | «Такой книги нет» |
| нажала «Взять», не войдя | 401 | открывает форму входа |
| вошла, но абонемент заблокирован | 403 | «Выдача недоступна» |
| книгу только что взял другой читатель | 409 | «Книгу уже взяли», обновляет карточку |
| фронтенд прислал номер книги словом | 422 | ошибка в коде фронтенда, её видит разработчик |
| на сервере упала база | 500 | «Что-то пошло не так, попробуйте позже» |

Каждый код ведёт к своему действию. Именно поэтому их стоит различать на сервере аккуратно: перепутанный 401 и 403 отправит вошедшую читательницу на форму входа, где ей нечего делать.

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

Третий способ особенно хорош, когда одно и то же правило проверяется в нескольких местах. Функция `take_book_for(reader, book)` из модуля выдачи может вызываться из API, из админки и из фоновой задачи. Она бросает `BookUnavailable` и ничего не знает о кодах HTTP, а API в одном обработчике решает, что для него это 409.

Если вернуть код, которого нет в словаре `response`, Ninja не угадывает схему: мы вернули `404, {...}` из функции с `response={200: dict}` и получили 500 с ошибкой `ConfigError: Schema for status 404 is not set in response dict_keys([200])`. Каждый возможный код нужно объявить.

## Что Ninja делает сам
Часть ошибок Ninja превращает в ответы без вашей помощи. Проверим главные случаи и заодно ответ 204 — «удалено, тела нет»:

```python django
from django.core.exceptions import PermissionDenied
from django.db import models
from django.shortcuts import get_object_or_404
from ninja import NinjaAPI
from ninja.testing import TestClient
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)

create_tables(Book)
Book.objects.create(title="Бег")

api = NinjaAPI()

@api.get("/books/{book_id}")
def get_book(request, book_id: int):
    book = get_object_or_404(Book, id=book_id)
    return {"title": book.title}

@api.delete("/books/{book_id}", response={204: None})
def delete_book(request, book_id: int):
    get_object_or_404(Book, id=book_id).delete()
    return 204, None

@api.get("/secret")
def secret(request):
    raise PermissionDenied

@api.get("/boom")
def boom(request):
    return 1 / 0

client = TestClient(api)
for method, url in [("get", "/books/99"), ("delete", "/books/1"), ("delete", "/books/1")]:
    r = getattr(client, method)(url)
    print(method.upper(), url, r.status_code, r.json() if r.content else "(пусто)")
for url in ["/secret", "/boom"]:
    r = client.get(url)
    print(url, r.status_code, r["Content-Type"], r.content.decode().strip().splitlines()[-1])
```

- `get_object_or_404` бросает `Http404`, и Ninja отвечает 404 с `detail`. В тренажёре включён DEBUG, поэтому к «Not Found» добавлен текст исключения: «Не нашлось Book, подходящих под запрос.»
- Первый DELETE вернул 204 с пустым телом, второй — 404: книги уже нет.
- `PermissionDenied` — исключение Django «доступ запрещён». Но Ninja его отдельно не обрабатывает, и в DEBUG оно, как и деление на ноль, превращается в 500 с traceback в теле (`text/plain`).

## В DEBUG и в продакшене ошибки выглядят по-разному
DEBUG — режим разработки. На сервере его выключают, и ответы на ошибки меняются. Включим настройку `DEBUG=False` прямо в тренажёре и повторим запросы настоящим клиентом Django:

```python django
import re

from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.test import override_settings
from django.urls import path
from ninja import NinjaAPI
from django_lab import client

api = NinjaAPI()

@api.get("/missing")
def missing(request):
    raise Http404("Книги 99 нет")

@api.get("/secret")
def secret(request):
    raise PermissionDenied

@api.get("/boom")
def boom(request):
    return 1 / 0

c = client([path("api/", api.urls)], raise_request_exception=False)
with override_settings(DEBUG=False):
    for url in ["/api/missing", "/api/secret", "/api/boom"]:
        r = c.get(url)
        body = r.content.decode()
        title = re.search(r"<title>(.*?)</title>", body)
        print(url, r.status_code, r["Content-Type"], title.group(1) if title else body)
```

Без DEBUG у 404 пропал текст исключения: осталось `{"detail": "Not Found"}`. Так и задумано — подробности об устройстве сервера посторонним не нужны. А два других ответа вообще перестали быть JSON: Ninja передал исключения Django, и Django ответил своими HTML-страницами «403 Forbidden» и «Server Error (500)».

Для фронтенда это ловушка: `await res.json()` на HTML-странице падает с ошибкой разбора, и вместо понятного сообщения пользователь видит сломанный интерфейс. Отсюда два правила. В коде API запрещайте через `raise HttpError(403, "...")`, а не через `PermissionDenied` — тогда ответ будет JSON и в DEBUG, и без него. А на фронтенде проверяйте `Content-Type`, прежде чем разбирать тело как JSON.

## Свой формат ошибок проверки
Обработчик можно повесить и на встроенные исключения Ninja. Например, если фронтенду удобнее получать ошибки формы словарём «поле → текст»:

```python django
from ninja import NinjaAPI, Schema
from ninja.errors import ValidationError
from ninja.testing import TestClient

api = NinjaAPI()

@api.exception_handler(ValidationError)
def on_validation(request, exc):
    fields = {}
    for error in exc.errors:
        fields[error["loc"][-1]] = error["msg"]
    return api.create_response(request, {"fields": fields}, status=400)

class BookIn(Schema):
    title: str
    year: int

@api.post("/books")
def create_book(request, payload: BookIn):
    return {"ok": True}

r = TestClient(api).post("/books", json={"year": "давно"})
print(r.status_code, r.json())
```

Это работает, но подумайте дважды: формат 422 из Ninja знают генераторы клиентов и документация, а свой формат придётся описывать самим. Чаще разумнее оставить стандартный ответ и разобрать его на фронтенде одной функцией, как в уроке про схемы.

| Код | Когда |
|-----|-------|
| 200 / 201 | всё хорошо / создали новый объект |
| 204 | всё хорошо, тела нет (например, удалили) |
| 400 | запрос понятен, но по смыслу неверен |
| 401 | не вошёл в систему |
| 403 | вошёл, но нельзя |
| 404 | такого нет |
| 409 | конфликт с текущим состоянием (книгу уже взяли) |
| 422 | данные не прошли проверку схемы |
| 500 | ошибка на сервере |

## Фронтенд: `fetch` не бросает исключение на 404
Для JavaScript-разработчика здесь сюрприз: `fetch` считает успехом любой ответ сервера. 404 и 500 для него — нормальные ответы, исключение он бросает только если сервер вообще не ответил (нет сети). Проверять код нужно самим:

```ts
const res = await fetch(`/api/books/${id}/take`, { method: "POST" });
if (res.ok) {                       // 200–299
  showMessage("Книга ваша");
} else if (res.status === 409) {
  showMessage("Книгу уже взяли");
  await reloadBook(id);
} else if (res.status === 401) {
  router.push("/login");
} else {
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const detail = isJson ? (await res.json()).detail : null;
  showMessage(detail ?? "Что-то пошло не так, попробуйте позже");
}
```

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

## Частые ошибки
- **Всё через 200.** `return {"error": "нет книги"}` с кодом 200 — фронтенд решит, что всё хорошо.
- **Код без схемы в `response`.** `return 404, ...` при `response={200: ...}` — ошибка конфигурации и 500.
- **`PermissionDenied` в API.** В DEBUG это 500, без DEBUG — HTML-страница 403. Используйте `HttpError(403, ...)`.
- **Подробности на сервере наружу.** Текст исключений и traceback видны только в DEBUG; не включайте DEBUG на сервере.
- **`res.json()` без проверки.** Ответ 500 без DEBUG — HTML, разбор JSON на нём падает.

:::think Почему `get_object_or_404` в продакшене отвечает просто «Not Found», а в тренажёре — с текстом про Book?
Текст исключения рассказывает об устройстве сервера: как называется модель, по каким полям ищут. Разработчику это помогает, а постороннему подсказывает, куда стучаться. Поэтому Ninja добавляет текст только в DEBUG. То же правило для всего API: сообщения об ошибках, которые видит клиент, пишут для клиента («Книга не найдена»), а подробности остаются в журналах сервера.
:::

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

```exercise
id: predict-http-error
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from ninja import NinjaAPI
  from ninja.errors import HttpError
  from ninja.testing import TestClient

  api = NinjaAPI()

  @api.get("/books/{book_id}")
  def get_book(request, book_id: int):
      if book_id != 1:
          raise HttpError(404, "Книга не найдена")
      return {"title": "Бег"}

  client = TestClient(api)
  print(client.get("/books/1").json())
  r = client.get("/books/2")
  print(r.status_code, r.json())
answer: |
  {'title': 'Бег'}
  404 {'detail': 'Книга не найдена'}
explain: |
  Для книги 1 функция вернула словарь. Для книги 2 она бросила `HttpError`:
  Ninja поймал его и превратил в ответ с кодом из исключения и телом
  `{"detail": текст}`.
```

## Итог
- Несколько кодов ответа — `response={200: ..., 404: ...}` и `return код, данные`.
- `raise HttpError(код, "текст")` даёт `{"detail": "текст"}`.
- Ошибки предметной области — своё исключение и `@api.exception_handler`.
- Без DEBUG 404 теряет подробности, а необработанные исключения становятся HTML-страницами Django.
- 401 — не вошёл, 403 — нельзя, 409 — конфликт, 422 — плохие данные, 500 — ошибка сервера.
- `fetch` не бросает исключение на 404 и 500: проверяйте `res.ok` и `res.status`.

# Вход и пагинация {#auth-pagination}

## Зачем это
Брать книги и смотреть свои выдачи может только вошедший читатель. А каталог
из тысяч книг нельзя отдавать одним ответом — нужны страницы.

Обе задачи решаются до вызова вашей функции или сразу после него, одинаково для многих адресов. Проверку «кто это» не пишут в каждой функции заново: её объявляют рядом с адресом, и Ninja не пустит чужого. А нарезку списка на страницы не пишут руками в каждом списке: функция возвращает весь QuerySet, а Ninja берёт из него нужный кусок.

## Пример руками: кто вы и какая страница
Сначала вход. Адрес `/me` объявлен с проверкой входа, адрес `/staff` — ещё и с проверкой, что пользователь сотрудник:

| Запрос | Что проверил Ninja | Ответ |
|---|---|---|
| `/me` без cookie сессии | пользователь не опознан | 401, функция не вызвана |
| `/me` с cookie читательницы | опознана, `request.auth` — она | 200 |
| `/staff` с cookie читательницы | опознана, функция вызвана, `is_staff` ложно | 403 из самой функции |

Теперь страницы. В каталоге 7 книг, «Том 1» … «Том 7», упорядоченных по номеру. Пагинация по смещению работает двумя числами: `limit` — сколько взять, `offset` — сколько пропустить с начала:

| Запрос | Пропустить | Взять | Что придёт |
|---|---|---|---|
| `?limit=2&offset=0` | 0 | 2 | Том 1, Том 2 |
| `?limit=2&offset=4` | 4 | 2 | Том 5, Том 6 |
| `?limit=2&offset=6` | 6 | 2 | Том 7 (больше нет) |
| `?limit=2&offset=8` | 8 | 2 | пустой список |

Страница номер `n` при размере 2 — это `offset = (n - 1) * 2`. А чтобы нарисовать переключатель страниц, фронтенду нужно знать общее количество — поэтому в ответе вместе с книгами приходит `count`.

## Как это устроено: вход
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

## Вход по токену и несколько способов сразу
Сессия в cookie удобна для браузера. Мобильному приложению или сервису партнёра удобнее токен — секретная строка в заголовке `Authorization: Bearer <токен>`. Ninja даёт для этого заготовки: вы наследуете класс и пишете одну функцию `authenticate`. Она возвращает «кто это» или `None`, если не опознала:

```python django
from django.contrib.auth.models import User
from ninja import NinjaAPI
from ninja.security import APIKeyHeader, HttpBearer, django_auth
from ninja.testing import TestClient

class TokenAuth(HttpBearer):
    def authenticate(self, request, token):
        if token == "s3cret":  # в проекте токен ищут в базе
            return User.objects.get(username="anna")
        return None

class PartnerKey(APIKeyHeader):
    param_name = "X-API-Key"

    def authenticate(self, request, key):
        return "partner" if key == "k1" else None

api = NinjaAPI()

@api.get("/token-me", auth=TokenAuth())
def token_me(request):
    return {"username": request.auth.username}

@api.get("/export", auth=[PartnerKey(), django_auth])
def export(request):
    return {"who": str(request.auth)}

anna = User.objects.create_user("anna", password="secret-pass")
client = TestClient(api)
print(client.get("/token-me").status_code)
print(client.get("/token-me", headers={"Authorization": "Bearer wrong"}).status_code)
print(client.get("/token-me", headers={"Authorization": "Bearer s3cret"}).json())
print(client.get("/export", headers={"X-API-Key": "k1"}).json())
print(client.get("/export", user=anna).json())
print(client.get("/export").status_code)
```

Без заголовка и с неверным токеном — 401, с верным — функция получила в `request.auth` то, что вернул `authenticate`. Список `auth=[PartnerKey(), django_auth]` означает «подойдёт любой способ»: Ninja пробует их по порядку, и первый успешный побеждает. Партнёр приходит с ключом, сотрудник — с сессией из браузера.

Обратите внимание: при входе по токену пользователь лежит в `request.auth`, а не обязательно в `request.user`. `request.user` заполняет middleware по cookie сессии, и о вашем токене оно ничего не знает. Поэтому в функциях с токенами пишите `request.auth`.

## CSRF: почему POST с cookie требует ещё и токен
У входа по cookie есть особенность: браузер сам прикладывает cookie к запросам на ваш сайт — даже к тем, которые запустила чужая страница. Подробно эта атака разобрана в следующей главе, а здесь посмотрим, как защита выглядит в API. Настоящий клиент Django с включённой проверкой CSRF:

```python django
from django.contrib.auth.models import User
from django.middleware.csrf import get_token
from django.urls import path
from ninja import NinjaAPI
from ninja.security import django_auth
from django_lab import client

api = NinjaAPI()

@api.get("/csrf")
def csrf(request):
    return {"csrftoken": get_token(request)}

@api.post("/loans", auth=django_auth)
def take_book(request):
    return {"ok": True}

User.objects.create_user("anna", password="secret-pass")
c = client([path("api/", api.urls)], enforce_csrf_checks=True)
c.login(username="anna", password="secret-pass")
r = c.post("/api/loans")
print(r.status_code, r.json())
r = c.get("/api/csrf")
print(r.status_code, "csrftoken" in r.cookies)
token = r.json()["csrftoken"]
r = c.post("/api/loans", HTTP_X_CSRFTOKEN=token)
print(r.status_code, r.json())
```

Первый POST с cookie сессии, но без токена — `403 {'detail': 'CSRF check Failed'}`. Затем фронтенд один раз запрашивает `/api/csrf`. Функция Django `get_token` создаёт токен и заодно просит middleware положить cookie `csrftoken` в ответ; сам токен мы вернули ещё и в JSON, чтобы фронтенду не пришлось читать cookie. С тех пор фронтенд отправляет токен в заголовке `X-CSRFToken`, и второй POST проходит.

В документации Django для той же цели встречается декоратор `ensure_csrf_cookie`. С функцией Ninja, которая возвращает словарь, он не работает: декоратор ждёт готовый `HttpResponse`. Мы попробовали и получили на `/api/csrf` ответ 500 с ошибкой `'dict' object has no attribute 'set_cookie'`. Чужая страница так не сможет: прочитать cookie вашего сайта ей не дадут, а без значения нельзя составить заголовок. При входе по токену CSRF не нужен: заголовок `Authorization` браузер сам не прикладывает.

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

## Пагинация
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

## Что пагинация делает с базой
Посмотрим на запросы и на границы:

```python django
from django.db import models
from ninja import NinjaAPI, Schema
from ninja.pagination import paginate, LimitOffsetPagination, PageNumberPagination
from ninja.testing import TestClient
from django_lab import create_tables, count_queries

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

@api.get("/safe-books", response=list[BookOut])
@paginate(LimitOffsetPagination, max_limit=3)
def safe_books(request):
    return Book.objects.order_by("id")

@api.get("/pages", response=list[BookOut])
@paginate(PageNumberPagination, page_size=3)
def pages(request):
    return Book.objects.order_by("id")

client = TestClient(api)
with count_queries() as q:
    client.get("/books?limit=2&offset=4")
for sql in q.queries:
    print(sql)
print(len(client.get("/books?limit=100000").json()["items"]))
print(len(client.get("/safe-books?limit=100000").json()["items"]))
print(client.get("/pages?page=3").json())
```

Запросов два: `COUNT(*)` для общего количества и сама страница с `LIMIT 2 OFFSET 4`. Обрезка QuerySet срезом `[4:6]` превратилась в SQL, и в Python приехали только две книги.

Без настроек `limit` по умолчанию равен 100, а верхней границы нет: `?limit=100000` честно отдал все 7 книг, а на большой таблице отдал бы сто тысяч. Параметр `max_limit=3` молча урезает запрос до трёх. В проекте границу задают для всех списков сразу настройкой `NINJA_PAGINATION_MAX_LIMIT` в `settings.py`. `PageNumberPagination` с `page_size=3` на третьей странице отдал единственную оставшуюся книгу, а `count` — по-прежнему 7.

## Дальние страницы и курсор
У `OFFSET` есть цена: чтобы пропустить 900 000 строк, база их читает и выбрасывает. В главе «Сложность алгоритмов» курса «Алгоритмы» мы замерили это на PostgreSQL с таблицей в миллион строк: первая страница — 0.1 мс, страница со смещением 900 000 — 44.5 мс. Для каталога из пары тысяч книг это неважно, для ленты событий — важно. Ninja умеет и другой способ — курсор:

```python django
import base64

from django.db import models
from ninja import NinjaAPI, Schema
from ninja.pagination import paginate, CursorPagination
from ninja.testing import TestClient
from django_lab import create_tables, count_queries

class Book(models.Model):
    title = models.CharField(max_length=200)

create_tables(Book)
for number in range(1, 8):
    Book.objects.create(title=f"Том {number}")

class BookOut(Schema):
    id: int
    title: str

api = NinjaAPI()

@api.get("/feed", response=list[BookOut])
@paginate(CursorPagination, ordering=("id",), page_size=3)
def feed(request):
    return Book.objects.all()

client = TestClient(api)
page1 = client.get("/feed").json()
print(page1["next"], [b["title"] for b in page1["results"]])
cursor = page1["next"].split("cursor=")[1]
print(base64.b64decode(cursor))
with count_queries() as q:
    page2 = client.get(f"/feed?cursor={cursor}").json()
print([b["title"] for b in page2["results"]])
print(q.queries[0])
```

Ответ курсорной пагинации другой: вместо номера страницы — готовая ссылка `next` на следующую (адрес `testlocation` подставил `TestClient`, на сервере там будет ваш домен). Внутри курсора — закодированная в base64 строка `p=4`: «продолжить с книги, у которой `id` равен 4». Поэтому второй запрос не пропускает строки, а сразу ищет по индексу: `WHERE "lab_book"."id" >= 4 ... LIMIT 4`. Четвёртая строка нужна, чтобы узнать, есть ли следующая страница. Цена — нельзя прыгнуть сразу на 50-ю страницу и нет общего `count`: только «дальше» и «назад». Для ленты с кнопкой «Показать ещё» это ровно то, что нужно.

:::trap Ловушка: страницы без сортировки
Без `order_by` база не обещает порядок строк: одна и та же книга может попасть
на две страницы, а другая — ни на одну. Для пагинации порядок обязателен.
:::

## Частые ошибки
- **Проверка входа внутри функции вместо `auth`.** Легко забыть в одном из адресов; `auth` на роутере защищает все сразу.
- **`request.user` при входе по токену.** Пользователь — в `request.auth`.
- **401 вместо 403.** Вошедшему, но не имеющему прав, — 403; 401 отправит его на форму входа.
- **Пагинация без `order_by`.** Строки «прыгают» между страницами.
- **`@paginate` над `@api.get`.** Декораторы применяются снизу вверх: `@paginate` должен обернуть функцию первым.
- **Нет `max_limit`.** `?limit=100000` — весь каталог одним ответом.

:::think Почему `count` — отдельный запрос и чем он дорог?
Чтобы сказать «всего 7 книг», база должна их посчитать, а `LIMIT` для этого не помогает: страница берёт две строки, а подсчёт проходит все подходящие. На таблице из семи строк это незаметно. На миллионе строк с фильтром `COUNT(*)` может стоить больше самой страницы — и выполняется на каждый запрос каждой страницы. Поэтому в лентах, где общее количество не показывают, берут курсорную пагинацию без `count`, а в каталогах иногда показывают «больше 1000» вместо точного числа.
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

```exercise
id: predict-pages
type: predict
django: true
prompt: |
  В базе 7 книг: «Том 1» … «Том 7». Что напечатает этот код?
code: |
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
  def books(request):
      return Book.objects.order_by("id")

  data = TestClient(api).get("/books?limit=3&offset=5").json()
  print(data["count"], [b["title"] for b in data["items"]])
answer: |
  7 ['Том 6', 'Том 7']
explain: |
  `offset=5` пропускает первые пять книг, `limit=3` просит три, но после пятой
  осталось только две. `count` — общее количество книг без учёта страницы.
```

## Итог
- `auth=django_auth` — вход по сессии Django; аноним получает 401.
- `auth` задают адресу, роутеру или всему API; `auth=None` открывает адрес; список — «любой из способов».
- `HttpBearer` и `APIKeyHeader` — вход по токену; результат `authenticate` лежит в `request.auth`.
- POST с cookie-входом требует CSRF-токен в заголовке `X-CSRFToken`.
- `@paginate(LimitOffsetPagination)` под `@api.get` даёт `{"items", "count"}`: два запроса, `COUNT` и `LIMIT/OFFSET`.
- Для пагинации всегда нужен `order_by`; верхнюю границу задаёт `max_limit`; для длинных лент — `CursorPagination`.

# Документация и TS-типы {#openapi}

## Зачем это
Фронтенд должен знать адреса, параметры и форму ответов. Ninja описывает API
в формате OpenAPI, а из этого описания можно получить типы TypeScript.

Без этого договорённость между бэкендом и фронтендом живёт в головах и в переписке: «список книг по `/api/books/`, у книги поля `id`, `title`, `year`, год бывает пустым». Через месяц поле переименовали на бэкенде, а фронтенд об этом узнал от пользователя, у которого пропали годы в карточках. Описание API, которое строится из того же кода, что и сам API, не может устареть. А типы TypeScript из него превращают расхождение в ошибку компиляции — её видит разработчик, а не пользователь.

## Пример руками: из схемы Python в тип TypeScript
Цепочка такая: класс схемы в Python → JSON Schema внутри описания OpenAPI → тип TypeScript. Мы прогнали через неё поля из этой главы и записали, что получилось на каждом шаге:

| Поле в Python | В описании OpenAPI | В TypeScript |
|---|---|---|
| `title: str` | `"type": "string"`, в списке `required` | `title: string` |
| `year: int \| None = None` | `anyOf` integer или null, не в `required` | `year?: number \| null` |
| `year: int \| None` без значения по умолчанию | `anyOf` integer или null, в `required` | `year: number \| null` |
| `price: Decimal` | `"type": "string"` с шаблоном цифр | `price: string` |
| `tags: list[str] = []` | `"type": "array"`, `"default": []` | `tags?: string[]` |

Два правила видны сразу. Обязательность берётся из значения по умолчанию: есть оно — поле можно не присылать, и в TypeScript появляется `?`. А `None` в типе — это `| null`, отдельно от обязательности: поле может быть обязательным и при этом равным `null`. И третье, неочевидное: `Decimal` честно описан как строка, потому что строкой он и приходит.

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

Тела функций здесь — `...`: для описания Ninja не нужно их вызывать, ему хватает декораторов, аннотаций и схем. `path_prefix="/api/"` подставляет префикс, под которым API подключено в `urls.py`; без него `get_openapi_schema` пытается узнать префикс из таблицы адресов, а в этом примере `api` туда не подключено.

## Что ещё попадает в описание
Кроме полей, в описании есть всё, что нужно для документации и генераторов клиента. Посмотрим на одну операцию целиком:

```python django
from ninja import NinjaAPI, Router, Schema

class BookOut(Schema):
    id: int
    title: str

class ErrorOut(Schema):
    detail: str

books = Router(tags=["Книги"])

@books.get("/{book_id}", response={200: BookOut, 404: ErrorOut})
def get_book(request, book_id: int):
    """Одна книга по номеру."""
    ...

api = NinjaAPI(title="Библиотека")
api.add_router("/books", books)
schema = api.get_openapi_schema(path_prefix="/api/")
op = schema["paths"]["/api/books/{book_id}"]["get"]
print(op["operationId"], "|", op["summary"], "|", op["description"], "|", op["tags"])
print(op["parameters"])
print(list(op["responses"]))
```

- `summary` — имя функции, превращённое в заголовок: `get_book` → «Get Book».
- `description` — строка документации функции. Пишите её для фронтенда: она появится на странице `/api/docs` и в подсказках редактора.
- `operationId` — уникальное имя операции: модуль плюс имя функции. В тренажёре код живёт в модуле `lab.models`, поэтому `lab_models_get_book`; в проекте с функцией в `library/api.py` мы получили `library_api_get_book`. Генераторы клиентов делают из него имена функций, поэтому переименование функции на бэкенде переименует и функцию в сгенерированном клиенте.
- `responses` — все коды из словаря `response`, каждый со своей схемой.

## Из описания — в типы
Из этого JSON генератор **openapi-typescript** делает файл типов:

```bash
npx openapi-typescript http://localhost:8000/api/openapi.json -o src/api/schema.d.ts
```

Мы прогнали через openapi-typescript 7.13 описание каталога с полями из примера руками. Вот часть настоящего результата, схемы данных:

```ts
export interface components {
    schemas: {
        /** BookOut */
        BookOut: {
            /** Id */
            id: number;
            /** Title */
            title: string;
            /** Year */
            year: number | null;
            /** Price */
            price: string;
        };
        /** BookIn */
        BookIn: {
            /** Title */
            title: string;
            /** Year */
            year?: number | null;
        };
    };
}
```

Кроме схем в файле есть `paths` — все адреса с методами — и `operations` с параметрами и ответами для каждого кода. Комментарии `/** Title */` — заголовки полей из описания; редактор покажет их во всплывающей подсказке.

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

Проверим обещание из последнего комментария. Мы написали четыре ошибочных вызова — опечатку в адресе, `bookId` вместо `book_id`, поле `name` вместо `title` в теле и сложение цены с числом — и запустили компилятор TypeScript 5. Настоящие сообщения (имя файла сокращено):

```text
use.ts(18,17): error TS2345: Argument of type '"/api/book/{book_id}"' is not assignable to parameter of type 'PathsWithMethod<paths, "get">'.
use.ts(19,61): error TS2561: Object literal may only specify known properties, but 'bookId' does not exist in type '{ book_id: number; }'. Did you mean to write 'book_id'?
use.ts(20,43): error TS2353: Object literal may only specify known properties, and 'name' does not exist in type '{ title: string; year?: number | null | undefined; } & {}'.
use.ts(21,9): error TS2322: Type 'string' is not assignable to type 'number'.
```

Все четыре ошибки пойманы до запуска. Последняя особенно ценна: строка `const total: number = data!.price + 1` в JavaScript тихо склеила бы строки и получила `"450.001"`, а TypeScript, зная, что цена — строка, отказался это компилировать.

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

Мы проверили оба варианта закрытия: с `NinjaAPI(docs_url=None)` адрес `/api/docs` отвечает 404, а `/api/openapi.json` по-прежнему работает — генератору типов он нужен. Чтобы спрятать и описание, добавляют `openapi_url=None`; тогда типы генерируют на машине разработчика или в CI, где документация включена.

## Частые ошибки
- **Забыли перегенерировать типы.** Бэкенд уже отдаёт `author_name`, а тип на фронтенде всё ещё знает `author`. Генерацию запускают после каждого изменения схем, а лучше — проверяют в CI, что файл типов не изменился.
- **Безликие имена схем.** Класс `Schema1` станет типом `components["schemas"]["Schema1"]`. Называйте схемы по смыслу: `BookIn`, `BookOut`.
- **Одинаковые имена схем в разных приложениях.** Мы объявили две разные схемы `BookOut` в двух модулях и отдали их двумя адресами. В описании осталась одна `BookOut`: вторая молча затёрла первую, и оба адреса ссылаются на неё. Тип первого адреса на фронтенде получился бы неверным. Давайте схемам уникальные имена: `BookOut` и `LoanBookOut`.
- **Типы, написанные руками рядом со сгенерированными.** Они расходятся первыми. Берите типы только из `schema.d.ts`.
- **Описание без строк документации.** Страница `/api/docs` без описаний — список имён функций; одна строка `"""..."""` делает её документацией.

:::think Почему типы генерируют из бэкенда, а не пишут руками на фронтенде?
Источник правды о том, что отдаёт API, — код бэкенда: схемы проверяют каждый ответ во время работы. Типы, написанные руками, — копия этой правды, а копии расходятся с оригиналом при первом же изменении, причём молча. Сгенерированные типы — та же правда, переведённая на другой язык: изменили схему, перегенерировали — и компилятор показал на фронтенде все места, которые нужно поправить.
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

```exercise
id: quiz-ts-optional
type: quiz
prompt: |
  В схеме `BookIn` есть поле `year: int | None = None`. Каким оно будет
  в типах TypeScript, которые сделает openapi-typescript?
options:
  - "year: number"
  - "year?: number | null"
  - "year: number | null"
  - "year?: string"
answer: 1
explain: |
  Значение по умолчанию делает поле необязательным — отсюда `?`. А `None` в
  типе разрешает `null`. Без `= None` поле было бы обязательным, но
  по-прежнему допускало бы `null`: `year: number | null`.
```

## Итог
- `/api/docs` — интерактивная документация, `/api/openapi.json` — машинное описание.
- `npx openapi-typescript .../openapi.json -o schema.d.ts` — типы TS из схем Python.
- Поле со значением по умолчанию становится необязательным (`year?`), `None` в типе даёт `| null`, `Decimal` — строку.
- Строка документации функции становится описанием операции, имя функции — частью `operationId`.
- openapi-fetch проверяет адреса, параметры и тела ещё при компиляции.
- Перегенерируйте типы после каждого изменения схем.

# Босс главы: API библиотеки {#boss}

Соберите API каталога целиком: роутер, схемы входа и ответа, коды ошибок и
вход для действия «взять книгу».

Здесь сходится вся глава. Прежде чем писать код, выпишите для себя адреса, методы и коды ответа каждого — как в таблице из урока про ошибки. Потом схемы: что клиент присылает и что получает. Проверяйте по частям: сначала список и одна книга, затем создание с ошибками проверки, в конце вход и «взять книгу».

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
