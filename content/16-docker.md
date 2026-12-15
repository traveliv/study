---
id: docker
number: 16
title: Docker и выкладка
summary: Как упаковать Django-проект в контейнеры, поднять его вместе с базой, Redis и воркерами одной командой и безопасно выложить на сервер.
part: course
---

«Библиотека» уже состоит из нескольких частей: Django, PostgreSQL, Redis, воркер и Beat Celery. Запускать всё это руками на каждом компьютере и сервере неудобно и ненадёжно: где-то не та версия Python, где-то забыли запустить Redis, где-то база другой версии. Docker решает эту задачу, а вторая половина главы — о том, чем настройки для сервера отличаются от настроек для ноутбука и как выкладывать новую версию, не роняя сайт.

Docker в браузере не запустить, поэтому мы собрали настоящий стенд: Docker 29.9 и Compose 5.7, образы `python:3.14-slim`, `postgres:18` и `redis:8`, проект «Библиотеки» на Django 6.1 с gunicorn, WhiteNoise и Celery. Все команды в главе выполнены на этом стенде, выводы показаны как есть; где вывод сокращён, это сказано рядом. Одна оговорка: стенд работал в сети с прокси, и в базовый образ `python:3.14-slim` мы добавили сертификат этого прокси, иначе `pip` внутри сборки не скачал бы пакеты. На обычном компьютере этого делать не нужно, а на вывод команд это почти не влияет.

Задачи в главе — на Python вокруг конфигурации: чтение переменных окружения, разбор `DATABASE_URL`, проверка настроек перед выкладкой, логи в JSON. Они нужны в любом Django-проекте, а функции из задач — ровно те, что работают в проекте на стенде.

# Зачем контейнеры {#why-containers}

## Зачем это
«У меня работает» — не аргумент, если на сервере другая версия Python, другая системная библиотека или другая версия базы. Контейнер везёт окружение с собой: на ноутбуке, в CI и на сервере запускается одно и то же.

Ниже разберём, что именно отличается между компьютерами, что такое образ и контейнер на самом деле и почему контейнер стартует за доли секунды, а виртуальная машина — нет.

## Пример руками: один проект, три компьютера
Представим обычную историю. «Библиотека» отлично работает на ноутбуке автора. Коллега клонирует репозиторий, ставит зависимости — и получает ошибку. Потом проект выкладывают на сервер — и там ломается что-то третье. Сравним, что стоит на каждом компьютере. Пример придуман, но каждая поломка из него настоящая, и почти все мы ещё встретим в этой главе:

| Что нужно проекту | Ноутбук | Компьютер коллеги | Сервер |
|---|---|---|---|
| Python | 3.14 | 3.12 | 3.11 |
| Компилятор и библиотека `libpq` | есть | нет | есть |
| PostgreSQL | 18 | 16 | 15 |
| Redis | 8 | не установлен | 7 |
| `SECRET_KEY`, `DATABASE_URL` | в файле `.env` | файла нет | заданы вручную, с опечаткой |

Что из этого фиксирует `requirements.txt`? Только версии Python-пакетов: `Django==6.1.4`, `psycopg[binary]==3.3.10`. Он ничего не знает о версии самого Python, о системных библиотеках, о версии базы и о переменных окружения. Файл `.python-version` добавит версию Python, и на этом всё. Каждая строка таблицы — отдельный источник «у меня работает».

Docker предлагает другой подход: не описывать, что должно стоять на компьютере, а привезти всё нужное с собой. В образ проекта попадают система (Debian), Python нужной версии, системные библиотеки, пакеты из `requirements.txt` и сам код. PostgreSQL и Redis приезжают своими образами, тоже с точными версиями. На компьютере остаётся одна зависимость — сам Docker.

Две вещи в образ не кладут: переменные окружения и данные базы. Секреты у каждого сервера свои, а данные должны пережить обновление образа. Им посвящены отдельные уроки.

## Как это устроено
Четыре слова, на которых держится весь Docker:

- **Образ** (image) — неизменяемый шаблон: файловая система с ОС, Python, зависимостями и кодом плюс «паспорт» — какую команду запускать и какие переменные выставить. Собирается по рецепту — `Dockerfile`.
- **Контейнер** (container) — запущенный из образа процесс. Из одного образа можно запустить сколько угодно контейнеров, как из одного класса — сколько угодно объектов.
- **Слои** — образ состоит из слоёв, по одному на шаг рецепта. Одинаковые слои хранятся один раз: десять образов на основе `python:3.14-slim` не хранят десять копий Debian.
- **Реестр** (registry), например Docker Hub, — хранилище готовых образов: `python:3.14-slim`, `postgres:18`, `redis:8`.

Имя образа состоит из названия и **тега** после двоеточия: `python:3.14-slim` — образ `python` с тегом `3.14-slim`. Тег — подвижная этикетка. В день, когда снимались выводы для этой главы, `python:3.14-slim` означал Python 3.14.11 на Debian 13, собранный 8 декабря 2026 года; через месяц под тем же тегом будет следующая версия. Неподвижный адрес образа — **дайджест**, хеш его содержимого:

```text
docker.io/library/python:3.14-slim@sha256:03d49e06b761277805c529646a538515c22d7b1e2240fc62b704b0e027a2ae2e
```

Образ с таким дайджестом не изменится никогда. Обычно выбирают середину: в рабочих проектах — тег с точной версией (`python:3.14.11-slim`), который меняют сознательно, а в учебных примерах — короткий `python:3.14-slim`, как здесь.

## Что такое контейнер на самом деле
Слово «контейнер» звучит как маленький компьютер внутри большого. На деле это обычный процесс Linux, которому ядро показывает «свою» картину мира. Проверим на стенде: запустим Python в контейнере и спросим, кто он.

```text
$ uname -r
6.18.44-fc-v1782
$ docker run --rm python:3.14-slim python -c "import os, platform; print('pid', os.getpid(), 'uid', os.getuid()); print('kernel', platform.release()); print('host', platform.node())"
pid 1 uid 0
kernel 6.18.44-fc-v1782
host 182b6522e000
```

Три наблюдения:

- **pid 1.** Внутри контейнера процесс считает себя первым и единственным: у контейнера свой список процессов.
- **kernel — тот же, что у хоста.** Своего ядра у контейнера нет, он пользуется ядром компьютера. Отсюда и скорость: загружать нечего.
- **host — случайное имя.** Docker дал контейнеру своё имя компьютера — начало его идентификатора.

А снаружи тот же процесс — один из многих, со своим обычным номером. Запустим контейнер `sleeper`, который просто спит, и посмотрим на него с хоста (колонки вывода сжаты по ширине):

```text
$ docker top sleeper
UID   PID     PPID    STIME   CMD
root  30392   30367   20:15   python -c import time; time.sleep(600)
```

Внутри — PID 1, снаружи — 30392. Ядро Linux умеет давать процессам отдельные **пространства имён** (namespaces): свой список процессов, своя сеть со своим `localhost`, своя файловая система из образа, своё имя компьютера. Второй механизм ядра, **cgroups**, ограничивает, сколько памяти и процессора процессу можно взять. Контейнер — это и есть процесс в таких пространствах и ограничениях, а Docker — удобный пульт, который их настраивает.

Раз загружать ничего не нужно, старт быстрый. На стенде запуск, выполнение и удаление контейнера с пустой командой (`docker run --rm python:3.14-slim true`) заняли 0,31 с, 0,28 с и 0,31 с в трёх попытках подряд, а с `python -c "print('hi')"` — 0,34 с. Виртуальной машине для того же нужно загрузить своё ядро и всю систему, и памяти она держит больше. Зато виртуальная машина может запустить другую ОС, а контейнер Linux работает только на ядре Linux. Поэтому Docker Desktop на Mac и Windows держит одну небольшую виртуальную машину с Linux и запускает контейнеры внутри неё.

## Файлы контейнера временные
Образ неизменяемый, а программе нужно куда-то писать. Поэтому поверх слоёв образа у каждого контейнера есть свой тонкий слой для записи. Он живёт, пока жив контейнер. Проверим:

```text
$ docker run --name notes1 python:3.14-slim sh -c 'echo "первая заметка" > /tmp/note.txt; cat /tmp/note.txt'
первая заметка
$ docker run --rm python:3.14-slim cat /tmp/note.txt
cat: /tmp/note.txt: No such file or directory
```

Второй контейнер запущен из того же образа, но слой записи у него свой, пустой. Файл первого контейнера ещё лежит в его слое, пока сам контейнер не удалён (`docker rm notes1`), — после этого он исчезает навсегда.

Для данных, которые должны пережить контейнер, есть **тома** (volumes) — папки, которые Docker хранит отдельно и подключает к контейнеру по пути:

```text
$ docker run --rm -v notes:/data python:3.14-slim sh -c 'echo "заметка в томе" >> /data/note.txt; cat /data/note.txt'
заметка в томе
$ docker run --rm -v notes:/data python:3.14-slim sh -c 'echo "вторая" >> /data/note.txt; cat /data/note.txt'
заметка в томе
вторая
```

Оба контейнера удалены сразу после работы (`--rm`), а файл в томе `notes` остался и дописался. Так и база данных в контейнере хранит свои файлы в томе — иначе любое пересоздание контейнера стирало бы все книги и читателей.

## Сколько весит образ
У одного Python есть несколько вариантов образа. Измерили на стенде, сколько скачивается из реестра (сжатые слои) и сколько файлов оказывается внутри контейнера (`du -sxm /`):

| Образ | Скачивается | Файлов внутри | Что внутри |
|---|---|---|---|
| `python:3.14` | 440 МБ | 1137 МБ | Debian с компиляторами и сотнями библиотек |
| `python:3.14-slim` | 55 МБ | 126 МБ | Debian без лишнего и Python |
| `python:3.14-alpine` | 19 МБ | 53 МБ | Alpine Linux и Python |

Обычный выбор для Django — `slim`: в восемь раз меньше полного образа, и при этом привычный Debian. В полном образе есть компиляторы, которые нужны, чтобы собрать пакет из исходников, но популярные пакеты, включая `psycopg[binary]`, приходят готовыми сборками (wheels), и компилятор им не нужен. Alpine ещё меньше, но в нём другая стандартная библиотека C (musl вместо glibc): для части пакетов готовых сборок под неё нет, и `pip` начинает компилировать — долго и с ошибками. Для начала берите `slim`.

База и Redis тоже приезжают образами: `postgres:18` скачивается за 175 МБ, `redis:8` — за 70 МБ.

## Один тег — восемь платформ
Программы в образе собраны под конкретный процессор. Поэтому под тегом `python:3.14-slim` в реестре лежит не один образ, а список вариантов (вывод сокращён до названий платформ):

```text
$ docker buildx imagetools inspect python:3.14-slim
linux/amd64 linux/arm/v5 linux/arm/v7 linux/arm64/v8 linux/386 linux/ppc64le linux/riscv64 linux/s390x
```

Docker сам выбирает вариант под ваш компьютер. Проблема появляется, когда образ собирают на одной архитектуре, а запускают на другой: например, собрали на Mac с процессором Apple (arm64), а сервер — обычный (amd64). Попросим стенд (amd64) запустить вариант для arm64:

```text
$ docker run --rm --platform linux/arm64 python:3.14-slim python -c "print(1)"
exec /usr/local/bin/python: exec format error
```

`exec format error` значит, что процессор не понимает машинный код этой программы. Если собираете образ на Mac для сервера, указывайте платформу явно: `docker build --platform linux/amd64 ...`.

## Где работает ваш код сейчас
Посмотрите, в каком окружении работает код в тренажёре:

```python
import platform
import sys

print("Python:", sys.version.split()[0])
print("Платформа:", sys.platform, platform.machine())
```

Это Python, собранный для браузера (`emscripten`, процессор `wasm32`). На вашем ноутбуке и на сервере ответы тоже будут разными — если не запускать код в одном и том же образе.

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

## Частые ошибки
- **Хранить данные в контейнере.** Файлы базы, загрузки пользователей и всё, что должно жить, кладут в тома. Иначе пересоздание контейнера стирает их.
- **Считать контейнер виртуальной машиной.** Ставить в него SSH, cron и три программы сразу. Принцип другой: один контейнер — один процесс (сайт, воркер, база), а связывает их compose.
- **Плавающий тег в рабочем проекте.** `python:latest` сегодня — одна версия, завтра — другая, и сборка внезапно ломается. Пишите версию в теге.
- **Собрать на Mac — запустить на сервере.** Без `--platform linux/amd64` образ, собранный на Apple-процессоре, падает на обычном сервере с `exec format error`.

:::think Почему из контейнера видна версия ядра хоста, а версия Python — своя?
Ядро у всех контейнеров одно — ядро компьютера, на котором работает Docker: контейнер — это обычный процесс, просто в отдельных пространствах имён. А Python — это файлы на диске: `/usr/local/bin/python3.14` и библиотеки рядом. Файловую систему контейнер получает из образа, поэтому и Python у него тот, что лежит в образе. Отсюда граница возможностей: образ может привезти любые версии программ, но не другое ядро. Поэтому Linux-контейнер не запустить напрямую на ядре Windows или macOS — там Docker держит небольшую виртуальную машину с Linux.
:::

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

```exercise
id: quiz-container-pid
type: quiz
prompt: Что напечатает `docker run --rm python:3.14-slim python -c "import os; print(os.getpid())"`?
options:
  - "1"
  - "Номер процесса на компьютере, например 30392"
  - "0"
  - "Ничего: в контейнере нет списка процессов"
answer: 0
explain: |
  У контейнера свой список процессов, и первая запущенная в нём программа
  получает номер 1. Снаружи, на компьютере, у того же процесса обычный номер —
  его показывает `docker top`.
```

## Итог
- Образ — неизменяемый шаблон с ОС, Python, зависимостями и кодом; контейнер — процесс, запущенный из образа.
- Контейнер — обычный процесс Linux в своих пространствах имён: PID 1 внутри, ядро общее с хостом, старт за доли секунды.
- Слой записи контейнера временный; данные, которые должны жить, — в томах.
- Тег подвижен, дайджест — нет; `slim` — разумный выбор по умолчанию; платформа образа должна совпадать с сервером.

# Dockerfile построчно {#dockerfile}

## Зачем это
Dockerfile — рецепт образа вашего Django-проекта. От порядка строк в нём зависит, пересобирается образ за полсекунды или за четверть минуты. А от пары мелочей — попадут ли ваши секреты в образ и успеет ли сайт дообслужить запросы, когда контейнер останавливают.

## Рецепт
Вот Dockerfile «Библиотеки», с которым собран стенд:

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

## Пример руками: что Docker делает по рецепту
Пройдём по рецепту так, как его проходит Docker. Сначала он берёт готовые слои `python:3.14-slim` — их не нужно строить, они скачаны из реестра. Затем выполняет шаги по одному, и результат каждого шага запоминает отдельным слоем:

