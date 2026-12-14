---
id: docker
number: 16
title: Docker и выкладка
summary: Как упаковать Django-проект в контейнеры, поднять его вместе с базой, Redis и воркерами одной командой и безопасно выложить на сервер.
part: course
---

«Библиотека» уже состоит из нескольких частей: Django, PostgreSQL, Redis,
воркер и Beat Celery. Запускать всё это руками на каждом компьютере и
сервере неудобно и ненадёжно. Docker решает эту задачу, а вторая половина
главы — о том, чем настройки для сервера отличаются от настроек для ноутбука.

Docker в браузере не запустить, поэтому файлы и команды здесь показаны
как есть, а задачи — на Python вокруг конфигурации: чтение переменных
окружения, разбор `DATABASE_URL`, проверка настроек. Они нужны в любом
Django-проекте.

# Зачем контейнеры {#why-containers}

## Зачем это
«У меня работает» — не аргумент, если на сервере другая версия Python,
другая системная библиотека или другая версия базы. Контейнер везёт
окружение с собой.

## Как это устроено
Проекту нужна не только сама программа: нужен Python нужной версии,
системные библиотеки (например, `libpq` для драйвера PostgreSQL),
PostgreSQL 18 и Redis 8. **Docker** упаковывает всё это так, чтобы везде
работало одинаково.

- **Образ** (image) — неизменяемый шаблон: файловая система с ОС, Python,
  зависимостями и кодом. Собирается по рецепту — `Dockerfile`.
- **Контейнер** (container) — запущенный из образа изолированный процесс.
  Из одного образа можно запустить сколько угодно контейнеров. Отношение
  как у класса и объекта.
- **Слои** — образ собирается из слоёв, по одному на шаг рецепта; общие
  слои переиспользуются.
- **Реестр** (registry), например Docker Hub, — хранилище готовых образов:
  `python:3.14-slim`, `postgres:18`, `redis:8`.

В отличие от виртуальной машины, у контейнера нет своего ядра ОС: он
использует ядро хоста и стартует за секунды. Файлы, которые контейнер
создал у себя, исчезают вместе с ним — для данных подключают **тома**
(volumes).

Посмотрите, в каком окружении работает ваш код прямо сейчас:

```python
import platform
import sys

print("Python:", sys.version.split()[0])
print("Платформа:", sys.platform, platform.machine())
```

В тренажёре это Python, собранный для браузера (`emscripten`). На вашем
ноутбуке и на сервере ответы тоже будут разными — если не запускать код
в одном и том же образе.

```vs
python: |
  import sys

  print(sys.version_info[:2])
js: |
  console.log(process.version);
  // .nvmrc: 24 — фиксирует только версию Node
note: |
  .nvmrc, .python-version, package-lock.json и requirements.txt фиксируют язык и
  библиотеки, но не ОС, системные пакеты и версию базы. Образ Docker фиксирует всё
  сразу, поэтому один и тот же образ ведёт себя одинаково на ноутбуке, в CI и на сервере.
```

```exercise
id: quiz-image-container
type: quiz
prompt: Что верно про образы и контейнеры? Выберите все верные варианты.
options:
  - "Образ — неизменяемый шаблон, контейнер — запущенный из него процесс"
  - "Из одного образа можно запустить несколько контейнеров"
  - "Файлы, созданные в контейнере, по умолчанию сохраняются в образ"
  - "У каждого контейнера своё ядро ОС, как у виртуальной машины"
answer: [0, 1]
explain: |
  Образ не меняется при работе контейнеров: всё, что контейнер записал к себе,
  пропадает при его удалении. Поэтому база хранит данные в томе. Ядро ОС у
  контейнеров общее с хостом — отсюда быстрый старт.
```

## Итог
- Образ — шаблон (собирается по `Dockerfile`), контейнер — запущенный экземпляр.
- Образ фиксирует ОС, системные библиотеки, Python и зависимости.
- Данные контейнера временные; то, что нужно сохранить, — в томах.
- Готовые образы баз и Redis берут из реестра: `postgres:18`, `redis:8`.

# Dockerfile построчно {#dockerfile}

## Зачем это
Dockerfile — рецепт образа вашего Django-проекта. От порядка строк в нём
зависит, пересобирается образ за секунды или за минуты.

## Как это устроено

```dockerfile
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000"]
```

| Строка | Что делает |
|---|---|
| `FROM python:3.14-slim` | Базовый образ: Debian без лишнего + Python 3.14 |
| `ENV PYTHONDONTWRITEBYTECODE=1` | Не создавать файлы `.pyc` |
| `ENV PYTHONUNBUFFERED=1` | Не копить вывод в буфере — логи видны сразу |
| `WORKDIR /app` | Рабочая папка внутри образа (создаётся сама) |
| `COPY requirements.txt .` | Скопировать **только** список зависимостей |
| `RUN pip install ...` | Установить зависимости; `--no-cache-dir` — без кэша pip в образе |
| `COPY . .` | Скопировать весь код проекта |
| `CMD [...]` | Команда по умолчанию при запуске контейнера |

**Кэш слоёв.** Каждая строка — слой. При пересборке Docker берёт слой из
кэша, если строка и её входные файлы не изменились. Но как только один
слой пересобран, все следующие пересобираются тоже. Код меняется часто, а
`requirements.txt` — редко. Поэтому сначала копируют и ставят
зависимости, и только потом — код: правка в `views.py` не запускает
`pip install` заново.

`CMD` в виде списка (exec-форма) запускает программу напрямую, без
промежуточной оболочки: сигнал остановки от Docker дойдёт до gunicorn, и
он корректно завершит запросы.

Рядом кладут `.dockerignore` — что не копировать в образ:

```text
.git
.env
.venv
__pycache__/
*.pyc
node_modules
staticfiles
```

Для сравнения — Dockerfile Node-приложения. Устроен он так же:

```dockerfile
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
CMD ["node", "server.js"]
```

`requirements.txt` — аналог `package.json` с `package-lock.json`, а
`pip install -r` — аналог `npm ci`. Приём с кэшем тот же: сначала файлы
зависимостей, потом код.

:::tip Не от root
По умолчанию процесс в контейнере работает от root. В рабочих образах
обычно добавляют пользователя: `RUN useradd --create-home app` и `USER app`
перед `CMD`.
:::

```exercise
id: order-dockerfile
type: order
prompt: Расставьте строки Dockerfile так, чтобы правка кода не переустанавливала зависимости.
items:
  - "FROM python:3.14-slim"
  - "WORKDIR /app"
  - "COPY requirements.txt ."
  - "RUN pip install --no-cache-dir -r requirements.txt"
  - "COPY . ."
  - 'CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000"]'
explain: |
  Слои кэшируются по порядку. Пока `requirements.txt` не менялся, шаги до
  `COPY . .` берутся из кэша, и правка кода пересобирает только последние слои.
```

