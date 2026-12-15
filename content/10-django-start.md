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

План главы. Сначала разберёмся, что вообще делает веб-приложение на каждый запрос и что из этого Django берёт на себя. Потом — как проект устроен на диске, какими командами его обслуживают и как одни и те же файлы работают и на ноутбуке, и на сервере. Вторая половина главы — путь одного запроса: от адреса в браузере до вашей функции и обратно, ответ в JSON, правильные ошибки и HTML-шаблоны. В конце — босс: маленький API каталога.

Всё в главе проверено на Django 6.1.4 (вышел 2 декабря 2026 года) и Python 3.14. Выводы команд `runserver`, `migrate`, `check --deploy` и других настоящие: мы создали проект командой `startproject` и запустили каждую команду. Django 6.1 работает с Python 3.12 и новее.

# Что такое Django {#what-is-django}

## Зачем это
Представьте, что библиотеке нужен сайт. Читатель открывает каталог и ищет книгу, библиотекарь добавляет новые поступления, читатель берёт книгу на две недели, а через две недели ему приходит напоминание. Звучит просто, но за каждым действием стоит длинный список работы: принять запрос из браузера, понять по адресу, что от вас хотят, достать данные из базы, проверить, кто пришёл, не дать подделать форму, собрать ответ и записать ошибку, если что-то сломалось.

Почти весь этот список одинаков для любого сайта: магазина, блога, библиотеки. Django — набор готовых и давно отлаженных решений для этой общей части. В уроке разберём, что веб-приложение делает на каждый запрос, напишем крошечное приложение совсем без фреймворка, чтобы увидеть, что происходит внутри, и найдём в этой картине место Django.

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

## Пример руками: что сайт делает на каждый запрос
Возьмём один запрос: читатель открыл страницу книги `/books/7/`. Вот что должно случиться, прежде чем он увидит название и автора. Справа — кто делает эту работу в проекте на Django.

| Шаг | Что нужно сделать | Кто делает в Django |
|---|---|---|
| 1 | Принять соединение, прочитать байты HTTP-запроса | сервер: gunicorn или uvicorn |
| 2 | Разобрать метод, адрес, заголовки, параметры | Django: объект `HttpRequest` |
| 3 | Найти код, который отвечает за `/books/7/` | Django: таблица адресов `urls.py` |
| 4 | Узнать, кто пришёл: гость или читатель | Django: сессии и пользователи |
| 5 | Достать книгу №7 из базы | Django: ORM |
| 6 | Собрать ответ: HTML-страницу или JSON | ваша функция-view + шаблон или `JsonResponse` |
| 7 | Не пропустить подделанную форму и чужой скрипт | Django: CSRF-защита и экранирование HTML |
| 8 | Если что-то упало — ответить 500 и записать ошибку | Django: обработка исключений и журнал |

Ваш код — это в основном шаг 6: решить, что ответить. Остальные семь шагов одинаковы для всех сайтов, и писать их самим — значит неделями повторять то, что уже есть. Кроме работы «на каждый запрос», проекту нужна работа «иногда»: поменять таблицы в базе, когда появилось новое поле, завести библиотекаря с правами, запустить тесты. Для этого в Django есть миграции, админка и команды `manage.py` — о них следующие уроки.

## Пример руками: приложение без фреймворка
Чтобы увидеть, что Django делает внутри, напишем веб-приложение вообще без него. В Python есть общий договор между сервером и приложением — **WSGI** (Web Server Gateway Interface, описан в PEP 3333). Договор простой: приложение — это функция с двумя параметрами. Сервер вызывает её на каждый запрос.

```python
def app(environ, start_response):
    path = environ["PATH_INFO"]
    if path == "/hello/":
        start_response("200 OK", [("Content-Type", "text/plain; charset=utf-8")])
        return ["Добро пожаловать".encode("utf-8")]
    start_response("404 Not Found", [("Content-Type", "text/plain; charset=utf-8")])
    return [b"Not Found"]


def fake_server(path):
    """Так сервер (gunicorn, uvicorn) вызывает приложение."""
    answer = {}

    def start_response(status, headers):
        answer["status"] = status

    body = b"".join(app({"REQUEST_METHOD": "GET", "PATH_INFO": path}, start_response))
    print(answer["status"], "|", body.decode("utf-8"))


fake_server("/hello/")
fake_server("/books/")
```

Разберём по частям:

- `environ` — словарь с данными запроса. Сервер кладёт туда метод (`REQUEST_METHOD`), путь (`PATH_INFO`), строку запроса (`QUERY_STRING`), заголовки (`HTTP_HOST`, `HTTP_ACCEPT_LANGUAGE`…) и поток с телом запроса. В нашей подделке только два ключа, настоящий сервер кладёт несколько десятков.
- `start_response` — функция сервера. Приложение вызывает её, чтобы сообщить статус и заголовки ответа.
- Возвращает приложение список **байтов**, а не строк: по сети ходят байты, и в какой кодировке превратить текст в байты, решает приложение. Кириллица в UTF-8 занимает по два байта на букву — это вы видели в главе о кодировках учебника Computer Science.

Два десятка строк — и «сайт» работает. Но посмотрите, чего в нём нет. Адреса разбираются цепочкой `if`; на сто адресов будет сто веток. Параметры `?q=дюна` придётся вырезать из `QUERY_STRING` и раскодировать руками. Нет базы, пользователей, защиты форм. А если вставить в ответ название книги `<script>…</script>`, браузер выполнит этот скрипт. Всё это и есть та работа, которую делает фреймворк.

## Django внутри: та же функция, только большая
Django-проект для сервера выглядит точно так же — одной функцией с параметрами `environ` и `start_response`. Её создаёт файл `config/wsgi.py`, который генерирует команда `startproject`:

```python static
# config/wsgi.py (так его создаёт Django 6.1, без комментариев)
import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

application = get_wsgi_application()
```

На боевом сервере gunicorn запускают командой `gunicorn config.wsgi:application`: «импортируй модуль `config.wsgi` и вызывай его `application` на каждый запрос». В тренажёре можно вызвать Django руками, как это сделал бы сервер:

```python django
from io import BytesIO
from wsgiref.util import setup_testing_defaults

from django.core.wsgi import get_wsgi_application
from django.http import HttpResponse
from django.urls import path
from django_lab import client


def hello(request):
    return HttpResponse("Добро пожаловать")


client([path("hello/", hello)])        # в тренажёре так задаются адреса
application = get_wsgi_application()   # то же, что в config/wsgi.py

environ = {"PATH_INFO": "/hello/", "REQUEST_METHOD": "GET", "wsgi.input": BytesIO()}
setup_testing_defaults(environ)        # дополняет environ, как настоящий сервер
answer = {}


def start_response(status, headers):
    answer["status"] = status
    answer["headers"] = dict(headers)


body = b"".join(application(environ, start_response))
print(answer["status"])
print(answer["headers"]["Content-Type"])
print(body.decode("utf-8"))
```

Снаружи — тот же договор. Внутри `application` Django проходит все шаги из таблицы: строит из `environ` объект запроса, пропускает его через промежуточные слои (middleware), находит по адресу вашу функцию, вызывает её и превращает её ответ обратно в статус, заголовки и байты. Ваша функция `hello` получила готовый объект запроса и вернула готовый объект ответа; ни `environ`, ни байтов она не видела.

Кроме WSGI есть его асинхронный родственник **ASGI** (файл `config/asgi.py`): по нему работают серверы вроде uvicorn, и он нужен для долгих соединений вроде WebSocket. Django умеет и то и другое. В этом учебнике views обычные, синхронные, и разница вам пока не важна.

## MVT: кто за что отвечает
Django придерживается схемы **MVT**: Model (данные) — View (логика
обработки запроса) — Template (HTML). Слово «view» здесь значит не
«представление» в смысле React-компонента, а обработчик запроса — то, что
в других фреймворках зовут контроллером.

На примере библиотеки:

| Часть | Что это в «Библиотеке» | Где живёт |
|---|---|---|
| Model | класс `Book`: название, автор, год; одна модель — одна таблица в базе | `library/models.py` |
| View | функция `book_detail(request, pk)`: найти книгу, решить, что ответить | `library/views.py` |
| Template | HTML-страница книги с подстановкой названия | `library/templates/…` |
| (адреса) | правило «`/books/7/` → `book_detail` с `pk=7`» | `urls.py` |

Если фронтенд на Next.js, шаблон часто не нужен: view отвечает JSON-ом, а HTML собирает React. Схема при этом остаётся: модель хранит, view решает.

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

## Где Django в схеме с Next.js
Когда интерфейс сделан на Next.js, у проекта две программы, и у каждой своя работа:

```text
браузер читателя ──► Next.js: страницы, React-компоненты
                         │  запрос /api/books/7/
                         ▼
                     Django: адреса, проверки, JSON ──► PostgreSQL
                         ▲
библиотекарь ──────► админка Django (/admin/)
```

Читатель видит страницы Next.js. Когда странице нужны данные, Next.js спрашивает у Django адрес вроде `/api/books/7/` и получает JSON. Django проверяет права, читает базу и отвечает. Библиотекарь работает в админке Django напрямую: её не нужно писать, она строится по моделям. Так данные и правила живут в одном месте, а интерфейс можно переписать, не трогая их.

## Версии
Django выпускает новую версию примерно раз в восемь месяцев, а между ними — исправления (6.1.1, 6.1.2…). Каждая третья версия получает долгую поддержку (LTS) на три года; сейчас это Django 5.2. Обновления исправлений ставят без опаски, а при переходе на новую версию читают раздел «Backwards incompatible changes» в примечаниях к выпуску. Пример такого изменения вы встретите в следующем уроке: в Django 6.0 поменялся тип ключа по умолчанию.

## Частые ошибки
- **Запуск файла проекта напрямую.** `python library/views.py` или `python -c "from library.models import Book"` падают:

  ```text
  django.core.exceptions.ImproperlyConfigured: Requested setting INSTALLED_APPS, but settings are not configured. You must either define the environment variable DJANGO_SETTINGS_MODULE or call settings.configure() before accessing settings.
  ```

  Код Django живёт внутри проекта и запускается через `manage.py`: сервер, консоль `shell`, тесты. Только `manage.py` говорит Django, где лежат настройки.
- **«Django — это про HTML-страницы».** Django отлично работает и как чистый API: views отвечают JSON, а HTML рисует фронтенд.
- **`runserver` на боевом сервере.** Он сам предупреждает при старте: `WARNING: This is a development server. Do not use it in a production setting.` Он не проходил проверок безопасности и производительности, перезапускается при каждой правке файла и рассчитан на одного разработчика. На сервере — gunicorn или uvicorn.
- **Путать view и шаблон.** View — функция на Python, шаблон — текст HTML с подстановками. Логика (найти, проверить, посчитать) живёт во view.

:::think Почему Python-сервер и Django договорились через функцию, а не Django сам слушает порт, как Express в `app.listen()`?
Так работу делят по умениям. Сервер умеет держать тысячи соединений, запускать несколько процессов, перезапускать упавший, следить за тайм-аутами. Приложение умеет отвечать на запрос. Договор WSGI позволяет брать любой сервер к любому приложению: тот же Django запускают под gunicorn, uWSGI или в тестовом клиенте без всякой сети, как в тренажёре. А тестовый клиент — та же подделка сервера, что `fake_server` из урока, только полная.
:::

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

```exercise
id: predict-wsgi
type: predict
prompt: Что напечатает код? Это приложение без фреймворка, как в уроке, но с другим адресом.
code: |
  def app(environ, start_response):
      if environ["PATH_INFO"] == "/about/":
          start_response("200 OK", [("Content-Type", "text/plain; charset=utf-8")])
          return ["Библиотека".encode("utf-8"), b" open"]
      start_response("404 Not Found", [("Content-Type", "text/plain; charset=utf-8")])
      return [b"Not Found"]


  def fake_server(path):
      answer = {}

      def start_response(status, headers):
          answer["status"] = status

      body = b"".join(app({"REQUEST_METHOD": "GET", "PATH_INFO": path}, start_response))
      print(answer["status"], "|", body.decode("utf-8"))


  fake_server("/about/")
  fake_server("/about")
answer: |
  200 OK | Библиотека open
  404 Not Found | Not Found
explain: |
  Приложение вернуло список из двух кусков байтов, а сервер склеил их через
  `b"".join(...)`. Адрес без слеша не совпал с `"/about/"`: в самодельном
  приложении никто не перенаправит `/about` на `/about/`, это делает Django
  (урок 5). Строки сравниваются точно, до символа.
```

## Итог
- Django — фреймворк «с батарейками»: ORM, миграции, админка, пользователи, формы, шаблоны.
- Для сервера Django-проект — одна WSGI-функция `application(environ, start_response)` из `config/wsgi.py`; внутри неё Django строит запрос, ищет адрес, вызывает view и собирает ответ.
- Ваш код — в основном решение «что ответить»; разбор HTTP, защита и обработка ошибок уже есть.
- Частая схема: React/Next.js рисует интерфейс, а Django отдаёт JSON и даёт админку.
- View в Django — обработчик запроса, а не компонент интерфейса.

# Проект и приложения {#project-apps}

## Зачем это
Пока в «Библиотеке» один список книг, код помещается в один файл. Но скоро появятся читатели, выдачи, штрафы за просрочку, напоминания. Если сложить всё в один `models.py` и один `views.py`, через месяц файлы вырастут до тысяч строк, и любая правка будет задевать всё сразу.