1. `WORKDIR /app` — создаёт папку `/app`. Слой: одна пустая папка.
2. `COPY requirements.txt .` — кладёт в неё один файл. Слой: этот файл.
3. `RUN pip install ...` — запускает временный контейнер из всего, что есть на этот момент, выполняет в нём команду и сохраняет всё, что команда записала на диск. Слой: установленные пакеты.
4. `COPY . .` — копирует код. Слой: файлы проекта.

`ENV` и `CMD` файлов не создают. Это записи в «паспорте» образа: какие переменные выставить процессу и какую команду запустить. Поэтому в выводе сборки шагов пять, а не семь. Вот он, с нашего стенда (сокращён, дайджест образа обрезан):

```text
$ docker build --progress=plain -t library-web .
#5 [1/5] FROM docker.io/library/python:3.14-slim@sha256:…
#6 [2/5] WORKDIR /app
#6 DONE 0.0s
#7 [3/5] COPY requirements.txt .
#7 DONE 0.0s
#8 [4/5] RUN pip install --no-cache-dir -r requirements.txt
#8 9.240 Successfully installed Django-6.1.4 amqp-5.4.2 … whitenoise-6.12.0
#8 DONE 9.5s
#9 [5/5] COPY . .
#9 DONE 0.1s
#10 naming to docker.io/library/library-web:latest done
```

Вся сборка заняла 13,4 секунды, из них 9,5 — установка 24 пакетов: Django и всего, что тянут за собой Celery, psycopg, gunicorn и WhiteNoise. `-t library-web` — имя готового образа. Точка в конце команды — **контекст сборки**: папка, из которой `COPY` может брать файлы. Это слово нам скоро понадобится.

## Кэш слоёв
Поправим одну строку в `library/views.py` и соберём снова:

```text
#6 [2/5] WORKDIR /app
#6 CACHED
#7 [3/5] COPY requirements.txt .
#7 CACHED
#8 [4/5] RUN pip install --no-cache-dir -r requirements.txt
#8 CACHED
#9 [5/5] COPY . .
#9 DONE 0.1s
```

0,4 секунды вместо 13,4. Docker проверяет шаги по порядку и берёт шаг из кэша, если не изменились ни сама строка, ни файлы, которые она копирует, ни все шаги перед ней. Для `COPY` он сравнивает содержимое файлов, для `RUN` — только текст команды. Как только один шаг пришлось выполнить заново, все следующие выполняются заново тоже: они построены поверх изменившегося слоя.

Теперь испортим порядок — сначала весь код, потом установка:

```dockerfile
COPY . .
RUN pip install --no-cache-dir -r requirements.txt
```

Соберём один раз, снова поправим одну строку во `views.py` и пересоберём:

```text
#6 [2/4] WORKDIR /app
#6 CACHED
#7 [3/4] COPY . .
#7 DONE 0.1s
#8 [4/4] RUN pip install --no-cache-dir -r requirements.txt
#8 DONE 9.3s
```

13,6 секунды. `COPY . .` видит изменённый файл, его кэш недействителен — и `pip install`, стоящий после него, выполняется заново, хотя зависимости не менялись. На стенде с быстрым интернетом это 9 секунд, на ноутбуке может выйти минута, и так при каждой правке кода.

| Порядок в Dockerfile | Что изменили | Пересборка на стенде |
|---|---|---|
| зависимости, потом код | строку во `views.py` | 0,4 с |
| код, потом зависимости | строку во `views.py` | 13,6 с |
| любой | `requirements.txt` | 13–14 с: пакеты ставятся заново |

Отсюда правило для любого Dockerfile: то, что меняется редко и долго выполняется, ставят выше; то, что меняется часто, — ниже. Зависимости меняются раз в неделю, код — десять раз в час.

Есть и обратная сторона кэша: `RUN` сравнивается только по тексту. Строка `RUN pip install -r requirements.txt` не перевыполнится, если на PyPI вышла новая версия пакета, — поэтому версии в `requirements.txt` пишут точно, через `==`. А если нужно собрать всё с нуля, есть `docker build --no-cache`.

## Из чего состоит образ
`docker history` показывает слои готового образа, сверху — последние (вывод сокращён: убраны колонки с датами и мелкие строки):

```text
$ docker history library-web
CREATED BY                                      SIZE
CMD ["gunicorn" "config.wsgi:application" "-…   0B
COPY . . # buildkit                             90.1kB
RUN /bin/sh -c pip install --no-cache-dir -r…   102MB
COPY requirements.txt . # buildkit              12.3kB
WORKDIR /app                                    8.19kB
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFER…   0B
CMD ["python3"]                                 0B
RUN /bin/sh -c set -eux;   savedAptMark="$(a…   59.7MB
ENV PYTHON_VERSION=3.14.11                      0B
RUN /bin/sh -c set -eux;  apt-get update;  a…   13.2MB
# debian.sh --arch 'amd64' out/ 'trixie' '@1…   87.7MB
```

Читаем снизу вверх: 87,7 МБ — Debian 13 (trixie), 13,2 МБ — системные библиотеки, 59,7 МБ — сам Python 3.14.11. Это слои `python:3.14-slim`. Над ними наши: 102 МБ пакетов и 90 КБ кода. Код — самый маленький и самый верхний слой. Поэтому, когда на сервер приезжает новая версия, скачивается около 90 КБ: остальные слои там уже есть.

И второе наблюдение: значения `ENV` видны в истории целиком. Любой, кто может скачать образ, увидит всё, что записано в `ENV` и `ARG`. Секреты туда не пишут никогда.

## .dockerignore: что не пускать в образ
`COPY . .` копирует весь контекст сборки. А в папке проекта лежит не только код. Соберём образ из папки, где есть виртуальное окружение `.venv`, история `.git` и файл `.env` с секретами (ключи тестовые, придуманы для опыта), но нет `.dockerignore`:

```text
#5 [internal] load build context
#5 transferring context: 61.60MB 0.6s done
```

61,6 МБ отправлено в сборку вместо 11 КБ у обычного проекта. И вот что оказалось внутри образа:

```text
$ docker run --rm ctx-noignore cat .env
SECRET_KEY=prod-9f2c1b7e-real-secret
POSTGRES_PASSWORD=Very$ecret
$ docker run --rm ctx-noignore du -sh /app/.venv /app/.git
81M	/app/.venv
340K	/app/.git
```

Образ вырос с 340 до 441 МБ, но хуже другое: секреты теперь лежат в слое образа. Образ уходит в реестр, в CI, на серверы — и `.env` вместе с ним. Удалить файл следующей строкой (`RUN rm .env`) не поможет: слой с файлом остаётся в образе, удаление лишь прячет его в верхнем слое.

Решение — файл `.dockerignore` рядом с Dockerfile. Его строки — шаблоны того, что в контекст не попадает:

```text
.git
.env
.venv
__pycache__/
*.pyc
node_modules
staticfiles
```

С ним `cat .env` в контейнере отвечает `No such file or directory`, а в `/app` лежат только код и служебные файлы проекта.

## CMD: почему форма записи важна
У `CMD` две формы записи. Список в квадратных скобках (exec-форма) запускает программу напрямую. Строка без скобок (shell-форма) запускает оболочку `/bin/sh -c "..."`, а уже она — вашу программу. Разница кажется косметической, пока контейнер не останавливают. Мы запустили gunicorn четырьмя способами и измерили `docker stop`:

| Как запущен gunicorn | Кто PID 1 в контейнере | `docker stop` | Код выхода |
|---|---|---|---|
| `CMD ["gunicorn", ...]` | gunicorn | 0,4 с | 0 |
| `CMD gunicorn ...` | `/bin/sh -c gunicorn ...` | 10,1 с | 137 |
| `sh -c "python manage.py check && gunicorn ..."` | `sh -c ...` | 10,1 с | 137 |
| `sh -c "python manage.py check && exec gunicorn ..."` | gunicorn | 0,5 с | 0 |

Что происходит. `docker stop` посылает процессу с номером 1 сигнал SIGTERM — «пожалуйста, завершись» — и ждёт 10 секунд. Gunicorn, получив SIGTERM, доделывает текущие запросы и аккуратно выходит. Вот его журнал при остановке в первом варианте:

```text
[2026-12-15 20:14:33 +0000] [1] [INFO] Handling signal: term
[2026-12-15 20:14:33 +0000] [7] [INFO] Worker exiting (pid: 7)
[2026-12-15 20:14:33 +0000] [1] [INFO] Shutting down: Master
```

В shell-форме PID 1 — оболочка `sh`. Она не передаёт сигнал дальше, а сама его игнорирует: ядро не применяет к PID 1 действие «по умолчанию» — процесс номер 1 получает только те сигналы, для которых сам завёл обработчик. Через 10 секунд Docker теряет терпение и посылает SIGKILL, который не перехватить. Код 137 — это 128 + 9, номер сигнала SIGKILL. Gunicorn убит посреди работы: запросы, которые он обслуживал, оборваны, в журнале нет `Shutting down`.

Последняя строка таблицы — лекарство для случаев, когда оболочка всё же нужна (например, сначала проверка, потом сервер): `exec` заменяет оболочку программой, и gunicorn сам становится PID 1. То же правило для скриптов запуска вроде `entrypoint.sh`: последняя строка — `exec gunicorn ...`.

## Не от root
:::tip Не от root
По умолчанию процесс в контейнере работает от root. В рабочих образах
обычно добавляют пользователя: `RUN useradd --create-home app` и `USER app`
перед `CMD`.
:::

Проверим, кем работает процесс в нашем образе и в образе с пользователем `app`:

```text
$ docker run --rm library-web id
uid=0(root) gid=0(root) groups=0(root)
$ docker run --rm library-app id
uid=1000(app) gid=1000(app) groups=1000(app)
$ docker run --rm library-app sh -c 'touch /app/x.txt'
touch: cannot touch '/app/x.txt': Permission denied
```

Это хорошая новость: если в сайте найдут дыру, взломщик получит права пользователя `app` и не сможет переписать код или системные файлы. Но папки, куда приложение должно писать, например загрузки пользователей, нужно отдать ему явно: `COPY --chown=app:app ...` или `RUN mkdir /app/media && chown app /app/media` до строки `USER app`.

## Когда в slim нечем собирать
Тонкий образ экономит место, потому что в нём нет компилятора и заголовочных файлов. Пакет, у которого нет готовой сборки, `pip` пытается собрать из исходников — и падает. Попробуем поставить старый драйвер PostgreSQL `psycopg2` (не `psycopg2-binary`) в `python:3.14-slim` (вывод сокращён):

```text
$ docker run --rm python:3.14-slim pip install --no-cache-dir psycopg2
Collecting psycopg2
  Downloading psycopg2-2.9.13.tar.gz (378 kB)
  Getting requirements to build wheel: finished with status 'error'
      Error: pg_config executable not found.
      pg_config is required to build psycopg2 from source.
      If you prefer to avoid building psycopg2 from source, please install the PyPI
      'psycopg2-binary' package instead.
ERROR: Failed to build 'psycopg2' when getting requirements to build wheel
```

Выходов три. Взять пакет с готовой сборкой — у нас это `psycopg[binary]`, поэтому сборка прошла без компилятора. Поставить инструменты сборки прямо в образ (`apt-get install gcc libpq-dev`) — работает, но образ растёт на сотни мегабайт. Или многоэтапная сборка: собрать пакеты в одном образе с компилятором, а в итоговый `slim` скопировать только готовый результат.

## Тот же приём в Node
Для сравнения — Dockerfile Node-приложения. Устроен он так же:

```dockerfile
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
CMD ["node", "server.js"]
```

`requirements.txt` — аналог `package.json` с `package-lock.json`, а `pip install -r` — аналог `npm ci`. Приём с кэшем тот же: сначала файлы зависимостей, потом код. И та же беда с `node_modules`, что у нас с `.venv`: без `.dockerignore` папка зависимостей с ноутбука улетает в образ.

## Частые ошибки
- **`COPY . .` до `pip install`.** Каждая правка кода переустанавливает все пакеты.
- **Нет `.dockerignore`.** В образ попадают `.env` с секретами, `.venv` на десятки мегабайт и вся история `.git`.
- **Секреты в `ENV` или `ARG`.** Они видны в `docker history` любому, у кого есть образ.
- **Shell-форма `CMD` или скрипт без `exec`.** Остановка длится 10 секунд и обрывает запросы.
- **`apt-get update` отдельной строкой `RUN`.** Её слой закэшируется навсегда, и следующие `apt-get install` однажды пойдут по устаревшему списку пакетов. Обновление и установку пишут в одном `RUN`.

:::think Почему код копируют последним, хотя он — главное в образе?
Потому что порядок в Dockerfile — это порядок кэша, а не важности. Кэш работает сверху вниз до первого изменения: всё ниже изменившегося шага выполняется заново. Код меняется чаще всего, поэтому его ставят в самый низ — тогда его правка задевает только один дешёвый шаг, копирование файлов. Если бы код был наверху, любая правка перезапускала бы и установку системных пакетов, и `pip install`. Тот же принцип полезен и вне Docker: тяжёлую и редко меняющуюся работу делают раньше и запоминают, частую и лёгкую — позже.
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

```exercise
id: quiz-stop-137
type: quiz
prompt: |
  В Dockerfile написано `CMD gunicorn config.wsgi:application --bind 0.0.0.0:8000`.
  `docker stop` ждёт 10 секунд, контейнер завершается с кодом 137, а в логах
  gunicorn нет строки `Shutting down`. Почему?
options:
  - "PID 1 в контейнере — оболочка sh: она не передаёт SIGTERM gunicorn, и через 10 секунд Docker убивает всё сигналом SIGKILL"
  - "gunicorn всегда останавливается ровно 10 секунд"
  - "Код 137 значит, что в приложении ошибка Python"
  - "В Dockerfile не хватает строки EXPOSE 8000"
answer: 0
explain: |
  Строка без квадратных скобок запускается через `/bin/sh -c`, и первым
  процессом становится оболочка. Сигнал до gunicorn не доходит, Docker ждёт
  10 секунд и посылает SIGKILL: 137 = 128 + 9. Лекарство — exec-форма
  `CMD ["gunicorn", ...]` или `exec gunicorn ...` в скрипте.
```

## Итог
- `FROM` → `WORKDIR` → `COPY requirements.txt` → `RUN pip install` → `COPY . .` → `CMD`: редкое и тяжёлое выше, частое и лёгкое ниже.
- После первого изменённого шага кэш не работает: на стенде 0,4 с против 13,6 с при правке одной строки.
- `.dockerignore` не пускает в образ `.env`, `.git`, `.venv`; секреты не пишут ни в файлы образа, ни в `ENV`.
- `CMD` — в exec-форме, чтобы gunicorn получил SIGTERM и закончил запросы; процесс — не от root.

# docker compose: всё приложение одной командой {#compose}

## Зачем это
Django, база, Redis, воркер и Beat — пять процессов. Compose описывает их в одном файле и поднимает вместе, в общей сети, в правильном порядке. Без него каждый запуск проекта — пять длинных команд, которые легко перепутать.

