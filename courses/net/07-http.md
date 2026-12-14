---
id: net-http
number: 7
title: HTTP
summary: Из чего состоят запрос и ответ, методы и коды, заголовки и cookie, кэширование, keep-alive и HTTP/2, CORS и отладка через curl и DevTools. Босс — свой маленький HTTP-сервер.
part: web
---

HTTP — язык, на котором говорят браузер, Next.js, Django, внешние API и почти всё, что вы пишете. Django прячет его за `request` и `HttpResponse`, но как только что-то идёт не так (CORS, редирект по кругу, cookie не ставится, страница не обновляется из-за кэша), приходится смотреть на сырой HTTP. Хорошая новость: он текстовый и очень простой.

# Запрос и ответ {#message}

## Зачем это
Любой HTTP-обмен — это два текстовых сообщения: запрос и ответ. Увидев их «как есть», вы сможете читать вывод `curl -v`, вкладку Network в браузере и логи прокси, а не гадать, что пошло не так.

## Как это устроено
Сообщение HTTP/1.1 — это:

1. **стартовая строка**: у запроса — метод, путь, версия; у ответа — версия, код, фраза;
2. **заголовки** `Имя: значение`, по одному на строке;
3. **пустая строка**;
4. **тело** (может отсутствовать).

Строки разделяются парой символов `\r\n` (CRLF).

```text
GET /api/games?age=1 HTTP/1.1
Host: example.ru
User-Agent: Mozilla/5.0
Accept: application/json
Cookie: sessionid=abc123

```

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 27
Cache-Control: private, max-age=60

{"games": [1, 2, 3, 4]}
```

Обязательный заголовок запроса — `Host`: на одном IP живут сотни сайтов, и сервер по нему понимает, какой нужен. А `Content-Length` говорит, сколько байт тела читать: соединение не закрывается после ответа, и иначе не понять, где кончается одно сообщение и начинается следующее.

Python умеет разбирать такие сообщения и сам, но полезно один раз написать это руками:

```exercise
id: parse-request
type: code
title: Разобрать запрос
prompt: |
  Напишите `parse_request(raw)`: `raw` — строка запроса со строками через `\r\n`. Верните кортеж `(method, path, query, headers, body)`:

  - `path` — путь без строки запроса (`/api/games`);
  - `query` — словарь параметров после `?` (`{"age": "1"}`), значения — строки; пустой словарь, если параметров нет;
  - `headers` — словарь, имена заголовков **в нижнем регистре** (в HTTP они не зависят от регистра);
  - `body` — всё после пустой строки.

  Для разбора параметров есть `urllib.parse.parse_qsl`.
starter: |
  from urllib.parse import parse_qsl

  def parse_request(raw):
      ...
solution: |
  from urllib.parse import parse_qsl

  def parse_request(raw):
      head, _, body = raw.partition("\r\n\r\n")
      lines = head.split("\r\n")
      method, target, _version = lines[0].split(" ")
      path, _, qs = target.partition("?")
      headers = {}
      for line in lines[1:]:
          name, _, value = line.partition(":")
          headers[name.strip().lower()] = value.strip()
      return method, path, dict(parse_qsl(qs)), headers, body
check: |
  raw = "GET /api/games?age=1&sort=new HTTP/1.1\r\nHost: example.ru\r\nAccept: application/json\r\nX-Request-ID: 42\r\n\r\n"
  m, p, q, h, b = parse_request(raw)
  assert (m, p) == ("GET", "/api/games"), f"Получили {(m, p)}"
  assert q == {"age": "1", "sort": "new"}, f"Параметры: {q}"
  assert h == {"host": "example.ru", "accept": "application/json", "x-request-id": "42"}, f"Заголовки: {h}"
  assert b == ""
  raw = "POST /login HTTP/1.1\r\nHost: example.ru\r\nContent-Type: application/json\r\nContent-Length: 17\r\n\r\n{\"email\": \"a@b\"}"
  m, p, q, h, b = parse_request(raw)
  assert (m, p, q) == ("POST", "/login", {}), "Без параметров — пустой словарь"
  assert b == '{"email": "a@b"}' and h["content-length"] == "17", f"Тело: {b!r}"
  _, _, _, h, _ = parse_request("GET / HTTP/1.1\r\nHost: localhost:8000\r\n\r\n")
  assert h["host"] == "localhost:8000", "Двоеточие внутри значения не должно ломать разбор"
hints:
  - "`raw.partition('\\r\\n\\r\\n')` разделит заголовки и тело по первой пустой строке."
  - "`line.partition(':')` режет по первому двоеточию: в значении `localhost:8000` двоеточие тоже есть."
explain: |
  Так и работает разбор в любом веб-сервере: gunicorn и uvicorn делают это для Django, а Django заполняет `request.method`, `request.path`, `request.GET` и `request.headers` (кстати, `request.headers` тоже не зависит от регистра). Тело читается ровно по `Content-Length`.
