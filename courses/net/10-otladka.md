---
id: net-debug
number: 10
title: Отладка сети по шагам
summary: Метод «по пути пакета», что значит каждая ошибка, сети Docker и проброс портов, ловушка localhost в контейнерах и разбор настоящих случаев из проекта на Django, Next.js и Docker Compose. Босс — симулятор сети Compose.
part: practice
---

Сетевые ошибки пугают, потому что кажутся случайными. Но у каждой есть точный адрес: уровень, на котором пакет потерялся или получил отказ. В этой главе соберём метод, который находит этот адрес за несколько команд, и разберём его на вашем проекте: Django, Next.js, PostgreSQL и Redis в Docker Compose.

# Метод: по пути пакета {#method}

## Зачем это
«Не работает» — это не диагноз. Перебирать настройки наугад можно часами. А можно пройти по пути запроса по порядку, проверяя каждый шаг одной командой, и через пять минут точно знать, на каком шаге ломается.

## Как это устроено
Путь любого запроса — это цепочка шагов из прошлых глав. Проверяем их **по порядку**, и первый сломанный шаг — причина:

| Шаг | Вопрос | Команда |
|---|---|---|
| 1. Имя | Имя превращается в адрес? | `nslookup api.example.ru`, в контейнере `getent hosts backend` |
| 2. Путь | Пакеты доходят до адреса? | `ping`, `tracert` (помня, что ICMP могут блокировать) |
| 3. Порт | На порту кто-то слушает и пускает нас? | `Test-NetConnection хост -Port 443`, `nc -zv хост порт` |
| 4. TLS | Сертификат и рукопожатие в порядке? | `curl.exe -v https://...`, `openssl s_client` |
| 5. HTTP | Что ответил сервер? | `curl.exe -v`, DevTools → Network |
| 6. Приложение | Что случилось внутри? | логи: `docker compose logs backend` |

Каждая ошибка сама подсказывает шаг. Научитесь узнавать их в лицо:

| Сообщение | Шаг | Что значит |
|---|---|---|
| `Could not resolve host`, `getaddrinfo ENOTFOUND`, `Name or service not known`, `could not translate host name` | 1. Имя | DNS не знает имени: опечатка, нет записи, контейнер не запущен или в другой сети |
| `Network is unreachable`, `No route to host` | 2. Путь | нет маршрута: нет сети, VPN, шлюз |
| `Connection timed out`, `ETIMEDOUT` | 2–3 | пакеты теряются: файрвол молча выбрасывает, адрес не тот, сервер выключен |
| `Connection refused`, `ECONNREFUSED` | 3. Порт | машина ответила, но порт никто не слушает (или слушает только `127.0.0.1`) |
| `Connection reset by peer`, `Empty reply from server` | 3–5 | соединение приняли и оборвали: прокси или Docker не смог передать дальше |
| `SSL certificate problem`, `CERTIFICATE_VERIFY_FAILED` | 4. TLS | сертификат: срок, имя, цепочка (глава 8) |
| `HTTP 4xx` | 5. HTTP | запрос дошёл, но сервер его отверг |
| `HTTP 502/504` | 5–6 | прокси не получил ответ от приложения |
| `HTTP 500` | 6 | ошибка в коде: смотрите traceback |