## Пример руками: без compose
Чтобы почувствовать, какую работу берёт на себя compose, запустим «Библиотеку» голым Docker. Понадобится общая сеть, в которой контейнеры найдут друг друга, том для базы и пять контейнеров с правильными переменными:

```bash
docker network create library
docker volume create db-data
docker run -d --name db --network library --env-file .env \
  -v db-data:/var/lib/postgresql postgres:18
docker run -d --name redis --network library redis:8
docker build -t library-web .
docker run -d --name web --network library --env-file .env -p 8000:8000 \
  -v "$PWD":/app library-web python manage.py runserver 0.0.0.0:8000
docker run -d --name worker --network library --env-file .env \
  -v "$PWD":/app library-web celery -A config worker -l info
docker run -d --name beat --network library --env-file .env \
  library-web celery -A config beat -l info
```

Работает, но держать это в голове невозможно. Забыли `--network` — контейнер не найдёт базу. Запустили `web` раньше, чем база проснулась, — Django упадёт при первом подключении. Поменяли порт — правьте в трёх местах. А чтобы всё остановить, нужно перечислить все имена. Compose делает то же самое по описанию в одном файле.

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
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U library -d library"]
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

- **services** — контейнеры. `image` — взять готовый образ, `build: .` — собрать по `Dockerfile` из этой папки. `web`, `worker` и `beat` — один и тот же код с разными `command`: `command` заменяет `CMD` из Dockerfile.
- **ports** `"8000:8000"` — «порт компьютера : порт контейнера». Нужен, только чтобы зайти в контейнер снаружи — например, из браузера.
- **volumes** — `db-data:/var/lib/postgresql` — именованный том: данные базы переживают пересоздание контейнера. `.:/app` — папка проекта прямо внутри контейнера: правки видны сразу, удобно для разработки.
- **depends_on** — порядок запуска. Само по себе оно ждёт только старта контейнера; `condition: service_healthy` ждёт, пока **healthcheck** не скажет «готов». Почему в проверке стоит `-h 127.0.0.1`, разберём ниже на живом примере.
- **env_file** — переменные окружения из файла `.env` (о нём — урок про переменные окружения).

## Первый запуск
Одна команда поднимает всё. Вывод `docker compose up -d` на стенде при самом первом запуске, когда образы уже собраны (заняло 6,1 с):

```text
$ docker compose up -d
 Network library_default Creating
 Volume library_db-data Creating
 Volume library_db-data Created
 Network library_default Created
 Container library-redis-1 Creating
 Container library-db-1 Creating
 Container library-redis-1 Created
 Container library-beat-1 Creating
 Container library-db-1 Created
 Container library-worker-1 Creating
 Container library-web-1 Creating
 Container library-beat-1 Created
 Container library-web-1 Created
 Container library-worker-1 Created
 Container library-redis-1 Starting
 Container library-db-1 Starting
 Container library-redis-1 Started
 Container library-beat-1 Starting
 Container library-db-1 Started
 Container library-db-1 Waiting
 Container library-beat-1 Started
 Container library-db-1 Healthy
 Container library-worker-1 Starting
 Container library-web-1 Starting
 Container library-worker-1 Started
 Container library-web-1 Started
```

Прочитаем по порядку. Compose создал сеть `library_default` и том `library_db-data`: имена начинаются с названия проекта — папки, где лежит `compose.yaml`. Потом создал пять контейнеров с именами вида `проект-сервис-номер`. `redis` и `db` стартовали первыми: от них зависят остальные. `beat` стартовал сразу после `redis` — ему нужен только он. А `web` и `worker` ждали (`Waiting`), пока `db` не станет `Healthy`, и только тогда запустились. Итог в `docker compose ps`:

```text
$ docker compose ps
NAME               SERVICE   STATUS                   PORTS
library-beat-1     beat      Up 5 seconds
library-db-1       db        Up 5 seconds (healthy)   5432/tcp
library-redis-1    redis     Up 6 seconds             6379/tcp
library-web-1      web       Up Less than a second    0.0.0.0:8000->8000/tcp
library-worker-1   worker    Up Less than a second
```

У `db` и `redis` порты указаны без стрелки: `5432/tcp` открыт только внутри сети compose. У `web` есть `0.0.0.0:8000->8000/tcp`: порт 8000 компьютера ведёт в порт 8000 контейнера.

## Как сервисы находят друг друга
Все сервисы оказываются в одной сети, и каждый доступен **по имени сервиса**. Внутри сети работает свой DNS-сервер Docker, он и превращает имена в адреса. Спросим из контейнера `web`:

```text
$ docker compose exec web python -c "import socket; print(socket.gethostbyname('db'), socket.gethostbyname('redis'), socket.gethostbyname('web'))"
172.18.0.2 172.18.0.3 172.18.0.6
$ docker compose exec worker cat /etc/resolv.conf
nameserver 127.0.0.11
```

(второй вывод сокращён до главной строки). `127.0.0.11` — встроенный DNS Docker: он знает имена сервисов своей сети, а остальные имена спрашивает у DNS компьютера. Адреса `172.18.0.x` выдаются при создании контейнеров и могут меняться, поэтому в настройках пишут имена, а не адреса. Поэтому и в `.env`:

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

Вот как эта ошибка выглядит на стенде, если в `DATABASE_URL` написать `localhost`:

```text
$ docker compose exec -e DATABASE_URL=postgres://library:library@localhost:5432/library web python manage.py migrate
django.db.utils.OperationalError: connection failed: connection to server at "127.0.0.1", port 5432 failed: Connection refused
	Is the server running on that host and accepting TCP/IP connections?
```

Обратная ошибка — запустить `manage.py` на своём компьютере, а не в контейнере, с адресом `db`. Имя `db` знает только DNS внутри сети compose:

```text
$ python manage.py migrate      # на компьютере, DATABASE_URL с хостом db
django.db.utils.OperationalError: failed to resolve host 'db': [Errno -2] Name or service not known
```

А если на компьютере стоит свой PostgreSQL, `localhost:5432` приведёт к нему — к совсем другой базе. На стенде так и вышло: свой PostgreSQL компьютера ответил `password authentication failed for user "library"`, потому что такого пароля у него нет. Ошибка выглядит как «неверный пароль», хотя на деле вы постучались не в ту дверь.

## Порты: снаружи и внутри
Запись `"8000:8000"` в `ports` означает: соединения на порт 8000 компьютера пересылать в порт 8000 контейнера. Номера могут различаться: `"8080:8000"` — открывать в браузере `localhost:8080`, а Django внутри слушает 8000. Между собой контейнеры ходят по родным портам и без всяких `ports`: `web` подключается к `db:5432`, хотя у `db` проброса нет вовсе.

Есть тонкость, которая ловит многих. Пересылка приходит в контейнер на его сетевой интерфейс, а не на его `localhost`. Если сервер внутри слушает только `127.0.0.1`, снаружи до него не достучаться. Проверили на стенде двумя контейнерами — с `runserver 127.0.0.1:8000` и с `runserver 0.0.0.0:8000`:

```text
$ curl localhost:8011/health/          # внутри runserver 127.0.0.1:8000
curl: (56) Recv failure: Connection reset by peer
$ curl localhost:8012/health/          # внутри runserver 0.0.0.0:8000
{"status": "ok"}
```

При этом изнутри первого контейнера `http://127.0.0.1:8000/health/` отвечает нормально — сервер работает, просто слушает «не ту дверь». Поэтому в `command` и в `CMD` пишут `0.0.0.0:8000`: «принимать соединения на всех интерфейсах контейнера».

И последняя частая ошибка с портами — порт компьютера уже занят. На стенде на 8000 работал забытый `runserver`, и первый запуск закончился так (вывод сокращён):

```text
 Container library-web-1 Error response from daemon: failed to set up container networking: ...
 failed to bind host port 0.0.0.0:8000/tcp: address already in use
```

Остановите то, что занимает порт, или пробросьте другой: `"8001:8000"`.

## depends_on и healthcheck: ждать готовности, а не старта
Контейнер базы стартует за долю секунды, а сам PostgreSQL при первом запуске ещё создаёт базу и выполняет скрипты инициализации — например, загружает дамп из папки `/docker-entrypoint-initdb.d`. Посмотрим, что будет без проверки готовности. На стенде мы положили в эту папку скрипт, который «загружает дамп» пять секунд, и связали `web` с `db` простым `depends_on: [db]`:

```text
db-1   | загружаем дамп...
web-1  | django.db.utils.OperationalError: connection failed: connection to server at "172.19.0.2", port 5432 failed: Connection refused
web-1  | 	Is the server running on that host and accepting TCP/IP connections?
web-1 exited with code 1
```

Compose честно запустил `db` раньше `web` — но «контейнер запущен» не значит «база готова». Нужен **healthcheck**: команда, которую Docker выполняет внутри контейнера каждые `interval` секунд. Код выхода 0 — здоров, другой — нет. Для PostgreSQL есть готовая утилита `pg_isready`. А `condition: service_healthy` у `web` говорит compose: не запускай меня, пока проверка не прошла.

Здесь нас ждала ловушка поглубже, и её стоит знать. Самая популярная запись — `pg_isready -U library -d library`, без `-h`. Без адреса `pg_isready` проверяет сокет PostgreSQL внутри контейнера, а не сеть. А во время инициализации образ `postgres` запускает временный сервер, который слушает только этот сокет. На стенде с «дампом» на 12 секунд проверка через 5 секунд ответила «готов», compose запустил `web` — и тот получил тот же `Connection refused`, потому что по сети база ещё не принимала соединения.

С `-h 127.0.0.1` проверка идёт по сети, как у настоящих клиентов. Журнал проверок того же опыта (`docker inspect`, сокращён):

```text
2 127.0.0.1:5432 - no response
2 127.0.0.1:5432 - no response
0 127.0.0.1:5432 - accepting connections
```

Дважды «нет ответа», на третий раз — «принимает соединения», и только тогда стартовал `web`. `docker compose up -d` занял 16 секунд, миграции прошли. Поэтому в нашем `compose.yaml` проверка записана с `-h 127.0.0.1`.

## Тома и привязки
В файле есть два вида `volumes`, и ведут они себя по-разному:

- **Именованный том** `db-data:/var/lib/postgresql` — хранилище, которым управляет Docker. Он создаётся при первом `up` и живёт, пока его явно не удалят. Для данных базы — только так.
- **Привязка папки** (bind mount) `.:/app` — папка вашего компьютера, видимая внутри контейнера. Правите `views.py` в редакторе — `runserver` в контейнере видит правку сразу. Для разработки удобно, на сервере не используют: там код живёт в образе.

С томом базы есть свежая ловушка. Во многих статьях путь записан как `/var/lib/postgresql/data` — так было до PostgreSQL 18. Образ `postgres:18` хранит данные иначе и на старый путь отвечает отказом (вывод сокращён):

```text
$ docker run --rm -e POSTGRES_PASSWORD=x -v pg18old:/var/lib/postgresql/data postgres:18
Error: in 18+, these Docker images are configured to store database data in a
       format which is compatible with "pg_ctlcluster" (specifically, using
       major-version-specific directory names).
       ...
       The suggested container configuration for 18+ is to place a single mount
       at /var/lib/postgresql which will then place PostgreSQL data in a
       subdirectory, allowing usage of "pg_upgrade --link" without mount point
       boundary issues.
```

Для `postgres:18` том подключают к `/var/lib/postgresql`, как у нас.

## Частые ошибки
- **`localhost` в адресе базы.** Внутри контейнера это сам контейнер. Пишите имя сервиса: `db`.
- **Сервер слушает `127.0.0.1` внутри контейнера.** Проброс портов до него не доходит; нужно `0.0.0.0`.
- **`depends_on` без условия.** Порядок запуска есть, ожидания готовности нет: `Connection refused` при первом старте.
- **`pg_isready` без `-h`.** Проверяет сокет и может объявить базу готовой, пока по сети она ещё не принимает соединения.
- **Старый путь тома для PostgreSQL 18.** Нужен `/var/lib/postgresql`, а не `/var/lib/postgresql/data`.
- **Открыть базу наружу «на всякий случай».** `ports` у `db` нужен, только если к базе подключаются с компьютера, например из графического клиента. На сервере базу наружу не открывают.

:::think Зачем `web` ждать healthcheck базы, если Django всё равно может повторить подключение?
Django не повторяет: первое неудачное подключение при `migrate` или при старте сервера разработки — это исключение и упавший процесс. Можно дописать цикл повторов в скрипт запуска, и так тоже делают. Но healthcheck решает задачу в одном месте и для всех сервисов сразу: и `web`, и `worker` ждут одного сигнала. К тому же статус `healthy` виден в `docker compose ps`, и по нему понятно, жива ли база прямо сейчас, а не только при старте. Повторы в коде всё равно полезны — база может перезапуститься посреди работы, — но они не заменяют ожидание на старте.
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

```exercise
id: quiz-ports
type: quiz
prompt: |
  В `compose.yaml` у сервиса `web` записано `ports: ["8080:8000"]`, внутри
  работает `runserver 0.0.0.0:8000`. Как открыть сайт в браузере на своём
  компьютере?
options:
  - "http://localhost:8080"
  - "http://localhost:8000"
  - "http://web:8000"
  - "http://db:8080"
answer: 0
explain: |
  Слева — порт компьютера, справа — порт контейнера. Браузер работает на
  компьютере, поэтому стучится на 8080, а Docker пересылает соединение в 8000
  внутри контейнера. Имя `web` известно только внутри сети compose.
```

## Итог
- `compose.yaml`: `services` с `image` или `build`, `command`, `ports`, `volumes`, `env_file`; одна команда поднимает всё в правильном порядке.
- Внутри сети сервисы доступны по имени через встроенный DNS: `db:5432`, `redis:6379`; `localhost` — сам контейнер.
- `ports` — для доступа снаружи, и сервер внутри должен слушать `0.0.0.0`.
- `depends_on` + `healthcheck` + `condition: service_healthy` — ждать готовности, а не старта; `pg_isready -h 127.0.0.1` проверяет сеть.
- Данные базы — в именованном томе; для `postgres:18` — по пути `/var/lib/postgresql`.

# Команды compose {#compose-commands}

## Зачем это
Каждый день вы поднимаете проект, смотрите логи и запускаете команды `manage.py` внутри контейнеров. Полезно точно знать, что делает каждая команда, — особенно та, что удаляет данные, и та, что молча не делает того, чего вы от неё ждёте.

## Шпаргалка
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

Сравнение с привычным: `docker compose up` — как `npm run dev` для всего стека сразу, `exec web python manage.py ...` — как `npx ...` внутри нужного окружения.

## Пример руками: первый день с проектом
Пройдём путь человека, который впервые склонировал «Библиотеку», и посмотрим на настоящие ответы стенда. Контейнеры уже подняты (`docker compose up -d` из прошлого урока). Что пишет `web` в журнал сразу после старта (вывод сокращён):