Django заранее предлагает порядок: проект делится на приложения по темам, у каждого свои модели, views и тесты. В уроке разберём, что создают команды `startproject` и `startapp`, зачем каждый файл, как решить, где проходит граница между приложениями, и что Django делает со списком `INSTALLED_APPS`.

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

Это дерево — ровно то, что создали команды выше в Django 6.1.4. Файл `library/urls.py` `startapp` не создаёт — его добавляют руками, когда
появляются адреса.

## С точкой и без точки
Точка в конце `django-admin startproject config .` значит «создай проект в текущей папке». Без неё Django создаст папку `config`, а в ней ещё одну `config` — с настройками:

```text
# django-admin startproject config  (без точки)
config/
├── manage.py
└── config/
    ├── __init__.py
    ├── asgi.py
    ├── settings.py
    ├── urls.py
    └── wsgi.py
```

Ошибки тут нет, проект работает. Но команды придётся запускать из внутренней папки, а в путях появится `config/config/settings.py`, и новички путаются, какая папка — проект, а какая — его настройки. Имя `config` для пакета настроек — договорённость, а не правило: в документации Django его зовут `mysite`. Нам `config` удобнее: сразу видно, что внутри.

## Пример руками: какой файл за что отвечает

| Файл | Что внутри | Когда вы его открываете |
|---|---|---|
| `manage.py` | запуск команд Django | почти никогда: его не правят |
| `config/settings.py` | настройки: приложения, база, язык, почта | при подключении приложения, базы, сервиса |
| `config/urls.py` | корневая таблица адресов | когда подключаете адреса приложения |
| `config/wsgi.py`, `asgi.py` | вход для сервера | при настройке деплоя |
| `library/models.py` | модели — таблицы базы | каждый день |
| `library/views.py` | обработчики запросов | каждый день |
| `library/admin.py` | настройка админки | в главе об админке |
| `library/migrations/` | история изменений схемы базы | генерирует Django, вы проверяете и коммитите |
| `library/tests.py` | тесты приложения | постоянно, как в главе о тестах |
| `library/apps.py` | описание приложения | редко |

Новое приложение нужно **подключить** в настройках:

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

## Пример руками: как поделить библиотеку на приложения
Возьмём «Библиотеку» через полгода работы и попробуем разложить её модели по приложениям. Хорошая проверка границы — описать приложение одной фразой без слова «и».

| Приложение | Модели | Одной фразой |
|---|---|---|
| `catalog` | `Author`, `Book`, `Tag` | что есть в библиотеке |
| `loans` | `Loan`, `Fine` | кто что взял и сколько должен |
| `accounts` | профиль читателя | кто пользуется библиотекой |

Посмотрите на связи. Выдача (`Loan`) ссылается на книгу: `loans` зависит от `catalog`. А каталогу знать о выдачах не нужно: книга остаётся книгой, даже если её никто не брал. Зависимости идут в одну сторону — это признак удачной границы. Если два приложения импортируют друг друга, скорее всего, это одно приложение, разрезанное по живому.

Практический совет: начинайте с **одного** приложения и делите его, когда часть явно выросла. Переносить модель из приложения в приложение потом можно, но это не «вырезать и вставить»: таблица называется по имени приложения, и нужна аккуратная миграция. В этом учебнике всё живёт в одном приложении `library`.

## Что Django делает с INSTALLED_APPS
Список `INSTALLED_APPS` — не формальность. При старте Django проходит по нему и для каждого приложения:

1. импортирует его модели и заносит их в общий реестр;
2. учитывает его модели в `makemigrations` и `migrate`;
3. загружает его `admin.py`, и модели появляются в админке;
4. ищет его папки `templates/` и `static/`;
5. находит его команды для `manage.py` (папка `management/commands/`);
6. вызывает метод `ready()` его класса из `apps.py` — место для кода «при старте».

Реестр приложений можно посмотреть из кода:

```python django
from django.apps import apps
from django.db import models


class Book(models.Model):
    title = models.CharField(max_length=200)


class BookCopy(models.Model):
    inventory_number = models.CharField(max_length=20)


class Reader(models.Model):
    name = models.CharField(max_length=200)

    class Meta:
        db_table = "readers"


print([config.label for config in apps.get_app_configs()])
print([m.__name__ for m in apps.get_app_config("lab").get_models()])
print(Book._meta.db_table, BookCopy._meta.db_table, Reader._meta.db_table)
print(Book._meta.pk.name, type(Book._meta.pk).__name__)
```

Таблицы в базе Django называет по схеме `<приложение>_<модель>`: модель
`Book` из приложения `library` живёт в таблице `library_book`. Имя модели переводится в нижний регистр без подчёркиваний: `BookCopy` → `bookcopy`. Своё имя таблицы задают в `class Meta: db_table = "..."` — так подключают старую базу, где таблицы уже названы.

Последняя строка показывает ещё одну деталь: Django сам добавил каждой модели поле `id` типа `BigAutoField` — целое число до 9 223 372 036 854 775 807, которое база увеличивает с каждой новой записью.

## apps.py и версия Django
В Django 6.1 команда `startapp` создаёт короткий `apps.py`:

```python static
# library/apps.py
from django.apps import AppConfig


class LibraryConfig(AppConfig):
    name = "library"
```

В проектах, созданных на Django 5.2 и более ранних версиях, вы увидите там ещё строку `default_auto_field = "django.db.models.BigAutoField"`. Раньше ключом по умолчанию было `AutoField` (до 2 147 483 647), и эта строка переключала новое приложение на большое число. С Django 6.0 `BigAutoField` — значение по умолчанию, и строка стала не нужна. Вот то самое изменение между версиями, о котором шла речь в прошлом уроке. В `AppConfig` можно задать и `verbose_name` — название приложения в админке, например «Библиотека».

## Когда views.py вырос: пакет вместо файла
Через год `library/views.py` может дорасти до тысячи строк. Его превращают в пакет — папку с файлами по темам:

```text
library/
└── views/
    ├── __init__.py      # from .books import book_list, book_detail
    ├── books.py         #                 и from .loans import create_loan
    └── loans.py
```

Снаружи ничего не меняется: `from library import views` и `views.book_list` работают как раньше, потому что `__init__.py` поднимает имена из файлов пакета — это обычные пакеты из главы о модулях. Так же поступают с `models.py` и `tests.py`. Разделить файл на пакет проще, чем приложение на два: таблицы в базе и миграции остаются прежними.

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

## Частые ошибки
- **Забыли `INSTALLED_APPS`.** Приложение `loans` создано, модель описана, а `makemigrations` отвечает `No changes detected`: Django просто не знает о приложении. `makemigrations loans` скажет прямее: `No installed app with label 'loans'.` А импорт такой модели падает (вывод настоящий):

  ```text
  RuntimeError: Model class loans.models.Loan doesn't declare an explicit app_label and isn't in an application in INSTALLED_APPS.
  ```
- **Имя приложения совпало с модулем Python.** `startapp email` откажет: `CommandError: 'email' conflicts with the name of an existing Python module and cannot be used as an app name. Please try another name.` То же для `json`, `django` и других занятых имён.
- **Дефис в имени.** `startapp my-app` — `CommandError: 'my-app' is not a valid app name. Please make sure the name is a valid identifier.` Имя приложения — имя Python-пакета, а `my-app` в Python читается как вычитание.
- **Проект без точки.** Не ошибка, но двойная папка `config/config/` путает пути и команды.

:::think Где держать функцию, которая нужна двум приложениям, например подсчёт рабочих дней?
Не в одном из них: иначе второе приложение будет импортировать первое ради одной функции, и появится лишняя зависимость. Общие функции без моделей кладут в отдельный модуль или пакет проекта, например `config/utils.py` или приложение `common`. Признак, что пора так сделать: импорт «вбок» между приложениями, которые по смыслу друг от друга не зависят.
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

```exercise
id: quiz-forgot-installed
type: quiz
prompt: |
  Вы создали приложение `loans`, описали в нём модель `Loan` и запустили
  `python manage.py makemigrations`. Django ответил `No changes detected`.
  Что, скорее всего, забыто?
options:
  - "Добавить `\"loans\"` в `INSTALLED_APPS`"
  - "Выполнить `migrate`"
  - "Перезапустить `runserver`"
  - "Создать файл `loans/urls.py`"
answer: 0
explain: |
  `makemigrations` ищет модели только в приложениях из `INSTALLED_APPS`.
  Приложение не подключено — его моделей для Django нет, и «изменений нет».
  `migrate` идёт после `makemigrations`, а адреса к моделям отношения не имеют.
```

## Итог
- Проект — настройки и корневые адреса; приложения — модули по темам.
- `startproject config .` и `startapp library` создают каркас, `urls.py` приложения добавляют руками; без точки получится двойная папка.
- Граница приложения — одна фраза без «и»; зависимости между приложениями идут в одну сторону. Начинайте с одного приложения.
- Новое приложение подключают в `INSTALLED_APPS`: по нему Django ищет модели, миграции, админку, шаблоны и команды.
- Таблица называется `<приложение>_<модель>`; ключ `id` по умолчанию — `BigAutoField` (с Django 6.0).
- В тренажёре приложение называется `lab`, в настоящем проекте — `library`.

# manage.py: команды проекта {#manage}

## Зачем это
Проект нужно обслуживать: запускать сервер для разработки, создавать и менять таблицы в базе, заводить пользователей, заглядывать в данные. Можно было бы держать для этого пачку разрозненных скриптов, но в Django всё собрано в одну точку входа — `manage.py`.

В уроке разберём, что происходит, когда вы набираете `python manage.py migrate`, пройдём по главным командам с их настоящими выводами (мы запускали их в проекте на Django 6.1.4) и напишем свою команду — например, чтобы каждое утро искать просроченные книги.

## Как это устроено
`manage.py` — небольшой скрипт: он говорит Django, где настройки, и
передаёт ему команду из терминала.

```python static
# manage.py (так его создаёт Django 6.1, сокращённо)
import os
import sys


def main():
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError("Couldn't import Django. ...") from exc
    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
```

## Пример руками: что происходит при `python manage.py migrate`

| Шаг | Что происходит |
|---|---|
| 1 | Python запускает `manage.py` как обычный скрипт; `sys.argv` — `['manage.py', 'migrate']` |
| 2 | `os.environ.setdefault(...)` записывает, где настройки: `config.settings`, то есть файл `config/settings.py` |
| 3 | Импорт Django. Не вышло — понятная ошибка про виртуальное окружение |
| 4 | `execute_from_command_line` читает настройки и загружает приложения из `INSTALLED_APPS` |
| 5 | По слову `migrate` находит модуль команды: сначала в приложениях проекта, потом в самом Django |
| 6 | Разбирает остальные аргументы и вызывает метод `handle()` команды |

Обратите внимание на `setdefault` в шаге 2: он записывает значение, только если переменной окружения ещё нет. Поэтому настройки можно подменить снаружи, не трогая файл: `DJANGO_SETTINGS_MODULE=config.settings_test python manage.py test`.

Шаг 5 объясняет, откуда берутся команды. Часть встроена в Django (`migrate`, `shell`), часть добавляют приложения: `createsuperuser` приходит из `django.contrib.auth`, `collectstatic` — из `staticfiles`. Если команды с одним именем есть в двух местах, побеждает приложение выше в `INSTALLED_APPS`. Так `staticfiles` подменяет `runserver` своей версией, которая заодно раздаёт статику: в выводе `python manage.py help` команда `runserver` стоит в разделе `[staticfiles]`, а не `[django]`.

Главные команды:

| Команда | Что делает |
|---|---|
| `runserver` | сервер для разработки, перезапускается при правке кода |
| `makemigrations` | сравнивает модели с миграциями и пишет **файлы** новых миграций; базу не трогает |
| `migrate` | применяет миграции к **базе**: создаёт и меняет таблицы |
| `showmigrations` | какие миграции применены, а какие нет |
| `sqlmigrate library 0001` | показывает SQL миграции, ничего не выполняя |
| `shell` | консоль Python с настроенным Django — можно делать запросы к базе |
| `dbshell` | консоль самой базы (`psql` для PostgreSQL) с настройками из проекта |
| `createsuperuser` | создаёт пользователя с полным доступом к админке |
| `startapp` | создаёт новое приложение |
| `check` | проверяет проект на типичные ошибки настройки |
| `help` | список всех команд; `help migrate` — справка по одной |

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

## runserver: что значат строки вывода
По умолчанию сервер слушает порт 8000. На нашей машине этот порт уже занимал другой сервер, и Django честно об этом сказал (выводы настоящие; дата и время у вас будут свои):

```text
$ python manage.py runserver
Watching for file changes with StatReloader
Performing system checks...

System check identified no issues (0 silenced).
Error: That port is already in use.
```

Тогда порт указывают явно. Вот запуск на порту 8765 и два запроса к серверу:

```text
$ python manage.py runserver 127.0.0.1:8765
Watching for file changes with StatReloader
Performing system checks...

System check identified no issues (0 silenced).
December 15, 2026 - 17:56:32
Django version 6.1.4, using settings 'config.settings'
Starting WSGI development server at http://127.0.0.1:8765/
Quit the server with CONTROL-C.

