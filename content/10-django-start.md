---
id: django-start
number: 10
title: "Django: проект и путь запроса"
summary: Что Django даёт из коробки, как устроены проект и приложения, manage.py и settings.py, и как запрос проходит через urls.py во view и обратно.
part: course
---

С этой главы мы строим учебное приложение «Библиотека»: авторы, книги,
теги, выдачи. Каждая следующая глава про Django добавляет к нему новый слой —
модели, админку, API, пользователей, фоновые задачи.

Код с пометкой «Django» выполняется в настоящем Django прямо в браузере.
Чем такой мини-проект отличается от настоящего, расскажем во втором уроке.

# Что такое Django {#what-is-django}

## Зачем это
Понять, что вы получаете из коробки, — чтобы не писать руками то, что
в Django уже есть и давно отлажено.

## Как это устроено
Django — веб-фреймворк на Python с принципом «батарейки в комплекте»
(batteries included). В одной установке:

- **ORM** — работа с базой через классы Python вместо SQL, и **миграции**
  схемы базы;
- **админка** — готовая внутренняя панель для работы с данными;
- **пользователи**: регистрация, пароли, права, группы, сессии;
- **формы** и валидация данных;
- **шаблоны** для HTML и писем;
- защита от CSRF, XSS и SQL-инъекций, переводы, команды для терминала.

В мире Node всё это собирают из отдельных пакетов: Express даёт роутинг и
middleware, ORM берут Prisma или Drizzle, авторизацию — Passport или
Auth.js, админку — отдельный сервис или ничего. Next.js — в первую очередь
фреймворк для фронтенда; его route handlers хороши для небольшого API, но
базы, миграций и админки в нём нет.

Частая схема: фронтенд на React/Next.js рисует интерфейс, а **Django**
хранит данные, отдаёт их в виде JSON (API) и даёт админку для команды.
Так мы и будем строить «Библиотеку».

```vs
python: |
  # static
  # library/views.py
  from django.http import HttpResponse

  def hello(request):
      return HttpResponse("Привет из Django")

  # config/urls.py
  urlpatterns = [path("hello/", hello)]
js: |
  const express = require("express");
  const app = express();

  app.get("/hello/", (req, res) => {
    res.send("Привет из Express");
  });

  app.listen(8000);
note: |
  В Express адрес и обработчик пишут вместе. В Django они разделены:
  функция-обработчик (view) живёт в views.py, а таблица адресов — в urls.py.
  Сервер не запускают из кода — это делает команда manage.py runserver.
```

Django придерживается схемы **MVT**: Model (данные) — View (логика
обработки запроса) — Template (HTML). Слово «view» здесь значит не
«представление» в смысле React-компонента, а обработчик запроса — то, что
в других фреймворках зовут контроллером.

Вот настоящий Django в тренажёре: модель, таблица, запись и запрос.

```python django
from django.db import models
from django.http import HttpResponse
from django.urls import path
from django_lab import create_tables, client


class Book(models.Model):
    title = models.CharField(max_length=200)


create_tables(Book)
Book.objects.create(title="Дюна")
Book.objects.create(title="Солярис")


def book_count(request):
    return HttpResponse(f"Книг в библиотеке: {Book.objects.count()}")


response = client([path("count/", book_count)]).get("/count/")
print(response.status_code, response.content.decode())
```

```exercise
id: quiz-batteries
type: quiz
prompt: Что есть в Django из коробки, без сторонних пакетов?
options:
  - ORM и миграции базы данных
  - Админка для работы с данными
  - Пользователи, пароли и права
  - React-компоненты для фронтенда
  - Фоновые задачи по расписанию
answer: [0, 1, 2]
explain: |
  ORM, миграции, админка и пользователи — те самые «батарейки». Фронтенд
  на React пишут отдельно, а фоновые задачи добавляет отдельная библиотека
  (Celery), о ней будет отдельная глава.
```

```exercise
id: quiz-view
type: quiz
prompt: Что в Django называется view?
options:
  - Функция, которая принимает запрос и возвращает ответ
  - HTML-шаблон страницы
  - Компонент интерфейса, как в React
  - Таблица в базе данных
answer: 0
explain: |
  View в Django — обработчик запроса: получает `request`, возвращает
  `HttpResponse`. HTML-шаблон — это Template, таблица — Model.
```

## Итог
- Django — фреймворк «с батарейками»: ORM, миграции, админка, пользователи, формы, шаблоны.
- Частая схема: React/Next.js рисует интерфейс, а Django отдаёт JSON и даёт админку.
- View в Django — обработчик запроса, а не компонент интерфейса.

# Проект и приложения {#project-apps}

## Зачем это
Знать, где что лежит в Django-проекте и куда класть свой код.

## Как это устроено
В Django есть **проект** — настройки и главная таблица адресов — и
**приложения** (apps) — модули по темам: библиотека, пользователи, платежи.
У каждого приложения свои модели, views, админка и миграции.

```bash
python -m venv .venv
source .venv/bin/activate          # в Windows: .venv\Scripts\activate
pip install django
django-admin startproject config .  # точка: не создавать лишнюю вложенную папку
python manage.py startapp library
```

```text
project/
├── manage.py              # точка входа для команд
├── config/                # пакет проекта
│   ├── __init__.py
│   ├── settings.py        # настройки
│   ├── urls.py            # корневая таблица адресов
│   ├── asgi.py            # вход для ASGI-сервера (uvicorn)
│   └── wsgi.py            # вход для WSGI-сервера (gunicorn)
└── library/               # приложение «Библиотека»
    ├── __init__.py
    ├── admin.py           # настройка админки
    ├── apps.py            # описание приложения
    ├── migrations/        # миграции — их генерирует Django
    │   └── __init__.py
    ├── models.py          # модели (таблицы)
    ├── tests.py           # тесты
    └── views.py           # обработчики запросов
```

Файл `library/urls.py` `startapp` не создаёт — его добавляют руками, когда
появляются адреса. Новое приложение нужно **подключить** в настройках:

```python static
# config/settings.py
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "library",                     # приложение «Библиотека»
]
```

```vs
python: |
  # static
  # config/settings.py — приложение установлено
  INSTALLED_APPS = [..., "library"]

  # config/urls.py — его адреса подключены
  urlpatterns = [path("api/books/", include("library.urls"))]
js: |
  // Express: модуль — это роутер, его подключают одной строкой
  const booksRouter = require("./library/routes");
  app.use("/api/books", booksRouter);
note: |
  В Express модуль — просто роутер. В Django приложение подключается
  в двух местах: INSTALLED_APPS говорит Django «здесь есть модели, админка,
  миграции», а include() в urls.py — «вот его адреса». Модели забытого
  в INSTALLED_APPS приложения Django не увидит, и миграций для них не будет.
```

Таблицы в базе Django называет по схеме `<приложение>_<модель>`: модель
`Book` из приложения `library` живёт в таблице `library_book`.

:::note Приложение lab в тренажёре
В настоящем проекте код «Библиотеки» лежал бы в приложении `library`. В
тренажёре его роль играет приложение `lab`: код задачи выполняется так,
будто это файл `lab/models.py`. Поэтому таблицы здесь называются `lab_book`,
а не `library_book`. Ещё три отличия:

- нет `manage.py` и миграций — таблицы создаёт `create_tables(Book, Author)`;
- база пустая перед каждым запуском;
- адреса передаются прямо из кода: `client(urlpatterns).get("/books/")`.