```exercise
id: layer-cache
type: code
title: Какие шаги пересоберутся
prompt: |
  Смоделируйте кэш слоёв. Шаг — пара `(инструкция, отпечаток_входов)`;
  отпечаток меняется, когда меняются файлы, которые шаг копирует.

  Напишите `steps_to_rebuild(previous, current)`: найдите первый шаг
  `current`, который отличается от шага с тем же номером в `previous` (или
  которого в `previous` нет), и верните список **инструкций** от него и до
  конца. Если всё совпало — пустой список.
starter: |
  def steps_to_rebuild(previous, current):
      return [instruction for instruction, fingerprint in current if (instruction, fingerprint) not in previous]
solution: |
  def steps_to_rebuild(previous, current):
      for index, step in enumerate(current):
          if index >= len(previous) or previous[index] != step:
              return [instruction for instruction, _ in current[index:]]
      return []
check: |
  def dockerfile(order, requirements, code):
      steps = {
          "base": ("FROM python:3.14-slim", "-"),
          "workdir": ("WORKDIR /app", "-"),
          "req": ("COPY requirements.txt .", requirements),
          "pip": ("RUN pip install -r requirements.txt", "-"),
          "code": ("COPY . .", code),
          "cmd": ("CMD gunicorn", "-"),
      }
      return [steps[name] for name in order]

  good = ["base", "workdir", "req", "pip", "code", "cmd"]
  bad = ["base", "workdir", "code", "pip", "cmd"]

  r = steps_to_rebuild(dockerfile(good, "req-1", "code-1"), dockerfile(good, "req-1", "code-1"))
  assert r == [], f"Ничего не менялось — пересобирать нечего, получили {r!r}"
  r = steps_to_rebuild(dockerfile(good, "req-1", "code-1"), dockerfile(good, "req-1", "code-2"))
  assert r == ["COPY . .", "CMD gunicorn"], f"Изменился только код: ожидали ['COPY . .', 'CMD gunicorn'], получили {r!r}"
  r = steps_to_rebuild(dockerfile(good, "req-1", "code-1"), dockerfile(good, "req-2", "code-1"))
  assert r == ["COPY requirements.txt .", "RUN pip install -r requirements.txt", "COPY . .", "CMD gunicorn"], f"Изменились зависимости: все шаги начиная с COPY requirements.txt, получили {r!r}"
  r = steps_to_rebuild(dockerfile(bad, "req-1", "code-1"), dockerfile(bad, "req-1", "code-2"))
  assert "RUN pip install -r requirements.txt" in r, f"При плохом порядке правка кода пересобирает и pip install, получили {r!r}"
  r = steps_to_rebuild(dockerfile(good, "req-1", "code-1")[:-1], dockerfile(good, "req-1", "code-1"))
  assert r == ["CMD gunicorn"], f"Добавили шаг в конец — пересобирается только он, получили {r!r}"
hints:
  - Идите по `current` с номером шага (`enumerate`) и ищите первое расхождение с `previous`.
  - "Расхождение — это `index >= len(previous)` или `previous[index] != step`. Тогда нужны все шаги с этого места: `current[index:]`."
  - "`return [instruction for instruction, _ in current[index:]]` внутри цикла и `return []` после него."
explain: |
  Docker сравнивает шаги по порядку и после первого промаха кэш больше не
  использует. Поэтому шаги, которые меняются часто (копирование кода), ставят
  в конец, а тяжёлые и редкие (установку зависимостей) — раньше.
```

## Итог
- `FROM` → `WORKDIR` → `COPY requirements.txt` → `RUN pip install` → `COPY . .` → `CMD`.
- Каждая строка — слой; после первого изменённого слоя пересобираются все следующие.
- Зависимости ставят до копирования кода — ради кэша.
- `.dockerignore` не пускает в образ `.env`, `.git`, `.venv`.

# docker compose: всё приложение одной командой {#compose}

## Зачем это
Django, база, Redis, воркер и Beat — пять процессов. Compose описывает их в
одном файле и поднимает вместе, в общей сети.

## Как это устроено
`compose.yaml` в корне проекта:

```yaml
services:
  db:
    image: postgres:18
    env_file: .env
    volumes:
      - db-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U library -d library"]
      interval: 5s
      timeout: 3s
      retries: 10

  redis:
    image: redis:8

  web:
    build: .
    command: python manage.py runserver 0.0.0.0:8000
    ports:
      - "8000:8000"
    env_file: .env
    volumes:
      - .:/app
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_started

  worker:
    build: .
    command: celery -A config worker -l info
    env_file: .env
    volumes:
      - .:/app
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_started

  beat:
    build: .
    command: celery -A config beat -l info
    env_file: .env
    depends_on:
      - redis

volumes:
  db-data:
```

- **services** — контейнеры. `image` — взять готовый образ, `build: .` —
  собрать по `Dockerfile` из этой папки. `web`, `worker` и `beat` — один и
  тот же образ с разными `command`.
- **ports** `"8000:8000"` — «порт компьютера : порт контейнера». Нужен,
  только чтобы зайти в контейнер снаружи — например, из браузера.
- **volumes** — `db-data:/var/lib/postgresql` — именованный том: данные
  базы переживают пересоздание контейнера. `.:/app` — папка проекта прямо
  внутри контейнера: правки видны сразу, удобно для разработки.
- **depends_on** — порядок запуска. Само по себе оно ждёт только старта
  контейнера; `condition: service_healthy` ждёт, пока **healthcheck** не
  скажет «готов» (`pg_isready` — проверка, что Postgres принимает подключения).
- **env_file** — переменные окружения из файла `.env` (следующие уроки).

Все сервисы оказываются в одной сети, и каждый доступен **по имени
сервиса**: база — `db:5432`, Redis — `redis:6379`. Поэтому в `.env`:

```text
DATABASE_URL=postgres://library:library@db:5432/library
REDIS_URL=redis://redis:6379/0
```

```vs
python: |
  DATABASES = {
      "default": {
          "ENGINE": "django.db.backends.postgresql",
          "HOST": "db",       # имя сервиса из compose.yaml
          "PORT": 5432,
          "NAME": "library",
      }
  }
  print(DATABASES["default"]["HOST"])
js: |
  const pool = new Pool({
    host: "db",       // то же имя сервиса
    port: 5432,
    database: "library",
  });
note: |
  Имя сервиса работает как доменное имя внутри сети compose — для Django и для
  Node одинаково. Порт внутри сети — родной порт сервиса (5432), а не тот, что
  проброшен наружу в ports.
```

:::trap Ловушка: localhost внутри контейнера
На ноутбуке база была на `localhost:5432`. Внутри контейнера `localhost` —
это сам контейнер `web`, базы там нет. Из контейнера к базе обращаются по
имени сервиса: `db:5432`.
:::

```exercise
id: quiz-localhost
type: quiz
prompt: |
  В `.env` записано `DATABASE_URL=postgres://library:library@localhost:5432/library`.
  Django в контейнере `web` не может подключиться к базе из сервиса `db`. Почему?
options:
  - "localhost внутри web — это сам контейнер web; базу нужно искать по имени db"
  - "У сервиса db не прописаны ports, поэтому web его не видит"
  - "Postgres в контейнере не принимает пароли"
  - "Нужно указать IP-адрес компьютера, на котором запущен Docker"
answer: 0
explain: |
  Контейнеры одной сети compose видят друг друга по именам сервисов и родным
  портам. `ports` нужен только для доступа снаружи, с вашего компьютера.
```

```exercise
id: quiz-depends-on
type: quiz
prompt: |
  Что гарантирует `depends_on` с `condition: service_healthy` у сервиса `web`?
options:
  - "Только то, что контейнер db будет создан раньше web"
  - "Что web запустится после того, как healthcheck базы сообщит о готовности"
  - "Что база никогда не упадёт, пока работает web"
  - "Что миграции будут применены до старта web"
answer: 1
explain: |
  Без условия `depends_on` следит лишь за порядком запуска: Postgres может ещё
  инициализироваться, и Django упадёт при первом подключении. `service_healthy`
  ждёт успешного healthcheck. Миграции compose сам не запускает.