WARNING: This is a development server. Do not use it in a production setting. Use a production WSGI or ASGI server instead.
For more information on production servers see: https://docs.djangoproject.com/en/6.1/howto/deployment/
[15/Dec/2026 17:56:35] "GET /admin/ HTTP/1.1" 302 0
Not Found: /nope/
[15/Dec/2026 17:56:35] "GET /nope/ HTTP/1.1" 404 2262
```

Построчно:

- `Watching for file changes with StatReloader` — автоперезапуск. Django следит за файлами `.py` и перезапускает сервер, когда вы сохраняете правку. Сохранили файл с ошибкой — сервер напишет её и подождёт исправления.
- `System check identified no issues` — перед стартом Django проверяет проект: те же проверки запускает команда `check`.
- Версия Django и файл настроек — полезно, когда проектов несколько.
- `http://127.0.0.1:8765/` — адрес `127.0.0.1` значит, что сервер доступен только с вашего компьютера. `runserver 0.0.0.0:8000` открывает его для всех адресов машины; так запускают внутри Docker-контейнера, иначе снаружи контейнера сервер не виден. `runserver 8001` — только другой порт, адрес по умолчанию.
- `WARNING` — честное предупреждение: этот сервер только для разработки.
- Строка запроса: время, метод и путь, протокол, статус ответа и размер тела в байтах. `302 0` — админка перенаправила гостя на страницу входа; `404 2262` — адреса нет, а 2262 байта — отладочная страница 404.

## makemigrations и migrate
Опишем модели `Author` и `Book` в `library/models.py` и создадим для них таблицы:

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
  Applying contenttypes.0001_initial... OK
  Applying auth.0001_initial... OK
  Applying admin.0001_initial... OK
  Applying admin.0002_logentry_remove_auto_add... OK
  Applying admin.0003_logentry_add_action_flag_choices... OK
  Applying contenttypes.0002_remove_content_type_name... OK
  Applying auth.0002_alter_permission_name_max_length... OK
  Applying auth.0003_alter_user_email_max_length... OK
  Applying auth.0004_alter_user_username_opts... OK
  Applying auth.0005_alter_user_last_login_null... OK
  Applying auth.0006_require_contenttypes_0002... OK
  Applying auth.0007_alter_validators_add_error_messages... OK
  Applying auth.0008_alter_user_username_max_length... OK
  Applying auth.0009_alter_user_last_name_max_length... OK
  Applying auth.0010_alter_group_name_max_length... OK
  Applying auth.0011_update_proxy_permissions... OK
  Applying auth.0012_alter_user_first_name_max_length... OK
  Applying library.0001_initial... OK
  Applying sessions.0001_initial... OK
```

Первый `migrate` длинный: у встроенных приложений тоже есть таблицы — пользователи (`auth`), сессии, журнал админки, — и их миграции копились с первых версий Django. Наша — одна строка `library.0001_initial`.

Миграция — обычный файл Python, который описывает изменение схемы. Вот начало того, что сгенерировал `makemigrations` (сокращено):

```python static
# library/migrations/0001_initial.py
class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [
        migrations.CreateModel(
            name="Author",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=200)),
            ],
        ),
        # ... и CreateModel для Book
    ]
```

Какие миграции уже в базе, показывает `showmigrations`, а какой SQL выполнит миграция — `sqlmigrate`:

```text
$ python manage.py showmigrations library
library
 [X] 0001_initial

$ python manage.py sqlmigrate library 0001
BEGIN;
--
-- Create model Author
--
CREATE TABLE "library_author" ("id" integer NOT NULL PRIMARY KEY AUTOINCREMENT, "name" varchar(200) NOT NULL);
--
-- Create model Book
--
CREATE TABLE "library_book" ("id" integer NOT NULL PRIMARY KEY AUTOINCREMENT, "title" varchar(200) NOT NULL, "author_id" bigint NOT NULL REFERENCES "library_author" ("id") DEFERRABLE INITIALLY DEFERRED);
CREATE INDEX "library_book_author_id_d9a3b67e" ON "library_book" ("author_id");
COMMIT;
```

`[X]` — применена, `[ ]` — ещё нет. SQL здесь для SQLite; для PostgreSQL та же миграция даст другой текст. Обратите внимание: на ссылку `author_id` Django сам создал индекс. Подробно модели и миграции — в следующей главе.

## shell и createsuperuser
`shell` в Django 6 сам импортирует модели и самые нужные модули — можно сразу писать
`Book.objects.count()`. С флагом `-v 2` он покажет, что именно импортировал:

```text
$ python manage.py shell -v 2
14 objects imported automatically:

  from django.conf import settings
  from django.db import connection, models, reset_queries
  from django.db.models import functions
  from django.utils import timezone
  from library.models import Book, Author
  from django.contrib.sessions.models import Session
  from django.contrib.contenttypes.models import ContentType
  from django.contrib.auth.models import User, Group, Permission
  from django.contrib.admin.models import LogEntry
```

Для одной команды без интерактива есть `shell -c`: `python manage.py shell -c "print(Book.objects.count())"`.

`createsuperuser` спросит имя, почту и пароль и проверит пароль валидаторами из настроек. На пароль `12345` они ответят тремя замечаниями: `This password is too short. It must contain at least 8 characters.`, `This password is too common.` и `This password is entirely numeric.` Django предложит создать пользователя всё равно — для локальной базы это допустимо, для боевой нет.

## Своя команда
Команды можно писать самим. Например, «найти просроченные выдачи» удобно запускать каждое утро по расписанию. Команда — класс `Command` в файле `<приложение>/management/commands/<имя>.py`:

```text
library/
└── management/
    ├── __init__.py
    └── commands/
        ├── __init__.py
        └── overdue.py      # python manage.py overdue --days 30
```

В тренажёре нет `manage.py`, но команду можно вызвать из кода функцией `call_command` — ей подходит и сам объект команды:

```python django
from django.core.management import call_command
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Показывает просроченные выдачи"

    def add_arguments(self, parser):
        parser.add_argument("--days", type=int, default=14)

    def handle(self, *args, **options):
        days = options["days"]
        self.stdout.write(f"Ищем выдачи старше {days} дней")
        self.stdout.write(self.style.SUCCESS("Готово: просрочек нет"))


call_command(Command())
call_command(Command(), days=30)
call_command(Command(), "--days", "7")
```

`add_arguments` получает парсер из стандартного модуля `argparse`: `type=int` сам превращает строку `"7"` из терминала в число. `self.stdout.write` лучше `print`: вывод команды можно перехватить в тесте, а `self.style.SUCCESS` в терминале красит строку в зелёный. В проекте `call_command("overdue", days=30)` вызывает команду из тестов, а расписание (cron или Celery из главы о фоновых задачах) запускает `python manage.py overdue`.

## Частые ошибки
- **Опечатка в имени.** Django подскажет: `Unknown command: 'migarte'. Did you mean migrate?`
- **Не то окружение.** Полный текст ошибки из `manage.py`: `ImportError: Couldn't import Django. Are you sure it's installed and available on your PYTHONPATH environment variable? Did you forget to activate a virtual environment?`
- **`makemigrations` без `migrate`.** Запрос к новой таблице падает с `django.db.utils.OperationalError: no such table: library_book`.
- **Миграции не в git.** Файлы из `migrations/` — часть кода. Не закоммитили — у коллеги и на сервере схема будет другой.
- **Правка применённой миграции.** Django помнит, что `0001_initial` уже выполнена, и второй раз её не запустит. Изменили модель — сделайте новую миграцию, а не правьте старую.

:::trap Не та консоль
`Couldn't import Django` — почти всегда вы забыли включить виртуальное
окружение (`source .venv/bin/activate`). А `no such table: library_book` —
забыли `migrate` после `makemigrations`.
:::

`runserver` — только для разработки. На боевом сервере Django запускают
через gunicorn или uvicorn (для них и нужны `wsgi.py` и `asgi.py`).

:::think Зачем две команды, `makemigrations` и `migrate`, если можно было бы сразу менять базу?
Потому что база не одна. Ваша, у коллеги, тестовая, боевая — схема меняется в каждой, и везде должна поменяться одинаково. `makemigrations` один раз записывает изменение в файл, его проверяют на ревью и коммитят. `migrate` потом выполняет этот же файл в каждой базе и помнит, что уже выполнено. Если бы каждая машина сама сравнивала модели с базой, базы разошлись бы при первой же неудачной правке.
:::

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

```exercise
id: predict-command
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.core.management import call_command
  from django.core.management.base import BaseCommand


  class Command(BaseCommand):
      def add_arguments(self, parser):
          parser.add_argument("--days", type=int, default=14)

      def handle(self, *args, **options):
          days = options["days"]
          self.stdout.write(f"Срок в днях: {days}, в неделях: {days // 7}")


  call_command(Command())
  call_command(Command(), days=21)
  call_command(Command(), "--days", "7")
answer: |
  Срок в днях: 14, в неделях: 2
  Срок в днях: 21, в неделях: 3
  Срок в днях: 7, в неделях: 1
explain: |
  Без аргумента работает `default=14`. `days=21` передаёт значение прямо,
  а строка `"7"` из «командной строки» превращается в число благодаря
  `type=int` — поэтому `days // 7` работает во всех трёх случаях.
```

## Итог
- `manage.py` — единая точка входа: сервер, миграции, консоль, пользователи.
- `manage.py` записывает `DJANGO_SETTINGS_MODULE` через `setdefault`, загружает приложения и находит команду в Django или в приложении.
- `makemigrations` пишет файлы миграций, `migrate` применяет их к базе; `showmigrations` и `sqlmigrate` показывают, что применено и какой будет SQL.
- `shell` — консоль с Django, `createsuperuser` — вход в админку.
- Свои команды живут в `management/commands/`; в коде их вызывает `call_command`.
- `runserver` — только для разработки.

# settings.py и секреты {#settings}

## Зачем это
Один и тот же код работает на вашем ноутбуке и на сервере, но вести себя должен по-разному:

| | Ноутбук | Сервер |
|---|---|---|
| `DEBUG` | `True`: подробные страницы ошибок | `False`: короткие ответы |
| База | SQLite-файл `db.sqlite3` | PostgreSQL |
| `ALLOWED_HOSTS` | `localhost` | `library.example` |
| `SECRET_KEY` | любой | длинный случайный, известен только серверу |
| Почта | печатается в консоль | уходит через SMTP |

Ошибка в настройках стоит дорого: включённый на сервере `DEBUG` показывает любому посетителю код, пути и запросы к базе, а утёкший `SECRET_KEY` позволяет подделать вход. В уроке разберём, как Django находит настройки, что значат главные из них, руками проверим, зачем нужен `SECRET_KEY`, и вынесем секреты из кода.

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
- `SECRET_KEY` — ключ, которым Django подписывает данные, которым потом доверяет: сессии, ссылки сброса пароля, сообщения. Знающий ключ может подделать вход.
- `ALLOWED_HOSTS` — с какими доменами сервер согласен работать при
  `DEBUG = False`.

`BASE_DIR` — папка проекта: `Path(__file__)` — путь к самому `settings.py`, два `.parent` поднимают на два уровня, из `config/settings.py` к корню. От неё строят пути к базе SQLite, к загруженным файлам и так далее, и проект работает из любой папки.

## Как Django находит настройки
Какой модуль читать, Django узнаёт из переменной окружения `DJANGO_SETTINGS_MODULE`. Её записывают `manage.py`, `wsgi.py` и `asgi.py` — значение `"config.settings"` и значит файл `config/settings.py`.

Код читает настройки через объект `django.conf.settings`. Он ленивый: модуль импортируется при первом обращении, а его значения накладываются поверх значений по умолчанию из `django/conf/global_settings.py`. Поэтому в вашем `settings.py` нет, например, `APPEND_SLASH`, но `settings.APPEND_SLASH` есть: это значение по умолчанию. И ещё одно правило: Django берёт из модуля только имена, написанные ЗАГЛАВНЫМИ буквами.

```python django
from django.conf import settings

print(settings.DEBUG)
print(settings.TIME_ZONE, settings.USE_TZ)
print(settings.INSTALLED_APPS[-1])
print(settings.DATABASES["default"]["ENGINE"])
print(settings.APPEND_SLASH, settings.is_overridden("APPEND_SLASH"))
print(hasattr(settings, "debug"))
```

`is_overridden` отвечает, задана ли настройка в проекте: `APPEND_SLASH` в тренажёре не задана, работает значение по умолчанию. Строчного `debug` нет вовсе. В тренажёре настройки задаёт модуль `django_lab` через `settings.configure(...)`, поэтому база там `:memory:` — SQLite в оперативной памяти.

## Пример руками: что меняет DEBUG

| | `DEBUG = True` | `DEBUG = False` |
|---|---|---|
| Ошибка в коде (500) | страница с трассировкой, переменными и настройками | короткое «Server Error (500)» |
| Неизвестный адрес (404) | список всех адресов проекта | «Not Found» и одна фраза |
| Пустой `ALLOWED_HOSTS` | можно `localhost`, `*.localhost`, `127.0.0.1`, `[::1]` | `runserver` не стартует: `CommandError: You must set settings.ALLOWED_HOSTS if DEBUG is False.` |
| SQL-запросы | копятся в памяти для отладки | не копятся |
| Статика (CSS, картинки) | `runserver` раздаёт сам | нужен веб-сервер или пакет вроде whitenoise |

Отладочная страница прячет настройки, в имени которых есть `API`, `AUTH`, `TOKEN`, `KEY`, `SECRET`, `PASS` или `SIGNATURE`: вместо значения — звёздочки. Но пароль из настройки с именем `DB_HOST_INFO` она покажет как есть, а код, пути к файлам и SQL-запросы видны всегда. Поэтому на сервере `DEBUG = False` без исключений.

## ALLOWED_HOSTS: зачем серверу знать своё имя
В каждом HTTP-запросе есть заголовок `Host` — имя сайта, к которому обращается браузер. Его может подделать кто угодно: `curl -H "Host: evil.example" http://ваш-сервер/`. Django использует это имя, когда строит полные ссылки, например в письме «сбросить пароль». Если поверить подделанному `Host`, злоумышленник закажет сброс пароля чужого аккаунта, и письмо придёт со ссылкой на его сайт.