Всё остальное — настоящий Django 6.1.
:::

```exercise
id: predict-app-label
type: predict
django: true
prompt: Что напечатает код в тренажёре?
code: |
  from django.db import models


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)


  print(Book._meta.app_label)
  print(Book._meta.db_table)
  print(Author._meta.label)
answer: |
  lab
  lab_book
  lab.Author
explain: |
  Модели принадлежат приложению, в котором объявлены. В тренажёре это
  `lab`, поэтому таблица — `lab_book`. В настоящем проекте было бы
  `library` и `library_book`.
```

```exercise
id: order-new-app
type: order
prompt: Расставьте по порядку шаги, чтобы новое приложение заработало в проекте.
items:
  - python manage.py startapp library
  - Добавить "library" в INSTALLED_APPS
  - Описать модели в library/models.py
  - python manage.py makemigrations
  - python manage.py migrate
  - python manage.py runserver
explain: |
  Сначала приложение создают и подключают, иначе Django не увидит его модели.
  Потом описывают модели, генерируют миграцию и применяют её к базе — и
  только после этого запускают сервер.
```

## Итог
- Проект — настройки и корневые адреса; приложения — модули по темам.
- `startproject config .` и `startapp library` создают каркас, `urls.py` приложения добавляют руками.
- Новое приложение подключают в `INSTALLED_APPS`.
- В тренажёре приложение называется `lab`, в настоящем проекте — `library`.

# manage.py: команды проекта {#manage}

## Зачем это
Всё обслуживание проекта — сервер, миграции, консоль, пользователи —
делается через одну точку входа.

## Как это устроено
`manage.py` — небольшой скрипт: он говорит Django, где настройки, и
передаёт ему команду из терминала.

```python static
# manage.py (сокращённо)
import os
import sys

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
from django.core.management import execute_from_command_line
execute_from_command_line(sys.argv)
```

Главные команды:

| Команда | Что делает |
|---|---|
| `runserver` | сервер для разработки, перезапускается при правке кода |
| `makemigrations` | сравнивает модели с миграциями и пишет **файлы** новых миграций; базу не трогает |
| `migrate` | применяет миграции к **базе**: создаёт и меняет таблицы |
| `shell` | консоль Python с настроенным Django — можно делать запросы к базе |
| `createsuperuser` | создаёт пользователя с полным доступом к админке |
| `startapp` | создаёт новое приложение |
| `showmigrations` | какие миграции применены, а какие нет |
| `check` | проверяет проект на типичные ошибки настройки |

```text
$ python manage.py runserver
Watching for file changes with StatReloader
Performing system checks...

System check identified no issues (0 silenced).
December 12, 2026 - 10:00:00
Django version 6.1.4, using settings 'config.settings'
Starting WSGI development server at http://127.0.0.1:8000/
Quit the server with CONTROL-C.
```

```text
$ python manage.py makemigrations
Migrations for 'library':
  library/migrations/0001_initial.py
    + Create model Author
    + Create model Book

$ python manage.py migrate
Operations to perform:
  Apply all migrations: admin, auth, contenttypes, library, sessions
Running migrations:
  Applying library.0001_initial... OK
```

`shell` в Django 6 сам импортирует все модели — можно сразу писать
`Book.objects.count()`. `createsuperuser` спросит имя, почту и пароль.

```vs
python: |
  # static
  # manage.py: команды встроены в Django и приложения
  # python manage.py runserver
  # python manage.py migrate
  # python manage.py createsuperuser
  os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
  execute_from_command_line(sys.argv)
js: |
  // package.json: команды — это имена для shell-строк
  {
    "scripts": {
      "dev": "next dev",
      "db:migrate": "prisma migrate dev"
    }
  }
note: |
  npm-скрипты — ярлыки для команд разных инструментов. В Django команды
  встроены во фреймворк и в приложения: каждое приложение может добавить
  свои (так auth добавляет createsuperuser), и все они работают
  с настройками проекта.
```

:::trap Не та консоль
`Couldn't import Django` — почти всегда вы забыли включить виртуальное
окружение (`source .venv/bin/activate`). А `no such table: library_book` —
забыли `migrate` после `makemigrations`.
:::

`runserver` — только для разработки. На боевом сервере Django запускают
через gunicorn или uvicorn (для них и нужны `wsgi.py` и `asgi.py`).

```exercise
id: quiz-new-field
type: quiz
prompt: |
  Вы добавили в модель `Book` новое поле `pages`. Что нужно выполнить, чтобы
  колонка появилась в базе?
options:
  - "`makemigrations`, затем `migrate`"
  - "Только `migrate`"
  - "Только `makemigrations`"
  - "Перезапустить `runserver` — он применит изменения сам"
answer: 0
explain: |
  `makemigrations` записывает изменение моделей в файл миграции, `migrate`
  выполняет этот файл в базе. Без первого шага `migrate` нечего применять,
  без второго — колонки в базе так и не будет.
```

```exercise
id: quiz-db-commands
type: quiz
prompt: Какие из этих команд сами по себе меняют данные или схему в базе?
options:
  - "`migrate`"
  - "`makemigrations`"
  - "`createsuperuser`"
  - "`runserver`"
answer: [0, 2]
explain: |
  `migrate` меняет схему, `createsuperuser` добавляет строку в таблицу
  пользователей. `makemigrations` только пишет файлы в `migrations/`, а
  `runserver` запускает сервер, ничего не меняя.
```

## Итог
- `manage.py` — единая точка входа: сервер, миграции, консоль, пользователи.
- `makemigrations` пишет файлы миграций, `migrate` применяет их к базе.
- `shell` — консоль с Django, `createsuperuser` — вход в админку.
- `runserver` — только для разработки.

# settings.py и секреты {#settings}

## Зачем это
Настройки решают, к какой базе подключаться, какие приложения работают и
насколько подробно показывать ошибки. Ошибка здесь — это утечка данных
или сломанный продакшен.

## Как это устроено
`settings.py` — обычный модуль Python: настройки — переменные с именами
заглавными буквами. Главные:

```python static
# config/settings.py (фрагмент)
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = "django-insecure-..."   # так генерирует startproject — только для начала
DEBUG = True
ALLOWED_HOSTS = []

INSTALLED_APPS = [...]

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }
}

TIME_ZONE = "UTC"
USE_TZ = True
```

- `INSTALLED_APPS` — какие приложения подключены.
- `DATABASES` — к какой базе подключаться. Из коробки SQLite-файл; в
  боевых проектах обычно PostgreSQL.
- `DEBUG` — режим разработки: подробные страницы ошибок с кодом и
  настройками. На боевом сервере — **только** `False`.
- `SECRET_KEY` — ключ, которым Django подписывает сессии, CSRF-токены и
  ссылки сброса пароля. Знающий ключ может подделать вход.
- `ALLOWED_HOSTS` — с какими доменами сервер согласен работать при
  `DEBUG = False`.

Код из любого места проекта читает настройки так:

```python django
from django.conf import settings

print(settings.DEBUG)
print(settings.TIME_ZONE, settings.USE_TZ)
print(settings.INSTALLED_APPS[-1])
print(settings.DATABASES["default"]["ENGINE"])
```

**Секреты — в переменных окружения**, а не в коде. Код лежит в git, его
видят все разработчики и CI; ключи и пароли — нет. Локально их держат в файле
`.env`, который добавлен в `.gitignore`, а на сервере задают в окружении.