```exercise
id: diagnose
type: code
title: Ошибка → шаг
prompt: |
  Напишите `step(error)`: по тексту ошибки верните, на каком шаге искать причину: `"имя"`, `"путь"`, `"порт"`, `"сброс"`, `"tls"`, `"http"` или `"неизвестно"`. Регистр букв в тексте не важен.

  Правила (проверяйте сверху вниз, первое совпадение побеждает):

  | Если в тексте есть | Шаг |
  |---|---|
  | `resolve`, `enotfound`, `not known`, `translate host name`, `getaddrinfo` | `"имя"` |
  | `unreachable`, `no route` | `"путь"` |
  | `timed out`, `timeout`, `etimedout` | `"путь"` |
  | `refused` | `"порт"` |
  | `reset`, `empty reply` | `"сброс"` |
  | `ssl`, `certificate`, `tls` | `"tls"` |
  | трёхзначный код от 400 до 599 после слова `http` или `status` (например `HTTP 502`, `status 404`) | `"http"` |
starter: |
  import re

  def step(error):
      ...
solution: |
  import re

  RULES = [
      (("resolve", "enotfound", "not known", "translate host name", "getaddrinfo"), "имя"),
      (("unreachable", "no route"), "путь"),
      (("timed out", "timeout", "etimedout"), "путь"),
      (("refused",), "порт"),
      (("reset", "empty reply"), "сброс"),
      (("ssl", "certificate", "tls"), "tls"),
  ]

  def step(error):
      text = error.lower()
      for words, result in RULES:
          if any(w in text for w in words):
              return result
      if re.search(r"(http|status)\D{0,3}[45]\d\d", text):
          return "http"
      return "неизвестно"
check: |
  cases = {
      "curl: (6) Could not resolve host: api.exampel.ru": "имя",
      "TypeError: fetch failed [cause]: Error: getaddrinfo ENOTFOUND backend": "имя",
      'django.db.utils.OperationalError: could not translate host name "databse" to address: Name or service not known': "имя",
      "connect: Network is unreachable": "путь",
      "curl: (28) Failed to connect to 10.0.0.9 port 5432 after 21037 ms: Timed out": "путь",
      "redis.exceptions.TimeoutError: Timeout connecting to server": "путь",
      "Error: connect ECONNREFUSED 127.0.0.1:8000": "порт",
      "kombu.exceptions.OperationalError: [Errno 111] Connection refused": "порт",
      "curl: (52) Empty reply from server": "сброс",
      "curl: (56) Recv failure: Connection reset by peer": "сброс",
      "requests.exceptions.SSLError: certificate verify failed: unable to get local issuer certificate": "tls",
      "HTTP 502 Bad Gateway": "http",
      "Request failed with status 404": "http",
      "Something weird happened": "неизвестно",
      "HTTP 200 OK": "неизвестно",
  }
  for text, want in cases.items():
      got = step(text)
      assert got == want, f"{text!r}: ждали {want!r}, получили {got!r}"
hints:
  - "Храните правила списком пар (слова, шаг) и идите по нему по порядку."
  - "Для кода HTTP подойдёт `re.search(r'(http|status)\\D{0,3}[45]\\d\\d', text)`: слово, пара не-цифр и код 4xx или 5xx."
explain: |
  Порядок правил важен: в тексте `Failed to connect ... Timed out` есть и «connect», и «timed out», а в `could not translate host name ... Name or service not known` — два признака одного шага. Настоящие ошибки многословны, и полезно научиться выхватывать из них главное слово. Такой классификатор пригодится и в мониторинге: группировать ошибки внешних API по шагам.
```

```exercise
id: method-order
type: order
title: Порядок проверки
prompt: "`requests.get('https://api.partner.ru/v1/rates')` из Celery падает. Расставьте проверки в правильном порядке."
items:
  - Резолвится ли имя api.partner.ru изнутри контейнера celery
  - Открыт ли порт 443 по этому адресу (nc -zv или Test-NetConnection)
  - Проходит ли рукопожатие TLS и годен ли сертификат (curl -v)
  - Какой HTTP-код и тело ответа (curl -v с теми же заголовками)
  - Что пишет в логах сам Celery и внешний сервис
explain: |
  По пути пакета: имя → порт → TLS → HTTP → приложение. Каждый шаг проверяется одной командой, и первый сломанный шаг — причина. Важно: проверять **оттуда, где ошибка**, то есть изнутри контейнера celery, а не с вашего компьютера: у них разный DNS, разные сети и разный localhost.
```

## Итог
- Проверяйте шаги по порядку: имя, путь, порт, TLS, HTTP, приложение.
- Текст ошибки подсказывает шаг: resolve — имя, timed out — путь, refused — порт, reset — посредник, SSL — TLS.
- Проверяйте с той машины или из того контейнера, где возникла ошибка.

# Сети Docker и проброс портов {#docker}