Поэтому Django сверяет `Host` со списком `ALLOWED_HOSTS` и на чужое имя отвечает **400 Bad Request**. Проверено в проекте с `ALLOWED_HOSTS = ["library.example"]`: запрос с `Host: library.example` получает 200, а с `Host: evil.example` — 400. При `DEBUG = True` отладочная страница называет причину:

```text
DisallowedHost at /hello/
Invalid HTTP_HOST header: 'evil.example'. You may need to add 'evil.example' to ALLOWED_HOSTS.
```

Формат записей: `"library.example"` — ровно этот домен; `".library.example"` с точкой впереди — домен и все поддомены (`api.library.example`); `"*"` — любой, так делают, только если имя уже проверяет прокси-сервер перед Django. В тренажёре стоит `"*"`, чтобы тестовый клиент работал без настроек.

## Пример руками: зачем SECRET_KEY
Django много чего отдаёт браузеру и потом получает обратно: номер сессии в cookie, ссылку для сброса пароля. Чтобы клиент не мог подменить эти данные, Django их **подписывает**: дописывает к значению код, который вычисляется из значения и секретного ключа. Посмотрим на подпись руками — модуль `django.core.signing` работает с любым ключом:

```python django
from django.core.signing import BadSignature, Signer

signer = Signer(key="ключ-сервера")
token = signer.sign("reader:5")
print(token)
print(signer.unsign(token))

forged = token.replace("reader:5", "reader:1")
try:
    signer.unsign(forged)
except BadSignature as error:
    print("подделка:", error)

thief = Signer(key="ключ-сервера")       # ключ утёк
print(signer.unsign(thief.sign("reader:1")))
print(Signer(key="другой-ключ").sign("reader:5"))
```

Что произошло:

1. Подпись — хвост после последнего двоеточия. Само значение `reader:5` лежит открыто: подпись не шифрует, а только защищает от правки.
2. Подменили `5` на `1` — подпись больше не сходится, `unsign` бросает `BadSignature`. Без ключа правильную подпись не подобрать.
3. Но у кого есть ключ, тот подписывает что угодно: «я читатель №1» проходит проверку. Так и выглядит подделка входа после утечки `SECRET_KEY`.
4. Другой ключ — другая подпись у того же значения.

Пароли пользователей ключ не защищает: они хранятся как хеши с солью и от `SECRET_KEY` не зависят. Утёк ключ — его меняют; при этом все подписанные им сессии перестают действовать, и пользователям придётся войти заново. Чтобы сменить ключ мягко, старый на время кладут в `SECRET_KEY_FALLBACKS`: новые подписи делаются новым ключом, а старые ещё принимаются.

Ключ генерирует сам Django: `python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"` печатает случайную строку из 50 символов.

## Секреты — в переменных окружения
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

Сам Django файл `.env` не читает. Переменные из него попадают в окружение одним из способов: пакет `python-dotenv` (вызов `load_dotenv()` в начале `settings.py`), пакет `django-environ` или Docker Compose со строкой `env_file: .env` — так будет в главе о Docker. Проверено в проекте: без переменной `DJANGO_SECRET_KEY` любая команда `manage.py` падает сразу, на чтении настроек, с `KeyError: 'DJANGO_SECRET_KEY'`. Это хорошо: лучше не запуститься, чем работать с ключом из кода.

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

## Проверка перед выкладкой: check --deploy
У Django есть список проверок именно для боевого сервера. Вот что он сказал о свежем проекте из `startproject` (вывод настоящий, сокращены длинные пояснения):

```text
$ python manage.py check --deploy
SystemCheckError: System check identified some issues:

ERRORS:
?: (mail.E001) Your MAILERS setting uses a development-only email backend in the 'default' entry (django.core.mail.backends.console.EmailBackend).

WARNINGS:
?: (security.W004) You have not set a value for the SECURE_HSTS_SECONDS setting. ...
?: (security.W008) Your SECURE_SSL_REDIRECT setting is not set to True. ...
?: (security.W009) Your SECRET_KEY has less than 50 characters, less than 5 unique characters, or it's prefixed with 'django-insecure-' ...
?: (security.W012) SESSION_COOKIE_SECURE is not set to True. ...
?: (security.W016) You have 'django.middleware.csrf.CsrfViewMiddleware' in your MIDDLEWARE, but you have not set CSRF_COOKIE_SECURE to True. ...
?: (security.W018) You should not have DEBUG set to True in deployment.
?: (security.W020) ALLOWED_HOSTS must not be empty in deployment.

System check identified 8 issues (0 silenced).
```

| Код | О чём | Что сделать на сервере |
|---|---|---|
| `mail.E001` | письма печатаются в консоль | настоящий почтовый бэкенд в `MAILERS` |
| `W004` | браузеру не сказано «только HTTPS» | `SECURE_HSTS_SECONDS`, сначала с малым числом |
| `W008` | нет перенаправления с HTTP на HTTPS | `SECURE_SSL_REDIRECT = True` или прокси |
| `W009` | слабый или стандартный `SECRET_KEY` | длинный случайный ключ из окружения |
| `W012`, `W016` | cookie сессии и CSRF уйдут по HTTP | `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE` |
| `W018` | включён `DEBUG` | `DEBUG = False` |
| `W020` | пустой `ALLOWED_HOSTS` | домены сайта |

`mail.E001` — новая проверка Django 6.1. В 6.1 почту настраивают словарём `MAILERS`, и `startproject` пишет в конец `settings.py` бэкенд, который печатает письма в консоль: удобно на ноутбуке и ошибка на сервере. Команду `check --deploy` полезно запускать в CI с настройками сервера: ошибки найдутся до выкладки.

## Один файл настроек или несколько
Есть два популярных подхода. Первый — один `settings.py`, а всё различие между машинами в переменных окружения, как в примере выше. Второй — пакет `config/settings/` с файлами `base.py`, `dev.py` и `prod.py`, где `dev.py` и `prod.py` начинаются с `from .base import *`, а нужный выбирают через `DJANGO_SETTINGS_MODULE`. Первый проще и честнее: настройки сервера не лежат в репозитории, а один и тот же код точно одинаков везде. В тестах отдельные настройки чаще не нужны: на время теста их меняют декоратором `override_settings`.

## Частые ошибки
- **`"".split(",")` — не пустой список.** Пустая переменная `DJANGO_ALLOWED_HOSTS=` даст `[""]`. Отбрасывайте пустые строки: `[h.strip() for h in hosts if h.strip()]`.
- **Секрет в git.** Удалить коммит мало: ключ остался в истории, в форках и у всех, кто сделал `git pull`. Ключ меняют.
- **Строчные буквы.** `debug = False` Django не прочитает, будет работать значение по умолчанию.
- **Правка настроек на лету.** `settings.DEBUG = True` внутри view меняет поведение всего процесса непредсказуемо. Настройки задают при старте; в тестах — `override_settings`.

:::think Почему `DEBUG = True` опасен на сервере, если сайт с ним прекрасно работает?
Потому что опасен не сайт, а то, что он рассказывает. Любая ошибка 500 показывает посетителю кусок кода, пути к файлам, версии пакетов и SQL-запросы, а любая 404 — карту всех адресов, включая служебные. Это готовая разведка для атаки. Вдобавок в режиме отладки Django копит каждый SQL-запрос в памяти, и долго работающий процесс медленно её съедает.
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
  ссылки сброса пароля, сообщения. Пароли им не шифруются — они хранятся
  как хеши с солью. Но утечка ключа всё равно позволяет подделать вход:
  с ключом можно подписать «я пользователь №1».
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

```exercise
id: predict-env-strings
type: predict
prompt: Что напечатает код? Словарь `env` изображает переменные окружения.
code: |
  env = {"DJANGO_DEBUG": "0", "DJANGO_ALLOWED_HOSTS": ""}

  print(bool(env.get("DJANGO_DEBUG")))
  print(env.get("DJANGO_DEBUG") == "1")
  print(env.get("DJANGO_ALLOWED_HOSTS", "localhost").split(","))
  print(env.get("DJANGO_PORT", 8000))
answer: |
  True
  False
  ['']
  8000
explain: |
  Значения окружения — строки, а непустая строка `"0"` истинна. Явное
  сравнение с `"1"` даёт честное `False`. Переменная `DJANGO_ALLOWED_HOSTS`
  есть, хоть и пустая, поэтому значение по умолчанию не сработало, а
  `"".split(",")` вернул список из одной пустой строки. `DJANGO_PORT` нет —
  вернулось значение по умолчанию, и это число, а не строка.
```

## Итог
- `settings.py` — обычный модуль Python; Django находит его по `DJANGO_SETTINGS_MODULE`, а код читает через `django.conf.settings` (свои значения поверх значений по умолчанию, только ЗАГЛАВНЫЕ имена).
- `DEBUG = False` на боевом сервере; `ALLOWED_HOSTS` — список доменов, чужой `Host` получает 400.
- `SECRET_KEY` подписывает сессии и ссылки: подпись ломается от правки, но с ключом подделывается. Ключ — в окружении, смена — через `SECRET_KEY_FALLBACKS`.
- Секреты — в переменных окружения и `.env`, который не попадает в git.
- Значения окружения — строки: `"0"` истинна, сравнивайте явно; `"".split(",")` — это `[""]`.
- `check --deploy` перечисляет, что поправить перед выкладкой.

# Путь запроса: urls.py → view → HttpResponse {#request-path}

## Зачем это
Понимать, как запрос от браузера или Next.js доходит до вашего кода и как
ответ возвращается обратно, — основа всей работы с Django.

Когда что-то не работает — 404 вместо страницы, 403 на форме, перенаправление, которого вы не ждали, — причина почти всегда на одном из этапов этого пути. Кто знает этапы, тот ищет ошибку за минуту, а не перебирает всё подряд. В уроке пройдём путь по шагам: что приходит на сервер, во что Django это превращает, как ищет нужную функцию, какие слои стоят вокруг неё и из чего состоит ответ.

## Пример руками: что приходит на сервер
Читатель набрал в браузере адрес с поиском. По сети уходит текст примерно такой (сокращено):

```text
GET /hello/?q=%D0%B4%D1%8E%D0%BD%D0%B0&page=2 HTTP/1.1
Host: localhost:8000
Accept-Language: ru
Cookie: sessionid=k3v9...
```

Слово «дюна» в адресе превратилось в `%D0%B4%D1%8E%D0%BD%D0%B0`: в адресе можно передавать только латиницу, поэтому каждый байт UTF-8 записан как `%` и две шестнадцатеричные цифры (так кодируют адреса; подробно — в учебнике Computer Science). Django разбирает этот текст и раскладывает по полям объекта `HttpRequest`:

| Что в запросе | Где это в Django |
|---|---|
| `GET` | `request.method` |
| `/hello/` | `request.path` |
| `?q=...&page=2` | `request.GET` — уже раскодированное: `q` равно `дюна` |
| `Host: localhost:8000` | `request.get_host()` (с проверкой `ALLOWED_HOSTS`) |
| `Accept-Language: ru` | `request.headers["Accept-Language"]` |
| `Cookie: ...` | `request.COOKIES` |
| тело запроса (у POST) | `request.body` — байты, `request.POST` — поля формы |

Проверим в тренажёре:

```python django
from django.http import HttpResponse
from django.urls import path
from django_lab import client


def inspect(request):
    print("method:", request.method)
    print("path:", request.path)
    print("GET:", request.GET)
    print("Accept-Language:", request.headers["Accept-Language"])
    print("META:", request.META["HTTP_ACCEPT_LANGUAGE"])
    print("host:", request.get_host())
    return HttpResponse("ok")


c = client([path("hello/", inspect)])
c.get("/hello/?q=дюна&page=2", headers={"Accept-Language": "ru"})
```

`request.headers` — удобный словарь заголовков, регистр букв в имени неважен. Те же данные лежат и в старом словаре `request.META` в стиле WSGI: с приставкой `HTTP_`, заглавными буквами и подчёркиваниями. Тестовый клиент представляется сайтом `testserver`.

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

## Пример руками: из чего состоит ответ
`HttpResponse` — объект с тремя частями: статус, заголовки и тело. Посмотрим на каждую:

```python django
from django.http import HttpResponse

response = HttpResponse("Привет")
print(response.status_code, response["Content-Type"])
print(response.content)
print(len("Привет"), "букв,", len(response.content), "байт")

response = HttpResponse("Книга добавлена", status=201, content_type="text/plain; charset=utf-8")
response["X-Library"] = "open"
print(response.status_code, response.reason_phrase)
print(response.headers)
```

Что видно:

- Статус по умолчанию — 200, тип — `text/html; charset=utf-8`: Django считает, что вы отдаёте HTML в UTF-8.
- Тело хранится **байтами**: строку «Привет» Django закодировал в UTF-8, и шесть букв стали двенадцатью байтами. Вот почему в тренажёре пишут `response.content.decode()` — обратное превращение байтов в строку.
- Статус и тип задаются параметрами `status` и `content_type`; `reason_phrase` — словесная часть статуса, для 201 это `Created`.
- Заголовки задаются как элементы словаря: `response["X-Library"] = "open"`.

## Пример руками: как Django ищет адрес
Возьмём таблицу адресов из трёх строк и запрос `/books/7/`. Django отрезает от пути ведущий слеш и сравнивает остаток `books/7/` с шаблонами по очереди:

| Шаг | Шаблон | Подходит к `books/7/`? |
|---|---|---|
| 1 | `about/` | нет: другие буквы |
| 2 | `books/` | нет: шаблон кончился, а в адресе ещё `7/` |
| 3 | `books/<int:pk>/` | да: `pk = 7`, вызвать `book_detail(request, pk=7)` |

Дальше Django не ищет: первый подходящий шаблон побеждает. Если не подошёл ни один, ответ — 404. Результат поиска можно получить и без запроса — функцией `resolve`:

```python django
from django.http import HttpResponse
from django.urls import Resolver404, path, resolve
from django_lab import client


def book_list(request):
    return HttpResponse("Все книги")


def book_detail(request, pk):
    return HttpResponse(f"Книга №{pk}")


client([
    path("books/", book_list, name="book-list"),
    path("books/<int:pk>/", book_detail, name="book-detail"),
])

match = resolve("/books/7/")
print(match.func.__name__, match.kwargs, match.url_name, match.route)
print(resolve("/books/").func.__name__)
try:
    resolve("/books/abc/")
except Resolver404:
    print("/books/abc/ — ни один path() не подошёл")
```

`resolve` возвращает найденную функцию, её аргументы и шаблон — удобно, когда непонятно, почему адрес попадает «не туда».

## Middleware: слои вокруг view
Middleware — код, который выполняется на каждый запрос до view и на каждый ответ после неё. Вот слои, которые `startproject` прописывает в `settings.py` Django 6.1 (порядок важен):

| Слой | Что делает |
|---|---|
| `SecurityMiddleware` | заголовки безопасности, перенаправление на HTTPS (если включено) |
| `SessionMiddleware` | читает cookie сессии и даёт `request.session` |
| `CommonMiddleware` | дописывает слеш к адресу (`APPEND_SLASH`) |
| `CsrfViewMiddleware` | проверяет CSRF-токен у POST-запросов |
| `AuthenticationMiddleware` | находит пользователя по сессии: `request.user` |
| `MessageMiddleware` | одноразовые сообщения вроде «Книга добавлена» |
| `XFrameOptionsMiddleware` | запрещает показывать сайт во фрейме на чужом сайте |

Запрос проходит слои сверху вниз, ответ — снизу вверх, как луковица. Поэтому `AuthenticationMiddleware` стоит ниже `SessionMiddleware`: пользователя ищут по сессии, и сессия к этому моменту уже должна быть прочитана. В тренажёре слоёв пять: нет `SecurityMiddleware` и `XFrameOptionsMiddleware`.

Middleware — это функция, которая получает следующий слой (`get_response`) и возвращает новую функцию от запроса. Соберём «луковицу» руками, как её собирает Django из списка `MIDDLEWARE`:

```python django
from django.http import HttpResponse
from django.test import RequestFactory


def outer(get_response):
    def middleware(request):
        print("outer: до view")
        response = get_response(request)
        print("outer: после view")
        response["X-Outer"] = "1"
        return response
    return middleware


def inner(get_response):
    def middleware(request):
        print("inner: до view")
        response = get_response(request)
        print("inner: после view")
        return response
    return middleware


def view(request):
    print("view работает")
    return HttpResponse("ok")


handler = outer(inner(view))       # так Django собирает список MIDDLEWARE
response = handler(RequestFactory().get("/hello/"))
print(response["X-Outer"])
```

`RequestFactory` создаёт объект запроса без сервера и без поиска адреса — удобно, чтобы проверить один слой. В проекте свой слой подключают строкой в `MIDDLEWARE`, например `"library.middleware.timing_middleware"`. Типичные задачи для своего middleware: замерить время ответа и дописать его в заголовок, записать в журнал каждый запрос, проверить ключ API у всех адресов `/api/`.

:::trap Завершающий слеш
Django-адреса принято писать со слешем на конце: `"hello/"`. Если прийти
на `/hello`, Django ответит перенаправлением 301 на `/hello/` (настройка
`APPEND_SLASH`). Для GET это незаметно, а POST при перенаправлении теряет
тело — и Django в режиме DEBUG прямо скажет об этом ошибкой. Следите, чтобы
фронтенд вызывал адреса со слешем.
:::

Вот эта ошибка целиком (Django 6.1 при `DEBUG = True`, POST на `/hello` без слеша):

```text
RuntimeError: You called this URL via POST, but the URL doesn't end in a slash and you have APPEND_SLASH set. Django can't redirect to the slash URL while maintaining POST data. Change your form to point to testserver/hello/ (note the trailing slash), or set APPEND_SLASH=False in your Django settings.
```

## Частые ошибки
- **Скобки в `path()`.** `path("hello/", hello())` вызывает функцию прямо при загрузке `urls.py`, и проект не стартует: `TypeError: hello() missing 1 required positional argument: 'request'`. Функцию передают без скобок — вызовет её Django.
- **Забыли `return`.** View вернула `None`: `ValueError: The view lab.models.silent didn't return an HttpResponse object. It returned None instead.` В проекте вместо `lab.models` будет путь к вашему модулю, например `library.views`.
- **Вернули строку.** `return "Привет"` вместо `HttpResponse("Привет")` — падает уже middleware: `AttributeError: 'str' object has no attribute 'status_code'`.
- **Слеш в начале шаблона.** `path("/hello/", ...)` никогда не совпадёт: Django сравнивает путь без ведущего слеша. Команда `check` предупреждает: `(urls.W002) Your URL pattern '/hello/' has a route beginning with a '/'. Remove this slash as it is unnecessary.`

:::think Зачем ответ идёт обратно через все слои, если view уже всё решила?
Потому что многим слоям нужен готовый ответ. Сессия сохраняется после view: только тогда известно, что view в неё записала, и можно поставить cookie. Заголовки безопасности дописываются к любому ответу, какую бы view ни вызвали. Замер времени тоже возможен только вокруг view. Одна точка «после» для всех адресов избавляет от необходимости повторять это в каждой view.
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

```exercise
id: predict-middleware-order
type: predict
prompt: |
  Два слоя и view собраны руками, как в уроке. Что напечатает код? Строка
  вместо настоящего запроса здесь не мешает: слои её только передают.
code: |
  def a(get_response):
      def middleware(request):
          print("A до")
          response = get_response(request)
          print("A после")
          return response
      return middleware


  def b(get_response):
      def middleware(request):
          print("B до")
          response = get_response(request)
          print("B после")
          return response
      return middleware


  def view(request):
      print("view")
      return "ответ"


  handler = a(b(view))
  print(handler("запрос"))
answer: |
  A до
  B до
  view
  B после
  A после
  ответ
explain: |
  `a` — внешний слой: он первым видит запрос и последним — ответ. Внутри
  `a` вызывается `b`, внутри `b` — view. На обратном пути порядок
  зеркальный: сначала завершается `b`, потом `a`. Последней печатается
  строка, которую вернула цепочка.
```

## Итог
- Запрос: middleware → `urlpatterns` сверху вниз → view → `HttpResponse` → middleware.
- `HttpRequest` раскладывает запрос по полям: `method`, `path`, `GET`, `headers`, `COOKIES`, `body`.
- `HttpResponse` — статус, заголовки и тело в байтах (UTF-8 по умолчанию).
- View — функция `(request) -> HttpResponse`, адреса — список `path()`; найденное можно проверить через `resolve`.
- Middleware — слои-«луковица»: запрос сверху вниз, ответ снизу вверх.
- Адреса пишутся без ведущего и с завершающим слешем.
- В тренажёре запрос отправляет `client(urlpatterns).get(...)`.

# Параметры в адресе и include() {#path-params}

## Зачем это
У каждой книги свой адрес: `/api/books/5/`. Нужно достать из адреса номер,
а адреса приложений держать каждое в своём файле.

Книг в каталоге десять тысяч, и писать по `path()` на каждую невозможно. Нужен один шаблон с изменяемой частью: «`books/`, потом номер, потом слеш». А когда приложений станет несколько, у каждого должна быть своя таблица адресов, чтобы корневой `urls.py` не превратился в простыню на двести строк. В уроке разберём, как Django вытаскивает параметр из адреса, руками посмотрим, во что превращается шаблон, напишем свой конвертер и научимся строить адреса по имени, а не склеивать строки.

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

## Пример руками: во что превращается шаблон
Внутри Django каждый шаблон `path()` превращается в регулярное выражение, а конвертер даёт для него кусочек. Посмотрим на готовое выражение и проверим его на нескольких адресах:

```python django
from django.urls import path


def book_detail(request, pk):
    ...


route = path("books/<int:pk>/", book_detail)
print(route.pattern.regex.pattern)
for url in ["books/5/", "books/042/", "books/-5/", "books/5.0/", "books/5"]:
    m = route.pattern.regex.search(url)
    print(url, "->", dict(m.groupdict()) if m else None)
```

Прочитаем выражение `^books/(?P<pk>[0-9]+)/\Z` по кусочкам: `^` — начало строки; `books/` — эти буквы как есть; `(?P<pk>[0-9]+)` — группа с именем `pk` из одной или нескольких цифр (этот кусочек дал конвертер `int`); `/` — слеш; `\Z` — конец строки, после слеша ничего быть не должно. Найденный текст группы — пока строка `"042"`; дальше конвертер вызывает `int("042")`, и во view приходит число 42.

| Адрес | Совпал? | Что получит view |
|---|---|---|
| `books/5/` | да | `pk=5` |
| `books/042/` | да | `pk=42` — та же книга, что `/books/42/` |
| `books/-5/` | нет: минус — не цифра | — |
| `books/5.0/` | нет: точка — не цифра | — |
| `books/5` | нет: не хватает слеша | — (Django перенаправит на `books/5/`, урок 5) |

Отсюда же видно, почему view может смело писать `pk + 1`: нецифровой адрес до неё не доходит.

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

## Свой конвертер
Пусть в каталоге есть архив по годам: `/archive/1965/`. Подойдёт и `int`, но тогда пройдёт и `/archive/7/`, и `/archive/123456/`. Свой конвертер — класс с регулярным выражением `regex` и двумя методами: `to_python` превращает текст из адреса в значение для view, `to_url` — значение обратно в текст, когда Django строит адрес.

```python django
from django.http import HttpResponse
from django.urls import path, register_converter
from django.urls.converters import get_converters
from django_lab import client


class YearConverter:
    regex = "[0-9]{4}"

    def to_python(self, value):
        return int(value)

    def to_url(self, value):
        return f"{value:04d}"


# В проекте регистрируют один раз, в urls.py. Тренажёр запускает код
# снова и снова, поэтому сначала проверяем, не зарегистрирован ли уже.
if "year" not in get_converters():
    register_converter(YearConverter, "year")


def archive(request, year):
    return HttpResponse(f"Книги {year} года, тип {type(year).__name__}")


c = client([path("archive/<year:year>/", archive)])
print(c.get("/archive/1965/").content.decode())
print(c.get("/archive/65/").status_code)
```

Проверка перед регистрацией здесь не для красоты: с Django 6.0 повторная регистрация того же имени — ошибка `ValueError: Converter 'year' is already registered.` Раньше Django молча заменял старый конвертер новым.

Для совсем особых случаев есть `re_path()` — шаблон сразу регулярным выражением: `re_path(r"^archive/(?P<year>[0-9]{4})/$", archive)`. Конвертеров у него нет, во view придёт строка. В старых проектах вы встретите функцию `url()` — это прежнее имя `re_path`, её убрали в Django 4.0.

## include(): адреса по приложениям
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

Пройдём запрос `/api/books/7/` руками:

| Шаг | Где ищет Django | Шаблон | Остаток адреса |
|---|---|---|---|
| 1 | `config/urls.py` | `admin/` — не подходит | `api/books/7/` |
| 2 | `config/urls.py` | `api/books/` — префикс совпал, отрезаем | `7/` |
| 3 | `library/urls.py` | `""` — не подходит: остаток не пуст | `7/` |
| 4 | `library/urls.py` | `<int:pk>/` — подходит | вызвать `book_detail(request, pk=7)` |

Django отрезает совпавший префикс `api/books/` и ищет остаток в
`library/urls.py`. В тренажёре вместо строки `"library.urls"` в `include()`
можно передать список адресов. Приложение при этом не знает, под каким префиксом его подключат: перенести каталог с `api/books/` на `api/v2/books/` — правка одной строки в корневом файле.

## Имена адресов и reverse()
`name=` даёт адресу имя, а `reverse("book-detail", args=[5])` строит по нему
путь `/api/books/5/`. Так адреса не приходится собирать из строк руками.

```python django
from django.http import HttpResponse
from django.urls import NoReverseMatch, include, path, reverse
from django_lab import client


def book_list(request):
    return HttpResponse("Все книги")


def book_detail(request, pk):
    return HttpResponse(f"Книга №{pk}")


book_urls = [
    path("", book_list, name="book-list"),
    path("<int:pk>/", book_detail, name="book-detail"),
]
client([path("api/books/", include(book_urls))])

print(reverse("book-list"))
print(reverse("book-detail", args=[5]))
print(reverse("book-detail", kwargs={"pk": 12}))
try:
    reverse("book-detial", args=[5])
except NoReverseMatch as error:
    print(error)
try:
    reverse("book-detail", args=["abc"])
except NoReverseMatch as error:
    print(error)
```

`reverse` проходит путь поиска наоборот: по имени находит шаблон, подставляет значение через `to_url` конвертера и проверяет результат тем же выражением. Поэтому опечатка в имени и значение не того формата одинаково дают `NoReverseMatch`, а не кривую ссылку. Сообщение во втором случае показывает даже проверенное выражение.