```text
# .env — не коммитится
DJANGO_SECRET_KEY=длинная-случайная-строка
DJANGO_DEBUG=1
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
```

```python static
# config/settings.py
import os

SECRET_KEY = os.environ["DJANGO_SECRET_KEY"]       # нет переменной — проект не стартует
DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"
ALLOWED_HOSTS = os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost").split(",")
```

```vs
python: |
  import os

  os.environ["DJANGO_DEBUG"] = "0"
  DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"
  print(DEBUG)
js: |
  process.env.DEBUG = "0";
  const DEBUG = process.env.DEBUG === "1";
  console.log(DEBUG);
note: |
  Как и в Node, переменные окружения — всегда строки. os.environ.get(...)
  возвращает None, если переменной нет (аналог undefined), а os.environ[...]
  бросает KeyError — удобно для обязательных секретов: проект не запустится
  без ключа.
```

:::trap Строка «0» — истина
`DEBUG = os.environ.get("DJANGO_DEBUG", False)` при `DJANGO_DEBUG=0` даст
строку `"0"`, а непустая строка истинна. Сервер молча окажется в режиме
отладки. Сравнивайте явно: `== "1"`.
:::

```exercise
id: quiz-secret-key
type: quiz
prompt: Почему `SECRET_KEY` не хранят в репозитории?
options:
  - "Им подписываются сессии и ссылки сброса пароля: зная ключ, можно подделать вход"
  - Им зашифрованы пароли пользователей в базе
  - Без него не запустится runserver
  - Django запрещает коммитить settings.py
answer: 0
explain: |
  `SECRET_KEY` подписывает данные, которым Django потом доверяет: сессии,
  CSRF-токены, ссылки сброса пароля. Пароли им не шифруются — они хранятся
  как хеши с солью. Но утечка ключа всё равно позволяет подделать вход.
```