```

## Итог
- `compose.yaml`: `services` с `image`/`build`, `command`, `ports`, `volumes`, `env_file`.
- Внутри сети сервисы доступны по имени: `db:5432`, `redis:6379`; `localhost` — сам контейнер.
- `ports` — для доступа снаружи; именованный том хранит данные базы.
- `depends_on` + `healthcheck` + `condition: service_healthy` — ждать готовности, а не старта.

# Команды compose {#compose-commands}

## Зачем это
Каждый день вы поднимаете проект, смотрите логи и запускаете команды
`manage.py` внутри контейнеров. Полезно точно знать, что делает каждая
команда — особенно та, что удаляет данные.

## Как это устроено

```bash
docker compose build              # собрать образы (сервисы с build:)
docker compose up -d              # создать и запустить всё в фоне (-d: detached)
docker compose up -d --build      # то же, но сперва пересобрать образы
docker compose ps                 # какие контейнеры работают
docker compose logs -f web        # логи сервиса web, -f: следить за новыми строками
docker compose exec web python manage.py migrate         # команда в работающем контейнере
docker compose run --rm web python manage.py createsuperuser  # в новом временном контейнере
docker compose restart worker     # перезапустить сервис (например, после правки задач)
docker compose stop               # остановить, ничего не удаляя
docker compose down               # остановить и удалить контейнеры и сеть
docker compose down -v            # ...и тома — то есть ВСЕ данные базы
```

- `exec` выполняет команду **в уже запущенном** контейнере — с его
  окружением и файлами, без запуска нового.
- `run --rm` поднимает **новый** контейнер сервиса, выполняет команду и
  удаляет его (`--rm`). Работает, даже если сервис не запущен, — удобно для
  разовых задач вроде миграций при выкладке.
- `down` удаляет контейнеры, но не тома: база цела. `down -v` удаляет и тома.
- Celery не перезагружает код сам, в отличие от `runserver`: после правки
  задач — `docker compose restart worker beat`.

Сравнение с привычным: `docker compose up` — как `npm run dev` для всего
стека сразу, `exec web python manage.py ...` — как `npx ...` внутри
нужного окружения.

```exercise
id: order-first-run
type: order
prompt: Вы впервые склонировали «Библиотеку». Расставьте шаги по порядку.
items:
  - "cp .env.example .env и заполнить значения"
  - "docker compose build"
  - "docker compose up -d"
  - "docker compose exec web python manage.py migrate"
  - "docker compose exec web python manage.py createsuperuser"
  - "Открыть http://localhost:8000/admin/"
explain: |
  Без `.env` контейнеры не получат настроек, без запущенных сервисов `exec`
  некуда выполнять, а суперпользователя создают в таблицах, которые появляются
  после `migrate`.
```

```exercise
id: quiz-down-v
type: quiz
prompt: Коллега советует «просто сделай `docker compose down -v` и `up`, чтобы всё починилось». Что произойдёт с базой?
options:
  - "Ничего: down только останавливает контейнеры"
  - "Удалятся тома, а с ними все данные базы; Postgres начнёт с пустой базы"
  - "База сохранится, удалится только кэш Redis"
  - "Удалятся образы, их придётся скачать заново"
answer: 1
explain: |
  `-v` удаляет именованные тома, а в `db-data` лежат файлы базы. Для «починки»
  обычно хватает `docker compose up -d --build` или `restart`; `down -v` —
  осознанный сброс данных.
```

## Итог
- `up -d [--build]`, `ps`, `logs -f сервис`, `restart`, `stop`, `down`.
- `exec` — в работающем контейнере, `run --rm` — в новом временном.
- `down` сохраняет тома, `down -v` удаляет данные базы.
- Воркер Celery после правки кода нужно перезапустить.

# Переменные окружения и .env {#env}

## Зачем это
Пароль от базы, `SECRET_KEY`, `DEBUG` различаются на ноутбуке и на
сервере. Их не пишут в код, а передают через переменные окружения.

## Как это устроено
Переменные окружения — пары «имя=значение», которые получает процесс при
запуске. В Python они в `os.environ` — объекте, похожем на словарь.
**Значения всегда строки.**

```python
import os

print(os.environ.get("HOME"))
print(os.environ.get("DATABASE_URL"))                     # нет такой — None
print(os.environ.get("DATABASE_URL", "sqlite:///db.sqlite3"))  # значение по умолчанию
```

`os.environ["NAME"]` без значения бросает `KeyError` — так делают для
обязательных переменных. `os.environ.get("NAME", default)` — для
необязательных.

Compose передаёт переменные из файла `.env` (строка `env_file: .env`):

```text
# .env — НЕ в git
DEBUG=True
SECRET_KEY=dev-only-change-me
ALLOWED_HOSTS=localhost,127.0.0.1
DATABASE_URL=postgres://library:library@db:5432/library
REDIS_URL=redis://redis:6379/0
POSTGRES_DB=library
POSTGRES_USER=library
POSTGRES_PASSWORD=library
```

- `.env` с настоящими секретами **не кладут в git** (строка `.env` в
  `.gitignore`): репозиторий видят многие, а история git хранит всё навсегда.
- В git кладут `.env.example` — те же имена с безопасными примерами. Новый
  разработчик копирует его в `.env`.
- На сервере переменные задают через секреты платформы или `.env`, который
  лежит только на сервере.

Поскольку значения — строки, их надо правильно превращать в нужные типы.

```vs
python: |
  environ = {"DEBUG": "false", "WORKERS": "3"}

  debug = environ.get("DEBUG", "false").lower() in {"1", "true", "yes", "on"}
  workers = int(environ.get("WORKERS", "2"))
  print(debug, workers)
js: |
  const debug = ["1", "true", "yes", "on"].includes(
    (process.env.DEBUG ?? "false").toLowerCase(),
  );
  const workers = Number(process.env.WORKERS ?? "2");
note: |
  process.env в Node тоже содержит только строки, и ловушки те же. В Python нет
  undefined: отсутствующая переменная даёт None из .get() или KeyError из [].
```

:::trap Ловушка: bool("False")
`bool("False")` — `True`: непустая строка истинна. Строка
`DEBUG = bool(os.environ.get("DEBUG", False))` включит отладку на сервере
при любом значении, кроме пустого. Сравнивайте строку явно.
:::

```exercise
id: predict-env
type: predict
prompt: Что напечатает этот код?
code: |
  environ = {"DEBUG": "False", "WORKERS": "3", "ALLOWED_HOSTS": ""}

  print(bool(environ.get("DEBUG")))
  print(environ.get("WORKERS") + "1")
  print(environ.get("ALLOWED_HOSTS", "localhost").split(","))
  print(environ.get("SECRET_KEY", "dev-secret"))
answer: |
  True
  31
  ['']
  dev-secret
explain: |
  `"False"` — непустая строка, значит истина. `"3" + "1"` — склейка строк. Пустая
  переменная `ALLOWED_HOSTS` есть, поэтому значение по умолчанию не используется,
  а `"".split(",")` даёт список из одной пустой строки. Значение по умолчанию
  работает только для отсутствующего ключа.
```

```exercise
id: fix-debug-env
type: fix
title: Отладка включена на сервере
prompt: |
  На сервере в `.env` написано `DEBUG=False`, а сайт показывает жёлтую страницу
  отладки. Исправьте `read_debug(environ)`:

  - `"1"`, `"true"`, `"yes"`, `"on"` — `True`;
  - `"0"`, `"false"`, `"no"`, `"off"`, пустая строка или нет переменной — `False`;
  - регистр и пробелы по краям не важны;
  - любое другое значение — `ValueError` с именем `DEBUG` в тексте: опечатка
    в `.env` должна останавливать запуск, а не включать отладку молча.
starter: |
  def read_debug(environ):
      return bool(environ.get("DEBUG", False))
solution: |
  TRUE_VALUES = {"1", "true", "yes", "on"}
  FALSE_VALUES = {"0", "false", "no", "off", ""}

  def read_debug(environ):
      raw = environ.get("DEBUG", "").strip().lower()
      if raw in TRUE_VALUES:
          return True
      if raw in FALSE_VALUES:
          return False
      raise ValueError(f"DEBUG: ожидали true или false, получили {raw!r}")
check: |
  cases = [
      ({"DEBUG": "False"}, False), ({"DEBUG": "false"}, False), ({"DEBUG": "0"}, False),
      ({"DEBUG": " off "}, False), ({"DEBUG": ""}, False), ({}, False),
      ({"DEBUG": "True"}, True), ({"DEBUG": "1"}, True), ({"DEBUG": "YES"}, True), ({"DEBUG": "on"}, True),
  ]
  for environ, expected in cases:
      got = read_debug(environ)
      assert got is expected, f"read_debug({environ!r}): ожидали {expected}, получили {got!r}"
  try:
      read_debug({"DEBUG": "Flase"})
  except ValueError as e:
      assert "DEBUG" in str(e), f"В тексте ошибки должно быть имя переменной DEBUG, получили {str(e)!r}"
  else:
      raise AssertionError("Опечатка DEBUG=Flase должна давать ValueError, а не молча включать или выключать отладку")