```

## Итог
- Сообщение HTTP: стартовая строка, заголовки, пустая строка, тело; строки через CRLF.
- `Host` говорит, какой сайт нужен; `Content-Length` — где кончается тело.
- Имена заголовков не зависят от регистра.

# Методы и коды ответа {#methods}

## Зачем это
Метод говорит, что клиент хочет сделать, код — чем это кончилось. От метода зависит, можно ли безопасно повторить запрос при сбое. От кода — что делать клиенту и где искать проблему: у вас в коде (500), в прокси (502, 504) или у клиента (4xx).

## Как это устроено
| Метод | Смысл | Безопасный | Идемпотентный |
|---|---|---|---|
| `GET` | получить | да | да |
| `HEAD` | только заголовки, как GET | да | да |
| `POST` | создать, выполнить действие | нет | **нет** |
| `PUT` | заменить целиком | нет | да |
| `PATCH` | изменить часть | нет | нет |
| `DELETE` | удалить | нет | да |
| `OPTIONS` | что можно (CORS) | да | да |

**Безопасный** — ничего не меняет на сервере. **Идемпотентный** — повторить его два раза то же самое, что один: `DELETE /games/42` дважды удалит одну игру. А вот `POST /payments` дважды — это два платежа. Поэтому при сбое сети автоматически повторять можно только идемпотентные запросы.

Коды ответа делятся на классы по первой цифре:

| Код | Значит | Где искать причину |
|---|---|---|
| **2xx** | успех: 200 OK, 201 Created, 204 No Content | — |
| **3xx** | идите в другое место: 301 навсегда, 302 и 307 временно, 304 не изменилось | — |
| **4xx** | ошибка клиента: 400 плохой запрос, 401 нужен вход, 403 нельзя, 404 нет такого, 405 метод не тот, 409 конфликт, 422 данные не прошли проверку, 429 слишком часто | в запросе |
| 500 | ошибка в коде сервера | traceback в логах Django |
| 502 Bad Gateway | прокси не смог получить ответ от приложения | приложение упало или не слушает порт |
| 503 Service Unavailable | сервер перегружен или на обслуживании | нагрузка, деплой |
| 504 Gateway Timeout | приложение не успело ответить прокси | медленный запрос, блокировка в базе |

```exercise
id: status-quiz
type: quiz
title: 502 или 504
prompt: "Сайт за nginx. После деплоя на все запросы приходит `502 Bad Gateway`, и это происходит мгновенно. Что вероятнее всего?"
options:
  - Медленные запросы к базе данных
  - Приложение (gunicorn с Django) не запустилось или слушает не тот порт, nginx получает connection refused
  - Ошибка в коде одной из страниц
  - Пользователи отправляют неправильные запросы
answer: 1
explain: |
  502 значит: прокси не получил нормального ответа от приложения. Мгновенный 502 — почти всегда connection refused: приложение упало при старте (смотрите его логи) или слушает другой порт или адрес. Медленные запросы дали бы 504, ошибка в коде — 500 с traceback.
```

```exercise
id: retry-rule
type: code
title: Когда повторять запрос
prompt: |
  Напишите `should_retry(method, status, attempt, max_attempts=3, idempotency_key=False)`: можно ли повторить запрос после неудачной попытки номер `attempt` (считаются с 1).

  - Попыток не больше `max_attempts`: после последней — `False`.
  - Повторять стоит только временные сбои: `status` равен `None` (ошибка соединения или таймаут), 429, 502, 503 или 504.
  - Повторять можно идемпотентные методы: GET, HEAD, OPTIONS, PUT, DELETE. POST и PATCH — только если передан ключ идемпотентности (`idempotency_key=True`): сервер по нему узнает повтор и не выполнит действие дважды.
  - Метод может прийти в любом регистре.
starter: |
  def should_retry(method, status, attempt, max_attempts=3, idempotency_key=False):
      ...
solution: |
  IDEMPOTENT = {"GET", "HEAD", "OPTIONS", "PUT", "DELETE"}
  TRANSIENT = {None, 429, 502, 503, 504}

  def should_retry(method, status, attempt, max_attempts=3, idempotency_key=False):
      if attempt >= max_attempts:
          return False
      if status not in TRANSIENT:
          return False
      return method.upper() in IDEMPOTENT or idempotency_key
check: |
  assert should_retry("GET", 503, 1) is True
  assert should_retry("get", None, 2) is True, "Таймаут GET на второй попытке — можно ещё раз"
  assert should_retry("GET", 503, 3) is False, "Третья попытка была последней"
  assert should_retry("GET", 500, 1) is False, "500 — ошибка в коде, повтор не поможет"
  assert should_retry("GET", 404, 1) is False
  assert should_retry("POST", 504, 1) is False, "POST без ключа повторять нельзя: сервер мог успеть выполнить действие"
  assert should_retry("POST", 504, 1, idempotency_key=True) is True
  assert should_retry("DELETE", 429, 1) is True
  assert should_retry("PATCH", None, 1) is False
hints:
  - "Сначала проверьте номер попытки, потом код, потом метод."
  - "Удобно завести множества `IDEMPOTENT` и `TRANSIENT`; `None in {None, 429}` работает."
explain: |
  Особенно коварен 504 на POST: прокси не дождался ответа, но приложение могло успеть списать деньги. Поэтому платёжные API (ЮKassa, Stripe) принимают заголовок `Idempotence-Key` или `Idempotency-Key`: повтор с тем же ключом вернёт первый результат, а не создаст второй платёж. Используйте это в оплате программы.