## Зачем это
В вашем проекте шесть сервисов, и все они общаются по сети. Как они видят друг друга и как вы видите их из браузера, решает Docker. Если понимать его сетевую модель, половина ошибок «не подключается» объясняется за минуту.

## Как это устроено
Docker Compose создаёт для проекта **свою сеть** (по умолчанию `<проект>_default`, у вас `project_default`). Это виртуальный коммутатор (глава 2): у каждого контейнера свой виртуальный сетевой интерфейс, свой IP вида `172.18.0.x` и свой `localhost`. Контейнеры одной сети видят друг друга по **именам сервисов** через встроенный DNS (глава 6).

Ваш компьютер в эту сеть не входит. Чтобы достучаться до контейнера снаружи, порт **публикуют**:

```yaml
services:
  backend:
    ports:
      - "8000:8000"            # порт компьютера : порт контейнера
  database:
    ports:
      - "127.0.0.1:5432:5432"  # только с этого компьютера
  redis:
    expose:
      - "6379"                 # только документация: снаружи недоступен
```

Публикация значит: Docker слушает порт **на компьютере** и пересылает соединения **в контейнер**. Пересылка приходит в контейнер не на `localhost`, а на его сетевой интерфейс. Поэтому программа в контейнере должна слушать `0.0.0.0`.

```viz
widget: sequence
title: Запрос из браузера в контейнер
actors: ["Браузер", "Docker на компьютере :8000", "Контейнер backend"]
steps:
  - {from: Браузер, to: "Docker на компьютере :8000", label: "GET localhost:8000", note: "Браузер подключается к порту 8000 **вашего компьютера**. Его слушает Docker Desktop: так работает `ports: \"8000:8000\"`."}
  - {from: "Docker на компьютере :8000", to: "Контейнер backend", label: "→ 172.18.0.4:8000", note: "Docker пересылает соединение в контейнер на его **сетевой интерфейс**, не на localhost контейнера."}
  - {over: "Контейнер backend", label: "runserver 0.0.0.0:8000", note: "Django слушает все интерфейсы и принимает соединение. Если бы слушал `127.0.0.1:8000`, пересылка не нашла бы получателя, и браузер увидел бы «соединение сброшено» (Empty reply / Connection reset)."}
  - {from: "Контейнер backend", to: Браузер, label: "200 OK", note: "Ответ идёт тем же путём обратно."}
```

Что ещё нужно знать:

- имя сервиса резолвится, только пока контейнер **запущен**. Остановили `backend` — соседи получат не refused, а «имя не найдено»;
- IP контейнеров меняются при пересоздании, имена — нет. Никогда не пишите IP контейнеров в настройках;
- сервисы из разных Compose-проектов по умолчанию в разных сетях и друг друга не видят;
- `docker network ls` — список сетей, `docker network inspect project_default` — кто в сети и с какими адресами.

```exercise
id: port-spec
type: code
title: Разобрать ports из compose
prompt: |
  Напишите `parse_port(spec)`: разберите строку публикации порта из `docker-compose.yml` в словарь `{"host_ip", "host_port", "container_port", "proto"}`. Варианты записи:

  - `"8000:8000"` — на всех адресах компьютера: `host_ip` = `"0.0.0.0"`;
  - `"127.0.0.1:5432:5432"` — на конкретном адресе;
  - `"3000"` — только порт контейнера: Docker выберет случайный порт компьютера, `host_port` = `None`;
  - в конце может стоять `/udp` или `/tcp`; по умолчанию `"tcp"`.

  Порты — числа.
starter: |
  def parse_port(spec):
      ...
solution: |
  def parse_port(spec):
      spec, _, proto = spec.partition("/")
      parts = spec.split(":")
      if len(parts) == 1:
          host_ip, host_port, container = "0.0.0.0", None, parts[0]
      elif len(parts) == 2:
          host_ip, (host_port, container) = "0.0.0.0", parts
      else:
          host_ip, host_port, container = parts
      return {
          "host_ip": host_ip,
          "host_port": int(host_port) if host_port else None,
          "container_port": int(container),
          "proto": proto or "tcp",
      }