hints:
  - Сравнивайте строку со списками допустимых значений, а не превращайте её в `bool`.
  - "Очистите значение: `environ.get(\"DEBUG\", \"\").strip().lower()`, затем проверьте вхождение в множества истинных и ложных значений."
  - "`if raw in {\"1\", \"true\", \"yes\", \"on\"}: return True`, `if raw in {\"0\", \"false\", \"no\", \"off\", \"\"}: return False`, иначе `raise ValueError(f\"DEBUG: ... {raw!r}\")`."
explain: |
  Переменные окружения — всегда строки, и единственный надёжный способ —
  сравнить строку с известными значениями. Явная ошибка на опечатке лучше
  тихого «включу отладку»: сервер не стартует, и проблему видно сразу.
```

```exercise
id: fill-env-list
type: fill
title: Список из переменной
prompt: |
  Заполните пропуски в `env_list(environ, name, default=None)`: строку
  `"library.example.com, www.library.example.com"` она превращает в список
  без пробелов и пустых элементов; если переменной нет — возвращает копию
  `default` (или пустой список).
starter: |
  def env_list(environ, name, default=None):
      raw = environ.___(name)
      if raw is ___:
          return list(default or [])
      return [item.___() for item in raw.split(___) if item.strip()]
solution: |
  def env_list(environ, name, default=None):
      raw = environ.get(name)
      if raw is None:
          return list(default or [])
      return [item.strip() for item in raw.split(",") if item.strip()]
check: |
  env = {"ALLOWED_HOSTS": "library.example.com, www.library.example.com ,", "EMPTY": ""}
  got = env_list(env, "ALLOWED_HOSTS")
  assert got == ["library.example.com", "www.library.example.com"], f"Ожидали два хоста без пробелов, получили {got!r}"
  assert env_list(env, "EMPTY", ["localhost"]) == [], "Переменная есть, но пустая — это пустой список, а не значение по умолчанию"
  default = ["localhost"]
  got = env_list(env, "MISSING", default)
  assert got == ["localhost"], f"Нет переменной — значение по умолчанию, получили {got!r}"
  got.append("x")
  assert default == ["localhost"], "Возвращайте копию default, а не сам список: его могут изменить"
  assert env_list(env, "MISSING") == [], "Без default и без переменной — пустой список"
hints:
  - Нужен метод словаря, который не падает на отсутствующем ключе, и значение, которое он тогда возвращает.
  - "Пропуски: `get`, `None`, метод строки для обрезки пробелов, разделитель-запятая."
  - "`environ.get(name)`, `raw is None`, `item.strip()`, `raw.split(\",\")`."
explain: |
  `.get` различает «переменной нет» (`None`) и «переменная пустая» (`""`).
  Генератор списка с условием `if item.strip()` выбрасывает пустые куски после
  лишних запятых, а `list(default or [])` возвращает новый список, чтобы общий
  `default` никто не испортил.
```

## Итог
- `os.environ` — только строки; `.get(name, default)` для необязательных, `[name]` для обязательных.
- `.env` — не в git; `.env.example` с безопасными значениями — в git.
- `bool("False")` — `True`: сравнивайте строки явно.
- Пустая переменная — не то же самое, что отсутствующая.

# DATABASE_URL {#database-url}

## Зачем это
Хост, порт, имя базы, пользователь и пароль удобно передавать одной
переменной. Так делают почти все хостинги и CI.

## Как это устроено
`DATABASE_URL` — адрес базы в формате URL:

```text
postgres://library:secret@db:5432/library
схема      пользователь:пароль@хост:порт/имя_базы
```

Разбирают его модулем `urllib.parse` (в проектах часто — пакетом
`dj-database-url`, который делает то же самое):

```python
from urllib.parse import unquote, urlsplit

parts = urlsplit("postgres://library:p%40ss@db:5432/library")
print(parts.scheme, parts.username, parts.password, parts.hostname, parts.port, parts.path)
print(unquote(parts.password))

parts = urlsplit("postgres://library@db/library")
print(parts.port, parts.password)
```

- Символы вроде `@`, `:`, `/` в пароле записывают в процентной кодировке
  (`@` → `%40`), а `unquote` превращает их обратно. `urlsplit` сам этого не
  делает.
- Нет порта или пароля в адресе — `None`.
- `path` начинается со слеша: имя базы — `path[1:]`.

В `settings.py` это выглядит так:

```python static
DATABASES = {"default": parse_database_url(os.environ["DATABASE_URL"])}
```

```vs
python: |
  from urllib.parse import urlsplit

  parts = urlsplit("postgres://library:secret@db:5432/library")
  print(parts.hostname, parts.port, parts.path[1:])
js: |
  const url = new URL("postgres://library:secret@db:5432/library");
  console.log(url.hostname, url.port, url.pathname.slice(1));
note: |
  urlsplit — близкий родственник new URL. Отличия: port в Python — уже число (или
  None), а в JS — строка (или ""); пароль и имя пользователя в обоих случаях
  остаются в процентной кодировке, их надо раскодировать.
```

```exercise
id: parse-database-url
type: code
title: Разобрать DATABASE_URL
prompt: |
  Напишите `parse_database_url(url)`, которая возвращает словарь для
  `DATABASES["default"]`:

  - схемы `postgres` и `postgresql` → `ENGINE` `"django.db.backends.postgresql"`
    и ключи `NAME`, `USER`, `PASSWORD`, `HOST`, `PORT`; пользователь и пароль
    раскодированы (`unquote`), нет пароля — `""`, нет порта — `5432`;
  - схема `sqlite` → только `ENGINE` `"django.db.backends.sqlite3"` и `NAME`:
    путь без первого слеша (`sqlite:///db.sqlite3` → `"db.sqlite3"`,
    `sqlite:////app/db.sqlite3` → `"/app/db.sqlite3"`);
  - другая схема — `ValueError`.
starter: |
  from urllib.parse import unquote, urlsplit

  def parse_database_url(url):
      parts = urlsplit(url)
      return {
          "ENGINE": "django.db.backends.postgresql",
          "NAME": parts.path,
          "USER": parts.username,
          "PASSWORD": parts.password,
          "HOST": parts.hostname,
          "PORT": parts.port,
      }
solution: |
  from urllib.parse import unquote, urlsplit

  POSTGRES = "django.db.backends.postgresql"
  SQLITE = "django.db.backends.sqlite3"

  def parse_database_url(url):
      parts = urlsplit(url)
      if parts.scheme == "sqlite":
          return {"ENGINE": SQLITE, "NAME": parts.path[1:]}
      if parts.scheme not in ("postgres", "postgresql"):
          raise ValueError(f"Неизвестная база: {parts.scheme}")
      return {
          "ENGINE": POSTGRES,
          "NAME": parts.path[1:],
          "USER": unquote(parts.username or ""),
          "PASSWORD": unquote(parts.password or ""),
          "HOST": parts.hostname or "",
          "PORT": parts.port or 5432,
      }