```

## Итог
- GET, HEAD, PUT, DELETE, OPTIONS идемпотентны; POST и PATCH — нет.
- 4xx — ошибка в запросе, 5xx — на сервере; 502 — приложение не ответило прокси, 504 — ответило слишком поздно.
- Автоматически повторяют только временные сбои и только идемпотентные запросы (или с ключом идемпотентности).

# Заголовки и cookie {#headers}

## Зачем это
Вход на сайт, язык, формат ответа, сжатие — всё живёт в заголовках. Особенно важны cookie: в них хранится сессия пользователя. От их атрибутов зависит, будет ли вход работать на HTTPS, не украдут ли сессию через XSS и пройдёт ли запрос с другого сайта.

## Как это устроено
Частые заголовки:

| Заголовок | Кто шлёт | Зачем |
|---|---|---|
| `Content-Type` | оба | формат тела: `application/json`, `text/html; charset=utf-8` |
| `Accept` | клиент | какие форматы клиент понимает |
| `Authorization` | клиент | токен: `Bearer eyJ...` |
| `Accept-Encoding` / `Content-Encoding` | оба | сжатие: `gzip`, `br` |
| `Location` | сервер | куда идти при 3xx и 201 |
| `Set-Cookie` / `Cookie` | сервер / клиент | установить cookie / вернуть его |
| `X-Forwarded-For` | прокси | настоящий IP клиента за прокси |

**Cookie** — пара имя=значение, которую сервер просит браузер хранить и присылать обратно с каждым запросом к этому сайту. После входа Django ставит:

```text
Set-Cookie: sessionid=k3j2h4g5; expires=Sat, 27 Dec 2026 10:00:00 GMT; HttpOnly; Max-Age=1209600; Path=/; SameSite=Lax; Secure
```

Атрибуты важнее самого значения:

- `HttpOnly` — JavaScript страницы не видит cookie. Даже если злоумышленник внедрит скрипт (XSS), сессию он не украдёт;
- `Secure` — только по HTTPS. В Django включается `SESSION_COOKIE_SECURE = True`;
- `SameSite=Lax` — не отправлять cookie при запросах с чужих сайтов (кроме обычного перехода по ссылке). Защищает от CSRF;
- `Max-Age` / `Expires` — срок жизни. 1209600 секунд — две недели, значение Django по умолчанию;
- `Path` и `Domain` — для каких адресов присылать.

````exercise
id: set-cookie
type: code
title: Разобрать Set-Cookie
prompt: |
  Напишите `parse_set_cookie(header)`: по значению заголовка `Set-Cookie` верните `(имя, значение, атрибуты)`. Атрибуты — словарь с именами **в нижнем регистре**; у флагов без значения (`HttpOnly`, `Secure`) значение `True`, у остальных — строка.

  ```python
  parse_set_cookie("sessionid=k3j2h4g5; Path=/; HttpOnly; SameSite=Lax")
  # ('sessionid', 'k3j2h4g5', {'path': '/', 'httponly': True, 'samesite': 'Lax'})
  ```

  Части разделены `;`, лишние пробелы вокруг частей убирайте. Значение cookie и атрибутов может содержать `=` (например, base64).
starter: |
  def parse_set_cookie(header):
      ...
solution: |
  def parse_set_cookie(header):
      parts = [p.strip() for p in header.split(";") if p.strip()]
      name, _, value = parts[0].partition("=")
      attrs = {}
      for part in parts[1:]:
          key, eq, val = part.partition("=")
          attrs[key.strip().lower()] = val.strip() if eq else True
      return name.strip(), value.strip(), attrs
check: |
  h = "sessionid=k3j2h4g5; expires=Sat, 27 Dec 2026 10:00:00 GMT; HttpOnly; Max-Age=1209600; Path=/; SameSite=Lax; Secure"
  name, value, attrs = parse_set_cookie(h)
  assert (name, value) == ("sessionid", "k3j2h4g5"), f"Получили {(name, value)}"
  assert attrs == {"expires": "Sat, 27 Dec 2026 10:00:00 GMT", "httponly": True, "max-age": "1209600", "path": "/", "samesite": "Lax", "secure": True}, f"Атрибуты: {attrs}"
  assert parse_set_cookie("token=YWJj==; Secure") == ("token", "YWJj==", {"secure": True}), "Знак = внутри значения"
  assert parse_set_cookie("csrftoken=x") == ("csrftoken", "x", {})
hints:
  - "Разбейте по `;` и уберите пробелы. Первая часть — сама cookie, остальные — атрибуты."
  - "`part.partition('=')` режет по первому `=`. Если `=` не нашлось (второй элемент пустой), это флаг."
explain: |
  Посмотрите на cookie своего сайта: DevTools → Application → Cookies. У `sessionid` должны стоять галочки HttpOnly и Secure (на проде), SameSite — Lax. У `csrftoken` HttpOnly обычно нет: JavaScript читает его, чтобы отправить в заголовке `X-CSRFToken`.
````

## Итог
- Заголовки несут формат, авторизацию, сжатие, перенаправления и cookie.
- Сессия живёт в cookie; `HttpOnly`, `Secure` и `SameSite` защищают её.
- За прокси настоящий IP клиента — в `X-Forwarded-For`.

# Кэширование {#cache}

## Зачем это
Лучший запрос — тот, который не пришлось отправлять. Правильные заголовки кэша делают повторные визиты мгновенными и снимают нагрузку с сервера. Неправильные дают классическое «я исправила стили, а у пользователей старая версия».

## Как это устроено
Сервер говорит, сколько ответ можно хранить, заголовком `Cache-Control`:

| Значение | Смысл |
|---|---|
| `max-age=3600` | ответ свежий 3600 секунд, можно брать из кэша, не спрашивая сервер |
| `no-cache` | хранить можно, но **каждый раз сверяться** с сервером |
| `no-store` | не хранить вообще (личные данные, платежи) |
| `private` | только в браузере, не в общих кэшах (CDN, прокси) |
| `public` | можно и в общих кэшах |
| `immutable` | никогда не изменится, даже не сверяться |

**Сверка** (revalidation) дешевле полного ответа. Сервер отдаёт с ответом метку версии `ETag: "a1b2c3"`. Браузер в следующий раз спрашивает `If-None-Match: "a1b2c3"`, и если ничего не изменилось, сервер отвечает **304 Not Modified** без тела.

```viz
widget: sequence
title: Сверка по ETag
actors: [Браузер, Сервер]
steps:
  - {from: Браузер, to: Сервер, label: "GET /api/games", note: "Первый запрос: в кэше ничего нет."}
  - {from: Сервер, to: Браузер, label: "200, ETag: \"v7\", 48 КБ", note: "Полный ответ с меткой версии. `Cache-Control: no-cache` — хранить, но сверяться."}
  - {from: Браузер, to: Сервер, label: "GET, If-None-Match: \"v7\"", note: "Через минуту: «у меня версия v7, она ещё актуальна?»"}
  - {from: Сервер, to: Браузер, label: "304 Not Modified", note: "Ответ без тела: несколько сотен байт вместо 48 КБ. Браузер берёт данные из своего кэша."}