Зачем это нужно: ссылки на книгу встречаются в письмах, в ответах API, в шаблонах (`{% url "book-detail" book.pk %}`) и в тестах. Если адрес поменяется, при `reverse` правят одну строку в `urls.py`, а при склеенных строках — ищут все `f"/api/books/{pk}/"` по проекту. Когда приложений несколько, имена могут совпасть; тогда в `library/urls.py` пишут `app_name = "library"`, а адрес строят как `reverse("library:book-detail", args=[5])`.

## Что класть в путь, а что в строку запроса
| Что | Где | Пример |
|---|---|---|
| какая именно книга | в пути | `/api/books/7/` |
| поиск и фильтры | в строке запроса | `?q=дюна&year_from=1970` |
| страница и сортировка | в строке запроса | `?page=2&sort=-year` |
| вложенный ресурс | в пути | `/api/books/7/loans/` — выдачи книги №7 |

Правило простое: путь отвечает на вопрос «что это», строка запроса — «как показать». Адрес без строки запроса должен оставаться осмысленным: `/api/books/` — все книги, `/api/books/?q=дюна` — те же книги, только отфильтрованные.

## Когда адрес не находится: страница 404 в режиме отладки
При `DEBUG = True` Django на неизвестный адрес показывает, что именно он перебрал. Вот текст такой страницы из нашего проекта, где в корневом `urls.py` два адреса — админка и `hello/` (страница настоящая, здесь без оформления):

```text
Page not found (404)
Request Method: GET
Request URL: http://localhost/nope/
Using the URLconf defined in config.urls, Django tried these URL patterns, in this order:
admin/ [namespace='admin']
hello/
The current path, nope/, didn’t match any of these.
```

Читается так: таблица адресов взята из `config.urls`, шаблоны перебраны сверху вниз, путь `nope/` не подошёл ни к одному. Если шаблона вашей новой view в этом списке нет, значит, не подключён `include()` или опечатка в префиксе. Если шаблон есть, но не совпадает, сравните его с путём посимвольно: слеш на конце, дефис вместо подчёркивания, `book` вместо `books`. В тренажёре таблица адресов называется `lab.urls`.

## Частые ошибки
- **Имя параметра не совпало с аргументом.** `path("books/<int:id>/", book_detail)` при `def book_detail(request, pk)` даёт `TypeError: book_detail() got an unexpected keyword argument 'id'`. Параметр передаётся по имени.
- **Префикс `include()` без слеша.** `path("api/books", include(...))` и внутри `<int:pk>/` дают адрес `/api/books5/`: Django склеивает шаблоны как строки. Проверено: `/api/books5/` отвечает книгой №5, а `/api/books/5/` — 404.
- **`str` вместо `int`.** Без конвертера `int` во view приходит строка, и `pk + 1` падает: `TypeError: can only concatenate str (not "int") to str`.
- **Общий шаблон выше конкретного.** `books/<str:title>/` выше `books/new/` перехватит и `new` (задача ниже).

:::think Почему на `/books/abc/` Django отвечает 404, а не пускает `abc` во view, чтобы та ответила 400 «номер должен быть числом»?
Потому что адрес — это имя ресурса. `/books/abc/` — не «книга с неправильным номером», а просто несуществующий адрес, как опечатка в имени файла. 400 означает «ресурс есть, но вы неправильно о нём спросили»: например, `?page=abc` для существующего списка. Формат пути проверяет таблица адресов, а значения в строке запроса — view.
:::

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

```exercise
id: predict-converters
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.http import HttpResponse
  from django.urls import path
  from django_lab import client


  def book_detail(request, pk):
      return HttpResponse(f"pk={pk + 1 - 1}")


  c = client([path("books/<int:pk>/", book_detail)])
  for url in ["/books/7/", "/books/007/", "/books/-7/", "/books/seven/"]:
      response = c.get(url)
      if response.status_code == 200:
          print(url, "→", response.content.decode())
      else:
          print(url, "→", response.status_code)
answer: |
  /books/7/ → pk=7
  /books/007/ → pk=7
  /books/-7/ → 404
  /books/seven/ → 404
explain: |
  Конвертер `int` пропускает только цифры, поэтому `007` подходит и
  превращается в число 7 (арифметика во view это подтверждает). Минус и буквы
  не цифры: шаблон не совпал, view не вызывалась, ответ 404.
```

## Итог
- `<int:pk>` — параметр с конвертером: формат проверен, тип приведён.
- Шаблон `path()` превращается в регулярное выражение; конвертер даёт его кусочек и функцию `to_python`.
- Свой конвертер — класс с `regex`, `to_python`, `to_url`; регистрируется один раз.
- Неподходящий конвертер — `path()` не совпал, в итоге 404.
- `include()` подключает адреса приложения под префиксом (со слешем на конце).
- `name=` и `reverse()` строят адреса по имени; `app_name` разводит одинаковые имена.
- Первый подходящий `path()` побеждает: конкретные адреса — выше общих.

# JSON, request.GET и request.method {#json}

## Зачем это
Фронтенд на Next.js ждёт от Django JSON, а не HTML. Нужно уметь отдавать
JSON и читать из запроса параметры и метод.

Типичный разговор фронтенда с API выглядит так: «дай книги, где в названии есть "дюна", вторую страницу» — это GET со строкой запроса; «выдай книгу №5 читателю» — это POST с JSON в теле. В уроке разберём оба направления: как Django разбирает строку запроса, как словарь Python становится JSON-ответом (и почему кириллица в нём выглядит странно), как прочитать JSON из тела запроса и как ограничить методы.

## Пример руками: строка запроса и QueryDict
Строку `?q=дюна&tag=fantasy&tag=classic&page=2` Django кладёт в `request.GET` — объект `QueryDict`. Он похож на словарь, но со своими правилами. Разберём их на строке, какой её видит сервер — с раскодированной кириллицей, повтором ключа и пустым значением:

```python django
from django.http import QueryDict

qd = QueryDict("q=%D0%B4%D1%8E%D0%BD%D0%B0&tag=fantasy&tag=classic&page=2&empty=&sort=+year")
print(qd)
print(qd.get("q"), qd["page"], type(qd["page"]).__name__)
print(qd.get("tag"), qd.getlist("tag"))
print(repr(qd.get("empty")), qd.get("missing"), qd.get("missing", "1"))
print(repr(qd["sort"]))
print(qd.dict())
try:
    qd["tag"] = "new"
except AttributeError as error:
    print(error)
try:
    qd["missing"]
except KeyError as error:
    print("KeyError:", error)
```

Что важно запомнить:

- Значения раскодированы: `%D0%B4...` стало «дюна». Делать `unquote` руками не нужно.
- Каждое значение — **строка**, даже `page=2`.
- Ключ может повторяться, поэтому внутри у каждого ключа список. `get("tag")` возвращает **последнее** значение (`classic`), а все — `getlist("tag")`.
- Пустое значение (`empty=`) — пустая строка, а не `None`. `None` будет, только если ключа нет вовсе.
- Плюс в строке запроса означает пробел: `sort=+year` превратился в `" year"`. Поэтому сортировку «по убыванию» в адресах пишут минусом: `sort=-year`.
- `request.GET` нельзя менять: `This QueryDict instance is immutable`. Нужна изменённая копия — `request.GET.copy()`.
- `qd["missing"]` без ключа бросает `KeyError`, как обычный словарь. Во view это ответ 500, поэтому необязательные параметры читают через `get` со значением по умолчанию.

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

## Пример руками: как словарь становится JSON
`JsonResponse` делает три шага: превращает словарь в текст JSON функцией `json.dumps`, кодирует текст в байты UTF-8 и ставит заголовок. Посмотрим на результат:

```python django
import json
from datetime import date
from decimal import Decimal

from django.http import JsonResponse

print(JsonResponse({"title": "Дюна"}).content)
print(JsonResponse({"title": "Дюна"}, json_dumps_params={"ensure_ascii": False}).content.decode())
print(JsonResponse({"due": date(2026, 12, 20), "fine": Decimal("12.50")}).content.decode())
try:
    json.dumps({"due": date(2026, 12, 20)})
except TypeError as error:
    print(error)
try:
    JsonResponse([1, 2])
except TypeError as error:
    print(error)
print(JsonResponse({"detail": "нет"}, status=404).status_code)
```

Первая строка удивляет: в байтах ответа лежит `{"title": "\u0414\u044e\u043d\u0430"}`. По умолчанию `json.dumps` записывает любой символ вне ASCII как `\u` и четыре шестнадцатеричные цифры кода (у «Д» код 0414). В выводе `print` обратная косая черта удвоена: так Python показывает её внутри `bytes`. Это законный JSON: `JSON.parse` в браузере и `response.json()` в тренажёре вернут «Дюна». Неудобства два: такой ответ не прочитать глазами в `curl` и в журналах, и он длиннее — шесть байтов на букву вместо двух. Параметр `json_dumps_params={"ensure_ascii": False}` отключает замену, и кириллица уходит обычным UTF-8.

Вторая особенность — типы. Обычный `json.dumps` знает только словари, списки, строки, числа, `True`/`False` и `None`; на дату он отвечает `Object of type date is not JSON serializable`. `JsonResponse` пользуется кодировщиком `DjangoJSONEncoder`, который умеет больше:

| Значение Python | В JSON |
|---|---|
| `date(2026, 12, 20)` | `"2026-12-20"` |
| `datetime` | строка ISO 8601, например `"2026-12-20T10:30:00Z"` |
| `Decimal("12.50")` | `"12.50"` — строка, а не число |
| `UUID(...)` | строка |

`Decimal` превращается в строку нарочно: в JavaScript число — двоичная дробь, и `12.50` могло бы стать `12.5`, а большие суммы — потерять копейки. Строку фронтенд разберёт сам, точность не потеряется.

## Тело запроса: JSON от фронтенда
Когда фронтенд отправляет `fetch("/api/loans/", {method: "POST", body: JSON.stringify({book_id: 5})})`, данные приходят в теле запроса. `request.POST` разбирает только формы (`application/x-www-form-urlencoded` и `multipart/form-data`); для JSON он пуст, а сырые байты лежат в `request.body`:

```python django
import json

from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_POST
from django_lab import client


@require_POST
def create_loan(request):
    print("request.POST:", request.POST)
    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse({"error": "Тело запроса — не JSON"}, status=400)
    if "book_id" not in data:
        return JsonResponse({"error": "Нужно поле book_id"}, status=400)
    return JsonResponse({"book_id": data["book_id"], "status": "выдана"}, status=201)


c = client([path("api/loans/", create_loan)])
r = c.post("/api/loans/", {"book_id": 5}, content_type="application/json")
print(r.status_code, r.json())
r = c.post("/api/loans/", "book_id=5", content_type="application/json")
print(r.status_code, r.json())
r = c.post("/api/loans/", {"reader": 3}, content_type="application/json")
print(r.status_code, r.json())
```

Тестовый клиент сам превращает словарь в JSON, если указать `content_type="application/json"`. Обратите внимание на порядок проверок: сначала «это вообще JSON?», потом «есть ли нужные поля?» — и на каждый отказ понятный ответ 400. Без проверок кривое тело дало бы `JSONDecodeError`, а отсутствие поля — `KeyError`, и оба превратились бы в 500. Писать такие проверки руками для каждого поля утомительно; в главе о Django Ninja их возьмёт на себя схема данных.

## Методы: GET, POST и 405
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

Подробнее о том, что именно отвечает декоратор и как одна view обслуживает два метода:

```python django
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_GET, require_http_methods, require_safe
from django_lab import client


@require_GET
def book_list(request):
    return JsonResponse({"count": 0, "results": []})


@require_safe
def book_list_safe(request):
    return JsonResponse({"count": 0, "results": []})


@require_http_methods(["GET", "POST"])
def books(request):
    if request.method == "POST":
        return JsonResponse({"created": True}, status=201)
    return JsonResponse({"count": 0})


c = client([path("a/", book_list), path("b/", book_list_safe), path("c/", books)])
r = c.post("/a/")
print(r.status_code, r["Allow"], repr(r.content))
print(c.head("/a/").status_code, c.head("/b/").status_code)
print(c.post("/c/").status_code, c.get("/c/").status_code, c.delete("/c/").status_code)
```

Ответ 405 пустой, но с заголовком `Allow: GET` — клиент узнаёт, какие методы можно. Метод `HEAD` (как GET, но без тела; так проверяют, жив ли адрес) `@require_GET` не пропускает, а `@require_safe` пропускает: он разрешает GET и HEAD. Внутри `@require_http_methods(["GET", "POST"])` одна view ветвится по `request.method`.

## Коды ответа, которые нужны API

| Код | Когда | Пример в «Библиотеке» |
|---|---|---|
| 200 OK | всё хорошо, вот данные | список книг |
| 201 Created | создан новый объект | выдача оформлена |
| 204 No Content | готово, отвечать нечем | выдача удалена |
| 400 Bad Request | запрос составлен неправильно | `year_from=давно`, тело не JSON |
| 403 Forbidden | вы известны, но нельзя | чужая выдача, нет CSRF-токена |
| 404 Not Found | такого нет | книга №9999 |
| 405 Method Not Allowed | адрес есть, метод не тот | POST на список только для чтения |
| 500 Internal Server Error | ошибка в коде сервера | необработанное исключение |

Главное различие: 4xx — «клиент, поправь запрос», 5xx — «сервер виноват». Ответ 500 на кривой ввод — всегда ошибка в вашем коде: ввод нужно проверить и ответить 400.