check: |
  got = parse_database_url("postgres://library:library@db:5432/library")
  expected = {"ENGINE": "django.db.backends.postgresql", "NAME": "library", "USER": "library",
              "PASSWORD": "library", "HOST": "db", "PORT": 5432}
  assert got == expected, f"Ожидали {expected}, получили {got!r}"

  got = parse_database_url("postgresql://reader:p%40ss%3Aword@db.example.com/library_prod")
  assert got.get("PASSWORD") == "p@ss:word", f"Пароль надо раскодировать: ожидали 'p@ss:word', получили {got.get('PASSWORD')!r}"
  assert got.get("PORT") == 5432, f"Нет порта — 5432, получили {got.get('PORT')!r}"
  assert got.get("NAME") == "library_prod" and got.get("HOST") == "db.example.com", f"Получили {got!r}"

  got = parse_database_url("postgres://library@db/library")
  assert got.get("PASSWORD") == "", f"Нет пароля — пустая строка, получили {got.get('PASSWORD')!r}"

  got = parse_database_url("sqlite:///db.sqlite3")
  assert got == {"ENGINE": "django.db.backends.sqlite3", "NAME": "db.sqlite3"}, f"sqlite:///db.sqlite3: получили {got!r}"
  got = parse_database_url("sqlite:////app/data/db.sqlite3")
  assert got == {"ENGINE": "django.db.backends.sqlite3", "NAME": "/app/data/db.sqlite3"}, f"Абсолютный путь: получили {got!r}"

  try:
      parse_database_url("mysql://user:pass@db/library")
  except ValueError:
      pass
  else:
      raise AssertionError("Неизвестная схема mysql должна давать ValueError")
hints:
  - "Сначала разберите схему: `sqlite`, `postgres`/`postgresql` или ошибка."
  - "Для PostgreSQL: `unquote(parts.username or \"\")`, `unquote(parts.password or \"\")`, `parts.port or 5432`, имя базы — `parts.path[1:]`."
  - "Для SQLite: `{\"ENGINE\": \"django.db.backends.sqlite3\", \"NAME\": parts.path[1:]}` — срез убирает ровно один слеш, поэтому абсолютный путь сохранится."
explain: |
  `urlsplit` уже разрезал адрес на части, осталось подставить значения по
  умолчанию и раскодировать процентную кодировку. `x or default` подменяет
  `None` (и пустую строку) на значение по умолчанию — удобная идиома Python.
```

## Итог
- `DATABASE_URL` — все настройки базы одной строкой.
- `urlsplit` даёт `scheme`, `username`, `password`, `hostname`, `port`, `path`.
- Пароль и пользователь — через `unquote`; нет порта — `None`.
- Имя базы — `path[1:]`; для SQLite так сохраняется и абсолютный путь.

# Настройки для сервера {#production-settings}

## Зачем это
Настройки для разработки удобны, но небезопасны. На сервере несколько из
них обязаны быть другими — и Django умеет это проверить.

## Как это устроено
- **`DEBUG = False`.** Страница отладки показывает код, настройки и SQL —
  подарок для взломщика. Кроме того, с `DEBUG=True` Django запоминает каждый
  SQL-запрос (утечка памяти) и не отдаёт статику через сервер.
- **`ALLOWED_HOSTS`** — с каких доменов принимать запросы:
  `["library.example.com"]`. Запросы с чужим заголовком `Host` получат 400.
  Это защищает, например, ссылки сброса пароля от подмены домена.
- **`SECRET_KEY`** — ключ подписи: им подписаны ссылки сброса пароля, данные
  `django.core.signing`, сессии в cookie (если выбран такой `SESSION_ENGINE`).
  Длинный, случайный, только из окружения, свой на каждом сервере.
- **HTTPS**: `SESSION_COOKIE_SECURE = True` и `CSRF_COOKIE_SECURE = True`
  (cookie только по HTTPS), `SECURE_SSL_REDIRECT`, `SECURE_HSTS_SECONDS`.
  За прокси вроде nginx — ещё `SECURE_PROXY_SSL_HEADER`.
- **`CSRF_TRUSTED_ORIGINS`** — адреса фронтенда на другом домене (глава 14).

```python static
# config/settings.py
import os

DEBUG = read_debug(os.environ)
SECRET_KEY = os.environ["SECRET_KEY"]                  # нет — пусть падает при старте
ALLOWED_HOSTS = env_list(os.environ, "ALLOWED_HOSTS")
CSRF_TRUSTED_ORIGINS = env_list(os.environ, "CSRF_TRUSTED_ORIGINS")
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
```

Новый ключ генерирует сам Django:

```python django
from django.core.management.utils import get_random_secret_key

key = get_random_secret_key()
print(len(key), key[:10] + "...")
```

Проверить настройки перед выкладкой — `python manage.py check --deploy`.
Запустите её на настройках тренажёра — они сделаны для удобства, и Django
это заметит:

```python django
from django.core.management import call_command
from django.core.management.base import SystemCheckError

try:
    call_command("check", deploy=True)
except SystemCheckError as error:
    print(error)
```

`W018` — `DEBUG` включён, `W009` — слабый `SECRET_KEY`, `W012` и `W016` —
cookie без флага Secure. `W001` и `W002` — в тренажёре нет
`SecurityMiddleware` и `XFrameOptionsMiddleware`, которые новый проект
Django подключает сам. `async.E001` — про флаг, который тренажёр включает
ради работы в браузере; в проекте его нет. В CI эту проверку запускают с
`--fail-level WARNING`, чтобы предупреждения тоже останавливали выкладку.

```vs
python: |
  # static
  DEBUG = False
  ALLOWED_HOSTS = ["library.example.com"]
  SESSION_COOKIE_SECURE = True
  SECRET_KEY = os.environ["SECRET_KEY"]
js: |
  // NODE_ENV=production
  app.set("trust proxy", 1);
  app.use(session({
    secret: process.env.SESSION_SECRET,
    cookie: { secure: true, httpOnly: true, sameSite: "lax" },
  }));
note: |
  В Express настройки безопасности разбросаны по middleware и легко забываются. В
  Django они собраны в settings.py, а check --deploy проверяет их одной командой.
```

```exercise
id: quiz-secret-key
type: quiz
prompt: SECRET_KEY сервера попал в публичный репозиторий. Что под угрозой? Выберите все верные варианты.
options:
  - "Злоумышленник может подделать ссылку сброса пароля"
  - "Злоумышленник может расшифровать пароли пользователей из базы"
  - "При SESSION_ENGINE на подписанных cookie можно подделать сессию любого пользователя"
  - "Ничего, пока сама база не утекла"
answer: [0, 2]
explain: |
  SECRET_KEY подписывает данные, которым Django потом доверяет: токены сброса
  пароля, подписанные cookie. Пароли им не шифруются — это хеши с солью. Ключ
  надо сразу заменить (старый можно временно оставить в `SECRET_KEY_FALLBACKS`,
  чтобы не разлогинить всех) и убрать из истории git.
```

```exercise
id: deploy-problems
type: code
title: Своя check --deploy
prompt: |
  Напишите `deploy_problems(settings)`: `settings` — словарь настроек,
  отсутствующий ключ означает значение Django по умолчанию (`DEBUG` — `False`,
  `SECRET_KEY` — `""`, `ALLOWED_HOSTS` — `[]`, флаги cookie — `False`).
  Верните список имён проблемных настроек в таком порядке:

  1. `"DEBUG"` — если отладка включена;
  2. `"SECRET_KEY"` — короче 50 символов или начинается с `"django-insecure-"`;
  3. `"ALLOWED_HOSTS"` — пустой или содержит `"*"`;
  4. `"SESSION_COOKIE_SECURE"` — не `True`;
  5. `"CSRF_COOKIE_SECURE"` — не `True`.
starter: |
  def deploy_problems(settings):
      problems = []
      if settings["DEBUG"]:
          problems.append("DEBUG")
      return problems
solution: |
  def deploy_problems(settings):
      problems = []
      if settings.get("DEBUG", False):
          problems.append("DEBUG")
      key = settings.get("SECRET_KEY", "")
      if len(key) < 50 or key.startswith("django-insecure-"):
          problems.append("SECRET_KEY")
      hosts = settings.get("ALLOWED_HOSTS", [])
      if not hosts or "*" in hosts:
          problems.append("ALLOWED_HOSTS")
      for name in ("SESSION_COOKIE_SECURE", "CSRF_COOKIE_SECURE"):
          if settings.get(name, False) is not True:
              problems.append(name)
      return problems