```text
$ docker compose logs web
web-1  | System check identified no issues (0 silenced).
web-1  | You have 19 unapplied migration(s). Your project may not work properly until you apply the migrations for app(s): admin, auth, contenttypes, library, sessions.
web-1  | Run 'python manage.py migrate' to apply them.
web-1  | Django version 6.1.4, using settings 'config.settings'
web-1  | Starting WSGI development server at http://0.0.0.0:8000/
web-1  | Quit the server with CONTROL-C.
web-1  | WARNING: This is a development server. Do not use it in a production setting. Use a production WSGI or ASGI server instead.
```

Каждая строка подписана именем контейнера (`web-1`) — когда смотрите журналы нескольких сервисов сразу (`docker compose logs -f`), так понятно, кто что сказал. Django сообщает: база пустая, 19 миграций не применены. Применим их внутри работающего контейнера:

```text
$ docker compose exec web python manage.py migrate
Operations to perform:
  Apply all migrations: admin, auth, contenttypes, library, sessions
Running migrations:
  Applying contenttypes.0001_initial... OK
  Applying auth.0001_initial... OK
  ...
  Applying library.0001_initial... OK
  Applying sessions.0001_initial... OK
```

Теперь администратор. Создадим его через `run --rm` — и посмотрим, чем это отличается:

```text
$ docker compose run --rm -e DJANGO_SUPERUSER_PASSWORD=admin-pass-123 web python manage.py createsuperuser --noinput --username admin --email admin@example.com
 Container library-redis-1 Running
 Container library-db-1 Running
 Container library-db-1 Waiting
 Container library-db-1 Healthy
 Container library-web-run-ee75fe2b6988 Creating
 Container library-web-run-ee75fe2b6988 Created
Superuser created successfully.
```

`run` создал отдельный контейнер `library-web-run-ee75fe2b6988` из того же образа и с теми же настройками, что у `web`, проверил, что база здорова, выполнил команду и — благодаря `--rm` — удалил контейнер. Работающий `library-web-1` при этом никто не трогал.

## exec или run
Обе команды запускают что-то «внутри сервиса», но устроены по-разному:

| | `exec web ...` | `run --rm web ...` |
|---|---|---|
| Где выполняется | в уже работающем контейнере `web` | в новом временном контейнере |
| Нужно ли, чтобы сервис работал | да | нет |
| Учитывает `depends_on` | нет | да: поднимет и дождётся `db` |
| Окружение | то, с которым контейнер запущен | свежее, из `compose.yaml` и `.env` |
| После команды | контейнер работает дальше | временный контейнер удаляется (`--rm`) |

Если сервис остановлен, `exec` сразу отказывается:

```text
$ docker compose exec worker celery -A config inspect ping
service "worker" is not running
```

Правило простое: `exec` — чтобы заглянуть в работающий сервис или выполнить быструю команду в нём; `run --rm` — для разовых задач, особенно при выкладке, когда работающего сервиса ещё нет или его не хочется трогать. Без `--rm` временные контейнеры копятся после каждой команды — их видно в `docker ps -a`.

## Заглянуть внутрь
`exec` хорош и для того, чтобы осмотреться. Оболочка в контейнере `web`:

```text
$ docker compose exec web sh -c 'whoami; pwd; ls'
root
/app
Dockerfile
compose.yaml
config
library
manage.py
requirements.txt
```

Это та самая папка проекта с компьютера, подключённая в `/app`. А к базе можно подключиться её же клиентом `psql`, который уже есть в образе `postgres:18`, — устанавливать ничего не нужно:

```text
$ docker compose exec db psql -U library -d library -c "select id, title, year from library_book order by id"
 id |       title        | year
----+--------------------+------
  1 | Мастер и Маргарита | 1967
  2 | Пикник на обочине  | 1972
(2 rows)
```

Пароль `psql` не спросил: внутри контейнера базы подключение через сокет разрешено без пароля, так настроен образ. Снаружи, по сети, пароль нужен всегда.

Журналы тоже можно смотреть выборочно: `docker compose logs --tail 20 worker` — последние 20 строк, `--since 10m` — за последние десять минут, `-f` — следить за новыми строками, пока не нажмёте Ctrl+C. Журнал живёт вместе с контейнером: после `down` он исчезает, поэтому на сервере логи отправляют в отдельное хранилище. Об этом — в уроке про сервер и логи.

## Код поменялся: кто это заметит
В `compose.yaml` к `web` и `worker` подключена папка проекта (`.:/app`), поэтому файлы внутри контейнеров меняются сразу, как вы сохраняете их в редакторе. Но заметит ли правку сам процесс — зависит от процесса.

`runserver` следит за файлами и перезапускается сам. В журнале `web` после правки `views.py`:

```text
web-1  | /app/library/views.py changed, reloading.
web-1  | Watching for file changes with StatReloader
web-1  | Performing system checks...
```

Воркер Celery так не умеет. Опыт на стенде: задача `send_reminder` пишет в журнал «Напоминание отправлено». Ставим задачу, меняем текст в `library/tasks.py` на «Напоминание (новый текст)», убеждаемся, что файл в контейнере воркера уже новый, ставим задачу ещё раз, потом перезапускаем воркер и ставим третью (журнал сокращён):

```text
$ docker compose exec worker grep -n 'Напоминание' library/tasks.py
10:    logger.info("Напоминание (новый текст): loan_id=%s", loan_id)
$ docker compose logs worker
worker-1  | [2026-12-15 20:22:44,916: INFO/ForkPoolWorker-1] Напоминание отправлено: loan_id=1
worker-1  | [2026-12-15 20:22:48,193: INFO/ForkPoolWorker-1] Напоминание отправлено: loan_id=2
$ docker compose restart worker
 Container library-worker-1 Restarting
 Container library-worker-1 Started
$ docker compose logs worker
worker-1  | [2026-12-15 20:23:00,256: INFO/ForkPoolWorker-1] Напоминание (новый текст): loan_id=3
```

Вторая задача выполнилась старым кодом, хотя файл уже был новым: воркер загрузил модуль при старте и держит его в памяти. После правки задач — `docker compose restart worker beat`.

Ещё одна вещь, которую compose не заметит сам: изменения в `requirements.txt`. Мы добавили в него пакет `python-dotenv` и запустили обычный `up -d`:

```text
$ docker compose up -d
 Container library-web-1 Running
$ docker compose exec web python -c "import dotenv"
ModuleNotFoundError: No module named 'dotenv'
```

Образ уже существует, и `up` его не пересобирает: compose не следит за содержимым `requirements.txt`. С `docker compose up -d --build` сборка выполнила `pip install` заново, и импорт заработал. Правило: поменяли `Dockerfile` или зависимости — добавляйте `--build`.

А вот изменения в `compose.yaml` и `.env` compose замечает сам. При каждом `up` он сравнивает, с какими настройками запущен контейнер и какие записаны сейчас, и пересоздаёт только те контейнеры, у которых они разошлись. Мы поменяли в `.env` одну строку, `DEBUG=True` на `DEBUG=False` (вывод сокращён):

```text
$ docker compose up -d
 Container library-redis-1 Running
 Container library-db-1 Recreate
 Container library-beat-1 Recreate
 Container library-web-1 Recreate
 Container library-worker-1 Recreate
```

Пересозданы четыре сервиса, которые читают `.env` через `env_file`, а `redis` его не читает и остался как был. Пересоздание — это удаление старого контейнера и создание нового: слой записи старого пропадает, тома остаются.

## stop, down и down -v
Три команды останавливают проект, а разница — в том, что остаётся после них.

`stop` только останавливает контейнеры: они, сеть и тома остаются, `start` поднимет их как были. Заодно мы измерили, сколько останавливается каждый сервис:

| Сервис | `docker compose stop` | Почему |
|---|---|---|
| `web` (`runserver`) | 0,4 с | Django-автоперезагрузчик ловит SIGTERM и выходит |
| `worker` | 2,8 с | Celery дожидается текущих задач («тёплая» остановка) |
| `beat` | 0,6 с | сохраняет расписание и выходит |
| `redis`, `db` | 0,3 и 0,2 с | сохраняют данные и выходят |

Все — с кодом 0: каждый сервис получил SIGTERM и закончил работу сам, никого не пришлось убивать.

`down` удаляет контейнеры и сеть, но не тома (вывод сокращён):

```text
$ docker compose down
 Container library-web-1 Removed
 Container library-worker-1 Removed
 Container library-beat-1 Removed
 Container library-db-1 Removed
 Container library-redis-1 Removed
 Network library_default Removed
```

Перед этим мы добавили две книги. После `down` и нового `up -d` в базе по-прежнему 2 книги: том `library_db-data` пережил удаление контейнера. А вот `down -v`:

```text
$ docker compose down -v
 Volume library_db-data Removed
 Network library_default Removed
$ docker compose up -d
 Volume library_db-data Created
$ docker compose exec web python manage.py shell -c "from library.models import Book; print(Book.objects.count())"
django.db.utils.ProgrammingError: relation "library_book" does not exist
```

Том удалён, PostgreSQL проснулся с пустой базой: нет ни книг, ни даже таблиц — миграции придётся применить заново. На своём ноутбуке это бывает полезно, когда хочется начать с чистого листа. На сервере `down -v` — это удаление всех данных.

## Частые ошибки
- **`down -v` «чтобы всё починилось».** Чинит, удаляя базу. Проверьте, что в томе нет ничего ценного.
- **`up -d` после правки зависимостей.** Образ не пересобирается, новый пакет не появляется. Нужен `--build`.
- **Правка задачи без перезапуска воркера.** Воркер продолжает выполнять старый код, хотя файл уже новый.
- **`run` без `--rm`.** После каждой разовой команды остаётся остановленный контейнер; со временем их десятки.
- **`exec` в остановленный сервис.** Ответ `service "..." is not running`; для разовых задач берите `run --rm`.

:::think Почему при выкладке миграции удобнее запускать через `run --rm`, а не через `exec`?
`exec` работает внутри уже запущенного контейнера, а при выкладке нужный контейнер ещё не запущен или в нём старый код. Нам же нужно применить миграции новой версии до того, как новая версия начнёт принимать запросы. `run --rm` создаёт временный контейнер из нового образа, дожидается базы благодаря `depends_on`, применяет миграции и исчезает. Работающий сайт в это время продолжает отвечать. Подробнее о порядке шагов выкладки — в последнем уроке главы.
:::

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

```exercise
id: quiz-exec-run
type: quiz
prompt: Сервис `web` остановлен. Какая команда выполнит `python manage.py migrate`?
options:
  - "docker compose run --rm web python manage.py migrate"
  - "docker compose exec web python manage.py migrate"
  - "docker compose restart web python manage.py migrate"
  - "docker compose logs web python manage.py migrate"
answer: 0
explain: |
  `run --rm` создаёт новый временный контейнер сервиса и не требует, чтобы
  сервис работал. `exec` выполняет команду только в уже запущенном контейнере и
  на остановленный сервис ответит `service "web" is not running`.
```

## Итог
- `up -d [--build]`, `ps`, `logs -f сервис`, `restart`, `stop`, `down` — повседневный набор.
- `exec` — в работающем контейнере, `run --rm` — в новом временном, с учётом `depends_on`.
- `runserver` перезагружается сам, воркер Celery — нет; после правки зависимостей нужен `--build`.
- `down` сохраняет тома, `down -v` удаляет данные базы.

# Переменные окружения и .env {#env}

## Зачем это
Пароль от базы, `SECRET_KEY`, `DEBUG` различаются на ноутбуке и на сервере. Их не пишут в код, а передают через переменные окружения. Один и тот же образ тогда работает везде: меняются только переменные, которые ему дают при запуске.

Механизм простой, но в нём три места, где легко ошибиться: все значения — строки, пустая переменная — не то же самое, что отсутствующая, а файл `.env` читают по своим правилам, которые не совпадают ни с Python, ни с оболочкой.

## Пример руками: что получает процесс
Каждый процесс при запуске получает от того, кто его запустил, список пар «имя=значение». Это и есть окружение. Docker собирает такой список из `ENV` в образе, `env_file` и `environment` в `compose.yaml` и передаёт его процессу в контейнере. В Python окружение лежит в `os.environ` — объекте, похожем на словарь:

```python
import os

print(type(os.environ).__name__)
print(sorted(os.environ))
print(os.environ.get("HOME"))
```

В тренажёре переменных немного: Python здесь работает в браузере, и окружение ему выдают минимальное. На сервере их будут десятки, но устроено всё так же.

Главное правило: **значения — всегда строки**. Окружение пришло из операционной системы, а там нет чисел и логических значений, только текст. Python следит за этим даже при записи:

```python
import os

os.environ["WORKERS"] = "3"
print(repr(os.environ["WORKERS"]), type(os.environ["WORKERS"]).__name__)

try:
    os.environ["WORKERS"] = 3
except TypeError as error:
    print("TypeError:", error)

print(os.environ.get("DATABASE_URL"))
print(os.environ.get("DATABASE_URL", "sqlite:///db.sqlite3"))
try:
    os.environ["DATABASE_URL"]
except KeyError as error:
    print("KeyError:", error)
```

Два способа прочитать переменную — для двух разных случаев:

- `os.environ["NAME"]` бросает `KeyError`, если переменной нет. Так читают **обязательные** настройки: без `SECRET_KEY` сервер не должен стартовать вовсе.
- `os.environ.get("NAME", default)` возвращает значение по умолчанию. Так читают **необязательные**: нет `DATABASE_URL` — пусть будет SQLite на ноутбуке.

## Пустая переменная — не отсутствующая
Значение по умолчанию в `.get` срабатывает только тогда, когда ключа нет совсем. Если переменная есть, но пустая, вы получите пустую строку:

```python
environ = {"ALLOWED_HOSTS": "", "DEBUG": "False"}

print(repr(environ.get("ALLOWED_HOSTS", "localhost")))
print(repr(environ.get("SECRET_KEY", "dev")))
print(bool(environ.get("DEBUG")), bool(""), bool("0"))
print("".split(","), "a.com, b.com".split(","))
```

Строка `ALLOWED_HOSTS=` в `.env` даёт пустую строку, а не значение по умолчанию. `"".split(",")` превращает её в список из одной пустой строки, а `"a.com, b.com".split(",")` оставляет пробел перед `b.com`. Поэтому списки из переменных чистят: режут по запятой, убирают пробелы и выбрасывают пустые куски — это задача урока.

Третья строка вывода — главная ловушка этого урока.

:::trap Ловушка: bool("False")
`bool("False")` — `True`: непустая строка истинна. Строка
`DEBUG = bool(os.environ.get("DEBUG", False))` включит отладку на сервере
при любом значении, кроме пустого. Сравнивайте строку явно.
:::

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

## Файл .env
Набирать переменные руками при каждом запуске никто не хочет. Поэтому их пишут в файл `.env`, а compose передаёт его содержимое контейнерам (строка `env_file: .env`):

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