```exercise
id: fix-read-settings
type: fix
title: Настройки из окружения
prompt: |
  Функция `read_settings(env)` собирает настройки из словаря переменных
  окружения (в проекте туда передают `os.environ`). В ней три ошибки:

  1. `DEBUG` должен быть `True` только для значений `"1"`, `"true"`, `"yes"`
     (в любом регистре), иначе — `False`. Сейчас при `DJANGO_DEBUG=0` он истинный.
  2. `ALLOWED_HOSTS` должен быть списком строк без пробелов по краям:
     `"localhost, api.example.com"` → `["localhost", "api.example.com"]`.
     По умолчанию — `["localhost"]`.
  3. Если `DJANGO_SECRET_KEY` не задан, функция должна бросать `KeyError`,
     а не подставлять ключ по умолчанию.
starter: |
  def read_settings(env):
      return {
          "DEBUG": env.get("DJANGO_DEBUG", False),
          "ALLOWED_HOSTS": env.get("DJANGO_ALLOWED_HOSTS", "localhost"),
          "SECRET_KEY": env.get("DJANGO_SECRET_KEY", "dev-secret"),
      }
solution: |
  def read_settings(env):
      debug = env.get("DJANGO_DEBUG", "0").strip().lower() in ("1", "true", "yes")
      hosts = env.get("DJANGO_ALLOWED_HOSTS", "localhost").split(",")
      return {
          "DEBUG": debug,
          "ALLOWED_HOSTS": [host.strip() for host in hosts if host.strip()],
          "SECRET_KEY": env["DJANGO_SECRET_KEY"],
      }
check: |
  base = {"DJANGO_SECRET_KEY": "s3cr3t"}
  for value, expected in [("1", True), ("True", True), ("yes", True), ("0", False), ("false", False), ("", False)]:
      result = read_settings({**base, "DJANGO_DEBUG": value})["DEBUG"]
      assert result is expected, f"DJANGO_DEBUG={value!r}: ожидали DEBUG={expected}, получили {result!r}"
  result = read_settings(base)["DEBUG"]
  assert result is False, f"Без DJANGO_DEBUG ожидали DEBUG=False, получили {result!r}"
  hosts = read_settings({**base, "DJANGO_ALLOWED_HOSTS": "localhost, api.example.com"})["ALLOWED_HOSTS"]
  assert hosts == ["localhost", "api.example.com"], f"Ожидали ['localhost', 'api.example.com'], получили {hosts!r}"
  hosts = read_settings(base)["ALLOWED_HOSTS"]
  assert hosts == ["localhost"], f"По умолчанию ожидали ['localhost'], получили {hosts!r}"
  assert read_settings(base)["SECRET_KEY"] == "s3cr3t", "SECRET_KEY должен браться из DJANGO_SECRET_KEY."
  try:
      read_settings({"DJANGO_DEBUG": "1"})
  except KeyError:
      pass
  else:
      raise AssertionError("Без DJANGO_SECRET_KEY функция должна бросать KeyError.")
hints:
  - "Для `DEBUG` сравните строку с допустимыми значениями: `value.lower() in (\"1\", \"true\", \"yes\")`."
  - "Для хостов: `split(\",\")`, а потом `strip()` для каждого — удобно генератором списка."
  - "Обязательный ключ читайте через квадратные скобки: `env[\"DJANGO_SECRET_KEY\"]` — без ключа будет `KeyError`."
explain: |
  Значения окружения — строки, поэтому `DEBUG` получается только явным
  сравнением. `split(",")` превращает строку в список, `strip()` убирает
  пробелы. Квадратные скобки вместо `get` делают секрет обязательным:
  проект упадёт при старте, а не будет тихо работать с ключом из кода.
```

## Итог
- `settings.py` — обычный модуль Python; читают его через `django.conf.settings`.
- `DEBUG = False` на боевом сервере, `ALLOWED_HOSTS` — список доменов.
- Секреты — в переменных окружения и `.env`, который не попадает в git.
- Значения окружения — строки: `"0"` истинна, сравнивайте явно.

# Путь запроса: urls.py → view → HttpResponse {#request-path}

## Зачем это
Понимать, как запрос от браузера или Next.js доходит до вашего кода и как
ответ возвращается обратно, — основа всей работы с Django.

## Как это устроено
1. Запрос приходит на сервер, Django превращает его в объект `HttpRequest`.
2. Запрос проходит через middleware — промежуточные слои (сессии,
   авторизация, CSRF), как `app.use(...)` в Express.
3. Django берёт таблицу адресов из `ROOT_URLCONF` (`config/urls.py`) и
   идёт по `urlpatterns` **сверху вниз**. Первый подходящий `path()` побеждает.
4. Django вызывает view, передавая ей `request`.
5. View возвращает `HttpResponse`, он идёт обратно через middleware к клиенту.

```python django
from django.http import HttpResponse
from django.urls import path
from django_lab import client


def hello(request):
    return HttpResponse("Добро пожаловать в библиотеку")


urlpatterns = [
    path("hello/", hello),
]

response = client(urlpatterns).get("/hello/")
print(response.status_code)
print(response["Content-Type"])
print(response.content.decode())
```

```walk
- code: |
    def hello(request):
        return HttpResponse("Добро пожаловать в библиотеку")
  note: View — обычная функция. Первый параметр — запрос (HttpRequest), вернуть нужно ответ (HttpResponse).
- code: |
    urlpatterns = [
        path("hello/", hello),
    ]
  note: Таблица адресов — список path(). Адрес пишется без ведущего слеша, но с завершающим.
- code: client(urlpatterns).get("/hello/")
  note: В тренажёре client() — тестовый клиент Django. Он отправляет запрос так, будто это браузер, и возвращает ответ.
- code: response.content.decode()
  note: content — тело ответа в байтах (bytes). decode() превращает байты в строку.
```

```vs
python: |
  # static
  # library/views.py
  def hello(request):
      return HttpResponse("Добро пожаловать")

  # config/urls.py
  urlpatterns = [
      path("hello/", hello),
  ]
js: |
  // Next.js App Router: app/hello/route.ts
  export async function GET(request: Request) {
    return new Response("Добро пожаловать");
  }
note: |
  В Next адрес задаёт путь к файлу route.ts, а метод — имя экспортируемой
  функции. В Django адрес задаётся явно в urls.py, а одна view по умолчанию
  принимает любой метод — проверять его, если нужно, приходится самим
  (об этом через урок).
```

В настоящем проекте views лежат в `library/views.py`, адреса приложения — в
`library/urls.py`, а корневой `config/urls.py` подключает их через
`include()` (следующий урок).

:::trap Завершающий слеш
Django-адреса принято писать со слешем на конце: `"hello/"`. Если прийти
на `/hello`, Django ответит перенаправлением 301 на `/hello/` (настройка
`APPEND_SLASH`). Для GET это незаметно, а POST при перенаправлении теряет
тело — и Django в режиме DEBUG прямо скажет об этом ошибкой. Следите, чтобы
фронтенд вызывал адреса со слешем.
:::

```exercise
id: predict-slash
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.http import HttpResponse
  from django.urls import path
  from django_lab import client


  def hello(request):
      return HttpResponse("Привет")


  c = client([path("hello/", hello)])
  print(c.get("/hello/").status_code)
  response = c.get("/hello")
  print(response.status_code, response["Location"])
  print(c.get("/bye/").status_code)
answer: |
  200
  301 /hello/
  404
explain: |
  `/hello/` совпал с адресом — 200. На `/hello` без слеша Django
  перенаправляет (301) на адрес со слешем. Для `/bye/` подходящего `path()`
  нет — 404.
```

```exercise
id: order-request-path
type: order
prompt: Расставьте по порядку путь запроса в Django.
items:
  - Браузер или Next.js отправляет запрос
  - Запрос проходит через middleware
  - Django идёт по urlpatterns сверху вниз и находит первый подходящий path()
  - Вызывается view с объектом request
  - View возвращает HttpResponse
  - Ответ через middleware уходит клиенту
explain: |
  Middleware оборачивает весь путь: обрабатывает запрос до view и ответ
  после. Между ними — поиск адреса в urlpatterns и вызов view.
```

```exercise
id: first-views
type: code
title: Первые views
django: true
prompt: |
  Напишите две views и таблицу адресов `urlpatterns`:

  - `about` по адресу `about/` отвечает текстом `Библиотека открыта с 10:00 до 20:00`;
  - `health` по адресу `health/` отвечает текстом `ok`.
starter: |
  from django.http import HttpResponse
  from django.urls import path


  def about(request):
      ...


  def health(request):
      ...


  urlpatterns = []
solution: |
  from django.http import HttpResponse
  from django.urls import path


  def about(request):
      return HttpResponse("Библиотека открыта с 10:00 до 20:00")


  def health(request):
      return HttpResponse("ok")


  urlpatterns = [
      path("about/", about),
      path("health/", health),
  ]
check: |
  from django_lab import client
  c = client(urlpatterns)
  r = c.get("/about/")
  assert r.status_code == 200, f"GET /about/: ожидали статус 200, получили {r.status_code}. Есть ли path(\"about/\", about) в urlpatterns?"
  text = r.content.decode()
  assert text == "Библиотека открыта с 10:00 до 20:00", f"GET /about/: ожидали «Библиотека открыта с 10:00 до 20:00», получили «{text}»"
  r = c.get("/health/")
  assert r.status_code == 200, f"GET /health/: ожидали статус 200, получили {r.status_code}"
  assert r.content.decode() == "ok", f"GET /health/: ожидали «ok», получили «{r.content.decode()}»"
hints:
  - "View должна вернуть `HttpResponse` с текстом."
  - "В `urlpatterns` нужны два `path()`: адрес без ведущего слеша и сама функция, без скобок."
  - "`urlpatterns = [path(\"about/\", about), path(\"health/\", health)]`."
explain: |
  Django находит в `urlpatterns` адрес и вызывает связанную с ним функцию.
  Функцию передают в `path()` без скобок: вызывать её будет Django, когда
  придёт запрос.
```

## Итог
- Запрос: middleware → `urlpatterns` сверху вниз → view → `HttpResponse` → middleware.
- View — функция `(request) -> HttpResponse`, адреса — список `path()`.
- Адреса пишутся без ведущего и с завершающим слешем.
- В тренажёре запрос отправляет `client(urlpatterns).get(...)`.

# Параметры в адресе и include() {#path-params}

## Зачем это
У каждой книги свой адрес: `/api/books/5/`. Нужно достать из адреса номер,
а адреса приложений держать каждое в своём файле.

## Как это устроено
Часть адреса в угловых скобках — параметр. Перед двоеточием — **конвертер**:
он проверяет формат и превращает текст в нужный тип. View получает параметр
именованным аргументом.

```python django
from django.http import HttpResponse
from django.urls import path
from django_lab import client


def book_detail(request, pk):
    return HttpResponse(f"Книга №{pk}, тип: {type(pk).__name__}")


c = client([path("books/<int:pk>/", book_detail)])
print(c.get("/books/5/").content.decode())
print(c.get("/books/abc/").status_code)
```

| Конвертер | Что подходит | Что получит view |
|---|---|---|
| `<int:pk>` | цифры: `5`, `042` | `int` |
| `<str:name>` | всё, кроме `/` (так по умолчанию) | `str` |
| `<slug:slug>` | латиница, цифры, `-`, `_` | `str` |
| `<uuid:id>` | UUID | `uuid.UUID` |
| `<path:rest>` | всё, включая `/` | `str` |

Если конвертер не подошёл (`/books/abc/`), этот `path()` просто не
совпадает — view не вызывается, Django ищет дальше и в итоге отвечает 404.

```vs
python: |
  # static
  def book_detail(request, pk):
      # pk — уже int
      ...

  urlpatterns = [path("books/<int:pk>/", book_detail)]
js: |
  app.get("/books/:id", (req, res) => {
    const id = Number(req.params.id); // строка — переводим сами
    if (Number.isNaN(id)) return res.status(404).end();
    // ...
  });
note: |
  В Express параметры всегда строки, проверять и переводить их приходится
  в обработчике. В Django это делает конвертер: во view приходит уже int,
  а неподходящий адрес до неё не доходит.
```

**include()** собирает адреса по приложениям. В приложении — свой `urls.py`,
корневой подключает его под общим префиксом:

```python static
# library/urls.py
from django.urls import path
from . import views

urlpatterns = [
    path("", views.book_list, name="book-list"),               # /api/books/
    path("<int:pk>/", views.book_detail, name="book-detail"),  # /api/books/5/
]

# config/urls.py
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/books/", include("library.urls")),
]
```

Django отрезает совпавший префикс `api/books/` и ищет остаток в
`library/urls.py`. В тренажёре вместо строки `"library.urls"` в `include()`
можно передать список адресов.

`name=` даёт адресу имя, а `reverse("book-detail", args=[5])` строит по нему
путь `/api/books/5/`. Так адреса не приходится собирать из строк руками.

```exercise
id: fill-include
type: fill
title: Адреса книг
django: true
prompt: |
  Заполните пропуски `___`: адрес книги должен принимать целое число `pk`,
  а адреса книг — подключаться под префиксом `api/books/`.