check: |
  assert parse_port("8000:8000") == {"host_ip": "0.0.0.0", "host_port": 8000, "container_port": 8000, "proto": "tcp"}, f"Получили {parse_port('8000:8000')}"
  assert parse_port("127.0.0.1:5432:5432") == {"host_ip": "127.0.0.1", "host_port": 5432, "container_port": 5432, "proto": "tcp"}
  assert parse_port("8001:8000") == {"host_ip": "0.0.0.0", "host_port": 8001, "container_port": 8000, "proto": "tcp"}, "Слева порт компьютера, справа контейнера"
  assert parse_port("3000") == {"host_ip": "0.0.0.0", "host_port": None, "container_port": 3000, "proto": "tcp"}
  assert parse_port("5353:53/udp") == {"host_ip": "0.0.0.0", "host_port": 5353, "container_port": 53, "proto": "udp"}
hints:
  - "Сначала отрежьте протокол: `spec.partition('/')`."
  - "Потом `split(':')` и разбор по числу частей: 1, 2 или 3."
explain: |
  Самая частая путаница — порядок: **слева компьютер, справа контейнер**. `"8001:8000"` значит, что в браузере вы откроете `localhost:8001`, а Django внутри по-прежнему слушает 8000. А соседи по сети Compose ходят напрямую на `backend:8000`: публикация портов на них вообще не влияет.
```

## Итог
- Compose создаёт сеть проекта; контейнеры видят друг друга по именам сервисов.
- `ports: "КОМПЬЮТЕР:КОНТЕЙНЕР"` пересылает соединения в контейнер, на его сетевой интерфейс; слушать нужно `0.0.0.0`.
- Имя остановленного контейнера не резолвится; IP контейнеров не постоянны.

# Ловушка localhost {#localhost}

## Зачем это
`localhost` — самое коварное слово в Docker. Оно означает «эта машина», а машин у вас несколько: компьютер и каждый контейнер. Три классические ошибки проекта на Django + Next.js в Compose — все про него.

## Как это устроено
Три ошибки и их лечение:

**1. Сервер слушает только localhost контейнера.** Django запущен как `runserver` (по умолчанию `127.0.0.1:8000`). Внутри контейнера всё работает, а из браузера — `Empty reply from server`, из соседних контейнеров — `Connection refused`. Лечение: `runserver 0.0.0.0:8000`; у gunicorn — `--bind 0.0.0.0:8000`; у Next.js и Vite — `--hostname 0.0.0.0` / `--host`.

**2. Настройки подключения пишут `localhost`.** `DATABASE_HOST=localhost` работал, пока Django запускали на компьютере, а база была в Docker с опубликованным портом. Перенесли Django в контейнер — `could not connect ... Connection refused`: внутри контейнера backend на `localhost:5432` никого нет. Лечение: имя сервиса, `DATABASE_HOST=database`.

**3. Один адрес API для браузера и сервера.** Код Next.js выполняется в двух местах: в браузере и в контейнере frontend (серверный рендеринг). Браузер должен ходить на `http://localhost:8000`, а сервер Next.js — на `http://backend:8000`. Поэтому в проекте две переменные: публичная для браузера и `API_INTERNAL_URL` для сервера.

```exercise
id: localhost-db
type: quiz
title: Celery не видит Redis
prompt: "Celery запущен в контейнере, в настройках `CELERY_BROKER_URL = \"redis://localhost:6379/0\"`. В логах `Error 111 connecting to localhost:6379. Connection refused`. При этом `redis-cli -h localhost ping` с вашего компьютера отвечает PONG. Что исправить?"
options:
  - Перезапустить Redis
  - "Заменить localhost на имя сервиса: redis://redis:6379/0"
  - Опубликовать порт 6379 ещё раз
  - Добавить Celery в ALLOWED_HOSTS
answer: 1
explain: |
  С компьютера `localhost:6379` — это опубликованный порт Redis, поэтому PONG. А в контейнере celery `localhost` — это сам контейнер celery, где Redis нет: отсюда refused. Соседи по Compose ходят по именам сервисов: `redis://redis:6379/0`. Лучше брать адрес из переменной окружения, чтобы он был разным для разных мест запуска.