- `.env` с настоящими секретами **не кладут в git** (строка `.env` в `.gitignore`): репозиторий видят многие, а история git хранит всё навсегда, даже удалённое.
- В git кладут `.env.example` — те же имена с безопасными примерами. Новый разработчик копирует его в `.env` и правит под себя.
- Последние три строки читает не Django, а образ `postgres`: при первом запуске он создаёт базу `POSTGRES_DB` с пользователем `POSTGRES_USER` и паролем `POSTGRES_PASSWORD`. Один файл на всех удобен, но помните: каждый сервис с `env_file: .env` видит все переменные, включая чужие пароли.
- На сервере переменные задают через секреты платформы или кладут `.env` только на сам сервер, с правами чтения лишь для владельца.

## Как compose читает .env
Формат `.env` похож на оболочку, но правила у него свои. Мы проверили их на стенде: написали файл `app.env` с разными случаями и попросили compose показать итоговую конфигурацию (`docker compose config`), а потом напечатали, что видит Python в контейнере. Файл:

```text
DEBUG=True
SECRET_KEY="dev only key"
POSTGRES_PASSWORD=Very$ecret
ADMIN_PASSWORD='Very$ecret'
ALLOWED_HOSTS=localhost, 127.0.0.1
EMAIL_HOST=smtp.example.com # почтовый сервер
EMPTY=
```

а в `compose.yaml` у сервиса, кроме `env_file: app.env`, есть ещё:

```yaml
    environment:
      DEBUG: "false"
      GREETING: "Привет, ${USER_NAME:-гость}"
```

Первое, что сказал compose, — предупреждение:

```text
level=warning msg="The \"ecret\" variable is not set. Defaulting to a blank string."
```

А вот что получил процесс в контейнере:

```text
POSTGRES_PASSWORD 'Very'
ADMIN_PASSWORD 'Very$ecret'
SECRET_KEY 'dev only key'
ALLOWED_HOSTS 'localhost, 127.0.0.1'
EMAIL_HOST 'smtp.example.com'
EMPTY ''
DEBUG 'false'
MISSING None
```

Разберём каждую строку:

| В файле | Получил процесс | Почему |
|---|---|---|
| `POSTGRES_PASSWORD=Very$ecret` | `'Very'` | `$ecret` прочитан как подстановка переменной `ecret`, а её нет |
| `ADMIN_PASSWORD='Very$ecret'` | `'Very$ecret'` | в одинарных кавычках подстановки нет |
| `SECRET_KEY="dev only key"` | `'dev only key'` | кавычки сняты, пробелы внутри сохранены |
| `ALLOWED_HOSTS=localhost, 127.0.0.1` | с пробелом после запятой | значение берётся до конца строки как есть |
| `EMAIL_HOST=... # почтовый сервер` | без комментария | ` #` после пробела начинает комментарий |
| `DEBUG=True` и `environment: DEBUG: "false"` | `'false'` | `environment` в `compose.yaml` важнее `env_file` |

Самая коварная строка — первая. Пароль с `$` молча обрезается, compose лишь пишет предупреждение, которое легко пропустить среди десятка других строк. База при этом создастся с паролем `Very`, и всё будет работать — до первого клиента, который знает настоящий пароль. Пароли со спецсимволами берите в одинарные кавычки или удваивайте знак: `Very$$ecret`.

И ещё одно различие. Файл `.env` рядом с `compose.yaml` compose читает автоматически, но для другой цели — подставлять значения в сам `compose.yaml`, в записи вида `${USER_NAME:-гость}`. С переменной оболочки `USER_NAME=Анна` в той же конфигурации получилось `GREETING: Привет, Анна`, без неё — `Привет, гость`. А в контейнер попадает только то, что перечислено в `env_file` и `environment`.

## Кто видит переменные
Переменные окружения удобны, но не секретны от тех, у кого есть доступ к Docker на сервере. Docker хранит окружение каждого контейнера и покажет его по первой просьбе (вывод сокращён, служебные строки стенда убраны):

```text
$ docker inspect library-web-1 --format '{{range .Config.Env}}{{println .}}{{end}}'
POSTGRES_PASSWORD=library
DEBUG=True
SECRET_KEY=dev-only-change-me
ALLOWED_HOSTS=localhost,127.0.0.1
DATABASE_URL=postgres://library:library@db:5432/library
REDIS_URL=redis://redis:6379/0
POSTGRES_DB=library
POSTGRES_USER=library
PATH=/usr/local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
LANG=C.UTF-8
PYTHON_VERSION=3.14.11
PYTHONDONTWRITEBYTECODE=1
PYTHONUNBUFFERED=1
```

Видно и то, откуда что взялось: первые строки пришли из `.env`, `PATH`, `LANG` и `PYTHON_VERSION` — из образа `python:3.14-slim`, последние две — из нашего `ENV` в Dockerfile. Если одно имя задано в нескольких местах, побеждает более близкое к запуску: `-e` в команде `docker compose run` важнее `environment`, `environment` важнее `env_file`, а `env_file` важнее `ENV` из образа.

Доступ к Docker на сервере равен доступу ко всем секретам, поэтому его дают немногим. Когда этого мало, секреты передают файлами: в compose есть раздел `secrets`, который подключает файл в `/run/secrets/имя`, а официальные образы понимают переменные с окончанием `_FILE` — например, `POSTGRES_PASSWORD_FILE=/run/secrets/db_password` вместо самого пароля. Django в таком случае читает ключ из файла: `Path(os.environ["SECRET_KEY_FILE"]).read_text().strip()`. Для начала хватит `.env` на сервере, но знать про этот путь полезно.

## Частые ошибки
- **`bool(os.environ.get("DEBUG"))`.** Любая непустая строка, включая `"False"` и `"0"`, — истина.
- **Значение по умолчанию для пустой переменной.** `ALLOWED_HOSTS=` — это пустая строка, а не отсутствие; `.get(name, default)` её не заменит.
- **`$` в пароле без кавычек.** Compose подставит пустую переменную и обрежет пароль, оставив лишь предупреждение.
- **`.env` в git.** Даже удалённый потом файл остаётся в истории. Ключи, однажды попавшие в репозиторий, меняют.
- **Числа без преобразования.** `os.environ.get("WORKERS", "2") + 1` — `TypeError`; нужен `int(...)`, а для логических значений — явное сравнение строк.

:::think Почему обязательные настройки лучше читать через `os.environ["NAME"]` и падать при старте?
Ошибка при старте видна сразу и одному человеку — тому, кто выкладывает: контейнер не поднялся, в журнале `KeyError: 'SECRET_KEY'`. А тихое значение по умолчанию превращает ошибку конфигурации в ошибку поведения, которую находят пользователи: сайт работает с запасным ключом, который лежит в открытом коде, или с отладкой, или с чужой базой. Чем раньше и громче падает неверная конфигурация, тем дешевле её исправить. Значения по умолчанию оставляют только для того, что безопасно на любом компьютере.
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

```exercise
id: quiz-dollar
type: quiz
prompt: |
  В `.env` записано `POSTGRES_PASSWORD=Very$ecret` (без кавычек), сервис
  подключает файл через `env_file: .env`. Какой пароль получит контейнер?
options:
  - "Very — а compose напишет предупреждение, что переменная ecret не задана"
  - "Very$ecret"
  - "Пустую строку"
  - "Compose откажется запускаться"
answer: 0
explain: |
  Compose подставляет переменные в значениях `.env`: `$ecret` — это переменная
  `ecret`, которой нет, поэтому на её место встаёт пустая строка. Чтобы знак
  остался, значение берут в одинарные кавычки или пишут `$$`.
```

## Итог
- `os.environ` — только строки; `[name]` для обязательных, `.get(name, default)` для необязательных.
- Пустая переменная — не то же самое, что отсутствующая; `bool("False")` — `True`, сравнивайте строки явно.
- `.env` — не в git, `.env.example` с безопасными значениями — в git; `environment` в `compose.yaml` важнее `env_file`.
- Compose подставляет `$имя` в значениях `.env`: пароли со спецсимволами — в одинарных кавычках.

# DATABASE_URL {#database-url}

## Зачем это
Хост, порт, имя базы, пользователь и пароль удобно передавать одной переменной. Так делают почти все хостинги и CI: подключили базу — получили строку `DATABASE_URL`, и больше ничего настраивать не нужно. Осталось правильно разобрать эту строку в Django, не споткнувшись о спецсимволы в пароле.

## Пример руками: адрес по частям
`DATABASE_URL` — адрес базы в формате URL, того же, что у страниц в браузере:

```text
postgres://library:secret@db:5432/library
схема      пользователь:пароль@хост:порт/имя_базы
```

| Часть | Значение | Куда в Django |
|---|---|---|
| схема | `postgres` | `ENGINE`: какой драйвер базы |
| пользователь | `library` | `USER` |
| пароль | `secret` | `PASSWORD` |
| хост | `db` | `HOST`: имя сервиса в compose |
| порт | `5432` | `PORT`: если нет — стандартный для PostgreSQL |
| путь | `/library` | `NAME`: без первого слеша |

Разбирают его модулем `urllib.parse` (в проектах часто — пакетом `dj-database-url`, который делает то же самое и чуть больше):

```python
from urllib.parse import unquote, urlsplit

parts = urlsplit("postgres://library:p%40ss@db:5432/library")
print(parts.scheme, parts.username, parts.password, parts.hostname, parts.port, parts.path)
print(unquote(parts.password))

parts = urlsplit("postgres://library@db/library")
print(parts.port, parts.password)
```

- Символы вроде `@`, `:`, `/` в пароле записывают в процентной кодировке (`@` → `%40`), а `unquote` превращает их обратно. `urlsplit` сам этого не делает: пароль из него выходит ещё закодированным.
- Нет порта или пароля в адресе — `None`. Порт, если он есть, — уже число.
- `path` начинается со слеша: имя базы — `path[1:]`.

В `settings.py` это выглядит так:

```python static
DATABASES = {"default": parse_database_url(os.environ["DATABASE_URL"])}
```

## SQLite: три слеша или четыре
Тот же формат подходит и для SQLite, только хоста у файла нет. Поэтому после `sqlite://` сразу идёт путь, и количество слешей решает, относительный он или абсолютный:

```python
from urllib.parse import urlsplit

for url in ["sqlite:///db.sqlite3", "sqlite:////app/data/db.sqlite3"]:
    parts = urlsplit(url)
    print(repr(parts.hostname), repr(parts.path), repr(parts.path[1:]))
```

Три слеша — `db.sqlite3` рядом с местом запуска. Четыре — абсолютный путь `/app/data/db.sqlite3`. В обоих случаях работает одно и то же правило «путь без первого слеша», и разбирать SQLite отдельно не приходится. В проекте на стенде так и сделано: если `DATABASE_URL` не задан, Django берёт `sqlite:///db.sqlite3`, и проект запускается на ноутбуке без PostgreSQL. В контейнере же для SQLite берут абсолютный путь внутри тома, иначе файл базы окажется в слое записи контейнера и пропадёт вместе с ним.

Сама функция разбора в проекте стенда лежит в `config/env.py` — это ровно то, что вы напишете в задаче этого урока, только с `ImproperlyConfigured` вместо `ValueError`:

```python static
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
```

`ImproperlyConfigured` — исключение Django для ошибок настройки. Отличие от `ValueError` только в смысле: читая журнал, сразу видно, что сломался не код, а конфигурация.

## Пароли со спецсимволами
Почему в пароле нельзя просто писать что угодно? Потому что у URL есть служебные символы: `#` начинает «якорь», `/` — путь, `?` — параметры, `:` и `@` разделяют части. Пароль, в котором встретился такой символ без кодировки, ломает разбор. Посмотрим, как `urlsplit` поступает с разными адресами:

```python
from urllib.parse import urlsplit

for url in [
    "postgres://library:p@ss@db:5432/library",
    "postgres://library:pa#ss@db:5432/library",
    "postgres://library:pa/ss@db:5432/library",
    "postgres://library:secret@db:99999/library",
    "postgres://Library:secret@DB.Example.com/library",
]:
    parts = urlsplit(url)
    try:
        port = parts.port
    except ValueError as error:
        port = f"ValueError: {error}"
    print(parts.username, parts.password, parts.hostname, port)
```

Разберём ответы:

- `p@ss` разобрался правильно: Python ищет последнюю `@` перед хостом. Повезло — другие инструменты, например драйверы на других языках, могут прочитать такой адрес иначе.
- С `#` и `/` всё развалилось: адрес закончился раньше, хостом стал `library`, а «портом» — кусок пароля `pa`. В лучшем случае вы получите ошибку, как здесь; в худшем — подключение к чужому хосту.
- Порт 99999 вне допустимых 0–65535 — `ValueError` при обращении к `.port`.
- Хост приведён к нижнему регистру (`db.example.com`), а имя пользователя — нет: регистр хоста не важен, регистр пользователя важен.

Правило: пароль вставляют в адрес только закодированным. Кодирует его `quote`, и обязательно с `safe=""` — иначе слеш останется как есть:

```python
from urllib.parse import quote, unquote, urlsplit

password = "pa#s/s@:"
safe = quote(password, safe="")
print(safe)
print(quote(password))

url = f"postgres://library:{safe}@db:5432/library"
parts = urlsplit(url)
print(parts.hostname, parts.port, unquote(parts.password) == password)
```

Хостинги, которые выдают `DATABASE_URL` сами, уже кодируют пароль. Ошибка обычно появляется, когда адрес собирают руками: пароль сгенерировали со спецсимволами и вписали как есть.

## Готовый пакет: dj-database-url
В проектах редко пишут разбор сами: есть пакет `dj-database-url`. Что он возвращает для нашего адреса (dj-database-url 3.1.2, вывод с компьютера стенда):

```text
>>> dj_database_url.parse("postgres://library:p%40ss@db:5432/library")
{'ENGINE': 'django.db.backends.postgresql',
 'USER': 'library',
 'PASSWORD': 'p@ss',
 'HOST': 'db',
 'PORT': 5432,
 'NAME': 'library',
 'CONN_MAX_AGE': 0,
 'CONN_HEALTH_CHECKS': False,
 'DISABLE_SERVER_SIDE_CURSORS': False}
```

Первые шесть ключей — те же, что соберёт ваша функция из задачи ниже. Три последних — настройки подключения, которые пакет добавляет со значениями Django по умолчанию. Самая важная из них — `CONN_MAX_AGE`: 0 значит «открывать новое подключение к базе на каждый запрос и закрывать в конце». `dj_database_url.parse(url, conn_max_age=600, conn_health_checks=True)` вернёт `'CONN_MAX_AGE': 600` и `'CONN_HEALTH_CHECKS': True` — подключение будет жить до 10 минут и проверяться перед использованием. Зачем держать подключения открытыми и чем это грозит, разбирали в главе про сети.

На опечатку в схеме пакет отвечает подробно:

```text
UnknownSchemeError: Scheme 'mysqll://' is unknown. Did you forget to register custom backend? Following schemes have registered backends: cockroach, mssql, mssqlms, mysql, mysql-connector, mysql2, mysqlgis, oracle, oraclegis, pgsql, postgis, postgres, postgresql, redshift, spatialite, sqlite, timescale, timescalegis.
```