starter: |
  from django.http import HttpResponse
  from django.urls import include, path


  def book_list(request):
      return HttpResponse("Все книги")


  def book_detail(request, pk):
      return HttpResponse(f"Книга №{pk}, следующая — №{pk + 1}")


  book_urls = [
      path("", book_list),
      path("___/", book_detail),
  ]

  urlpatterns = [
      path("api/books/", ___(book_urls)),
  ]
solution: |
  from django.http import HttpResponse
  from django.urls import include, path


  def book_list(request):
      return HttpResponse("Все книги")


  def book_detail(request, pk):
      return HttpResponse(f"Книга №{pk}, следующая — №{pk + 1}")


  book_urls = [
      path("", book_list),
      path("<int:pk>/", book_detail),
  ]

  urlpatterns = [
      path("api/books/", include(book_urls)),
  ]
check: |
  from django_lab import client
  c = client(urlpatterns)
  r = c.get("/api/books/")
  assert r.status_code == 200 and r.content.decode() == "Все книги", f"GET /api/books/ должен вернуть «Все книги», получили {r.status_code}"
  r = c.get("/api/books/7/")
  assert r.status_code == 200, f"GET /api/books/7/: ожидали 200, получили {r.status_code}"
  text = r.content.decode()
  assert text == "Книга №7, следующая — №8", f"Ожидали «Книга №7, следующая — №8», получили «{text}». pk должен приходить числом."
  r = c.get("/api/books/abc/")
  assert r.status_code == 404, f"GET /api/books/abc/: ожидали 404, получили {r.status_code}"
hints:
  - "Параметр пишется в угловых скобках, перед двоеточием — конвертер."
  - "Целое число — конвертер `int`, а имя параметра должно совпадать с аргументом view: `pk`."
  - "`path(\"<int:pk>/\", book_detail)` и `path(\"api/books/\", include(book_urls))`."
explain: |
  `<int:pk>` пропускает только цифры и передаёт во view число — поэтому
  `pk + 1` работает. `include()` подключает список адресов под общим
  префиксом `api/books/`.
```

```exercise
id: predict-first-match
type: predict
django: true
prompt: Порядок адресов важен. Что напечатает код?
code: |
  from django.http import HttpResponse
  from django.urls import path
  from django_lab import client


  def by_title(request, title):
      return HttpResponse(f"Ищем книгу «{title}»")


  def new_book(request):
      return HttpResponse("Форма новой книги")


  c = client([
      path("books/<str:title>/", by_title),
      path("books/new/", new_book),
  ])
  print(c.get("/books/new/").content.decode())
  print(c.get("/books/dune/").content.decode())
answer: |
  Ищем книгу «new»
  Ищем книгу «dune»
explain: |
  Django берёт первый подходящий `path()`. `<str:title>` подходит и к `new`,
  поэтому до `books/new/` дело не доходит. Конкретные адреса ставят выше
  общих.
```

## Итог
- `<int:pk>` — параметр с конвертером: формат проверен, тип приведён.
- Неподходящий конвертер — `path()` не совпал, в итоге 404.
- `include()` подключает адреса приложения под префиксом.
- Первый подходящий `path()` побеждает: конкретные адреса — выше общих.

# JSON, request.GET и request.method {#json}

## Зачем это
Фронтенд на Next.js ждёт от Django JSON, а не HTML. Нужно уметь отдавать
JSON и читать из запроса параметры и метод.

## Как это устроено
`JsonResponse` превращает словарь в JSON и ставит заголовок
`Content-Type: application/json`. Объект запроса даёт:

- `request.method` — `"GET"`, `"POST"`…;
- `request.GET` — параметры из строки запроса (`?q=дюна&page=2`), похож на словарь;
- `request.body` — тело запроса в байтах (для JSON — `json.loads(request.body)`).

```python django
from django.http import JsonResponse
from django.urls import path
from django_lab import client


def search(request):
    q = request.GET.get("q", "")
    page = int(request.GET.get("page", "1"))
    tags = request.GET.getlist("tag")
    return JsonResponse({"method": request.method, "q": q, "page": page, "tags": tags})


c = client([path("search/", search)])
print(c.get("/search/", {"q": "дюна", "page": 2, "tag": ["fantasy", "classic"]}).json())
print(c.get("/search/").json())
```

`JsonResponse(..., status=201)` задаёт статус. Список вместо словаря
передают с `safe=False`: по умолчанию Django принимает только словарь.

```vs
python: |
  # static
  def search(request):
      q = request.GET.get("q", "")
      return JsonResponse({"q": q})
js: |
  // app/api/search/route.ts
  export async function GET(request: NextRequest) {
    const q = request.nextUrl.searchParams.get("q") ?? "";
    return NextResponse.json({ q });
  }
note: |
  request.GET — аналог searchParams. Вместо ?? "" в Python второй аргумент
  get(): значение, если параметра нет. Название GET историческое: это
  параметры строки запроса, они есть и у POST-запроса.
```

Ограничить методы помогают декораторы: `@require_GET`, `@require_POST`,
`@require_http_methods(["GET", "POST"])`. На неподходящий метод Django сам
ответит **405 Method Not Allowed**.

```python django
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_GET
from django_lab import client


@require_GET
def book_list(request):
    return JsonResponse([{"title": "Дюна"}], safe=False)


c = client([path("books/", book_list)])
print(c.get("/books/").json())
print(c.post("/books/").status_code)
```

:::trap Параметры — всегда строки
`request.GET.get("page")` для `?page=2` вернёт строку `"2"`. Если нужно
число — `int(...)`. Но `int("abc")` бросит `ValueError`, и без обработки
пользователь получит 500. Неверный ввод — это 400 с понятным сообщением.
:::

:::trap JsonResponse и список
`JsonResponse([1, 2])` бросит `TypeError`: Django по умолчанию принимает
только словари (когда-то JSON-массив на верхнем уровне был небезопасен).
Либо `safe=False`, либо оберните список: `{"results": [...]}` — так проще
и добавить поле `count`.
:::

```exercise
id: quiz-get-string
type: quiz
prompt: |
  Запрос пришёл на `/books/?page=2`. Что вернёт `request.GET.get("page", 1)`?
options:
  - "Строку `\"2\"`"
  - "Число `2`"
  - "Число `1` — значение по умолчанию"
  - "`None`"
answer: 0
explain: |
  Параметр есть, поэтому значение по умолчанию не используется. А всё, что
  приходит в адресе, — строки. Число нужно получать самим: `int(...)`.
```

```exercise
id: search-view
type: code
title: Поиск по каталогу
django: true
prompt: |
  Напишите view `book_search` по адресу `api/books/`, которая ищет в списке
  `BOOKS` и отвечает JSON вида `{"count": 2, "results": [...]}`:

  - `q` — часть названия без учёта регистра (`?q=дюн` найдёт «Дюна» и
    «Дети Дюны»); нет параметра — подходят все книги;
  - `year_from` — необязательный год: только книги с `year >= year_from`;
  - если `year_from` не число — статус 400 и `{"error": "year_from должен быть числом"}`;
  - только метод GET; на POST Django должен ответить 405.

  Книги в `results` — словари из `BOOKS` в том же порядке.