```

```exercise
id: localhost-bind
type: quiz
title: Пустой ответ
prompt: "После переноса Vite в контейнер `curl.exe http://localhost:5173` пишет `Empty reply from server`, а `docker compose exec learn node -e \"fetch('http://localhost:5173').then(r => console.log(r.status))\"` печатает 200. В чём дело?"
options:
  - Не опубликован порт 5173
  - Vite внутри контейнера слушает только 127.0.0.1, а пересылка Docker приходит на сетевой интерфейс контейнера
  - Сломан DNS
  - Нужен HTTPS
answer: 1
explain: |
  Порт опубликован: иначе было бы `Connection refused` от вашего компьютера. Docker принял соединение и не смог передать его внутрь — отсюда пустой ответ. Внутри контейнера по localhost всё работает, значит, Vite слушает только `127.0.0.1`. Лечение: `vite --host 0.0.0.0` или `server.host: true` в конфиге. В этом учебнике так и сделано.
```

## Итог
- `localhost` в контейнере — сам контейнер, а не ваш компьютер и не соседи.
- Сервер в контейнере слушает `0.0.0.0`; иначе снаружи «пустой ответ», от соседей — refused.
- В настройках между контейнерами пишут имена сервисов; браузеру и серверу нужны разные адреса API.

# Разбор случаев {#cases}

## Зачем это
Метод хорошо видно на примерах. Вот пять случаев, которые почти наверняка встретятся вам на этом проекте или на проде. В каждом — симптом, проверки по шагам и причина.

## Как это устроено
**Случай 1. Next.js не получает данные при серверном рендеринге.**
Симптом: страница пустая, в `docker compose logs frontend` — `fetch failed ... ECONNREFUSED 127.0.0.1:8000`.
Шаг по ошибке — 3, порт, причём на `127.0.0.1`, то есть на самом frontend. Причина: серверный код Next.js взял публичный адрес `http://localhost:8000`. Лечение: на сервере брать `API_INTERNAL_URL=http://backend:8000`.

**Случай 2. Django не стартует: `could not translate host name "database"`.**
Шаг 1, имя. Проверки: `docker compose ps` — запущен ли `database`; в той ли он сети (`docker network inspect project_default`); нет ли опечатки в имени. Частая причина — backend стартует раньше базы и падает. Лечение: `depends_on` с `condition: service_healthy` и healthcheck у базы.

**Случай 3. Из браузера Django отвечает `400 Bad Request`, а в логах `Invalid HTTP_HOST header`.**
Запрос дошёл (шаг 5), но Django отверг имя в заголовке `Host`. Причина: открыли сайт по новому имени или IP, которого нет в `ALLOWED_HOSTS`. Лечение: добавить имя в настройки (на проде — домен сайта).

**Случай 4. На проде за nginx вход не работает: `CSRF verification failed. Origin checking failed`.**
Шаг 5–6. Снаружи HTTPS, а до Django доходит HTTP: Django считает, что запрос пришёл по `http://`, и `Origin: https://example.ru` не совпадает. Лечение (глава 8): `SECURE_PROXY_SSL_HEADER`, прокси передаёт `X-Forwarded-Proto`, `CSRF_TRUSTED_ORIGINS = ["https://example.ru"]`.

**Случай 5. С сервера не работает отправка писем: `TimeoutError` при подключении к smtp на порт 25.**
Шаг 2–3, таймаут. Проверка: `nc -zv smtp.provider.ru 25` висит, а `nc -zv smtp.provider.ru 465` — succeeded. Причина: многие хостинги закрывают исходящий порт 25 от спамеров. Лечение: порт 465 (SMTPS) или 587 (STARTTLS) либо HTTP API почтового сервиса.

```exercise
id: case-order
type: order
title: Случай с Celery
prompt: "Задачи Celery висят в очереди и не выполняются. В логах celery: `Cannot connect to redis://redis:6379/0: Error -2 connecting to redis:6379. Name or service not known`. Расставьте проверки по порядку."
items:
  - "Понять по тексту ошибки шаг: «Name or service not known» — это имя"
  - "docker compose ps: запущен ли сервис redis"
  - "docker network inspect project_default: в одной ли сети redis и celery"
  - "docker compose exec celery getent hosts redis: резолвится ли имя после исправления"
  - "Убедиться в логах celery, что появилось «Connected to redis://redis:6379/0»"