check: |
  good = {
      "DEBUG": False,
      "SECRET_KEY": "k" * 30 + "q7Zp2vX9mL4wT8rB1nF6yH3cJ5dS0aE",
      "ALLOWED_HOSTS": ["library.example.com"],
      "SESSION_COOKIE_SECURE": True,
      "CSRF_COOKIE_SECURE": True,
  }
  assert deploy_problems(good) == [], f"Хорошие настройки: ожидали [], получили {deploy_problems(good)!r}"
  everything = ["DEBUG", "SECRET_KEY", "ALLOWED_HOSTS", "SESSION_COOKIE_SECURE", "CSRF_COOKIE_SECURE"]
  dev = {"DEBUG": True, "SECRET_KEY": "django-insecure-" + "x" * 50, "ALLOWED_HOSTS": ["*"]}
  assert deploy_problems(dev) == everything, f"Настройки разработки: ожидали {everything}, получили {deploy_problems(dev)!r}"
  assert deploy_problems({}) == ["SECRET_KEY", "ALLOWED_HOSTS", "SESSION_COOKIE_SECURE", "CSRF_COOKIE_SECURE"], f"Пустой словарь — значения по умолчанию: получили {deploy_problems({})!r}"
  short = dict(good, SECRET_KEY="short-key")
  assert deploy_problems(short) == ["SECRET_KEY"], f"Короткий ключ: получили {deploy_problems(short)!r}"
  stars = dict(good, ALLOWED_HOSTS=["library.example.com", "*"])
  assert deploy_problems(stars) == ["ALLOWED_HOSTS"], f"'*' в ALLOWED_HOSTS: получили {deploy_problems(stars)!r}"
  half = dict(good, CSRF_COOKIE_SECURE=False)
  assert deploy_problems(half) == ["CSRF_COOKIE_SECURE"], f"Только CSRF-cookie без Secure: получили {deploy_problems(half)!r}"
hints:
  - "Читайте настройки через `settings.get(имя, значение_по_умолчанию)` — тогда пустой словарь не упадёт с KeyError."
  - "Ключ: `len(key) < 50 or key.startswith(\"django-insecure-\")`. Хосты: `not hosts or \"*\" in hosts`."
  - "Флаги cookie удобно проверить циклом: `for name in (\"SESSION_COOKIE_SECURE\", \"CSRF_COOKIE_SECURE\"): if settings.get(name, False) is not True: problems.append(name)`."
explain: |
  Так и работает `check --deploy`: набор независимых проверок над настройками,
  у каждой — понятное сообщение. `settings.get(..., default)` повторяет
  значения Django по умолчанию, поэтому забытая настройка считается проблемой.
```

## Итог
- На сервере: `DEBUG = False`, точные `ALLOWED_HOSTS`, `SECRET_KEY` из окружения.
- `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, HTTPS-редирект и HSTS.
- `get_random_secret_key()` — новый ключ; утёкший ключ меняют сразу.
- `python manage.py check --deploy` — проверка перед выкладкой.

# Сервер, статика и логи {#serving}

## Зачем это
`runserver` — для разработки. На сервере Django запускают другим сервером,
статику отдают отдельно, а логи пишут так, чтобы их собирал Docker.

## Как это устроено
**Сервер приложения.** `runserver` — однопроцессный, перезапускается при
правке файлов и не рассчитан на нагрузку и атаки. В продакшене:

```bash
# WSGI — обычный синхронный Django
gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 3

# ASGI — если есть async-view или WebSocket
uvicorn config.asgi:application --host 0.0.0.0 --port 8000 --workers 3
```

**WSGI** и **ASGI** — стандарты, по которым веб-сервер вызывает Python-код
(синхронный и асинхронный). Gunicorn запускает несколько процессов-воркеров;
частое правило — `2 × число ядер + 1`.

**Статика.** CSS и JS админки и страницы `/api/docs` разбросаны по
приложениям. Команда `collectstatic` собирает их в одну папку
`STATIC_ROOT`, откуда их отдаёт nginx, CDN или пакет WhiteNoise:

```python static
# settings.py
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
```

```bash
python manage.py collectstatic --noinput
```

**Логи.** В контейнере логи пишут в стандартный вывод: Docker их собирает,
а `docker compose logs -f web` показывает. Файлы логов внутри контейнера
пропадут вместе с ним.

```python static
# settings.py
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}

# library/views.py
import logging

logger = logging.getLogger(__name__)   # имя модуля: "library.views"
logger.info("Книга выдана: loan_id=%s", loan.id)
```

Как это работает, можно посмотреть прямо здесь:

```python
import logging
import sys

logger = logging.getLogger("library.loans")
handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(logging.Formatter("%(levelname)s %(name)s: %(message)s"))
logger.handlers = [handler]
logger.setLevel(logging.INFO)
logger.propagate = False

logger.debug("Не попадёт в лог: уровень ниже INFO")
logger.info("Книга выдана: loan_id=%s", 42)
logger.warning("Осталось экземпляров: %s", 1)
```

Параметры передают отдельно (`"loan_id=%s", 42`), а не f-строкой: строка
соберётся, только если запись действительно попадёт в лог.

```vs
python: |
  import logging

  logger = logging.getLogger("library.loans")
  logger.info("Книга выдана: loan_id=%s", 42)
js: |
  import pino from "pino";

  const logger = pino({ name: "library.loans" });
  logger.info({ loanId: 42 }, "Книга выдана");
note: |
  logging — стандартная библиотека Python, отдельный пакет не нужен. Логгеры
  образуют дерево по именам через точку: настройка для "library" действует на
  "library.loans". В Node так же популярны JSON-логи (pino) — в Python их делают
  своим форматтером.
```

```exercise
id: quiz-runserver
type: quiz
prompt: Почему на сервере не запускают `python manage.py runserver`? Выберите все верные варианты.
options:
  - "Он сделан для разработки и не проверялся на безопасность и нагрузку"
  - "Он перезапускается при изменении файлов и обслуживает запросы одним процессом"
  - "Он не умеет отдавать JSON"
  - "С ним не работают миграции"
answer: [0, 1]
explain: |
  `runserver` — удобный инструмент разработчика. На сервере нужен gunicorn или
  uvicorn с несколькими воркерами, а JSON и миграции от сервера приложения не
  зависят вовсе.
```