starter: |
  from django.http import JsonResponse
  from django.urls import path
  from django.views.decorators.http import require_GET

  BOOKS = [
      {"id": 1, "title": "Дюна", "year": 1965},
      {"id": 2, "title": "Солярис", "year": 1961},
      {"id": 3, "title": "Пикник на обочине", "year": 1972},
      {"id": 4, "title": "Дети Дюны", "year": 1976},
  ]


  def book_search(request):
      ...


  urlpatterns = [
      path("api/books/", book_search),
  ]
solution: |
  from django.http import JsonResponse
  from django.urls import path
  from django.views.decorators.http import require_GET

  BOOKS = [
      {"id": 1, "title": "Дюна", "year": 1965},
      {"id": 2, "title": "Солярис", "year": 1961},
      {"id": 3, "title": "Пикник на обочине", "year": 1972},
      {"id": 4, "title": "Дети Дюны", "year": 1976},
  ]


  @require_GET
  def book_search(request):
      q = request.GET.get("q", "").lower()
      results = [book for book in BOOKS if q in book["title"].lower()]
      year_from = request.GET.get("year_from")
      if year_from is not None:
          if not year_from.isdigit():
              return JsonResponse({"error": "year_from должен быть числом"}, status=400)
          results = [book for book in results if book["year"] >= int(year_from)]
      return JsonResponse({"count": len(results), "results": results})


  urlpatterns = [
      path("api/books/", book_search),
  ]
check: |
  from django_lab import client
  c = client(urlpatterns)

  def titles(params):
      r = c.get("/api/books/", params)
      assert r.status_code == 200, f"GET /api/books/ с {params}: ожидали 200, получили {r.status_code}"
      assert r["Content-Type"] == "application/json", "Ответ должен быть JSON: используйте JsonResponse."
      data = r.json()
      assert "count" in data and "results" in data, f"Ожидали ключи count и results, получили {data!r}"
      found = [book["title"] for book in data["results"]]
      assert data["count"] == len(found), f"count ({data['count']}) не совпадает с числом книг в results ({len(found)})"
      return found

  got = titles({})
  assert got == ["Дюна", "Солярис", "Пикник на обочине", "Дети Дюны"], f"Без параметров ожидали все 4 книги по порядку, получили {got}"
  got = titles({"q": "дюн"})
  assert got == ["Дюна", "Дети Дюны"], f"?q=дюн: ожидали ['Дюна', 'Дети Дюны'], получили {got}"
  got = titles({"q": "СОЛ"})
  assert got == ["Солярис"], f"?q=СОЛ: поиск без учёта регистра должен найти «Солярис», получили {got}"
  got = titles({"year_from": "1970"})
  assert got == ["Пикник на обочине", "Дети Дюны"], f"?year_from=1970: ожидали книги с 1970 года, получили {got}"
  got = titles({"q": "дюн", "year_from": "1970"})
  assert got == ["Дети Дюны"], f"?q=дюн&year_from=1970: ожидали ['Дети Дюны'], получили {got}"
  got = titles({"year_from": "1965"})
  assert "Дюна" in got, "?year_from=1965: книга 1965 года тоже подходит (year >= year_from)."
  r = c.get("/api/books/", {"year_from": "давно"})
  assert r.status_code == 400, f"?year_from=давно: ожидали статус 400, получили {r.status_code}"
  assert r.json() == {"error": "year_from должен быть числом"}, f"Ожидали ошибку {{'error': 'year_from должен быть числом'}}, получили {r.json()!r}"
  r = c.post("/api/books/")
  assert r.status_code == 405, f"POST /api/books/: ожидали 405, получили {r.status_code}. Подойдёт декоратор @require_GET."
hints:
  - "Начните с `q`: `request.GET.get(\"q\", \"\").lower()` и генератор списка с условием `q in book[\"title\"].lower()`."
  - "`year_from`: если параметр есть (не `None`), проверьте `.isdigit()`; не число — верните `JsonResponse(..., status=400)`."
  - "Над функцией — `@require_GET`, в конце — `return JsonResponse({\"count\": len(results), \"results\": results})`."
explain: |
  Параметры строки запроса приходят строками, поэтому год сначала
  проверяется и только потом превращается в число. Пустая строка входит
  в любую строку, так что без `q` подходят все книги. `@require_GET`
  отвечает 405 на остальные методы, не заходя в view.
```

## Итог
- `JsonResponse(dict, status=...)` — ответ в JSON; список — с `safe=False` или внутри словаря.
- `request.GET.get("q", "")` — параметры строки запроса, всегда строки; `getlist` — для повторяющихся.
- `request.method` и декораторы `@require_GET` / `@require_http_methods` — 405 на чужой метод.
- Неверный ввод — 400 с понятным сообщением, а не 500.

# 404: Http404 и get_object_or_404 {#not-found}

## Зачем это
Запросили книгу, которой нет, — клиент должен получить 404, а не «сервер
упал». Это разница между понятным ответом и ошибкой в логах.

## Как это устроено
Немного забежим вперёд — в следующей главе модели разберём подробно. Пока
достаточно знать: `Book.objects.get(pk=5)` достаёт одну запись или бросает
исключение `Book.DoesNotExist`.

Если исключение вылетело из view и никто его не поймал, Django отвечает
**500**. Чтобы ответить 404, бросают `Http404` — или пользуются сокращением
`get_object_or_404`, которое делает `get()` и превращает `DoesNotExist`
в `Http404`.

```python django
from django.db import models
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404
from django.urls import path
from django_lab import client, create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)


create_tables(Book)
dune = Book.objects.create(title="Дюна")


def broken_detail(request, pk):
    book = Book.objects.get(pk=pk)          # нет книги — DoesNotExist — 500
    return JsonResponse({"title": book.title})


def book_detail(request, pk):
    book = get_object_or_404(Book, pk=pk)   # нет книги — 404
    return JsonResponse({"title": book.title})


# raise_request_exception=False: показать ответ 500, а не исключение
c = client([
    path("broken/<int:pk>/", broken_detail),
    path("books/<int:pk>/", book_detail),
], raise_request_exception=False)

print(c.get(f"/books/{dune.pk}/").json())
print(c.get("/books/999/").status_code)
print(c.get("/broken/999/").status_code)
```

`Http404` можно бросить и самому: `raise Http404("Книга снята с выдачи")`.

В тренажёре тестовый клиент по умолчанию пробрасывает исключение из view
прямо в ваш код — так проще отлаживать. Параметр
`raise_request_exception=False` показывает то, что увидел бы браузер.

```vs
python: |
  # static
  def book_detail(request, pk):
      book = get_object_or_404(Book, pk=pk)
      return JsonResponse({"title": book.title})
js: |
  app.get("/books/:id", async (req, res) => {
    const book = await prisma.book.findUnique({ where: { id: Number(req.params.id) } });
    if (!book) return res.status(404).json({ detail: "Not found" });
    res.json({ title: book.title });
  });
note: |
  Prisma возвращает null, и проверку пишут руками. В Django get() бросает
  исключение, а get_object_or_404 превращает его в ответ 404 — без if.
```

При `DEBUG = True` на 404 Django показывает подробную HTML-страницу, при
`False` — короткую «Not Found». Для API нужен JSON — тогда пишут
`JsonResponse({"detail": "Книга не найдена"}, status=404)` или используют
Django Ninja, который делает это сам (глава про API).

:::trap get() без обработки
`Book.objects.get(pk=pk)` во view без `try`/`get_object_or_404` — частая
причина 500 на проде: достаточно открыть адрес удалённой книги.
:::

```exercise
id: quiz-500
type: quiz
prompt: |
  Во view вылетело исключение `Book.DoesNotExist`, и никто его не поймал.
  Что получит клиент?