explain: |
  Ошибка имени в Docker почти всегда значит одно из двух: контейнер не запущен (упал при старте или его не подняли) или сервисы в разных сетях. Сначала проверяем самое вероятное — запущен ли redis. После исправления проверяем тот же шаг тем же способом, а в конце — что приложение действительно заработало.
```

## Итог
- Текст ошибки сразу называет шаг: в случаях выше это видно по одному слову.
- В Compose чаще всего виноваты: localhost вместо имени, сервис не запущен, сервис слушает не `0.0.0.0`.
- За прокси на проде не забывайте про `X-Forwarded-Proto` и доверенные источники CSRF.

# Практикум: сломать и починить {#lab}

## Зачем это
Узнавать ошибки в лицо лучше всего, вызвав их самим в безопасной обстановке. Здесь вы намеренно ломаете свой проект тремя способами и смотрите, как выглядит каждая поломка с разных сторон.

## Как это устроено
Все поломки обратимы одной командой. Сайт при этом не трогаем: только останавливаем и запускаем контейнеры.

````exercise
id: break-lab
type: lab
title: Три поломки
prompt: |
  Запустите проект: `docker compose up -d`. Откройте второй терминал с netshoot в сети проекта:
  ```powershell
  docker run --rm -it --network project_default nicolaka/netshoot
  ```

  **Поломка 1: остановленный сервис.**
  ```powershell
  docker compose stop backend
  ```
  - в netshoot: `getent hosts backend`, `curl -sv http://backend:8000/ -o /dev/null`;
  - на компьютере: `curl.exe -v http://localhost:8000/`.
  Верните: `docker compose start backend`.

  **Поломка 2: неправильный порт.**
  - в netshoot: `curl -sv http://backend:8001/ -o /dev/null`;
  - на компьютере: `curl.exe -v http://localhost:8001/`.

  **Поломка 3: несуществующий адрес.**
  - в netshoot: `curl -sv --connect-timeout 5 http://10.255.255.1/ -o /dev/null`.

  Для каждой поломки запишите текст ошибки и шаг по таблице из первого урока.
explain: |
  Поломка 1: в сети проекта имя пропадает — `getent` ничего не печатает, curl пишет `Could not resolve host: backend` (шаг 1). С компьютера порт 8000 больше никто не слушает: `Connection refused` (шаг 3). Одна и та же поломка выглядит по-разному с разных мест!

  Поломка 2: и там и там `Connection refused` — имя и путь в порядке, порт пуст (шаг 3).

  Поломка 3: `Connection timed out after 5000 milliseconds` — пакеты уходят в никуда (шаг 2). Без `--connect-timeout` пришлось бы ждать больше двух минут.
````

````exercise
id: inspect-lab
type: lab
title: Карта сети проекта
prompt: |
  1. Посмотрите сети и состав сети проекта:
     ```powershell
     docker network ls
     docker network inspect project_default --format "{{range .Containers}}{{.Name}} {{.IPv4Address}}{{println}}{{end}}"
     ```
  2. Посмотрите, что слушает backend изнутри:
     ```powershell
     docker run --rm --network container:project-backend-1 nicolaka/netshoot ss -tlnp
     ```
  3. Проверьте путь от frontend к backend так, как его видит сервер Next.js:
     ```powershell
     docker compose exec frontend node -e "fetch('http://backend:8000/admin/', {redirect: 'manual'}).then(r => console.log(r.status, r.headers.get('location')))"
     docker compose exec frontend node -e "fetch('http://localhost:8000/admin/').catch(e => console.log(e.cause.code))"
     ```