```

Рецепт для сайта:

- **статика со хешем в имени** (`app.3f9a1c.js`, так собирают Next.js и Vite): `Cache-Control: public, max-age=31536000, immutable` — год. Изменился файл — изменилось имя, кэш не мешает;
- **HTML-страницы**: `no-cache` и ETag — всегда свежие, но дешёвые;
- **личные данные и ответы API с ними**: `private` или `no-store`.

```exercise
id: cache-action
type: code
title: Что сделает кэш
prompt: |
  Напишите `cache_action(cache_control, age)`: что сделает браузер с сохранённым ответом, которому `age` секунд. `cache_control` — значение заголовка (может быть пустой строкой). Верните одну из строк:

  - `"не хранить"` — есть директива `no-store`;
  - `"сверить"` — есть `no-cache`, или нет `max-age`, или ответ старше `max-age` (`age >= max-age`);
  - `"взять из кэша"` — ответ ещё свежий.

  Директивы разделены запятыми, регистр не важен: `Public, Max-Age=60`.
starter: |
  def cache_action(cache_control, age):
      ...
solution: |
  def cache_action(cache_control, age):
      directives = {}
      for part in cache_control.lower().split(","):
          key, _, value = part.strip().partition("=")
          if key:
              directives[key] = value
      if "no-store" in directives:
          return "не хранить"
      if "no-cache" in directives or "max-age" not in directives:
          return "сверить"
      if age >= int(directives["max-age"]):
          return "сверить"
      return "взять из кэша"
check: |
  assert cache_action("public, max-age=31536000, immutable", 86400) == "взять из кэша"
  assert cache_action("max-age=60", 60) == "сверить", "На 60-й секунде ответ уже не свежий"
  assert cache_action("max-age=60", 59) == "взять из кэша"
  assert cache_action("no-cache", 0) == "сверить"
  assert cache_action("private, no-store", 0) == "не хранить"
  assert cache_action("", 5) == "сверить", "Без max-age — сверяться"
  assert cache_action("Public, Max-Age=600", 10) == "взять из кэша", "Регистр не важен"
  assert cache_action("no-cache, max-age=600", 10) == "сверить", "no-cache сильнее max-age"
hints:
  - "Разберите строку в словарь директив: `max-age=60` → `{'max-age': '60'}`, `no-cache` → `{'no-cache': ''}`."
  - "Порядок проверок: no-store, затем no-cache или нет max-age, затем возраст."
explain: |
  Это упрощённая версия правил RFC 9111. Настоящий браузер учитывает ещё `Expires`, `Last-Modified` (если нет max-age, он сам оценивает срок как 10% от возраста документа) и `Vary`. Проверить, что пришло из кэша: DevTools → Network, колонка Size покажет «(disk cache)» или «(memory cache)».
```

## Итог
- `Cache-Control` задаёт срок свежести: `max-age`, `no-cache`, `no-store`, `private`, `immutable`.
- ETag и `If-None-Match` позволяют сверяться дёшево: ответ 304 без тела.
- Статика с хешем в имени — на год, HTML — со сверкой, личное — `no-store`.

# Соединения и версии HTTP {#versions}

## Зачем это
Страница — это не один запрос, а десятки: HTML, CSS, скрипты, картинки, API. Как они делят соединения, решает скорость загрузки. Каждое новое соединение стоит рукопожатия TCP и TLS, поэтому HTTP постоянно развивался в сторону «меньше соединений, больше параллельности».

## Как это устроено
- **HTTP/1.0** — одно соединение на один запрос. Каждый раз рукопожатие.
- **HTTP/1.1** — **keep-alive**: соединение остаётся открытым для следующих запросов. Но в одном соединении запросы идут строго по очереди: пока не пришёл ответ, следующий ждёт. Поэтому браузеры открывают до **6 соединений** на сайт.
- **HTTP/2** — одно соединение, внутри много **потоков**: запросы и ответы режутся на кадры и идут вперемешку. Заголовки сжимаются. Но всё над одним TCP: потеря пакета тормозит все потоки.
- **HTTP/3** — то же, что HTTP/2, но поверх QUIC (прошлая глава): потеря пакета тормозит только свой поток, рукопожатие короче.

Сравните на калькуляторе, сколько кругов уходит на страницу с множеством мелких файлов. Считаем, что каждый файл маленький и отвечает за один RTT, а соединения уже открыты.

```viz
widget: calc
title: HTTP/1.1 против HTTP/2
inputs:
  - {id: files, label: Файлов на странице, value: 60, min: 1, max: 300}
  - {id: rtt, label: "RTT, мс", value: 50, min: 1, max: 300}
  - {id: conns, label: Соединений HTTP/1.1, value: 6, min: 1, max: 12}