options:
  - "404 Not Found"
  - "500 Internal Server Error"
  - "200 с пустым телом"
  - "400 Bad Request"
answer: 1
explain: |
  Для Django это обычное необработанное исключение — значит, 500. Чтобы
  получился 404, нужно `Http404` или `get_object_or_404`.
```

```exercise
id: fix-404
type: fix
title: 404 вместо 500
django: true
prompt: |
  View `book_detail` падает с ошибкой 500, если книги с таким `pk` нет.
  Исправьте её: для несуществующей книги ответ должен быть 404, для
  существующей — как сейчас.
starter: |
  from django.db import models
  from django.http import JsonResponse
  from django.shortcuts import get_object_or_404
  from django.urls import path
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)


  create_tables(Book)


  def book_detail(request, pk):
      book = Book.objects.get(pk=pk)
      return JsonResponse({"id": book.pk, "title": book.title})


  urlpatterns = [
      path("books/<int:pk>/", book_detail),
  ]
solution: |
  from django.db import models
  from django.http import JsonResponse
  from django.shortcuts import get_object_or_404
  from django.urls import path
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)


  create_tables(Book)


  def book_detail(request, pk):
      book = get_object_or_404(Book, pk=pk)
      return JsonResponse({"id": book.pk, "title": book.title})


  urlpatterns = [
      path("books/<int:pk>/", book_detail),
  ]
check: |
  from django_lab import client
  book = Book.objects.create(title="Солярис")
  c = client(urlpatterns, raise_request_exception=False)
  r = c.get(f"/books/{book.pk}/")
  assert r.status_code == 200, f"Для существующей книги ожидали 200, получили {r.status_code}"
  assert r.json() == {"id": book.pk, "title": "Солярис"}, f"Ожидали {{'id': {book.pk}, 'title': 'Солярис'}}, получили {r.json()!r}"
  r = c.get("/books/999/")
  assert r.status_code == 404, f"Для несуществующей книги ожидали 404, получили {r.status_code}"
hints:
  - "Нужна функция, которая делает `get()` и сама превращает «не найдено» в 404."
  - "`get_object_or_404` уже импортирована: первый аргумент — модель, дальше — условия."
  - "`book = get_object_or_404(Book, pk=pk)`."
explain: |
  `get_object_or_404(Book, pk=pk)` вызывает `Book.objects.get(pk=pk)`,
  а `DoesNotExist` превращает в `Http404`. Django ловит `Http404` и отвечает
  404 вместо 500.
```

## Итог
- Необработанное исключение во view — 500.
- `get_object_or_404(Model, pk=pk)` или `raise Http404(...)` — правильный 404.
- Для API отвечайте на 404 JSON-ом, а не HTML-страницей.
- В тренажёре `raise_request_exception=False` показывает настоящий ответ 500.

# Шаблоны и почему API отдаёт JSON {#templates}

## Зачем это
Django умеет рисовать HTML сам — шаблонами. Нужно знать, как они выглядят
(в админке и письмах вы их встретите), и понимать, почему при фронтенде
на React/Next.js Django всё равно отдаёт JSON.

## Как это устроено
Шаблон — HTML с подстановками: `{{ переменная }}`, фильтры через `|`
(`{{ title|upper }}`) и теги `{% for %}`, `{% if %}`, `{% url %}`.
View заполняет его данными функцией `render`:

```python static
# library/views.py
from django.shortcuts import render

def book_list(request):
    books = Book.objects.all()
    return render(request, "library/book_list.html", {"books": books})
```

```text
<!-- library/templates/library/book_list.html -->
<h1>Каталог</h1>
<ul>
  {% for book in books %}
    <li>{{ book.title }} ({{ book.year|default:"год неизвестен" }})</li>
  {% empty %}
    <li>Книг пока нет</li>
  {% endfor %}
</ul>
```

Шаблон можно собрать и из строки — так удобно попробовать синтаксис:

```python django
from django.template import Context, Template

template = Template(
    "{% for book in books %}<li>{{ book.title }} ({{ book.year|default:'?' }})</li>"
    "{% empty %}<li>Книг пока нет</li>{% endfor %}"
)
books = [{"title": "Дюна", "year": 1965}, {"title": "Солярис", "year": None}]
print(template.render(Context({"books": books})))
print(template.render(Context({"books": []})))
```

```vs
python: |
  # static
  # шаблон Django
  # <ul>
  # {% for book in books %}
  #   <li>{{ book.title }}</li>
  # {% endfor %}
  # </ul>
js: |
  <ul>
    {books.map((book) => (
      <li key={book.id}>{book.title}</li>
    ))}
  </ul>
note: |
  В JSX внутри фигурных скобок — любой JavaScript. В шаблонах Django
  намеренно ограниченный язык: циклы, условия, фильтры, но не произвольный
  код. Логика остаётся во view. Экранирование HTML включено и там, и там.
```

**Почему JSON.** Когда интерфейс — отдельное приложение на React/Next.js
(компоненты, маршруты, состояние), Django незачем рисовать страницы:
получилось бы два фронтенда. Поэтому Django отвечает JSON-ом (API), а
Next.js превращает его в интерфейс. Шаблоны Django остаются там, где они
удобны: админка (она целиком на шаблонах) и тексты писем. А небольшие
сайты без отдельного фронтенда целиком делают на шаблонах — это тоже
нормальный путь.

:::trap Пустая переменная молчит
Если переменной нет в контексте, `{{ missing }}` превратится в пустую строку —
без ошибки, в отличие от JSX, где обращение к несуществующей переменной
упадёт. Опечатку в шаблоне легко не заметить.
:::

```exercise
id: predict-template
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.template import Context, Template

  t = Template("{% for b in books %}{{ b|upper }};{% empty %}Пусто{% endfor %}")
  print(t.render(Context({"books": ["Дюна", "Солярис"]})))
  print(t.render(Context({"books": []})))
  print(Template("{{ title }}").render(Context({"title": "<b>Дюна</b>"})))
  print(Template("[{{ autor }}]").render(Context({"author": "Лем"})))
answer: |
  ДЮНА;СОЛЯРИС;
  Пусто
  &lt;b&gt;Дюна&lt;/b&gt;
  []
explain: |
  Фильтр `upper` переводит в верхний регистр, `{% empty %}` срабатывает на
  пустом списке. HTML в переменных экранируется — защита от XSS. А опечатка
  `autor` дала пустую строку без всякой ошибки.
```

```exercise
id: quiz-who-renders
type: quiz
prompt: |
  В схеме «фронтенд на Next.js + Django API» кто рисует страницы для
  пользователей?
options:
  - Next.js, а Django отдаёт ему данные в JSON
  - Django-шаблоны, а Next.js только проксирует запросы
  - Django и Next.js поровну — каждый свою половину страниц
answer: 0
explain: |
  В такой схеме интерфейс целиком на Next.js. Django — это API, база и
  админка; его шаблоны работают в админке и письмах, но не в интерфейсе
  для пользователей.