explain: |
  В сети `project_default` будут все шесть контейнеров с адресами `172.x.0.y`. Backend слушает `0.0.0.0:8000` — иначе ваш сайт не открывался бы из браузера. Первая команда node напечатает `302 /admin/login/?next=/admin/`: имя `backend` работает. Вторая — `ECONNREFUSED`: в контейнере frontend на `localhost:8000` никого нет. Это и есть ловушка localhost из третьего урока, увиденная своими глазами.
````

## Итог
- Одна поломка выглядит по-разному с разных мест: проверяйте оттуда, где ошибка.
- Остановленный сервис в сети Compose — «имя не найдено», с компьютера — refused.
- `--connect-timeout` спасает от долгого ожидания таймаута.

# Босс главы: симулятор сети Compose {#boss}

Соберите правила этой главы в модель: по описанию сервисов предскажите, чем кончится подключение из любого места. Если модель предсказывает так же, как настоящий Docker, значит, вы понимаете его сеть.

````exercise
id: boss
type: code
boss: true
title: Чем кончится подключение
prompt: |
  Сервисы заданы словарём `services`: имя → описание.

  ```python
  services = {
      "backend":  {"listen": ["0.0.0.0:8000"], "ports": ["8000:8000"]},
      "database": {"listen": ["0.0.0.0:5432"], "ports": ["127.0.0.1:5432:5432"]},
      "redis":    {"listen": ["127.0.0.1:6379"]},
      "frontend": {"listen": ["0.0.0.0:3000"], "ports": ["3000:3000"], "running": False},
  }
  ```

  Ключи описания: `listen` — адреса, которые слушает программа в контейнере; `ports` — публикации (форматы — как в уроке про `ports`); `networks` — список сетей (по умолчанию `["default"]`); `running` — запущен ли (по умолчанию `True`).

  Напишите `connect(services, source, target)`. `source` — `"host"` (ваш компьютер) или имя сервиса. `target` — `"хост:порт"`. Верните одно из: `"ok"`, `"имя не найдено"`, `"connection refused"`, `"соединение сброшено"`.

  Правила:

  1. **Куда ведёт имя.** `localhost` и `127.0.0.1` — сам источник (компьютер или контейнер). `host.docker.internal` из контейнера — компьютер. Имя сервиса из контейнера — этот сервис, если он запущен и у них есть общая сеть, иначе `"имя не найдено"`. С компьютера имена сервисов не резолвятся.
  2. **Подключение к компьютеру на порт P.** Ищем запущенный сервис с публикацией, у которой порт компьютера равен P. Нет такого — `"connection refused"`. Есть — Docker пересылает соединение в контейнер на опубликованный порт контейнера, на его **сетевой интерфейс**: если там слушают `0.0.0.0` — `"ok"`, иначе (слушают только `127.0.0.1` или не слушают вовсе) — `"соединение сброшено"`.
  3. **Подключение к контейнеру на порт P.** Если контейнер слушает P на `0.0.0.0` — `"ok"`. Если только на `127.x.x.x` — `"ok"` лишь когда источник сам этот контейнер, иначе `"connection refused"`. Не слушает P — `"connection refused"`.
starter: |
  def connect(services, source, target):
      ...
solution: |
  def listens(svc, port):
      """Как сервис слушает порт: 'all', 'local' или None."""
      best = None
      for item in svc.get("listen", []):
          addr, _, p = item.rpartition(":")
          if int(p) != port:
              continue
          if addr in ("0.0.0.0", "*", "[::]"):
              return "all"
          best = "local"
      return best

  def published(services, port):
      for name, svc in services.items():
          if not svc.get("running", True):
              continue
          for spec in svc.get("ports", []):
              parts = spec.partition("/")[0].split(":")
              if len(parts) >= 2 and int(parts[-2]) == port:
                  return name, int(parts[-1])
      return None

  def to_host(services, port):
      found = published(services, port)
      if found is None:
          return "connection refused"
      name, cport = found
      return "ok" if listens(services[name], cport) == "all" else "соединение сброшено"

  def to_container(services, source, name, port):
      how = listens(services[name], port)
      if how == "all" or (how == "local" and source == name):
          return "ok"
      return "connection refused"

  def connect(services, source, target):
      host, _, port = target.rpartition(":")
      port = int(port)
      if host in ("localhost", "127.0.0.1"):
          return to_host(services, port) if source == "host" else to_container(services, source, source, port)
      if source == "host":
          return "имя не найдено"
      if host == "host.docker.internal":
          return to_host(services, port)
      svc = services.get(host)
      if svc is None or not svc.get("running", True):
          return "имя не найдено"
      mine = set(services[source].get("networks", ["default"]))
      if not mine & set(svc.get("networks", ["default"])):
          return "имя не найдено"
      return to_container(services, source, host, port)