Своя функция или пакет — дело вкуса. Своя — двадцать строк без зависимостей, и вы точно знаете, что она делает. Пакет знает десяток баз и дополнительные параметры. Важно другое: разбор адреса — в одном месте, и ошибки в нём громкие.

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

## Ловушка: пароль базы поменяли, а база не заметила
Образ `postgres` создаёт пользователя и пароль из `POSTGRES_USER` и `POSTGRES_PASSWORD` только один раз — при самом первом запуске, когда том с данными пуст. Дальше эти переменные не читаются. Опыт на стенде: база уже создана с паролем `library`; меняем в `.env` пароль на `n3w-Pass` — и в `POSTGRES_PASSWORD`, и в `DATABASE_URL` — и делаем `docker compose up -d`. Журнал базы:

```text
db-1  | PostgreSQL Database directory appears to contain a database; Skipping initialization
db-1  | FATAL:  password authentication failed for user "library"
db-1  | DETAIL:  Connection matched file "/var/lib/postgresql/18/docker/pg_hba.conf" line 128: "host all all all scram-sha-256"
```

А Django:

```text
django.db.utils.OperationalError: connection failed: connection to server at "172.18.0.2", port 5432 failed: FATAL:  password authentication failed for user "library"
```

«Skipping initialization» — база увидела, что данные в томе уже есть, и ничего не создавала. Пароль в базе остался старым, а Django пришёл с новым. Чинят это изнутри: подключаются к базе через сокет (так пароль не нужен) и меняют пароль командой SQL.

```text
$ docker compose exec db psql -U library -d library -c "ALTER USER library PASSWORD 'n3w-Pass'"
ALTER ROLE
```

После этого `migrate` ответил `No migrations to apply.` — подключение снова работает. Второй выход — `docker compose down -v` и создать базу заново, но он удаляет все данные; на сервере так не делают.

## Частые ошибки
- **Пароль со спецсимволами без кодировки.** `#`, `/`, `?` ломают разбор; кодируйте `quote(password, safe="")`.
- **Забыли `unquote`.** В Django уходит пароль `p%40ss`, и база отвечает `password authentication failed`.
- **Имя базы со слешем.** `parts.path` — это `/library`; имя — `parts.path[1:]`.
- **Поменять `POSTGRES_PASSWORD` в работающем проекте.** Переменная читается только при создании базы; пароль меняют SQL-командой.
- **`localhost` в `DATABASE_URL` внутри compose.** Хост — имя сервиса: `db`.

:::think Почему настройки базы удобно передавать одной строкой, а не пятью переменными?
Одна строка — одна сущность: её выдаёт хостинг, её копируют из панели, её подменяют целиком для тестов или второй базы. Пять отдельных переменных легко рассогласовать: поменяли хост, забыли порт; скопировали пароль от одной базы, а имя — от другой. К тому же формат URL понимают почти все инструменты — `psql`, драйверы, клиенты баз, — так что одну и ту же строку можно проверить вне Django. Цена удобства — правила URL для спецсимволов, о которых и был этот урок.
:::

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

```exercise
id: predict-urlsplit
type: predict
prompt: Что напечатает этот код?
code: |
  from urllib.parse import urlsplit

  parts = urlsplit("postgres://library:p%40ss@db/library")
  print(parts.password)
  print(parts.port)
  print(parts.path[1:])
answer: |
  p%40ss
  None
  library
explain: |
  `urlsplit` не раскодирует пароль — для этого нужен `unquote`. Порта в адресе
  нет, поэтому `None`, а не 5432: стандартный порт подставляете вы сами. Имя
  базы — путь без первого слеша.
```

```exercise
id: quiz-postgres-password
type: quiz
prompt: |
  В работающем проекте поменяли `POSTGRES_PASSWORD` и пароль в `DATABASE_URL`,
  сделали `docker compose up -d`. Django пишет `password authentication failed`.
  Почему?
options:
  - "Образ postgres читает POSTGRES_PASSWORD только при создании базы, а в базе остался старый пароль"
  - "Compose не передаёт пароли в контейнеры"
  - "Нужно было перезапустить компьютер"
  - "PostgreSQL 18 не поддерживает смену пароля"
answer: 0
explain: |
  При первом запуске образ создаёт пользователя с паролем из переменной, а
  дальше видит готовые данные в томе и пишет «Skipping initialization». Пароль
  в самой базе меняют SQL-командой `ALTER USER ... PASSWORD ...`.
```

## Итог
- `DATABASE_URL` — все настройки базы одной строкой: схема, пользователь, пароль, хост, порт, имя.
- `urlsplit` даёт части; пароль и пользователь — через `unquote`; нет порта — `None`; имя базы — `path[1:]`.
- Пароль со спецсимволами вставляют в адрес закодированным: `quote(password, safe="")`.
- `POSTGRES_PASSWORD` действует только при создании базы; потом пароль меняют в самой базе.

# Настройки для сервера {#production-settings}

## Зачем это
Настройки для разработки удобны, но небезопасны: подробные страницы ошибок, ключ из открытого кода, любые домены. На сервере несколько настроек обязаны быть другими, и Django умеет проверить это одной командой. В этом уроке посмотрим, что именно утекает при неправильных настройках, — на живых ответах сервера.

## Пример руками: ноутбук против сервера
Сравним, что стоит в `settings.py` у нового проекта и что нужно на сервере:

| Настройка | После `startproject` | На сервере | Что будет, если забыть |
|---|---|---|---|
| `DEBUG` | `True` | `False` | страницы ошибок раскрывают код, адреса и пароли |
| `SECRET_KEY` | `django-insecure-…` прямо в файле | длинный случайный, из окружения | можно подделать подписанные данные |
| `ALLOWED_HOSTS` | `[]` | `["library.example.com"]` | ссылки в письмах ведут на чужой домен |
| `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE` | `False` | `True` | cookie уходят и по незащищённому HTTP |
| `SECURE_SSL_REDIRECT`, `SECURE_HSTS_SECONDS` | не заданы | заданы, если весь сайт на HTTPS | можно открыть сайт по HTTP |

Пройдём по строкам и посмотрим, как каждая ошибка выглядит вживую.

## DEBUG = False
С `DEBUG = True` Django на любую ошибку отвечает подробной отладочной страницей. Для разработчика это подарок, для взломщика тоже. Спросим у тренажёра несуществующую страницу — сначала с отладкой, потом без:

```python django
from django_lab import client
from django.http import HttpResponse
from django.test import override_settings
from django.urls import path

urlpatterns = [
    path("books/", lambda request: HttpResponse("ok")),
    path("secret-admin/", lambda request: HttpResponse("admin")),
]
c = client(urlpatterns)

r = c.get("/nope/")
print(r.status_code, len(r.content), b"secret-admin/" in r.content)

with override_settings(DEBUG=False):
    r = c.get("/nope/")
    print(r.status_code, len(r.content), b"secret-admin/" in r.content)
```

С отладкой страница 404 весит 2,4 КБ и перечисляет все адреса сайта — вместе с «секретным» адресом админки. Без отладки — 179 байт и «Not Found». На стенде страница 404 «Библиотеки» с `DEBUG=True` так и выдала `admin/`, `health/`, `books/`, `slow/` и подсказку: «You're seeing this error because you have DEBUG = True».

Страница 500 опаснее. Мы вызвали на стенде ошибку в view (`/slow/?s=abc`, где `float("abc")` падает) и поискали в ответе переменные окружения. Отладочная страница показывает их целиком, а прячет только те, в имени которых есть `KEY`, `PASS`, `SECRET`, `TOKEN`, `API` или `SIGNATURE`:

```text
DATABASE_URL => 'postgres://library:library@db:5432/library'
SECRET_KEY => '********************'
POSTGRES_PASSWORD => '********************'
REDIS_URL => 'redis://redis:6379/0'
```

`SECRET_KEY` и `POSTGRES_PASSWORD` скрыты — а пароль базы всё равно виден, внутри `DATABASE_URL`: в имени этой переменной нет ни одного «опасного» слова. Достаточно одной ошибки на сервере с `DEBUG=True`, чтобы любой посетитель увидел адрес и пароль базы.

Есть и тихие последствия. С `DEBUG=True` Django запоминает SQL-запросы каждого подключения (до 9000 последних) и тратит на это память и время, а `runserver` отдаёт статику, которой на сервере без отладки нет, — об этом в следующем уроке.

## ALLOWED_HOSTS
Браузер в каждом запросе пишет заголовок `Host` — имя сайта, который он хочет. Подделать его может кто угодно. Django использует этот заголовок, когда строит полные адреса, например ссылку для сброса пароля в письме. Вот что будет, если разрешить любой `Host`:

```python django
from django.core.exceptions import DisallowedHost
from django.test import RequestFactory, override_settings

rf = RequestFactory()
request = rf.get("/password-reset/", HTTP_HOST="evil.example")

with override_settings(ALLOWED_HOSTS=["*"]):
    print(request.build_absolute_uri("/reset/MQ/token/"))

request = rf.get("/password-reset/", HTTP_HOST="evil.example")
with override_settings(ALLOWED_HOSTS=["library.example.com"]):
    try:
        request.build_absolute_uri("/reset/MQ/token/")
    except DisallowedHost as error:
        print("DisallowedHost:", error)
```

С `["*"]` ссылка ведёт на `evil.example`. Злоумышленник заказывает сброс пароля для чужого адреса, подставив свой `Host`, — и жертва получает настоящее письмо от сайта со ссылкой на чужой домен; перейдя по ней, она отдаёт свой токен. Точный список доменов это отрезает. На стенде сервер с `ALLOWED_HOSTS=library.example.com` на чужой `Host` ответил коротко:

```text
$ curl -i localhost:8020/health/
HTTP/1.1 400 Bad Request
...
<h1>Bad Request (400)</h1>
```

а в журнал записал: `Invalid HTTP_HOST header: 'localhost:8020'. You may need to add 'localhost' to ALLOWED_HOSTS.` С правильным заголовком (`curl -H 'Host: library.example.com' ...`) тот же сервер ответил 200.

## SECRET_KEY
`SECRET_KEY` — ключ подписи. Им подписаны данные, которым Django потом доверяет: значения из `django.core.signing`, подписанные cookie, токены сброса пароля, отметка сессии о том, что пароль не менялся. Подпись не шифрует: данные видны всем, ключ лишь гарантирует, что их не изменили. Посмотрим, что значит «ключ утёк»:

```python django
import base64

from django.core import signing
from django.test import override_settings

LEAKED = "старый-ключ-попал-в-git-" + "x" * 30

with override_settings(SECRET_KEY=LEAKED):
    token = signing.dumps({"user": 7, "role": "reader"})
payload = token.split(":")[0]
print("подписанные данные:", payload)
print("их видно без ключа:", base64.urlsafe_b64decode(payload + "==").decode())

forged = signing.dumps({"user": 7, "role": "admin"}, key=LEAKED)
with override_settings(SECRET_KEY=LEAKED):
    print("сервер принял подделку:", signing.loads(forged))

NEW = "новый-случайный-ключ-" + "y" * 30
with override_settings(SECRET_KEY=NEW):
    try:
        signing.loads(forged)
    except signing.BadSignature as error:
        print("после смены ключа:", type(error).__name__)

with override_settings(SECRET_KEY=NEW, SECRET_KEY_FALLBACKS=[LEAKED]):
    print("с запасным старым ключом:", signing.loads(token))
```

Четыре вывода из этого опыта. Подписанные данные читаются без ключа — секреты в них не кладут. Зная ключ, можно подписать что угодно, и сервер примет подделку за свою. Смена ключа делает все старые подписи недействительными — и поддельные, и настоящие: пользователей выкинет из сессий, ссылки из писем перестанут работать. Чтобы сменить ключ мягко, старый на время кладут в `SECRET_KEY_FALLBACKS`: проверять им можно, подписывать — нет. Но если ключ утёк, в запасных его держат как можно меньше: подделки он тоже пропускает.

Новый ключ генерирует сам Django:

```python django
from django.core.management.utils import get_random_secret_key

key = get_random_secret_key()
print(len(key), key[:10] + "...")
```

## Настройки «Библиотеки» на стенде
Всё это в проекте стенда собрано в начале `config/settings.py`. Значения приходят из окружения, а функции чтения лежат в `config/env.py` — это решения задач предыдущих уроков:

```python static
# config/settings.py
import os

from .env import env_bool, env_list, parse_database_url

DEBUG = env_bool(os.environ, "DEBUG")
SECRET_KEY = os.environ["SECRET_KEY"]                  # нет — пусть падает при старте
ALLOWED_HOSTS = env_list(os.environ, "ALLOWED_HOSTS")
CSRF_TRUSTED_ORIGINS = env_list(os.environ, "CSRF_TRUSTED_ORIGINS")
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
```

«Пусть падает» — не фигура речи. Запустили образ без `SECRET_KEY` (вывод сокращён):

```text
$ docker run --rm -e DEBUG=0 library-web
  File "/app/config/settings.py", line 23, in <module>
    SECRET_KEY = os.environ["SECRET_KEY"]
KeyError: 'SECRET_KEY'
[2026-12-15 20:25:19 +0000] [1] [ERROR] Worker (pid:8) exited with code 3.
[2026-12-15 20:25:19 +0000] [1] [ERROR] Shutting down: Master
[2026-12-15 20:25:19 +0000] [1] [ERROR] Reason: Worker failed to boot.
```

Контейнер завершился с кодом 3 и ничего не обслуживал ни секунды. А опечатка `DEBUG=Flase` даёт `django.core.exceptions.ImproperlyConfigured: DEBUG: ожидали true или false, получили 'flase'`. Обе ошибки видны сразу при выкладке — и ни одна не превращается в тихо работающий небезопасный сайт.

## HTTPS и прокси
Флаги `SESSION_COOKIE_SECURE` и `CSRF_COOKIE_SECURE` запрещают браузеру отправлять cookie по незащищённому HTTP, `SECURE_SSL_REDIRECT` перенаправляет с HTTP на HTTPS, а `SECURE_HSTS_SECONDS` просит браузер вообще не ходить на сайт без HTTPS заданное время. С HSTS осторожно: браузер запомнит запрет, и откатить его быстро не получится — начинают с небольшого срока.

Обычно HTTPS принимает не Django, а прокси перед ним, например nginx, и к Django запрос приходит уже по HTTP. Чтобы Django знал, что снаружи был HTTPS, прокси передаёт заголовок `X-Forwarded-Proto: https`, а в настройках пишут `SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")`. На нашем стенде с nginx без любой из двух половин POST-запросы получали 403 «Origin checking failed»: Django сравнивал `https://` из браузера с `http://`, который видел сам.

## check --deploy
Проверить настройки перед выкладкой — `python manage.py check --deploy`. Запустите её на настройках тренажёра — они сделаны для удобства, и Django это заметит:

```python django
from django.core.management import call_command
from django.core.management.base import SystemCheckError

try:
    call_command("check", deploy=True)
except SystemCheckError as error:
    print(error)
```