```

## Итог
- Шаблоны Django: `{{ переменная|фильтр }}`, `{% for %}…{% empty %}…{% endfor %}`, `{% if %}`.
- Язык шаблонов намеренно ограничен, HTML экранируется автоматически.
- Отсутствующая переменная в шаблоне — пустая строка без ошибки.
- При фронтенде на Next.js Django отдаёт JSON; шаблоны — для админки и писем.

# Босс главы: API каталога {#boss}

Соберите маленький API «Библиотеки»: адреса с параметрами, `include()`,
JSON, фильтры из строки запроса, 404 и ограничение методов.

```exercise
id: boss-catalog-api
type: code
title: API каталога
boss: true
django: true
prompt: |
  Модели `Author` и `Book` уже есть. Напишите views и `urlpatterns`:

  1. `GET /api/books/` — `{"count": N, "results": [...]}`, где каждая книга —
     `{"id", "title", "author", "year"}` (`author` — имя автора строкой).
     - `?available=1` — только книги с `is_available=True`;
     - `?q=…` — часть названия без учёта регистра.
  2. `GET /api/books/<pk>/` — `{"id", "title", "author", "year", "is_available"}`.
     Нет такой книги — статус 404 и `{"detail": "Книга не найдена"}`.
  3. Оба адреса принимают только GET (на POST — 405).
  4. Адреса книг соберите в отдельный список и подключите через
     `include()` под префиксом `api/books/`.

  Порядок книг в `results` не важен. Фильтровать можно обычным Python:
  `Book.objects.all()` возвращает все книги, по ним можно пройти циклом.
starter: |
  from django.db import models
  from django.http import JsonResponse
  from django.urls import include, path
  from django.views.decorators.http import require_GET
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)


  create_tables(Author, Book)

  # Немного данных, чтобы пробовать запросы
  lem = Author.objects.create(name="Станислав Лем")
  Book.objects.create(title="Солярис", author=lem, year=1961)
  Book.objects.create(title="Непобедимый", author=lem, year=1964, is_available=False)


  # Ваши views и urlpatterns ниже
solution: |
  from django.db import models
  from django.http import JsonResponse
  from django.urls import include, path
  from django.views.decorators.http import require_GET
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)


  create_tables(Author, Book)

  # Немного данных, чтобы пробовать запросы
  lem = Author.objects.create(name="Станислав Лем")
  Book.objects.create(title="Солярис", author=lem, year=1961)
  Book.objects.create(title="Непобедимый", author=lem, year=1964, is_available=False)


  def book_to_dict(book):
      return {"id": book.pk, "title": book.title, "author": book.author.name, "year": book.year}


  @require_GET
  def book_list(request):
      q = request.GET.get("q", "").lower()
      only_available = request.GET.get("available") == "1"
      results = []
      for book in Book.objects.all():
          if q not in book.title.lower():
              continue
          if only_available and not book.is_available:
              continue
          results.append(book_to_dict(book))
      return JsonResponse({"count": len(results), "results": results})


  @require_GET
  def book_detail(request, pk):
      try:
          book = Book.objects.get(pk=pk)
      except Book.DoesNotExist:
          return JsonResponse({"detail": "Книга не найдена"}, status=404)
      return JsonResponse({**book_to_dict(book), "is_available": book.is_available})


  book_urls = [
      path("", book_list),
      path("<int:pk>/", book_detail),
  ]

  urlpatterns = [
      path("api/books/", include(book_urls)),
  ]
check: |
  from django_lab import client
  assert "include(" in SOURCE, "Подключите адреса книг через include()."
  Book.objects.all().delete()
  Author.objects.all().delete()
  herbert = Author.objects.create(name="Фрэнк Герберт")
  strug = Author.objects.create(name="Аркадий и Борис Стругацкие")
  dune = Book.objects.create(title="Дюна", author=herbert, year=1965)
  children = Book.objects.create(title="Дети Дюны", author=herbert, year=1976, is_available=False)
  picnic = Book.objects.create(title="Пикник на обочине", author=strug, year=1972)
  noyear = Book.objects.create(title="Понедельник начинается в субботу", author=strug)
  c = client(urlpatterns, raise_request_exception=False)

  def get_list(params):
      r = c.get("/api/books/", params)
      assert r.status_code == 200, f"GET /api/books/ {params}: ожидали 200, получили {r.status_code}"
      data = r.json()
      assert isinstance(data, dict) and "results" in data and "count" in data, f"Ожидали словарь с count и results, получили {data!r}"
      assert data["count"] == len(data["results"]), "count должен совпадать с числом книг в results."
      return data["results"]

  results = get_list({})
  assert len(results) == 4, f"Без фильтров ожидали 4 книги, получили {len(results)}"
  by_id = {item.get("id"): item for item in results}
  expected = {"id": dune.pk, "title": "Дюна", "author": "Фрэнк Герберт", "year": 1965}
  assert by_id.get(dune.pk) == expected, f"Ожидали книгу в виде {expected}, получили {by_id.get(dune.pk)!r}"
  assert by_id.get(noyear.pk, {}).get("year", "нет") is None, "Книга без года должна приходить с year: null (None)."
  got = sorted(item["title"] for item in get_list({"available": "1"}))
  assert got == ["Дюна", "Пикник на обочине", "Понедельник начинается в субботу"], f"?available=1: ожидали только доступные книги, получили {got}"
  got = sorted(item["title"] for item in get_list({"q": "дюн"}))
  assert got == ["Дети Дюны", "Дюна"], f"?q=дюн: ожидали обе «Дюны», получили {got}"
  got = sorted(item["title"] for item in get_list({"q": "ДЮН", "available": "1"}))
  assert got == ["Дюна"], f"?q=ДЮН&available=1: ожидали ['Дюна'], получили {got}"

  r = c.get(f"/api/books/{children.pk}/")
  assert r.status_code == 200, f"GET /api/books/{children.pk}/: ожидали 200, получили {r.status_code}"
  expected = {"id": children.pk, "title": "Дети Дюны", "author": "Фрэнк Герберт", "year": 1976, "is_available": False}
  assert r.json() == expected, f"Ожидали {expected}, получили {r.json()!r}"
  r = c.get("/api/books/9999/")
  assert r.status_code == 404, f"GET /api/books/9999/: ожидали 404, получили {r.status_code}"
  assert r["Content-Type"] == "application/json" and r.json() == {"detail": "Книга не найдена"}, "На 404 ожидали JSON {'detail': 'Книга не найдена'}."
  assert c.post("/api/books/").status_code == 405, "POST /api/books/: ожидали 405."
  assert c.post(f"/api/books/{dune.pk}/").status_code == 405, "POST на адрес книги: ожидали 405."
hints:
  - "Начните с функции `book_to_dict(book)`, которая собирает словарь с `id`, `title`, `author`, `year` — пригодится в обеих views. Имя автора — `book.author.name`."
  - "В списке пройдите по `Book.objects.all()` и пропускайте книги, не подходящие под `q` и `available`. В детальной view поймайте `Book.DoesNotExist` и верните `JsonResponse(..., status=404)`."
  - "`book_urls = [path(\"\", book_list), path(\"<int:pk>/\", book_detail)]`, `urlpatterns = [path(\"api/books/\", include(book_urls))]` — и `@require_GET` над обеими views."
explain: |
  Адреса книг собраны в свой список и подключены через `include()` — так
  в настоящем проекте выглядел бы `library/urls.py`. `<int:pk>` отдаёт во
  view число, фильтры читаются из `request.GET` строками, а 404 для API —
  это JSON, поэтому `DoesNotExist` ловится явно, а не через
  `get_object_or_404` с HTML-страницей. `@require_GET` отвечает 405 на всё,
  кроме GET. В следующей главе фильтрацию возьмёт на себя база.
```