outputs:
  - {id: h1, label: "HTTP/1.1, мс", expr: "ceil(files / conns) * rtt"}
  - {id: h2, label: "HTTP/2, мс", expr: "rtt"}
  - {label: Выигрыш HTTP/2, expr: "h1 / h2", unit: раз, digits: 1, main: true}
note: Модель грубая. На деле у HTTP/2 есть и свои ограничения, но порядок выигрыша для мелких файлов именно такой.
```

```exercise
id: h1-rounds
type: number
title: Сорок картинок
prompt: "Галерея загружает 40 маленьких картинок по HTTP/1.1. Браузер держит 6 соединений к сайту, все уже открыты. Каждая картинка — один круг запрос-ответ, RTT 80 мс. Сколько миллисекунд уйдёт на все картинки?"
answer: 560
tolerance: 0
unit: мс
verify: |
  import math
  print(math.ceil(40 / 6) * 80)
hints:
  - "За один круг 6 соединений приносят 6 картинок."
  - "40 / 6 — это 6,67 круга; неполный круг всё равно круг."
explain: |
  7 кругов по 80 мс = 560 мс. По HTTP/2 все 40 запросов уйдут сразу в одном соединении: около одного RTT, 80 мс. Отсюда старые трюки эпохи HTTP/1.1 (склейка картинок в спрайты, раздача с нескольких поддоменов), которые с HTTP/2 больше не нужны и даже вредят.
```

```callout tip
`runserver` Django говорит только на HTTP/1.1, и так и задумано: это сервер для разработки. На проде HTTP/2 и HTTP/3 включают в nginx, Caddy или CDN перед приложением, а до gunicorn доходит обычный HTTP/1.1.
```

## Итог
- HTTP/1.1 держит соединение открытым (keep-alive), но запросы в нём идут по очереди; браузер открывает до 6 соединений.
- HTTP/2 пускает много запросов в одном соединении, HTTP/3 делает то же поверх QUIC.
- Протоколы новее включают на прокси перед приложением.

# CORS и same-origin {#cors}

## Зачем это
«Access to fetch at 'http://localhost:8000/api/' from origin 'http://localhost:3000' has been blocked by CORS policy» — эту ошибку видел каждый, кто разделял фронтенд и бэкенд. В вашем проекте фронтенд на 3000, API на 8000, поэтому вопрос не теоретический.

## Как это устроено
**Источник** (origin) — это схема, хост и порт вместе. `http://localhost:3000` и `http://localhost:8000` — **разные** источники, хотя компьютер один.

**Same-origin policy** — правило браузера: скрипт страницы с одного источника не может читать ответы с другого. Иначе любой сайт, который вы открыли, мог бы читать вашу почту, пока вы залогинены.

**CORS** (Cross-Origin Resource Sharing) — способ серверу сказать «этому источнику можно». Для простых GET браузер отправляет запрос с заголовком `Origin` и смотрит на ответный `Access-Control-Allow-Origin`. Для «непростых» запросов (POST с JSON, свои заголовки, PUT, DELETE) сначала идёт **предварительный запрос** OPTIONS:

```viz
widget: sequence
title: Предварительный запрос CORS
actors: ["Страница localhost:3000", "API localhost:8000"]
steps:
  - {over: "Страница localhost:3000", label: "fetch POST /api/login, JSON", note: "Скрипт страницы хочет отправить JSON на другой источник. Это «непростой» запрос: браузер сначала спросит разрешения."}
  - {from: "Страница localhost:3000", to: "API localhost:8000", label: "OPTIONS /api/login, Origin: http://localhost:3000", note: "Preflight: «можно ли с этого источника POST с заголовком Content-Type: application/json?»"}
  - {from: "API localhost:8000", to: "Страница localhost:3000", label: "204, Access-Control-Allow-Origin: http://localhost:3000", note: "Сервер разрешает: перечисляет источник, методы и заголовки. Ответ можно кэшировать (`Access-Control-Max-Age`)."}
  - {from: "Страница localhost:3000", to: "API localhost:8000", label: "POST /api/login", note: "Теперь настоящий запрос."}
  - {from: "API localhost:8000", to: "Страница localhost:3000", label: "200 + Access-Control-Allow-Origin", note: "Браузер отдаёт ответ скрипту, только если в нём снова есть разрешающий заголовок."}
```

Главное, что надо помнить:

- CORS проверяет **браузер**. `curl`, Postman и сервер Next.js его не соблюдают: у них нет чужих страниц, которые надо ограничивать;
- запрос до сервера доходит, блокируется только **чтение ответа** скриптом;
- для cookie через источники нужны `credentials: "include"` в fetch и `Access-Control-Allow-Credentials: true`, и тогда `*` в `Allow-Origin` запрещена — нужен точный источник;
- в Django это настраивает пакет `django-cors-headers` (`CORS_ALLOWED_ORIGINS`). А часто CORS можно избежать вообще: отдавать фронтенд и API с одного источника через прокси (`/api/` → backend).

```exercise
id: same-origin
type: code
title: Один источник или нет
prompt: |
  Напишите `same_origin(a, b)`: верните `True`, если два URL с одного источника. Сравниваются схема, хост (без учёта регистра) и порт. Если порт не указан, он берётся по умолчанию: 80 для `http`, 443 для `https`. Путь, параметры и `#` не важны.

  Пригодится `urllib.parse.urlsplit`: у результата есть `.scheme`, `.hostname` (уже в нижнем регистре) и `.port` (`None`, если не указан).
starter: |
  from urllib.parse import urlsplit

  def same_origin(a, b):
      ...
solution: |
  from urllib.parse import urlsplit

  DEFAULT_PORTS = {"http": 80, "https": 443}

  def origin(url):
      u = urlsplit(url)
      scheme = u.scheme.lower()
      return scheme, u.hostname, u.port or DEFAULT_PORTS.get(scheme)

  def same_origin(a, b):
      return origin(a) == origin(b)
check: |
  assert same_origin("http://localhost:3000/games", "http://localhost:3000/api/") is True
  assert same_origin("http://localhost:3000/", "http://localhost:8000/") is False, "Разные порты — разные источники"
  assert same_origin("https://example.ru/", "https://example.ru:443/login") is True, "443 для https по умолчанию"
  assert same_origin("http://example.ru/", "https://example.ru/") is False, "Разные схемы"
  assert same_origin("https://Example.RU/a?x=1#top", "https://example.ru/b") is True, "Регистр хоста, путь и параметры не важны"
  assert same_origin("https://example.ru/", "https://www.example.ru/") is False, "Поддомен — другой источник"
  assert same_origin("http://127.0.0.1:8000/", "http://localhost:8000/") is False, "Для браузера это разные хосты"
hints:
  - "Соберите кортеж (схема, хост, порт) для каждого URL и сравните кортежи."
  - "`u.port or DEFAULT_PORTS[scheme]` подставит порт по умолчанию."
explain: |
  Последний случай удивляет: `127.0.0.1` и `localhost` ведут на один компьютер, но браузер сравнивает строки, а не адреса. Поэтому, если открыть фронтенд по `127.0.0.1:3000`, а в настройках CORS указан `localhost:3000`, получите ошибку CORS на ровном месте.
```

```exercise
id: cors-curl
type: quiz
title: В curl работает, в браузере нет
prompt: "`curl.exe http://localhost:8000/api/games/` возвращает данные, а `fetch` из страницы на `localhost:3000` падает с ошибкой CORS. Где чинить?"
options:
  - "В curl: он неправильно отправляет запрос"
  - На сервере Django разрешить источник http://localhost:3000 (например, через django-cors-headers)
  - "В браузере: отключить проверку CORS"
  - "В DNS: localhost резолвится неправильно"
answer: 1
explain: |
  curl не проверяет CORS, поэтому у него всё работает. Браузер ждёт от сервера заголовок `Access-Control-Allow-Origin: http://localhost:3000`. Разрешение даёт сервер: `CORS_ALLOWED_ORIGINS = ["http://localhost:3000"]`. Или проще: ходить в API через тот же источник (прокси `/api` в Next.js), тогда CORS вообще не нужен.