`W018` — `DEBUG` включён, `W009` — слабый `SECRET_KEY`, `W012` и `W016` — cookie без флага Secure. `W001` и `W002` — в тренажёре нет `SecurityMiddleware` и `XFrameOptionsMiddleware`, которые новый проект Django подключает сам. `async.E001` — про флаг, который тренажёр включает ради работы в браузере; в проекте его нет.

На стенде та же команда с настройками разработки из `.env` нашла 7 проблем, а с серверными (`DEBUG=0`, ключ из `get_random_secret_key()`, точный `ALLOWED_HOSTS`) — три (вывод сокращён):

```text
ERRORS:
?: (mail.E001) Your MAILERS setting uses a development-only email backend in the 'default' entry (django.core.mail.backends.console.EmailBackend).
WARNINGS:
?: (security.W004) You have not set a value for the SECURE_HSTS_SECONDS setting. ...
?: (security.W008) Your SECURE_SSL_REDIRECT setting is not set to True. ...
System check identified 3 issues (0 silenced).
```

`mail.E001` — новая проверка Django 6.1: `startproject` настраивает почту на консольный бэкенд, который печатает письма в журнал вместо отправки, и на сервере это ошибка — письма никто не получит. Два предупреждения про HTTPS справедливы, пока HTTPS не настроен. В CI проверку запускают с `--fail-level WARNING`, чтобы и предупреждения останавливали выкладку.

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

## Частые ошибки
- **`DEBUG=True` «ненадолго, чтобы посмотреть ошибку».** Одной страницы 500 хватает, чтобы показать адрес и пароль базы.
- **`ALLOWED_HOSTS = ["*"]`.** Ссылки в письмах строятся из подделанного `Host`.
- **Ключ из `startproject` на сервере.** Он лежит в git, а значит, у всех.
- **Значения по умолчанию для секретов.** `os.environ.get("SECRET_KEY", "dev")` превращает забытую переменную в сайт с известным ключом.
- **HTTPS у прокси без `SECURE_PROXY_SSL_HEADER`.** Django думает, что работает по HTTP: 403 на формах и неверные адреса.

:::think Почему `check --deploy` не включена в обычный `check` и не запускается при каждом старте?
Потому что многие её проверки на ноутбуке ложные тревоги: при разработке и должны быть `DEBUG=True`, простой ключ и cookie без Secure. Если бы обычная проверка ругалась на это, разработчики привыкли бы не читать предупреждения — и пропустили бы настоящие. Отдельная команда запускается там, где ей место: в CI перед выкладкой, с серверными переменными окружения. А то, что должно ломаться всегда, — отсутствие ключа или опечатку в `DEBUG` — лучше ловить самим кодом настроек при старте, как в проекте стенда.
:::

```exercise
id: quiz-secret-key
type: quiz
prompt: SECRET_KEY сервера попал в публичный репозиторий. Что под угрозой? Выберите все верные варианты.
options:
  - "Можно подделать данные, подписанные `django.core.signing`, например подписанную cookie"
  - "Можно расшифровать пароли пользователей из базы"
  - "Если токены входа (JWT) подписаны тем же ключом, можно выпустить токен от имени любого пользователя"
  - "Ничего, пока сама база не утекла"
answer: [0, 2]
explain: |
  SECRET_KEY подписывает данные, которым Django и библиотеки потом доверяют.
  Пароли им не шифруются — это хеши с солью. Ключ надо сразу заменить (старый
  можно ненадолго оставить в `SECRET_KEY_FALLBACKS`, чтобы не разлогинить всех)
  и убрать из истории git.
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

```exercise
id: quiz-allowed-hosts
type: quiz
prompt: |
  На сервере `DEBUG = False` и `ALLOWED_HOSTS = ["library.example.com"]`. Что
  ответит Django на запрос с заголовком `Host: evil.example`?
options:
  - "400 Bad Request"
  - "200 и обычную страницу"
  - "404 Not Found"
  - "Перенаправит на library.example.com"
answer: 0
explain: |
  Хост не из списка — ошибка `DisallowedHost` и ответ 400. В журнал Django
  пишет `Invalid HTTP_HOST header` с подсказкой, какой домен добавить, если он
  ваш.
```

## Итог
- На сервере: `DEBUG = False`, точные `ALLOWED_HOSTS`, `SECRET_KEY` из окружения и без значения по умолчанию.
- Отладочная страница 500 показывает переменные окружения: пароль внутри `DATABASE_URL` не скрывается.
- Подпись не шифрует; знающий ключ подделает подпись; ключ меняют через `SECRET_KEY_FALLBACKS`.
- `check --deploy` с серверными переменными — перед каждой выкладкой; за прокси — `SECURE_PROXY_SSL_HEADER`.

# Сервер, статика и логи {#serving}

## Зачем это
`runserver` — для разработки. На сервере Django запускают другим сервером, статику отдают отдельно, а логи пишут так, чтобы их собирал Docker. В этом уроке посмотрим на всё это в работе: сколько запросов успевает сервер, что видит пользователь, когда запрос завис, куда пропадают стили админки и почему из журнала исчезают строки.

## Пример руками: один повар или три
Представим кухню, где каждое блюдо готовится одну секунду, а повар готовит по одному блюду за раз. Пришли шесть заказов одновременно — последний получит блюдо через шесть секунд. Три повара справятся за две. Сервер приложения устроен так же: «повара» — процессы-воркеры, «блюда» — запросы.

Проверим на стенде. Во view `/slow/` есть `time.sleep(1)` — запрос, который занимает ровно секунду. Отправим шесть таких запросов одновременно на gunicorn с одним воркером (так он запускается по умолчанию):

```text
запрос 0: 1.0 с, pid 7
запрос 2: 2.0 с, pid 7
запрос 4: 3.0 с, pid 7
запрос 5: 4.0 с, pid 7
запрос 3: 5.0 с, pid 7
запрос 1: 6.0 с, pid 7
всего: 6.0 с
```

Все шесть обслужил один процесс с номером 7, строго по очереди. А теперь `--workers 3`:

```text
запрос 4: 1.0 с, pid 9
запрос 1: 1.0 с, pid 7
запрос 3: 1.0 с, pid 8
запрос 5: 2.0 с, pid 9
запрос 2: 2.0 с, pid 7
запрос 0: 2.0 с, pid 8
всего: 2.0 с
```

Три процесса, по два запроса каждому, две секунды на всё. Это и есть главная работа сервера приложения: держать несколько процессов с Django и раздавать им запросы.

## Как это устроено
`runserver` — удобный инструмент разработчика: один процесс, перезапуск при правке файлов, отдача статики. На безопасность и нагрузку его не проверяли, о чём он сам предупреждает при старте: «WARNING: This is a development server. Do not use it in a production setting.» На сервере нужен настоящий сервер приложения:

```bash
# WSGI — обычный синхронный Django
gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 3

# ASGI — если есть async-view или WebSocket
uvicorn config.asgi:application --host 0.0.0.0 --port 8000 --workers 3
```

**WSGI** и **ASGI** — стандарты, по которым веб-сервер вызывает Python-код: синхронный и асинхронный. `config.wsgi:application` — «в модуле `config/wsgi.py` возьми объект `application`», его создаёт `startproject`. Вот что пишет gunicorn при старте с тремя воркерами:

```text
[2026-12-15 20:26:08 +0000] [1] [INFO] Starting gunicorn 27.0.1
[2026-12-15 20:26:08 +0000] [1] [INFO] Listening at: http://0.0.0.0:8000 (1)
[2026-12-15 20:26:08 +0000] [1] [INFO] Using worker: sync
[2026-12-15 20:26:08 +0000] [7] [INFO] Booting worker with pid: 7
[2026-12-15 20:26:08 +0000] [8] [INFO] Booting worker with pid: 8
[2026-12-15 20:26:08 +0000] [9] [INFO] Booting worker with pid: 9
```

Процесс номер 1 — **мастер**: он слушает порт, следит за воркерами и перезапускает упавших, но сам запросы не обслуживает. Процессы 7, 8 и 9 — воркеры, в каждом загружен весь Django. `sync` значит: один воркер — один запрос в каждый момент.

Сколько воркеров? Документация gunicorn предлагает начинать с `2 × число ядер + 1` и подбирать по нагрузке. Ограничение — память: каждый воркер — отдельная копия Django. На стенде после нескольких запросов каждый воркер занимал около 64 МБ, мастер — 32 МБ, весь контейнер — 160 МБ. Десять воркеров — уже больше 600 МБ.

## Когда запрос висит слишком долго
У gunicorn есть `--timeout` — сколько секунд воркер может молчать. По умолчанию 30. Если воркер завис дольше, мастер считает его сломанным, убивает и запускает новый. Проверим с `--timeout 5` и запросом на восемь секунд:

```text
$ curl -i -H 'Host: library.example.com' 'localhost:8021/slow/?s=8'
HTTP/1.1 500 Internal Server Error
Connection: close
Content-Type: text/html
Content-Length: 141
```

Через 5,6 секунды пользователь получил ошибку 500 — её ответил сам gunicorn, а не Django. В журнале:

```text
[2026-12-15 20:26:28 +0000] [1] [CRITICAL] WORKER TIMEOUT (pid:7)
[2026-12-15 20:26:28 +0000] [7] [ERROR] Error handling request GET /slow/?s=8
[2026-12-15 20:26:28 +0000] [9] [INFO] Booting worker with pid: 9
```

Таймаут — страховка, а не способ делать долгую работу. Всё, что занимает секунды, — отчёты, письма, обращения к медленным сервисам — уходит в фоновые задачи Celery, как в прошлой главе.

## Аккуратная остановка
При выкладке старые контейнеры останавливают. Что с запросами, которые они обслуживают в этот момент? Отправили на стенде запрос на четыре секунды и через полсекунды остановили контейнер:

```text
docker stop: 4.0 s, exit=0
curl: 200 за 4.003067 с
```

Журнал gunicorn:

```text
[2026-12-15 20:26:36 +0000] [1] [INFO] Handling signal: term
[2026-12-15 20:26:36 +0000] [7] [INFO] Worker exiting (pid: 7)
[2026-12-15 20:26:36 +0000] [8] [INFO] Worker exiting (pid: 8)
Медленный запрос: 4.0 с, pid=9
[2026-12-15 20:26:39 +0000] [9] [INFO] Worker exiting (pid: 9)
[2026-12-15 20:26:40 +0000] [1] [INFO] Shutting down: Master
```

Свободные воркеры 7 и 8 вышли сразу, а воркер 9 сначала доделал запрос — пользователь получил свой ответ 200 — и только потом вышел. Работает это только потому, что gunicorn — PID 1 в exec-форме `CMD` и получил SIGTERM (урок про Dockerfile). Запрос дольше 10 секунд Docker всё равно оборвёт: столько он ждёт перед SIGKILL, а увеличить можно флагом `docker stop -t` или `stop_grace_period` в `compose.yaml`.

## Статика
CSS и JS админки и других приложений разбросаны по пакетам. С `DEBUG=True` их находит и отдаёт `runserver`. Без отладки под gunicorn — нет. На стенде:

```text
admin login: 200
admin css: 404              # /static/admin/css/base.css
dev runserver css: 200      # тот же адрес у runserver с DEBUG=True
```

Страница входа в админку открывается, но без стилей. Первый шаг — команда `collectstatic`: она собирает файлы всех приложений в одну папку `STATIC_ROOT`:

```python static
# settings.py
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
```

```text
$ python manage.py collectstatic --noinput
130 static files copied to '/app/staticfiles'.
```

130 файлов, 1,8 МБ. Но `base.css` по-прежнему 404: файлы собраны, а отдавать их некому. Gunicorn статику не отдаёт, Django без отладки — тоже. Отдают её nginx, CDN или пакет **WhiteNoise**, который учит Django отдавать собранную папку самостоятельно. Подключаем его двумя настройками:

```python static
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",   # сразу после SecurityMiddleware
    # ...
]
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}
```

и собираем статику прямо при сборке образа — строкой после `COPY . .`. Первая попытка на стенде упала:

```text
#10 1.071 KeyError: 'SECRET_KEY'
ERROR: failed to build: failed to solve: process "/bin/sh -c python manage.py collectstatic --noinput" did not complete successfully: exit code: 1
```

`collectstatic` загружает настройки, а настройки требуют `SECRET_KEY`, которого при сборке нет — и правильно, что нет. Для этого одного шага ключ дают временный, только на время команды:

```dockerfile
RUN SECRET_KEY=build-only python manage.py collectstatic --noinput
```

```text
#10 1.286 130 static files copied to '/app/staticfiles', 390 post-processed.
```

В окружении готового образа `SECRET_KEY` нет: переменная жила только внутри этой строки. А «390 post-processed» — работа хранилища WhiteNoise. Оно дало каждому файлу второе имя с хешем содержимого и сжатую копию:

```text
base.6398cd16ee3d.css
base.6398cd16ee3d.css.gz
base.css
base.css.gz
```

Страницы теперь ссылаются на `/static/admin/css/base.6398cd16ee3d.css`. Посмотрим на заголовки ответа:

```text
$ curl -I -H 'Accept-Encoding: gzip' .../static/admin/css/base.6398cd16ee3d.css
HTTP/1.1 200 OK
Content-Type: text/css; charset="utf-8"
Cache-Control: max-age=315360000, public, immutable
Content-Length: 5504
Content-Encoding: gzip

$ curl -I .../static/admin/css/base.css
HTTP/1.1 200 OK
Cache-Control: max-age=60, public
Content-Length: 24538
```

Файл с хешем в имени браузер может хранить десять лет (`max-age=315360000`, `immutable`): изменится содержимое — изменится и имя, и браузер скачает новый файл сам. Сжатая копия весит 5,5 КБ вместо 24,5. Файл без хеша кэшируется всего на минуту — на случай, если кто-то сошлётся на него напрямую.

## Логи
В контейнере логи пишут в стандартный вывод (stdout) и поток ошибок (stderr): Docker собирает оба, а `docker compose logs -f web` показывает. Файлы логов внутри контейнера пропадут вместе с ним. Настройка Django:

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
logger.info("Медленный запрос: %s с, pid=%s", seconds, os.getpid())
```

Строка «Медленный запрос: 4.0 с, pid=9» в журнале gunicorn выше — она самая.

С выводом в контейнере есть ловушка, ради которой в Dockerfile стоит `PYTHONUNBUFFERED=1`. Когда вывод идёт не в терминал, Python копит его в буфере и сбрасывает порциями по несколько килобайт. Опыт: два контейнера печатают «Книга выдана» и засыпают на минуту, первый без переменной, второй с ней. Через три секунды:

```text
buf1 (без PYTHONUNBUFFERED): []
buf2 (PYTHONUNBUFFERED=1): [Книга выдана]
buf1 после остановки: []
```

В первом журнале пусто, а после остановки — по-прежнему пусто: процесс убили, и буфер пропал вместе со строкой. Если сайт упал сразу после важной записи, без `PYTHONUNBUFFERED` вы её не увидите. Обработчики `logging` сбрасывают буфер после каждой записи сами, а вот обычный `print` — нет.