```exercise
id: json-formatter
type: code
title: Логи в JSON
prompt: |
  Сборщики логов (Loki, ELK, облачные консоли) удобнее читают JSON. Напишите
  форматтер `JsonFormatter`: метод `format(self, record)` возвращает строку
  JSON с ключами `level` (`record.levelname`), `logger` (`record.name`) и
  `message` (`record.getMessage()` — текст с подставленными параметрами).
  Если у записи есть исключение (`record.exc_info`), добавьте ключ `exc` с
  текстом `self.formatException(record.exc_info)`. Русские буквы оставьте
  как есть (`ensure_ascii=False`).
starter: |
  import json
  import logging

  class JsonFormatter(logging.Formatter):
      pass
solution: |
  import json
  import logging

  class JsonFormatter(logging.Formatter):
      def format(self, record):
          data = {
              "level": record.levelname,
              "logger": record.name,
              "message": record.getMessage(),
          }
          if record.exc_info:
              data["exc"] = self.formatException(record.exc_info)
          return json.dumps(data, ensure_ascii=False)
check: |
  import io
  import json
  import logging

  stream = io.StringIO()
  handler = logging.StreamHandler(stream)
  handler.setFormatter(JsonFormatter())
  logger = logging.getLogger("library.check")
  logger.handlers = [handler]
  logger.setLevel(logging.INFO)
  logger.propagate = False

  logger.info("Книга выдана: loan_id=%s", 42)
  logger.warning("Осталось экземпляров: %s", 1)
  try:
      1 / 0
  except ZeroDivisionError:
      logger.exception("Сбой при выдаче")

  lines = stream.getvalue().strip().splitlines()
  records = []
  for line in lines:
      try:
          records.append(json.loads(line))
      except ValueError:
          raise AssertionError(f"Каждая запись должна быть одной строкой JSON, а пришло: {line!r}")
  assert len(records) == 3, f"Ожидали 3 записи, получили {len(records)}"
  assert records[0] == {"level": "INFO", "logger": "library.check", "message": "Книга выдана: loan_id=42"}, f"Первая запись: получили {records[0]!r}"
  assert records[1]["level"] == "WARNING" and records[1]["message"] == "Осталось экземпляров: 1", f"Вторая запись: получили {records[1]!r}"
  assert "ZeroDivisionError" in records[2].get("exc", ""), f"У записи с исключением должен быть ключ exc с трассировкой, получили {records[2]!r}"
  assert "Книга выдана" in lines[0], "Русские буквы должны остаться как есть: json.dumps(..., ensure_ascii=False)"
hints:
  - "Переопределите метод `format(self, record)` и верните `json.dumps(...)` от словаря."
  - "`record.getMessage()` подставляет параметры в текст (`%s` → 42). Трассировку исключения даёт `self.formatException(record.exc_info)`."
  - "`data = {\"level\": record.levelname, \"logger\": record.name, \"message\": record.getMessage()}`, затем `if record.exc_info: data[\"exc\"] = ...` и `return json.dumps(data, ensure_ascii=False)`."
explain: |
  Форматтер решает, как запись превращается в строку, а обработчик — куда она
  уходит. Одна строка JSON на запись — и сборщик логов может фильтровать по
  уровню, логгеру и полям без разбора текста регулярками.
```

## Итог
- На сервере — `gunicorn config.wsgi:application` или `uvicorn config.asgi:application`, не `runserver`.
- `collectstatic` собирает статику в `STATIC_ROOT`; отдаёт её nginx, CDN или WhiteNoise.
- Логи — в stdout, смотреть — `docker compose logs -f web`.
- `logging.getLogger(__name__)`, параметры — отдельно от текста сообщения.

# Миграции при выкладке {#migrations-deploy}

## Зачем это
Новый код часто требует новых колонок в базе. Важно применить миграции в
нужный момент и так, чтобы во время выкладки ничего не сломалось.

## Как это устроено
**Когда.** Миграции применяют один раз на выкладку, **до** того как новый
код начнёт принимать запросы, — отдельным шагом:

```bash
docker compose build
docker compose run --rm web python manage.py migrate --noinput
docker compose up -d
```

Можно запускать `migrate` в скрипте старта контейнера — это просто, но если
контейнеров `web` несколько, они начнут мигрировать одновременно. Поэтому в
CI/CD миграции обычно выносят в отдельный шаг («release»). Полезные команды:

```bash
python manage.py showmigrations         # что применено, что нет
python manage.py migrate --plan         # что будет сделано, без выполнения
python manage.py makemigrations --check # в CI: падает, если миграции забыли создать
```

**Обратная совместимость.** Во время выкладки какое-то время работают и
старая, и новая версия кода — а база уже новая. Поэтому миграция должна
подходить **старому** коду:

- безопасно: новая таблица, новое поле с `null=True` или со значением по
  умолчанию;
- опасно: удалить или переименовать поле, которое старый код ещё читает;
  сделать поле обязательным без значения по умолчанию.

Опасные изменения разбивают на несколько выкладок: сначала «расширить»
(добавить новое), потом перевести код, и только потом «сжать» (удалить
старое). Этот приём называют expand/contract.

```vs
python: |
  # static
  class Migration(migrations.Migration):
      dependencies = [("library", "0007_loan")]
      operations = [
          migrations.AddField("book", "published_year",
                              models.PositiveIntegerField(null=True, blank=True)),
      ]
js: |
  // prisma/migrations/20261201_published_year/migration.sql
  ALTER TABLE "Book" ADD COLUMN "publishedYear" INTEGER;

  // выкладка
  npx prisma migrate deploy
note: |
  Миграции Django — Python-файлы с операциями, SQL из них строит Django под
  вашу базу (посмотреть — python manage.py sqlmigrate library 0008). Шаг
  выкладки тот же, что и с Prisma: migrate (как prisma migrate deploy) применяет
  только ещё не применённые миграции.
```

```exercise
id: order-rename
type: order
prompt: Поле `Book.year` нужно переименовать в `published_year`, не останавливая сайт. Расставьте шаги по порядку.
items:
  - "Выкладка 1: миграция добавляет published_year (null=True), код пишет в оба поля"
  - "Миграция данных копирует year в published_year для старых книг"
  - "Выкладка 2: код читает и пишет только published_year"
  - "Выкладка 3: миграция удаляет поле year"
explain: |
  На каждом шаге работающая версия кода совместима с базой: старый код не
  знает о новом поле и не мешает, а старое поле удаляется, только когда его уже
  никто не читает.
```

```exercise
id: quiz-safe-migration
type: quiz
prompt: Старая версия кода ещё обслуживает запросы, пока выкатывается новая. Какие миграции можно применить заранее, не ломая старый код? Выберите все верные варианты.
options:
  - "Добавить в Book поле published_year с null=True"
  - "Добавить новую таблицу Review"
  - "Удалить поле year, которое старый код читает"
  - "Переименовать поле title в name одной миграцией"
answer: [0, 1]
explain: |
  Старый код не знает о новых полях и таблицах — они ему не мешают. А удалённое
  или переименованное поле старый код попытается прочитать и упадёт с ошибкой
  базы.
```

## Итог
- `migrate` — отдельный шаг выкладки до старта нового кода: `run --rm web python manage.py migrate`.
- `showmigrations`, `migrate --plan`, `makemigrations --check` в CI.
- Миграция должна подходить и старому коду: добавлять безопасно, удалять — нет.
- Переименование и удаление — в несколько выкладок (expand/contract).

# Босс главы: настройки из окружения {#boss}

Соберите функцию, которая строит основные настройки «Библиотеки» из
переменных окружения — так, чтобы на ноутбуке всё работало без настройки, а
на сервере небезопасный запуск был невозможен.

```exercise
id: boss-settings
type: code
boss: true
title: build_settings
django: true
prompt: |
  Напишите `build_settings(environ)`: она получает словарь переменных
  окружения и возвращает словарь настроек. Функция `parse_database_url` уже
  есть. Ошибки конфигурации — `ImproperlyConfigured` с именем переменной в
  тексте.

  - `DEBUG`: `"1"/"true"/"yes"/"on"` — `True`, `"0"/"false"/"no"/"off"`, пусто
    или нет переменной — `False` (регистр и пробелы не важны); другое — ошибка.
  - `SECRET_KEY`: из окружения; если нет или пусто — при `DEBUG`
    `"dev-insecure-key"`, иначе ошибка.
  - `ALLOWED_HOSTS`: список через запятую (без пробелов и пустых); если
    переменной нет — при `DEBUG` `["localhost", "127.0.0.1"]`, иначе `[]`.
    Без `DEBUG` пустой список — ошибка.
  - `DATABASES`: `{"default": parse_database_url(DATABASE_URL)}`, по умолчанию
    `"sqlite:///db.sqlite3"`.
  - `CELERY_BROKER_URL`: из `REDIS_URL`, по умолчанию `"redis://localhost:6379/0"`.
  - `CSRF_TRUSTED_ORIGINS`: список через запятую, по умолчанию `[]`.
  - `SESSION_COOKIE_SECURE` и `CSRF_COOKIE_SECURE`: `not DEBUG`.
starter: |
  from urllib.parse import unquote, urlsplit
  from django.core.exceptions import ImproperlyConfigured

  def parse_database_url(url):
      parts = urlsplit(url)
      if parts.scheme == "sqlite":
          return {"ENGINE": "django.db.backends.sqlite3", "NAME": parts.path[1:]}
      if parts.scheme not in ("postgres", "postgresql"):
          raise ImproperlyConfigured(f"DATABASE_URL: неизвестная база {parts.scheme}")
      return {
          "ENGINE": "django.db.backends.postgresql",
          "NAME": parts.path[1:],
          "USER": unquote(parts.username or ""),
          "PASSWORD": unquote(parts.password or ""),
          "HOST": parts.hostname or "",
          "PORT": parts.port or 5432,
      }

  def build_settings(environ):
      return {
          "DEBUG": bool(environ.get("DEBUG", False)),
          "SECRET_KEY": environ.get("SECRET_KEY", "dev-insecure-key"),
      }
solution: |
  from urllib.parse import unquote, urlsplit
  from django.core.exceptions import ImproperlyConfigured

  def parse_database_url(url):
      parts = urlsplit(url)
      if parts.scheme == "sqlite":
          return {"ENGINE": "django.db.backends.sqlite3", "NAME": parts.path[1:]}
      if parts.scheme not in ("postgres", "postgresql"):
          raise ImproperlyConfigured(f"DATABASE_URL: неизвестная база {parts.scheme}")
      return {
          "ENGINE": "django.db.backends.postgresql",
          "NAME": parts.path[1:],
          "USER": unquote(parts.username or ""),
          "PASSWORD": unquote(parts.password or ""),
          "HOST": parts.hostname or "",
          "PORT": parts.port or 5432,
      }

  TRUE_VALUES = {"1", "true", "yes", "on"}
  FALSE_VALUES = {"0", "false", "no", "off", ""}

  def env_bool(environ, name):
      raw = environ.get(name, "").strip().lower()
      if raw in TRUE_VALUES:
          return True
      if raw in FALSE_VALUES:
          return False
      raise ImproperlyConfigured(f"{name}: ожидали true или false, получили {raw!r}")

  def env_list(environ, name, default=None):
      raw = environ.get(name)
      if raw is None:
          return list(default or [])
      return [item.strip() for item in raw.split(",") if item.strip()]

  def build_settings(environ):
      debug = env_bool(environ, "DEBUG")

      secret_key = environ.get("SECRET_KEY", "")
      if not secret_key:
          if not debug:
              raise ImproperlyConfigured("SECRET_KEY не задан")
          secret_key = "dev-insecure-key"

      hosts = env_list(environ, "ALLOWED_HOSTS", ["localhost", "127.0.0.1"] if debug else [])
      if not debug and not hosts:
          raise ImproperlyConfigured("ALLOWED_HOSTS не задан")

      return {
          "DEBUG": debug,
          "SECRET_KEY": secret_key,
          "ALLOWED_HOSTS": hosts,
          "DATABASES": {"default": parse_database_url(environ.get("DATABASE_URL", "sqlite:///db.sqlite3"))},
          "CELERY_BROKER_URL": environ.get("REDIS_URL", "redis://localhost:6379/0"),
          "CSRF_TRUSTED_ORIGINS": env_list(environ, "CSRF_TRUSTED_ORIGINS"),
          "SESSION_COOKIE_SECURE": not debug,
          "CSRF_COOKIE_SECURE": not debug,
      }
check: |
  from django.core.exceptions import ImproperlyConfigured

  def must_fail(environ, name):
      try:
          build_settings(environ)
      except ImproperlyConfigured as e:
          assert name in str(e), f"В тексте ошибки должно быть имя {name}, получили {str(e)!r}"
      else:
          raise AssertionError(f"build_settings({environ!r}) должна бросить ImproperlyConfigured про {name}")

  dev = build_settings({"DEBUG": "true"})
  expected_dev = {
      "DEBUG": True,
      "SECRET_KEY": "dev-insecure-key",
      "ALLOWED_HOSTS": ["localhost", "127.0.0.1"],
      "DATABASES": {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": "db.sqlite3"}},
      "CELERY_BROKER_URL": "redis://localhost:6379/0",
      "CSRF_TRUSTED_ORIGINS": [],
      "SESSION_COOKIE_SECURE": False,
      "CSRF_COOKIE_SECURE": False,
  }
  for key, value in expected_dev.items():
      assert dev.get(key) == value, f"Разработка (DEBUG=true): {key} ожидали {value!r}, получили {dev.get(key)!r}"

  prod_env = {
      "DEBUG": " False ",
      "SECRET_KEY": "s" * 60,
      "ALLOWED_HOSTS": "library.example.com, www.library.example.com,",
      "DATABASE_URL": "postgres://library:s%40cret@db:5432/library",
      "REDIS_URL": "redis://redis:6379/0",
      "CSRF_TRUSTED_ORIGINS": "https://library.example.com",
  }
  prod = build_settings(prod_env)
  assert prod.get("DEBUG") is False, f"DEBUG=' False ' — это False, получили {prod.get('DEBUG')!r}"
  assert prod.get("SECRET_KEY") == "s" * 60, "SECRET_KEY берётся из окружения"
  assert prod.get("ALLOWED_HOSTS") == ["library.example.com", "www.library.example.com"], f"ALLOWED_HOSTS: получили {prod.get('ALLOWED_HOSTS')!r}"
  db = prod.get("DATABASES", {}).get("default", {})
  assert db.get("HOST") == "db" and db.get("PASSWORD") == "s@cret" and db.get("NAME") == "library", f"DATABASES из DATABASE_URL: получили {db!r}"
  assert prod.get("CELERY_BROKER_URL") == "redis://redis:6379/0", f"CELERY_BROKER_URL из REDIS_URL: получили {prod.get('CELERY_BROKER_URL')!r}"
  assert prod.get("CSRF_TRUSTED_ORIGINS") == ["https://library.example.com"], f"CSRF_TRUSTED_ORIGINS: получили {prod.get('CSRF_TRUSTED_ORIGINS')!r}"
  assert prod.get("SESSION_COOKIE_SECURE") is True and prod.get("CSRF_COOKIE_SECURE") is True, "На сервере cookie только по HTTPS"

  must_fail(dict(prod_env, SECRET_KEY=""), "SECRET_KEY")
  no_key = dict(prod_env)
  del no_key["SECRET_KEY"]
  must_fail(no_key, "SECRET_KEY")
  no_hosts = dict(prod_env)
  del no_hosts["ALLOWED_HOSTS"]
  must_fail(no_hosts, "ALLOWED_HOSTS")
  must_fail(dict(prod_env, ALLOWED_HOSTS=" , "), "ALLOWED_HOSTS")
  must_fail(dict(prod_env, DEBUG="Flase"), "DEBUG")
  default_prod = build_settings({"SECRET_KEY": "s" * 60, "ALLOWED_HOSTS": "library.example.com"})
  assert default_prod.get("DEBUG") is False, "Без переменной DEBUG — False: безопасное значение по умолчанию"
hints:
  - "Разбейте на помощников: `env_bool(environ, name)` и `env_list(environ, name, default)` — вы писали такие в уроке про переменные окружения. Ошибки — `raise ImproperlyConfigured(\"... ИМЯ ...\")`."
  - "Порядок важен: сначала `DEBUG`, потом то, что от него зависит — `SECRET_KEY`, `ALLOWED_HOSTS` и флаги cookie. Для хостов: `env_list(environ, \"ALLOWED_HOSTS\", [\"localhost\", \"127.0.0.1\"] if debug else [])`."
  - "Каркас: `debug = env_bool(environ, \"DEBUG\")`; `secret_key = environ.get(\"SECRET_KEY\", \"\")`; `if not secret_key: if not debug: raise ...; secret_key = \"dev-insecure-key\"`; потом хосты с проверкой `if not debug and not hosts: raise ...`; в конце `return {...}`."
explain: |
  Безопасность здесь — в значениях по умолчанию: без переменных проект
  стартует в режиме разработки только при явном `DEBUG=true`, а на сервере
  без `SECRET_KEY` и `ALLOWED_HOSTS` он не запустится вовсе. Падение при старте
  с понятной ошибкой лучше, чем сайт, тихо работающий с отладкой или
  запасным ключом.
```