## Почему POST из браузера может получить 403
В тренажёре POST-запросы проходят спокойно, но в браузере тот же запрос может получить 403. Это `CsrfViewMiddleware`: он требует, чтобы POST-запрос нёс секретный токен из cookie, — так чужой сайт не сможет отправить форму от имени вашего пользователя. Тестовый клиент проверку по умолчанию пропускает. Если её включить (`Client(enforce_csrf_checks=True)`), тот же POST получит 403, а в журнале будет строка `Forbidden (CSRF cookie not set.)`. Как с этим работают формы и API со входом по сессии, разберём в главе о пользователях.

## Частые ошибки
- **`int(request.GET["page"])` без проверок.** Нет параметра — `KeyError`, `page=abc` — `ValueError`, и оба становятся 500.
- **`get` вместо `getlist`.** Из `?tag=a&tag=b` `get("tag")` вернёт только `b`.
- **`request.POST` для JSON.** Он пуст; JSON читают из `request.body`.
- **Статус по умолчанию.** Созданный объект с кодом 200, а ошибка ввода с кодом 200 и полем `error` путают фронтенд. Задавайте `status=`.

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

:::think Почему фронтенду удобнее получить `"12.50"` строкой, чем число `12.5`?
Потому что деньги — не дробь. В JavaScript все числа двоичные с плавающей точкой, и `0.1 + 0.2` там тоже не равно `0.3`. Строка доезжает до фронтенда ровно такой, какой её записал сервер: с двумя знаками после точки, без потери копеек. Фронтенд показывает её как есть или считает в целых копейках. Ровно поэтому в Python для денег берут `Decimal`, а не `float`.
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

```exercise
id: predict-querydict
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.http import QueryDict

  qd = QueryDict("tag=fantasy&tag=classic&page=2&q=")
  print(qd.get("tag"))
  print(qd.getlist("tag"))
  print(qd.get("page") + "1")
  print(repr(qd.get("q")), qd.get("sort", "title"))
answer: |
  classic
  ['fantasy', 'classic']
  21
  '' title
explain: |
  `get` берёт последнее значение повторяющегося ключа, `getlist` — все.
  Значения — строки, поэтому `"2" + "1"` склеивает их в `"21"`. Пустое
  `q=` — пустая строка, а ключа `sort` нет вовсе, и сработало значение по
  умолчанию.
```

## Итог
- `request.GET` — `QueryDict`: значения раскодированы и всегда строки; `get` берёт последнее, `getlist` — все; `+` в строке запроса — пробел.
- `JsonResponse(dict, status=...)` — ответ в JSON; список — с `safe=False` или внутри словаря.
- Кириллица по умолчанию уходит как `\uXXXX`; `json_dumps_params={"ensure_ascii": False}` оставляет UTF-8. Даты и `Decimal` становятся строками.
- JSON из тела — `json.loads(request.body)` с проверкой формата и полей; `request.POST` — только для форм.
- `@require_GET` / `@require_http_methods` отвечают 405 с заголовком `Allow`; `@require_safe` пропускает и HEAD.
- Неверный ввод — 400 с понятным сообщением, а не 500.

# 404: Http404 и get_object_or_404 {#not-found}

## Зачем это
Запросили книгу, которой нет, — клиент должен получить 404, а не «сервер
упал». Это разница между понятным ответом и ошибкой в логах.

Ситуация обычная: книгу списали, а ссылка на неё осталась в закладках, в письме, в поисковике. Если view на такой запрос падает, читатель видит «Server Error (500)», фронтенд не понимает, что показать, а в журнал ошибок прилетает тревога, хотя ничего страшного не произошло. В уроке разберём, как Django превращает исключения в коды ответа, как устроен `get_object_or_404` изнутри, где он не помогает и как отвечать на ошибки в API.

## Как это устроено
Немного забежим вперёд — в следующей главе модели разберём подробно. Пока
достаточно знать: `Book.objects.get(pk=5)` достаёт одну запись или бросает
исключение `Book.DoesNotExist`.

Если исключение вылетело из view и никто его не поймал, Django отвечает
**500**. Чтобы ответить 404, бросают `Http404` — или пользуются сокращением
`get_object_or_404`, которое делает `get()` и превращает `DoesNotExist`
в `Http404`.

## Пример руками: какое исключение какой ответ даёт
Django ловит исключения из view и для нескольких особых типов отвечает своим кодом. Проверим все сразу; `raise_request_exception=False` просит тестовый клиент показать ответ, как его увидит браузер, а не пробрасывать исключение в наш код:

```python django
from django.core.exceptions import BadRequest, PermissionDenied, SuspiciousOperation
from django.http import Http404, HttpResponse
from django.urls import path
from django_lab import client


def not_found(request):
    raise Http404("Книга снята с выдачи")


def forbidden(request):
    raise PermissionDenied


def bad(request):
    raise BadRequest("Неверный номер страницы")


def suspicious(request):
    raise SuspiciousOperation("Странный запрос")


def broken(request):
    return HttpResponse(1 / 0)


c = client([
    path("a/", not_found), path("b/", forbidden), path("c/", bad),
    path("d/", suspicious), path("e/", broken),
], raise_request_exception=False)
for url in ["/a/", "/b/", "/c/", "/d/", "/e/"]:
    print(url, c.get(url).status_code)
```

| Исключение во view | Ответ | Когда бросать |
|---|---|---|
| `Http404` | 404 | объекта нет |
| `PermissionDenied` | 403 | объект есть, но этому пользователю нельзя |
| `BadRequest` | 400 | запрос составлен неправильно |
| `SuspiciousOperation` | 400 | запрос похож на атаку (Django бросает сам, например на чужой `Host`) |
| любое другое | 500 | никогда нарочно: это ошибка в коде |

## Пример руками: get_object_or_404 изнутри
В `get_object_or_404` нет никакой магии. Вот почти точная её копия:

```python static
def my_get_object_or_404(model, **conditions):
    try:
        return model.objects.get(**conditions)
    except model.DoesNotExist:
        raise Http404(f"No {model._meta.object_name} matches the given query.")
```

Настоящая функция работает так же, и текст у неё такой же. В тренажёре язык русский (`LANGUAGE_CODE = "ru"`), поэтому сообщение переведено:

```python django
from django.db import models
from django.http import Http404
from django.shortcuts import get_list_or_404, get_object_or_404
from django_lab import create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)


create_tables(Book)
Book.objects.create(title="Дюна")
Book.objects.create(title="Дюна")
Book.objects.create(title="Солярис")

try:
    get_object_or_404(Book, pk=999)
except Http404 as error:
    print("Http404:", error)
try:
    get_object_or_404(Book, title="Дюна")
except Book.MultipleObjectsReturned as error:
    print("MultipleObjectsReturned:", error)
try:
    Book.objects.get(pk=999)
except Book.DoesNotExist as error:
    print("DoesNotExist:", error)
print(len(get_list_or_404(Book, title="Дюна")))
try:
    get_list_or_404(Book, title="Пикник")
except Http404 as error:
    print("Http404:", error)
```

Три вывода из этого примера:

1. В английском проекте сообщение будет `No Book matches the given query.`, в тренажёре — «Не нашлось Book, подходящих под запрос.»; а `get()` без обёртки пишет `Book matching query does not exist.`
2. `get_object_or_404` ловит только «не нашлось». Если подошло **несколько** записей, `get()` бросает `MultipleObjectsReturned` (`get() returned more than one Book -- it returned 2!`), и это уже 500. Искать через `get` можно только по полю, которое однозначно определяет запись: по `pk` или по полю с `unique=True`.
3. Для списков есть `get_list_or_404`: пустой результат превращается в 404. Для API это обычно лишнее — пустой список `[]` с кодом 200 честнее: «книги есть, но под фильтр не подошла ни одна».

Вот как в живой view выглядят и правильный 404, и падение на 500:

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

## 404 для API: JSON, а не HTML
При `DEBUG = True` на 404 Django показывает подробную HTML-страницу, при
`False` — короткую «Not Found». Для API нужен JSON — тогда пишут
`JsonResponse({"detail": "Книга не найдена"}, status=404)` или используют
Django Ninja, который делает это сам (глава про API).

Чтобы не повторять это в каждой view, удобно завести маленькую функцию:

```python static
# library/views.py
def not_found(message="Не найдено"):
    return JsonResponse({"detail": message}, status=404)


@require_GET
def book_detail(request, pk):
    book = Book.objects.filter(pk=pk).first()   # None, если книги нет
    if book is None:
        return not_found("Книга не найдена")
    return JsonResponse({"id": book.pk, "title": book.title})
```

`filter(...).first()` возвращает объект или `None` и никогда не бросает исключений — удобно, когда «нет» — обычный исход, а не ошибка. Для всего проекта можно подменить и стандартную страницу 404: в корневом `urls.py` пишут `handler404 = "library.views.json_404"`, где `json_404(request, exception)` возвращает JSON. Работает это только при `DEBUG = False`; при `DEBUG = True` Django всегда показывает свою отладочную страницу.

## 404 вместо 403: не выдавать лишнего
Читатель №7 запросил `/api/loans/15/`, а выдача №15 принадлежит другому читателю. Честный ответ — 403 «нельзя». Но он сообщает: «выдача №15 существует». Перебирая номера, можно узнать, сколько выдач в библиотеке и какие номера заняты. Поэтому для чужих объектов часто отвечают 404, как будто объекта нет: ищут сразу с условием владельца, `get_object_or_404(Loan, pk=pk, reader=request.user)`. Так поступает, например, GitHub с закрытыми репозиториями: посторонний получает 404, а не «доступ запрещён». 403 оставляют для случаев, когда сам факт существования не секрет: «книга есть, но выдавать её может только библиотекарь».

## Ошибка 500: что видит посетитель и что видите вы
Ответ 500 — сигнал о баге, и важно, чтобы о нём узнали вы, а не только посетитель. При каждом необработанном исключении Django пишет в журнал (логгер `django.request`) строку вида `Internal Server Error: /broken/999/` и полную трассировку. Под `runserver` она печатается прямо в терминал. При `DEBUG = False` Django может вдобавок отправить письмо с трассировкой адресам из настройки `ADMINS`. В боевых проектах трассировки собирают сервисы вроде Sentry: одинаковые ошибки складываются в одну карточку, и видно, как часто она случается и после какой выкладки началась.

Трассировку читают, как в главе об ошибках, снизу вверх. Последняя строка — тип и текст исключения (`Book.DoesNotExist: Book matching query does not exist.`), выше — место в вашем коде (`book = Book.objects.get(pk=pk)` во view `broken_detail`). Строки из папок Django обычно можно пропустить: причина почти всегда в самой нижней строке, которая указывает на ваш файл.

## Когда нужен не 404: 409 и другие коды
Не всякий отказ — «не найдено». Читатель просит выдать книгу №5, а она уже на руках: книга существует, запрос составлен правильно, но выполнить его сейчас нельзя. Для этого есть код 409 Conflict. Готового исключения для него в Django нет, и view отвечает сама: `return JsonResponse({"detail": "Книга уже выдана"}, status=409)`. Хорошее правило для API: код говорит, что случилось, а поле `detail` объясняет человеку, что делать дальше.

## Частые ошибки
- **`try` вокруг всего с `except Exception`.** Любая ошибка в коде превращается в 404, и баг прячется от журнала. Ловите ровно `Book.DoesNotExist`.
- **`get` по неуникальному полю.** Две «Дюны» — и `get_object_or_404(Book, title="Дюна")` отвечает 500.
- **Номер строкой без конвертера.** С `<str:pk>` адрес `/books/abc/` дойдёт до `get(pk="abc")`: `ValueError: Field 'id' expected a number but got 'abc'.` — снова 500. Конвертер `<int:pk>` отсекает такие адреса ещё до view.
- **HTML-ответ 404 в API.** `Http404` отдаёт страницу, а фронтенд ждёт JSON и падает на `response.json()`.

:::trap get() без обработки
`Book.objects.get(pk=pk)` во view без `try`/`get_object_or_404` — частая
причина 500 на проде: достаточно открыть адрес удалённой книги.
:::

:::think Почему `get()` бросает исключение, а не возвращает `None`, как `findUnique` в Prisma?
`None` — тихий ответ. Его легко забыть проверить, и программа упадёт позже и в другом месте: `AttributeError: 'NoneType' object has no attribute 'title'` где-нибудь в шаблоне, далеко от причины. Исключение громкое и падает сразу там, где объекта не оказалось, с понятным текстом. А когда «не нашлось» — нормальный исход, есть тихий путь: `filter(...).first()`. Django даёт оба, и выбор становится явным.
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

```exercise
id: predict-statuses
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.core.exceptions import PermissionDenied
  from django.http import Http404, HttpResponse
  from django.urls import path
  from django_lab import client


  def hidden(request):
      raise Http404("Нет такой книги")


  def staff_only(request):
      raise PermissionDenied


  def broken(request):
      return HttpResponse(int("десять"))


  c = client([
      path("hidden/", hidden),
      path("staff/", staff_only),
      path("broken/", broken),
  ], raise_request_exception=False)
  for url in ["/hidden/", "/staff/", "/broken/", "/missing/"]:
      print(url, c.get(url).status_code)
answer: |
  /hidden/ 404
  /staff/ 403
  /broken/ 500
  /missing/ 404
explain: |
  `Http404` — это 404, `PermissionDenied` — 403. `int("десять")` бросает
  `ValueError`, а необработанное исключение — всегда 500. Для `/missing/`
  нет ни одного `path()`, поэтому 404 отвечает сам Django, до view дело не
  доходит.
```