Как работают логгеры, можно посмотреть прямо здесь:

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

Параметры передают отдельно (`"loan_id=%s", 42`), а не f-строкой: строка соберётся, только если запись действительно попадёт в лог, а сборщики логов смогут группировать одинаковые сообщения с разными числами.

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

## Частые ошибки
- **`runserver` на сервере.** Предупреждение об этом он печатает сам при каждом старте.
- **Один воркер по умолчанию.** Gunicorn без `--workers` обслуживает запросы строго по одному.
- **Долгая работа в запросе.** Через `--timeout` секунд пользователь получит 500 от gunicorn; долгую работу — в Celery.
- **`collectstatic` без того, кто отдаёт `STATIC_ROOT`.** Файлы собраны, но 404; нужен WhiteNoise, nginx или CDN.
- **Нет `PYTHONUNBUFFERED=1`.** Журнал появляется с опозданием, а при падении последние строки теряются.
- **Логи в файл внутри контейнера.** Исчезнут при пересоздании; пишите в stdout.

:::think Почему хеш в имени файла позволяет кэшировать его «навсегда», а обычное имя — нет?
Кэш браузера работает по адресу: пока адрес тот же и срок не вышел, браузер берёт файл из своего кэша и на сервер не ходит. С обычным именем это опасно: вы выкатили новый CSS, а браузер ещё год показывает старый. Хеш в имени связывает адрес с содержимым: изменился файл — изменился хеш, изменилось имя, и для браузера это просто другой файл, которого в кэше нет. Старый адрес при этом навсегда указывает на старое содержимое, поэтому его и можно кэшировать без срока. Тот же приём используют сборщики фронтенда вроде Vite: `app.3f2a1c.js`.
:::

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

```exercise
id: quiz-static-404
type: quiz
prompt: |
  Сайт запущен под gunicorn с `DEBUG=False`, `collectstatic` выполнен, но
  `/static/admin/css/base.css` отвечает 404. Что не так?
options:
  - "Файлы собраны в STATIC_ROOT, но их никто не отдаёт: нужен WhiteNoise, nginx или CDN"
  - "collectstatic нужно запускать дважды"
  - "Gunicorn не умеет отвечать на адреса со словом static"
  - "Статика работает только с DEBUG=True, и на сервере её не бывает"
answer: 0
explain: |
  `collectstatic` только копирует файлы в одну папку. Без отладки Django их не
  отдаёт, gunicorn — тоже. WhiteNoise подключается как middleware, nginx или CDN
  отдают папку сами.
```

## Итог
- На сервере — `gunicorn config.wsgi:application --workers N` (или `uvicorn` для ASGI), не `runserver`; воркер `sync` обслуживает один запрос за раз.
- `--timeout` убивает зависший воркер, и пользователь видит 500; SIGTERM даёт gunicorn доделать запросы.
- `collectstatic` собирает статику, отдаёт её WhiteNoise, nginx или CDN; хеш в имени разрешает кэш навсегда.
- Логи — в stdout с `PYTHONUNBUFFERED=1`, `logging.getLogger(__name__)`, параметры — отдельно от текста.

# Миграции при выкладке {#migrations-deploy}

## Зачем это
Новый код часто требует новых колонок в базе. Важно применить миграции в нужный момент и так, чтобы во время выкладки ничего не сломалось: ни у пользователей старой версии, ни у пользователей новой.

## Пример руками: минута, когда работают обе версии
Разложим выкладку по шагам. Пока она идёт, сайт должен отвечать, поэтому старые контейнеры не гасят заранее:

| Момент | Код, который отвечает пользователям | Схема базы |
|---|---|---|
| до выкладки | старый | старая |
| применили миграции | **старый** | **новая** |
| запускаются новые контейнеры | старый и новый вперемешку | новая |
| старые остановлены | новый | новая |

Вторая и третья строки — главное в этом уроке. Какое-то время старый код работает с новой схемой. Если миграция ему не подходит, пользователи видят ошибки, пока выкладка не закончится. А если что-то пойдёт не так и новую версию откатят, старый код останется с новой схемой надолго.

## Как это устроено
Миграции применяют один раз на выкладку, **до** того как новый код начнёт принимать запросы, — отдельным шагом:

```bash
docker compose build
docker compose run --rm web python manage.py migrate --noinput
docker compose up -d
```

`run --rm` создаёт временный контейнер из нового образа, применяет его миграции и исчезает; работающие контейнеры старой версии продолжают отвечать. Посмотреть состояние перед шагом помогают три команды. Вывод с работающей «Библиотеки» (сокращён):

```text
$ docker compose exec web python manage.py showmigrations
admin
 [X] 0001_initial
 [X] 0002_logentry_remove_auto_add
 ...
library
 [X] 0001_initial
sessions
 [X] 0001_initial
$ docker compose exec web python manage.py migrate --plan
Planned operations:
  No planned migration operations.
$ docker compose exec web python manage.py makemigrations --check
No changes detected
```

`showmigrations` — что применено (`[X]`) и что нет. `migrate --plan` — что будет сделано, без выполнения. `makemigrations --check` — проверка для CI: если модели изменили, а миграцию забыли создать, команда выходит с кодом 1 и ничего не пишет на диск.

## Почему не мигрировать при старте контейнера
Соблазнительно написать в команде запуска `python manage.py migrate && exec gunicorn ...`: каждый контейнер сам приведёт базу в порядок. Пока контейнер один — работает. Но на сервере `web` обычно несколько. Мы запустили на стенде два `migrate` одновременно против пустой базы:

```text
== mig1 exit=0
  Applying library.0001_initial... OK
  Applying sessions.0001_initial... OK
== mig2 exit=1
psycopg.errors.DuplicateTable: relation "library_book" already exists
django.db.utils.ProgrammingError: relation "library_book" already exists
```

Метки `== mig1` и `== mig2` добавил наш скрипт запуска. Второй процесс упал — его контейнер не запустился бы. Но хуже то, что осталось в таблице, где Django отмечает применённые миграции:

```text
 app  |                   name                   | count
------+------------------------------------------+-------
 auth | 0003_alter_user_email_max_length         |     2
 auth | 0004_alter_user_username_opts            |     2
 ...
 auth | 0012_alter_user_first_name_max_length    |     2
(10 rows)
```

Десять миграций применены дважды и записаны дважды: оба процесса посчитали их своими. Здесь они безобидны, но миграция данных, выполненная дважды, может, например, удвоить начисления. Django не ставит блокировку на время `migrate`, поэтому миграции запускают ровно один раз, отдельным шагом выкладки — в CI/CD его часто так и называют, release.

## Старый код и новая схема
Теперь главное: какие миграции старый код переживает, а какие нет. Мы собрали четыре версии «Библиотеки» и каждый раз применяли миграцию новой версии, пока контейнер старой версии продолжал работать.

**Переименование поля.** Новая версия переименовала `Book.year` в `published_year`. SQL миграции (`sqlmigrate library 0002`):

```text
ALTER TABLE "library_book" RENAME COLUMN "year" TO "published_year";
```

После неё старая версия на `/books/` ответила 500, в журнале:

```text
django.db.utils.ProgrammingError: column library_book.year does not exist
```

А если сначала запустить новую версию, а миграцию применить потом, падает уже она: `column library_book.published_year does not exist`. Подходящего порядка нет: одна из версий сломана при любом.

**Новое поле с `null=True`.** Новая версия добавила `published_year`, не трогая `year`:

```text
ALTER TABLE "library_book" ADD COLUMN "published_year" integer NULL CHECK ("published_year" >= 0);
```

Старая версия после этой миграции и читает список книг, и создаёт новые — без ошибок. Почему лишняя колонка ей не мешает? Django никогда не пишет `SELECT *`, а перечисляет колонки своей модели. Запрос старой версии:

```text
SELECT "library_book"."id", "library_book"."title", "library_book"."author", "library_book"."year" FROM "library_book"
```

О `published_year` старый код просто не знает. А при вставке не указывает её — и база кладёт туда `NULL`, что разрешено.

**Обязательное поле.** Новая версия добавила `pages = models.PositiveIntegerField()`. `makemigrations` сразу спросил, чем заполнить существующие строки:

```text
It is impossible to add a non-nullable field 'pages' to book without specifying a default. This is because the database needs something to populate existing rows.
Please select a fix:
 1) Provide a one-off default now (will be set on all existing rows with a null value for this column)
 2) Quit and manually define a default value in models.py.
```

Мы ответили `1` и `0`. Слово «one-off» здесь главное — посмотрите на SQL:

```text
ALTER TABLE "library_book" ADD COLUMN "pages" integer DEFAULT 0 NOT NULL CHECK ("pages" >= 0);
ALTER TABLE "library_book" ALTER COLUMN "pages" DROP DEFAULT;
```

Значение по умолчанию живёт в базе ровно одну строку SQL: им заполнили старые книги и сразу удалили. Старый код при вставке колонку `pages` не указывает, и база не знает, что туда положить:

```text
django.db.utils.IntegrityError: null value in column "pages" of relation "library_book" violates not-null constraint
DETAIL:  Failing row contains (3, Солярис, С. Лем, 1961, null).
```

**Обязательное поле с `db_default`.** С Django 5.0 значение по умолчанию можно оставить в самой базе: `pages = models.PositiveIntegerField(db_default=0)`. SQL той же миграции стал одной строкой, без `DROP DEFAULT`:

```text
ALTER TABLE "library_book" ADD COLUMN "pages" integer DEFAULT 0 NOT NULL CHECK ("pages" >= 0);
```

и старый код вставил «Солярис» без ошибок — база сама подставила 0. Итог опытов:

| Миграция | Старый код после неё |
|---|---|
| новая таблица | работает: он о ней не знает |
| новое поле с `null=True` | работает |
| новое обязательное поле с `db_default` | работает |
| новое обязательное поле с разовым значением по умолчанию | падает на вставке: `IntegrityError` |
| переименование поля | падает на чтении: `column ... does not exist` |
| удаление поля, которое старый код читает | падает на чтении, как при переименовании |

## Expand/contract: переименование в три выкладки
Опасные изменения разбивают на несколько безопасных. Сначала «расширяют» схему — добавляют новое, не трогая старое. Потом переводят код. И только когда старое никто не читает, «сжимают» — удаляют. Этот приём называют expand/contract. Для переименования `year` в `published_year`:

1. **Выкладка 1.** Миграция добавляет `published_year` с `null=True`. Код пишет в оба поля, читает старое. Старая версия кода этой миграции не замечает.
2. **Миграция данных** копирует `year` в `published_year` для старых книг.
3. **Выкладка 2.** Код читает и пишет только `published_year`. Предыдущая версия (из выкладки 1) ещё пишет в оба поля — ничего не теряется.
4. **Выкладка 3.** Миграция удаляет `year`. Его уже никто не читает.

Три выкладки вместо одной — цена того, что сайт ни секунды не отдаёт ошибки. На маленьком проекте, где допустима минута недоступности, можно остановить сайт, переименовать и запустить снова. Важно, чтобы это было решением, а не сюрпризом.

## Ловушка: --noinput и переименование
Когда `makemigrations` видит, что одно поле пропало, а другое такого же типа появилось, он спрашивает: «Was book.year renamed to book.published_year (a PositiveIntegerField)? [y/N]». Ответ по умолчанию — «нет». В CI вопросы задавать некому, и с `--noinput` получилось вот что:

```text
$ python manage.py makemigrations --check --noinput
Migrations for 'library':
  library/migrations/0002_remove_book_year_book_published_year.py
    - Remove field year from book
    + Add field published_year to book
```

Не переименование, а удаление старой колонки и создание новой, пустой: годы всех книг пропали бы. Поэтому миграции создают на своём компьютере, отвечают на вопросы, читают получившийся файл и `sqlmigrate`, а в CI только проверяют, что ничего не забыто.

## Откат
Миграцию можно откатить, указав предыдущую: `python manage.py migrate library 0001`. На стенде откат переименования прошёл мгновенно:

```text
  Unapplying library.0002_rename_year_book_published_year... OK
```

Но откат схемы не возвращает данные. Если миграция удалила колонку, откат создаст её заново — пустой. Поэтому удаление — всегда последний шаг expand/contract, когда откатываться уже не придётся.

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

## Частые ошибки
- **`migrate` при старте каждого контейнера.** Параллельные миграции падают и задваивают записи; нужен один отдельный шаг.
- **Переименование или удаление одной миграцией.** Старый код, который ещё работает, получает `column ... does not exist`.
- **Обязательное поле с разовым значением по умолчанию.** Старый код падает на вставке; используйте `null=True` или `db_default`.
- **`makemigrations --noinput` для переименования.** Получается удаление и создание: данные теряются.
- **Надежда на откат.** Он возвращает схему, но не удалённые данные.

:::think Почему Django перечисляет колонки в SELECT, а не пишет просто `SELECT *`?
Потому что модель — это договор о том, какие поля код ожидает. Перечисляя колонки, ORM получает ровно то, что описано в модели, в известном порядке, и не тянет лишнего — например, большую колонку, которую этот код не использует. Побочный эффект важен для выкладки: новые колонки старому коду не мешают, и схему можно расширять заранее. Обратная сторона та же: колонку, которую код перечисляет, нельзя убрать, пока этот код работает.
:::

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

```exercise
id: quiz-migrate-where
type: quiz
prompt: В «Библиотеке» на сервере три контейнера `web`. Где запускать `migrate` при выкладке?
options:
  - "Один раз отдельным шагом, до запуска новой версии"
  - "В каждом контейнере web при старте"
  - "Не запускать: Django применит миграции сам при первом запросе"
  - "После выкладки вручную в любом из контейнеров"
answer: 0
explain: |
  Миграции применяют ровно один раз: параллельные запуски падают с
  `relation ... already exists` и задваивают записи в `django_migrations`. А
  применяют их до новой версии кода, потому что новый код уже рассчитывает на
  новую схему. Сам Django миграции не применяет никогда.
```

## Итог
- `migrate` — отдельный шаг выкладки до старта нового кода: `run --rm web python manage.py migrate`; ровно один раз.
- `showmigrations`, `migrate --plan`, `makemigrations --check` в CI; создают миграции на своём компьютере и читают их.
- Миграция должна подходить и старому коду: новые таблицы и поля с `null=True` или `db_default` безопасны, переименование и удаление — нет.
- Опасные изменения — в несколько выкладок (expand/contract); откат не возвращает удалённые данные.

# Босс главы: настройки из окружения {#boss}

Соберите функцию, которая строит основные настройки «Библиотеки» из переменных окружения — так, чтобы на ноутбуке всё работало без настройки, а на сервере небезопасный запуск был невозможен. Это тот самый код, что стоит в начале `config/settings.py` проекта на стенде, только в виде функции, которую удобно проверить: никаких глобальных переменных, на входе словарь окружения, на выходе словарь настроек. Все кирпичики вы уже писали в уроках главы.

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