```

## Итог
- Источник — схема, хост и порт; `localhost:3000` и `localhost:8000` разные.
- CORS — разрешение от сервера, которое проверяет браузер; curl его не проверяет.
- Непростые запросы идут после предварительного OPTIONS; для cookie нужен точный источник и credentials.

# curl и вкладка Network {#curl}

## Зачем это
Когда страница ведёт себя странно, нужно увидеть сырой обмен: какие заголовки ушли, какой код вернулся, куда был редирект, сколько ждали первого байта. Два главных инструмента — `curl` в терминале и вкладка Network в DevTools браузера.

## Как это устроено
В Windows есть настоящий `curl.exe`. Пишите именно `curl.exe`: в старом PowerShell просто `curl` — это другая команда (`Invoke-WebRequest`).

```powershell
curl.exe -v http://localhost:8000/admin/          # весь обмен: > запрос, < ответ
curl.exe -I https://example.ru/                   # только заголовки ответа (HEAD)
curl.exe -L http://example.ru/                    # идти по редиректам
curl.exe -H "Accept: application/json" http://localhost:8000/api/games/
curl.exe --json '{\"email\": \"a@b.ru\"}' http://localhost:8000/api/login/
curl.exe -o NUL -s -w "dns %{time_namelookup} connect %{time_connect} tls %{time_appconnect} ttfb %{time_starttransfer} total %{time_total}\n" https://ya.ru/
```

Последняя команда раскладывает время запроса по этапам — та же картина, что во вкладке **Network → Timing** браузера:

| Этап | Что это | Если долго |
|---|---|---|
| DNS | поиск адреса | медленный резолвер, длинные цепочки CNAME |
| Connect | рукопожатие TCP | далёкий сервер (RTT) |
| TLS | рукопожатие TLS | далёкий сервер, нет возобновления сессий |
| TTFB (ожидание) | от отправки запроса до первого байта ответа | **медленный код или база** — главный подозреваемый |
| Download | получение тела | большой ответ, медленный канал |

Если в Timing почти всё время — ожидание (TTFB), ищите проблему в Django: медленные запросы к базе, N+1, внешние API. Сеть тут ни при чём.

````exercise
id: curl-lab
type: lab
title: Посмотреть HTTP своего проекта
prompt: |
  Запустите проект и откройте PowerShell.

  1. Посмотрите весь обмен со страницей админки:
     ```powershell
     curl.exe -v http://localhost:8000/admin/
     ```
     Найдите строки `>` (запрос) и `<` (ответ). Какой код? Куда указывает `Location`?
  2. Пройдите по редиректу и посмотрите только заголовки:
     ```powershell
     curl.exe -sIL http://localhost:8000/admin/
     ```
  3. Разложите время запроса к внешнему сайту по этапам:
     ```powershell
     curl.exe -o NUL -s -w "dns %{time_namelookup} connect %{time_connect} tls %{time_appconnect} ttfb %{time_starttransfer} total %{time_total}\n" https://ya.ru/
     ```
  4. Откройте сайт проекта в браузере, F12 → Network, обновите страницу. Щёлкните любой запрос и откройте вкладку Timing.
explain: |
  Админка без входа отвечает `302 Found` с `Location: /admin/login/?next=/admin/` — Django перенаправляет на вход. `-L` проходит редирект, и вы видите второй ответ `200 OK` с `Set-Cookie: csrftoken=...`. Во времени ya.ru dns и connect — единицы миллисекунд (сервер близко), tls — ещё один-два круга. Для локального Django на `localhost` сетевые этапы почти нулевые, и всё время — это работа самого Django.
````

## Итог
- `curl.exe -v` показывает весь обмен, `-I` только заголовки, `-L` идёт по редиректам, `-w` раскладывает время.
- Network → Timing в браузере показывает те же этапы: DNS, Connect, TLS, ожидание, загрузка.
- Долгое ожидание первого байта — это код или база, а не сеть.

# Босс главы: свой HTTP-сервер {#boss}

Сведите всё вместе: разбор запроса, методы и коды, заголовки и кэширование. Напишите обработчик, который получает сырой запрос и возвращает сырой ответ — то, что делает связка gunicorn + Django, только маленькая.

````exercise
id: boss
type: code
boss: true
title: Маленький HTTP-сервер
prompt: |
  Напишите `handle(raw, routes)`. `raw` — сырой запрос (строки через `\r\n`), `routes` — словарь `{(метод, путь): тело_ответа}`. Верните сырой ответ строкой: стартовая строка `HTTP/1.1 <код> <фраза>`, заголовки `Имя: значение`, пустая строка, тело.

  Правила:

  1. Стартовая строка запроса не из трёх частей или версия не начинается с `HTTP/` — **400 Bad Request**, тело `Bad Request`.
  2. Путь берётся без `?` и параметров.
  3. Если пары (метод, путь) нет, но путь есть с другими методами — **405 Method Not Allowed**, тело `Method Not Allowed` и заголовок `Allow` со списком методов этого пути через `, ` по алфавиту. Если среди них есть `GET`, в `Allow` добавьте и `HEAD`.
  4. Если пути нет совсем — **404 Not Found**, тело `Not Found`.
  5. Найдено — **200 OK** с телом из `routes`. Добавьте заголовок `ETag`: `"` + первые 8 символов `hashlib.md5(тело.encode()).hexdigest()` + `"`. Если в запросе `If-None-Match` равен этому ETag — **304 Not Modified** без тела, с тем же `ETag`.
  6. `HEAD` обрабатывается как `GET` (те же код и заголовки), но тело в ответе пустое.
  7. У каждого ответа с телом (кроме 304) есть `Content-Type: text/plain; charset=utf-8` и `Content-Length` — длина тела **в байтах** UTF-8 (у HEAD — длина тела, которое вернул бы GET).

  Фразы: 200 OK, 304 Not Modified, 400 Bad Request, 404 Not Found, 405 Method Not Allowed. Порядок заголовков любой.

  ```python
  routes = {("GET", "/"): "Привет", ("POST", "/login"): "ok"}
  print(handle("GET / HTTP/1.1\r\nHost: x\r\n\r\n", routes))
  # HTTP/1.1 200 OK
  # Content-Type: text/plain; charset=utf-8
  # Content-Length: 12
  # ETag: "..."
  #
  # Привет
  ```
starter: |
  import hashlib

  def handle(raw, routes):
      ...
solution: |
  import hashlib

  REASONS = {200: "OK", 304: "Not Modified", 400: "Bad Request", 404: "Not Found", 405: "Method Not Allowed"}

  def response(code, body="", headers=None, send_body=True):
      headers = dict(headers or {})
      if code != 304:
          headers["Content-Type"] = "text/plain; charset=utf-8"
          headers["Content-Length"] = str(len(body.encode()))
      lines = [f"HTTP/1.1 {code} {REASONS[code]}"] + [f"{k}: {v}" for k, v in headers.items()]
      return "\r\n".join(lines) + "\r\n\r\n" + (body if send_body and code != 304 else "")

  def handle(raw, routes):
      head = raw.partition("\r\n\r\n")[0]
      lines = head.split("\r\n")
      parts = lines[0].split(" ")
      if len(parts) != 3 or not parts[2].startswith("HTTP/"):
          return response(400, "Bad Request")
      method, target, _ = parts
      path = target.partition("?")[0]
      headers = {}
      for line in lines[1:]:
          name, _, value = line.partition(":")
          headers[name.strip().lower()] = value.strip()
      lookup = "GET" if method == "HEAD" else method
      send_body = method != "HEAD"
      if (lookup, path) in routes:
          body = routes[(lookup, path)]
          etag = '"' + hashlib.md5(body.encode()).hexdigest()[:8] + '"'
          if headers.get("if-none-match") == etag:
              return response(304, headers={"ETag": etag})
          return response(200, body, {"ETag": etag}, send_body)
      methods = {m for (m, p) in routes if p == path}
      if methods:
          if "GET" in methods:
              methods.add("HEAD")
          return response(405, "Method Not Allowed", {"Allow": ", ".join(sorted(methods))}, send_body)
      return response(404, "Not Found", send_body=send_body)
check: |
  import hashlib

  def parse(resp):
      head, sep, body = resp.partition("\r\n\r\n")
      assert sep, f"В ответе нет пустой строки между заголовками и телом: {resp!r}"
      lines = head.split("\r\n")
      version, code, reason = lines[0].split(" ", 2)
      assert version == "HTTP/1.1", f"Стартовая строка: {lines[0]!r}"
      hdrs = {}
      for line in lines[1:]:
          k, _, v = line.partition(":")
          hdrs[k.strip().lower()] = v.strip()
      return int(code), reason, hdrs, body

  routes = {("GET", "/"): "Привет", ("POST", "/login"): "ok", ("GET", "/api/games"): "[1, 2, 3]", ("DELETE", "/api/games"): "deleted"}
  etag = '"' + hashlib.md5("Привет".encode()).hexdigest()[:8] + '"'

  code, reason, h, body = parse(handle("GET / HTTP/1.1\r\nHost: x\r\n\r\n", routes))
  assert (code, reason, body) == (200, "OK", "Привет"), f"Получили {(code, reason, body)}"
  assert h["content-length"] == "12", f"«Привет» — 6 букв, но 12 байт в UTF-8: {h.get('content-length')}"
  assert h["content-type"] == "text/plain; charset=utf-8"
  assert h["etag"] == etag, f"ETag: ждали {etag}, получили {h.get('etag')}"

  code, reason, h, body = parse(handle(f"GET /?utm=1 HTTP/1.1\r\nIf-None-Match: {etag}\r\n\r\n", routes))
  assert (code, reason, body) == (304, "Not Modified", ""), f"Совпал ETag — 304 без тела: {(code, body)}"
  assert h.get("etag") == etag and "content-length" not in h

  code, _, h, body = parse(handle('GET / HTTP/1.1\r\nIf-None-Match: "old"\r\n\r\n', routes))
  assert code == 200 and body == "Привет", "Старый ETag — полный ответ"

  code, _, h, body = parse(handle("HEAD /api/games HTTP/1.1\r\n\r\n", routes))
  assert (code, body) == (200, "") and h["content-length"] == "9", f"HEAD: заголовки как у GET, тела нет: {(code, body, h)}"

  code, reason, h, body = parse(handle("GET /login HTTP/1.1\r\n\r\n", routes))
  assert (code, reason, body) == (405, "Method Not Allowed", "Method Not Allowed") and h["allow"] == "POST", f"405: {(code, h)}"

  code, _, h, _ = parse(handle("PUT /api/games HTTP/1.1\r\n\r\n", routes))
  assert code == 405 and h["allow"] == "DELETE, GET, HEAD", f"Allow по алфавиту, с HEAD: {h.get('allow')}"

  code, reason, h, body = parse(handle("GET /nope HTTP/1.1\r\n\r\n", routes))
  assert (code, reason, body) == (404, "Not Found", "Not Found") and h["content-length"] == "9"

  code, _, _, body = parse(handle("HEAD /nope HTTP/1.1\r\n\r\n", routes))
  assert code == 404 and body == "", "HEAD на несуществующий путь: 404 без тела"

  for bad in ["GARBAGE\r\n\r\n", "GET /\r\n\r\n", "GET / FTP/1.0\r\n\r\n"]:
      code, _, _, body = parse(handle(bad, routes))
      assert code == 400 and body == "Bad Request", f"{bad!r} — это 400"

  code, _, _, body = parse(handle("POST /login HTTP/1.1\r\nContent-Length: 2\r\n\r\n{}", routes))
  assert (code, body) == (200, "ok")
hints:
  - "Сделайте вспомогательную `response(code, body, headers, send_body)`: она добавит Content-Type и Content-Length (кроме 304) и склеит строки."
  - "HEAD ищите в `routes` как GET, но тело не отправляйте."
  - "Методы пути для 405: `{m for (m, p) in routes if p == path}`. Длина в байтах: `len(body.encode())`."
explain: |
  Сравните с тем, что делает Django: `CommonMiddleware`, `ConditionalGetMiddleware` (ETag и 304), `require_http_methods` (405 с Allow), автоматическая обработка HEAD. Всё это — правила HTTP, которые вы сейчас реализовали руками. И ошибка с `Content-Length` в символах вместо байт — настоящая и частая: с кириллицей ответ обрезается или соединение зависает в ожидании «недостающих» байт.
````