check: |
  services = {
      "backend":  {"listen": ["0.0.0.0:8000"], "ports": ["8000:8000"]},
      "database": {"listen": ["0.0.0.0:5432"], "ports": ["127.0.0.1:5432:5432"]},
      "redis":    {"listen": ["127.0.0.1:6379"]},
      "frontend": {"listen": ["0.0.0.0:3000"], "ports": ["3000:3000"], "running": False},
      "learn":    {"listen": ["127.0.0.1:5173"], "ports": ["5173:5173"]},
      "celery":   {"listen": []},
      "other":    {"listen": ["0.0.0.0:9000"], "networks": ["elsewhere"]},
      "admin":    {"listen": ["0.0.0.0:8080"], "ports": ["8081:8080"], "networks": ["default", "elsewhere"]},
  }
  cases = [
      ("host", "localhost:8000", "ok", "Браузер → опубликованный порт backend"),
      ("host", "127.0.0.1:5432", "ok", "Опубликован на 127.0.0.1 компьютера"),
      ("host", "localhost:6379", "connection refused", "Redis не опубликован"),
      ("host", "localhost:3000", "connection refused", "frontend остановлен — порт не опубликован"),
      ("host", "localhost:5173", "соединение сброшено", "Опубликован, но в контейнере слушают только 127.0.0.1"),
      ("host", "backend:8000", "имя не найдено", "С компьютера имена сервисов не резолвятся"),
      ("host", "localhost:8081", "ok", "Порт компьютера 8081 ведёт в 8080 контейнера"),
      ("host", "localhost:8080", "connection refused", "Порт контейнера не равен порту компьютера"),
      ("celery", "backend:8000", "ok", "Сосед по сети по имени"),
      ("celery", "redis:6379", "connection refused", "Redis слушает только свой localhost"),
      ("redis", "localhost:6379", "ok", "Сам себе по localhost"),
      ("celery", "localhost:6379", "connection refused", "localhost в celery — это celery"),
      ("backend", "frontend:3000", "имя не найдено", "Остановленный контейнер не резолвится"),
      ("backend", "other:9000", "имя не найдено", "Другая сеть"),
      ("other", "admin:8080", "ok", "Общая сеть elsewhere"),
      ("celery", "host.docker.internal:8000", "ok", "Через компьютер на опубликованный порт"),
      ("celery", "host.docker.internal:6379", "connection refused", "На компьютере 6379 никто не слушает"),
      ("backend", "database:5432", "ok", "Публикация на 127.0.0.1 не мешает соседям: они ходят напрямую"),
      ("backend", "nope:80", "имя не найдено", "Нет такого сервиса"),
  ]
  for src, tgt, want, why in cases:
      got = connect(services, src, tgt)
      assert got == want, f"{src} → {tgt}: ждали {want!r}, получили {got!r}. {why}"
hints:
  - "Разбейте на функции: `listens(svc, port)` (как слушает: на всех, локально, никак), `published(services, port)` (кто опубликовал порт компьютера), `to_host` и `to_container`."
  - "В публикации порт компьютера — предпоследняя часть после `split(':')`, порт контейнера — последняя."
  - "Сначала разберитесь, куда ведёт имя, и только потом — что на порту."
explain: |
  Девятнадцать случаев, и все они — реальное поведение Docker. Модель можно расширять: `network_mode: host`, несколько реплик сервиса (DNS возвращает несколько адресов), healthcheck. Но главное уже в ней: имя → сеть → публикация → адрес, который слушает программа. Когда в следующий раз что-то «не подключается», пройдите эти четыре вопроса по порядку.
````