## Итог
- Необработанное исключение во view — 500.
- `Http404` → 404, `PermissionDenied` → 403, `BadRequest` и `SuspiciousOperation` → 400.
- `get_object_or_404(Model, pk=pk)` — это `get()` в `try`, превращающий `DoesNotExist` в `Http404`; от `MultipleObjectsReturned` он не спасает.
- Для API отвечайте на 404 JSON-ом: своя функция-помощник, `filter().first()` или Ninja.
- Чужие объекты часто прячут за 404, чтобы не раскрывать, что они существуют.
- В тренажёре `raise_request_exception=False` показывает настоящий ответ 500.

# Шаблоны и почему API отдаёт JSON {#templates}

## Зачем это
Django умеет рисовать HTML сам — шаблонами. Нужно знать, как они выглядят
(в админке и письмах вы их встретите), и понимать, почему при фронтенде
на React/Next.js Django всё равно отдаёт JSON.

Представьте письмо «Книга ждёт вас на полке»: приветствие по имени, список книг, срок, до которого их нужно забрать. Можно собрать его f-строками, но через неделю в коде будут десятки склеек, а первое же название с угловыми скобками сломает вёрстку или, хуже, выполнит чужой скрипт. Шаблон решает обе задачи: HTML лежит отдельно от кода, а всё подставленное автоматически экранируется. В уроке разберём, от чего именно защищает экранирование, как шаблон находит `book.title`, какие бывают фильтры и как страницы наследуют общий каркас.

## Пример руками: зачем экранировать
Пусть в название книги кто-то записал HTML. Сравним f-строку, ручное экранирование и шаблон Django:

```python django
import html

from django.template import Context, Template

title = '<script>alert("взлом")</script>'
print(f"<li>{title}</li>")
print(f"<li>{html.escape(title)}</li>")
print(Template("<li>{{ title }}</li>").render(Context({"title": title})))
print(Template("<li>{{ title|safe }}</li>").render(Context({"title": title})))
```

F-строка вставила текст как есть, и браузер выполнил бы этот `<script>` у каждого, кто откроет каталог. Это называется **XSS** (cross-site scripting): чужой код запускается на вашем сайте от имени вашего пользователя и может, например, отправить куда-то его данные. Экранирование заменяет опасные символы безопасными записями: `<` → `&lt;`, `>` → `&gt;`, `"` → `&quot;`, `&` → `&amp;`, `'` → `&#x27;`. Браузер покажет их как обычный текст.

Шаблон Django делает это сам с каждой переменной. Фильтр `|safe` отключает защиту: «я ручаюсь, это проверенный HTML». Ставить его на то, что ввёл пользователь, нельзя.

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

Почему путь `library/templates/library/book_list.html` с повтором имени? Django ищет шаблоны в папках `templates/` всех приложений по очереди (это `APP_DIRS: True` в настройках) и берёт первый найденный. Если два приложения положат свой `book_list.html` прямо в `templates/`, одно перекроет другое. Папка с именем приложения внутри разводит их: `library/book_list.html` и `shop/book_list.html`.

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

## Пример руками: как шаблон находит book.title
Точка в шаблоне — универсальный доступ. Встретив `{{ book.title }}`, Django пробует по очереди: ключ словаря `book["title"]`, атрибут `book.title`, индекс списка `book[title]`. Если найденное можно вызвать, вызывает без аргументов. Поэтому одна и та же запись работает и со словарём, и с объектом модели:

```python django
from django.template import Context, Template


class Reader:
    def __init__(self, first, last):
        self.first = first
        self.last = last

    def full_name(self):
        return f"{self.first} {self.last}"


context = Context({
    "book": {"title": "Дюна", "year": 1965},
    "reader": Reader("Анна", "Петрова"),
    "books": ["Дюна", "Солярис", "Пикник на обочине"],
})
print(Template("{{ book.title }}, {{ book.year }}").render(context))
print(Template("{{ reader.first }} → {{ reader.full_name }}").render(context))
print(Template("первая: {{ books.0 }}, всего: {{ books|length }}").render(context))
print(Template("[{{ reader.middle }}] [{{ books.9 }}]").render(context))
```

| Запись | Что нашёл Django |
|---|---|
| `{{ book.title }}` | ключ словаря `book["title"]` |
| `{{ reader.first }}` | атрибут объекта |
| `{{ reader.full_name }}` | метод — Django вызвал его без скобок |
| `{{ books.0 }}` | индекс списка `books[0]` |
| `{{ reader.middle }}`, `{{ books.9 }}` | ничего — пустая строка без ошибки |

Скобок и аргументов в шаблоне нет: метод с параметрами из шаблона не вызвать. Это нарочно — сложные вычисления делают во view и передают готовые значения.

## Фильтры
Фильтр меняет значение перед выводом: `{{ значение|фильтр }}` или с параметром `{{ значение|фильтр:"параметр" }}`. Самые частые:

```python django
from datetime import date

from django.template import Context, Template

context = Context({
    "title": "пикник на обочине",
    "due": date(2026, 12, 20),
    "fine": 12.5,
    "tags": ["фантастика", "классика"],
    "count": 2,
    "note": "",
    "about": "Очень длинное описание книги о планете-пустыне",
})
for source in [
    "{{ title|capfirst }} / {{ title|title }} / {{ title|upper }}",
    "{{ due|date:'d.m.Y' }} / {{ due|date:'j E Y' }}",
    "{{ fine|floatformat:2 }} ₽",
    "{{ tags|join:', ' }}",
    "{{ count }} книг{{ count|pluralize }}",
    "{{ note|default:'без заметок' }}",
    "{{ about|truncatechars:20 }}",
]:
    print(Template(source).render(context))
```

Здесь три урока сразу:

- `date:'j E Y'` дал «20 декабря 2026»: буква `E` — месяц в родительном падеже, как нужно для русских дат. Названия месяцев и запятая в `12,50` из `floatformat` — от языка: в тренажёре `LANGUAGE_CODE = "ru"`. В проекте с английским языком будет `12.50`.
- `pluralize` знает только английское правило «одна — без s, много — с s» и честно выдал «2 книгs». Для русского нужно своё правило — например, функция `days_word` из главы о датах, вызванная во view.
- `default` подставляет запасное значение для пустого или ложного: пустая строка, `None`, `0`, пустой список.

## Условия
`{% if %}` понимает сравнения, `and`, `or`, `not` и `elif`:

```python django
from django.template import Context, Template

t = Template(
    "{% if count == 0 %}Книг нет"
    "{% elif count == 1 %}Одна книга"
    "{% else %}Книг: {{ count }}{% endif %}"
)
for count in [0, 1, 5]:
    print(t.render(Context({"count": count})))
print(Template("{% if user.is_admin and not banned %}да{% else %}нет{% endif %}").render(Context({})))
```

Последняя строка — ещё одна тихая ловушка: переменной `user` нет, условие просто ложно, и никакой ошибки.

## Наследование: общий каркас страниц
У всех страниц сайта одинаковые шапка, меню и подвал. Чтобы не копировать их в каждый шаблон, заводят базовый шаблон с «дырками» — блоками, а страницы заполняют только свои блоки:

```python django
from django.template import Context, Engine

engine = Engine(loaders=[("django.template.loaders.locmem.Loader", {
    "base.html": (
        "<title>{% block title %}Библиотека{% endblock %}</title>\n"
        "<main>{% block content %}{% endblock %}</main>"
    ),
    "book_list.html": (
        "{% extends 'base.html' %}"
        "{% block title %}Каталог — {{ block.super }}{% endblock %}"
        "{% block content %}{% for book in books %}<p>{{ book }}</p>{% endfor %}{% endblock %}"
    ),
})])

page = engine.get_template("book_list.html")
print(page.render(Context({"books": ["Дюна", "Солярис"]})))
```

`{% extends 'base.html' %}` говорит «возьми каркас», каждый `{% block %}` заменяет одноимённый блок каркаса, а `{{ block.super }}` вставляет его прежнее содержимое — так получился заголовок «Каталог — Библиотека». В проекте шаблоны лежат файлами в `templates/`; здесь они в словаре, чтобы пример работал в тренажёре. Так же устроена вся админка Django: десятки страниц наследуют один каркас `admin/base_site.html`.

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

## Почему API отдаёт JSON
**Почему JSON.** Когда интерфейс — отдельное приложение на React/Next.js
(компоненты, маршруты, состояние), Django незачем рисовать страницы:
получилось бы два фронтенда. Поэтому Django отвечает JSON-ом (API), а
Next.js превращает его в интерфейс. Шаблоны Django остаются там, где они
удобны: админка (она целиком на шаблонах) и тексты писем. А небольшие
сайты без отдельного фронтенда целиком делают на шаблонах — это тоже
нормальный путь.

## Шаблон письма
Даже там, где все страницы рисует Next.js, письма обычно собирает Django: «Книги ждут вас на полке», «Срок выдачи заканчивается». Для этого есть `render_to_string` — она делает то же, что `render`, но возвращает строку, а не ответ:

```python static
# library/notifications.py
from django.core.mail import send_mail
from django.template.loader import render_to_string


def send_ready_email(reader, books):
    context = {"reader": reader, "books": books}
    send_mail(
        subject="Книги ждут вас на полке",
        message=render_to_string("library/email/ready.txt", context),
        html_message=render_to_string("library/email/ready.html", context),
        from_email=None,                 # адрес из настроек проекта
        recipient_list=[reader.email],
    )
```

Шаблонов два — простой текст и HTML: почтовые программы, которые не показывают HTML, возьмут текстовую версию. Экранирование работает и здесь, так что имя читателя с угловыми скобками письмо не сломает. В текстовом шаблоне экранирование лишнее (там `&lt;` так и останется `&lt;`), его отключают тегом `{% autoescape off %}`. Как отправлять письма, не задерживая ответ, — в главе о фоновых задачах.

## Частые ошибки
- **`|safe` на пользовательских данных.** Отключает защиту от XSS там, где она нужнее всего.
- **Логика в шаблоне.** Шаблон не умеет вызывать функции с аргументами; если хочется, значит, вычисление пора перенести во view.
- **`pluralize` для русского.** Даёт «2 книгs»; склонение по числу делают своей функцией.
- **Шаблон прямо в `templates/` приложения.** Совпадёт имя с шаблоном другого приложения — победит то, что выше в `INSTALLED_APPS`.

:::trap Пустая переменная молчит
Если переменной нет в контексте, `{{ missing }}` превратится в пустую строку —
без ошибки, в отличие от JSX, где обращение к несуществующей переменной
упадёт. Опечатку в шаблоне легко не заметить.
:::

:::think Почему язык шаблонов Django нарочно такой бедный: нет вызовов с аргументами, нет присваиваний?
Чтобы шаблон оставался вёрсткой, а не вторым местом для логики. Когда в шаблоне можно всё, проверки прав и запросы к базе расползаются по HTML, и их трудно найти и протестировать. Бедный язык заставляет держать решения во view, где их видно, где их проверяют тесты и где их можно переиспользовать для JSON-ответа. JSX пошёл другим путём — там любой JavaScript, — и React-проекты решают ту же проблему договорённостями вместо ограничений.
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

```exercise
id: predict-template-lookup
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.template import Context, Template

  context = Context({
      "book": {"title": "Солярис", "tags": ["фантастика", "классика"]},
      "count": 3,
  })
  print(Template("{{ book.title|upper }}").render(context))
  print(Template("{{ book.tags.0 }}, всего тегов: {{ book.tags|length }}").render(context))
  print(Template("[{{ book.author }}]").render(context))
  print(Template("{{ count }} книг{{ count|pluralize }}").render(context))
answer: |
  СОЛЯРИС
  фантастика, всего тегов: 2
  []
  3 книгs
explain: |
  Точка находит и ключ словаря (`title`), и индекс списка (`tags.0`).
  Ключа `author` нет — пустая строка без ошибки. А `pluralize` применяет
  английское правило и дописывает `s` ко всему, что не равно одному.
```

## Итог
- Шаблоны Django: `{{ переменная|фильтр }}`, `{% for %}…{% empty %}…{% endfor %}`, `{% if %}…{% elif %}…{% endif %}`.
- Каждая переменная экранируется: это защита от XSS; `|safe` её отключает.
- Точка ищет ключ словаря, атрибут, индекс и вызывает методы без аргументов; не нашла — пустая строка без ошибки.
- Фильтры `date`, `floatformat`, `default`, `join`, `truncatechars` полезны; `pluralize` для русского не годится.
- `{% extends %}` и `{% block %}` дают общий каркас страниц.
- При фронтенде на Next.js Django отдаёт JSON; шаблоны — для админки и писем.

# Босс главы: API каталога {#boss}

Соберите маленький API «Библиотеки»: адреса с параметрами, `include()`,
JSON, фильтры из строки запроса, 404 и ограничение методов.

Это первая задача, где вместе работает всё из главы. План, который помогает не запутаться:

1. Напишите функцию `book_to_dict(book)`: из объекта книги — словарь для JSON. Обе views будут ей пользоваться, и формат книги окажется в одном месте.
2. Сделайте список без фильтров и проверьте его в тренажёре, потом добавьте `q` и `available` по одному.
3. Сделайте карточку книги, сначала для существующей книги, потом ответ 404 в JSON.
4. Соберите адреса книг в отдельный список, подключите через `include()` и поставьте `@require_GET` над обеими views.

Проверка создаст свои книги и авторов, поэтому не полагайтесь на номера книг из стартового кода. В следующей главе фильтрацию по названию и доступности возьмёт на себя база данных, и view станет короче.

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
