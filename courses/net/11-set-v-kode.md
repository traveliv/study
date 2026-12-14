---
id: net-app
number: 11
title: Сеть в коде
summary: Что нужно знать, когда пишешь сетевой код. TCP — поток, а не сообщения; таймауты и повторы с паузами; пулы соединений; WebSocket и другие способы получать обновления. Босс — надёжный клиент к нестабильному API.
part: practice
---

Последняя глава — о том, как всё изученное выглядит в вашем коде: в запросах Django к платёжному сервису, в Celery, который ходит во внешние API, в соединениях с базой и Redis. Здесь собраны правила, нарушение которых не видно на локальной машине и больно бьёт на проде: под нагрузкой, на плохой сети, при сбоях соседних сервисов.

# TCP — это поток {#stream}

## Зачем это
Самая частая ошибка в самописном сетевом коде: считать, что один `send` на одной стороне — это один `recv` на другой. На локальной машине так почти всегда и бывает, а через интернет сообщение приходит кусками или склеенным с соседним. Код, который «работал у меня», начинает терять и путать данные.

## Как это устроено
TCP гарантирует порядок и доставку **байтов**, но ничего не знает о ваших сообщениях. Отправили `b"hello"` и `b"world"` — получатель может прочитать `b"hel"`, потом `b"loworld"`. Границы сообщений протокол приложения должен отмечать сам. Способов два:

- **разделитель**: сообщение кончается на `\n` (Redis для простых команд, многие текстовые протоколы). Просто, но разделитель нельзя использовать внутри данных без экранирования;
- **длина впереди**: сначала фиксированное число байт с длиной, потом ровно столько байт данных (HTTP с `Content-Length`, RESP, HTTP/2, PostgreSQL). Надёжно для любых данных.

Поэтому правильный приём — в цикле, пока не набрали нужное:

```python static
def recv_exact(sock, n):
    data = b""
    while len(data) < n:
        chunk = sock.recv(n - len(data))
        if not chunk:                      # пустой recv — другая сторона закрыла соединение
            raise ConnectionError("соединение закрыто посреди сообщения")
        data += chunk
    return data

def recv_message(sock):
    length = int.from_bytes(recv_exact(sock, 4), "big")
    return recv_exact(sock, length)
```

````exercise
id: framer
type: code
title: Нарезать поток на сообщения
prompt: |
  Сообщения кодируются так: 4 байта длины (big-endian), затем данные. Напишите:

  - `pack(message)` — байты одного сообщения в таком формате;
  - класс `Framer` с методом `feed(chunk)`: получает очередной кусок байтов из сокета (любой длины, в том числе пустой) и возвращает **список** сообщений, которые стали полными. Неполный хвост храните до следующего вызова.

  ```python
  f = Framer()
  data = pack(b"hello") + pack(b"world")
  f.feed(data[:7])    # []                  — пришло 7 байт: длина и 3 байта
  f.feed(data[7:12])  # [b'hello']
  f.feed(data[12:])   # [b'world']
  ```
starter: |
  def pack(message):
      ...

  class Framer:
      def __init__(self):
          self.buffer = b""

      def feed(self, chunk):
          ...
solution: |
  def pack(message):
      return len(message).to_bytes(4, "big") + message

  class Framer:
      def __init__(self):
          self.buffer = b""

      def feed(self, chunk):
          self.buffer += chunk
          messages = []
          while len(self.buffer) >= 4:
              n = int.from_bytes(self.buffer[:4], "big")
              if len(self.buffer) < 4 + n:
                  break
              messages.append(self.buffer[4:4 + n])
              self.buffer = self.buffer[4 + n:]
          return messages
check: |
  assert pack(b"hi") == b"\x00\x00\x00\x02hi", f"Получили {pack(b'hi')!r}"
  f = Framer()
  data = pack(b"hello") + pack(b"world")
  assert f.feed(data[:7]) == []
  assert f.feed(data[7:12]) == [b"hello"]
  assert f.feed(data[12:]) == [b"world"]
  assert f.feed(b"") == []
  f = Framer()
  assert f.feed(pack(b"a") + pack(b"") + pack(b"bc")) == [b"a", b"", b"bc"], "Несколько сообщений в одном куске, включая пустое"
  import random
  msgs = [bytes(random.randrange(256) for _ in range(random.randrange(0, 300))) for _ in range(50)]
  stream = b"".join(pack(m) for m in msgs)
  f, got, i = Framer(), [], 0
  while i < len(stream):
      step = random.randrange(1, 40)
      got += f.feed(stream[i:i + step])
      i += step
  assert got == msgs, "Поток, порезанный на случайные куски, должен собраться в те же сообщения"
hints:
  - "Копите всё в `self.buffer`. В цикле: если в буфере есть 4 байта длины и ещё `n` байт данных — отрезайте сообщение."
  - "Длина: `int.from_bytes(self.buffer[:4], 'big')`."
explain: |
  Ровно так устроен разбор в любом сетевом сервере, от gunicorn до Redis. Проверка со случайной нарезкой — то, чего не хватает большинству самописных протоколов: на локальной машине куски почти всегда совпадают с сообщениями, и ошибка прячется до прода.
````

## Итог
- TCP передаёт поток байтов; границ сообщений в нём нет.
- Сообщения отмечают разделителем или длиной впереди.
- Читать нужно в цикле до нужного количества байт; пустой `recv` значит, что соединение закрыто.

# Таймауты и повторы {#timeouts}

## Зачем это
Без таймаута один зависший внешний сервис забирает ваш процесс навсегда: воркеры gunicorn или Celery по одному «застревают» в ожидании, и через несколько минут сайт перестаёт отвечать целиком. А без правильных повторов кратковременный сбой партнёра превращается в ошибку для пользователя.

## Как это устроено
**Таймауты бывают двух видов:**

- **на подключение** (connect): сколько ждать рукопожатия TCP. Короткий: 1–3 секунды. Если сервер жив, рукопожатие занимает один RTT;
- **на чтение** (read): сколько ждать очередной порции ответа. Зависит от того, как долго сервер честно работает.

```python static
import requests

# ПЛОХО: без таймаута requests ждёт вечно
requests.get("https://api.partner.ru/rates")

# ХОРОШО: 3 секунды на подключение, 10 на каждое чтение
requests.get("https://api.partner.ru/rates", timeout=(3, 10))
```

**Повторы** делают только для временных сбоев и только для безопасных запросов (глава 7). Повторять сразу нельзя: если сервис перегружен, мгновенные повторы от тысячи клиентов добьют его окончательно. Поэтому паузы растут **экспоненциально** (0,2 с, 0,4 с, 0,8 с…) и чуть-чуть случайны (**jitter**), чтобы клиенты не повторяли синхронно, «волной».

Пауза для попытки `i`: `base * 2**i`, а с полным разбросом — случайное число от 0 до этого значения.

```exercise
id: worst-case
type: number
title: Худший случай
prompt: Запрос к внешнему API с таймаутом 2 секунды повторяется до 3 попыток всего, паузы между попытками 0,5 и 1 секунда. Сервис не отвечает совсем. Сколько секунд пользователь ждёт ошибку?
answer: 7.5
tolerance: 0
unit: с
verify: |
  timeout, attempts, pauses = 2, 3, [0.5, 1]
  print(timeout * attempts + sum(pauses))
hints:
  - Три попытки по 2 секунды ожидания.
  - Плюс две паузы между ними.
explain: |
  2 + 0,5 + 2 + 1 + 2 = 7,5 секунды. Пользователь столько ждать не будет, а воркер всё это время занят. Поэтому повторы с длинными паузами — для фоновых задач (Celery), а в обработчике HTTP-запроса либо одна быстрая попытка, либо общий бюджет времени на все попытки (**дедлайн**), например 3 секунды.
```

```exercise
id: retry-backoff
type: code
title: Повтор с паузами
prompt: |
  Напишите `retry(fn, attempts=3, base=0.2, sleep=None, rand=None)`: вызвать `fn()` и при исключении `ConnectionError` или `TimeoutError` повторить, всего не больше `attempts` попыток. Перед повтором номер `i` (после неудачной попытки `i`, считая с 0) ждать `rand() * base * 2**i` секунд: полный разброс от нуля до экспоненциальной паузы.

  - `sleep` и `rand` передаются для проверки; по умолчанию `time.sleep` и `random.random`.
  - Другие исключения пробрасывайте сразу, без повторов.
  - Если все попытки неудачны, пробросьте **последнее** исключение.
  - Вернуть результат первой удачной попытки.
starter: |
  import random, time

  def retry(fn, attempts=3, base=0.2, sleep=None, rand=None):
      sleep = sleep or time.sleep
      rand = rand or random.random
      ...
solution: |
  import random, time

  def retry(fn, attempts=3, base=0.2, sleep=None, rand=None):
      sleep = sleep or time.sleep
      rand = rand or random.random
      for i in range(attempts):
          try:
              return fn()
          except (ConnectionError, TimeoutError):
              if i == attempts - 1:
                  raise
              sleep(rand() * base * 2 ** i)
check: |
  def flaky(results):
      it = iter(results)
      calls = []
      def fn():
          calls.append(1)
          r = next(it)
          if isinstance(r, BaseException):
              raise r
          return r
      return fn, calls

  sleeps = []
  fn, calls = flaky([ConnectionError("x"), TimeoutError("y"), "ok"])
  assert retry(fn, sleep=sleeps.append, rand=lambda: 1.0) == "ok"
  assert len(calls) == 3
  assert [round(s, 6) for s in sleeps] == [0.2, 0.4], f"Паузы 0.2 и 0.4 при rand()=1: {sleeps}"

  sleeps = []
  fn, calls = flaky([ConnectionError("a"), ConnectionError("b"), ConnectionError("last")])
  try:
      retry(fn, sleep=sleeps.append, rand=lambda: 0.5)
  except ConnectionError as e:
      assert str(e) == "last", "Пробрасываем последнее исключение"
  else:
      raise AssertionError("Все попытки неудачны — нужно исключение")
  assert len(calls) == 3 and [round(s, 6) for s in sleeps] == [0.1, 0.2], f"После последней попытки не ждём: {sleeps}"

  fn, calls = flaky([ValueError("bug"), "never"])
  try:
      retry(fn, sleep=lambda s: None)
  except ValueError:
      assert len(calls) == 1, "Ошибки в коде не повторяем"
  else:
      raise AssertionError("ValueError должен пробрасываться сразу")

  fn, calls = flaky(["first"])
  assert retry(fn, sleep=lambda s: 1 / 0) == "first", "Удача с первой попытки — без пауз"
hints:
  - "Цикл `for i in range(attempts)` и `try: return fn()`."
  - "В `except` для последней попытки — `raise` без аргументов: он пробросит текущее исключение."
explain: |
  Это стратегия «full jitter» из известной статьи AWS: она лучше всего разгружает сервис после сбоя. В Python её дают готовые библиотеки `tenacity` и `backoff`, а в Celery — `autoretry_for`, `retry_backoff=True` и `retry_jitter=True` у задачи. Но теперь вы знаете, что внутри.
```

## Итог
- Всегда задавайте таймауты: короткий на подключение, разумный на чтение.
- Повторяйте только временные сбои, с экспоненциальными паузами и случайным разбросом.
- В обработчике HTTP-запроса держите общий бюджет времени; долгие повторы — в фоновые задачи.

# Пулы соединений {#pools}

## Зачем это
Каждое новое соединение стоит рукопожатия TCP, а по HTTPS ещё и TLS: 2 RTT до первого байта (главы 5 и 8). К внешнему API в другой стране это 100–300 мс **на каждый запрос** впустую. А тысячи коротких соединений съедают порты (TIME_WAIT). Пул держит соединения открытыми и выдаёт их повторно.

## Как это устроено
Где пулы в вашем стеке:

- **requests**: `requests.get` каждый раз открывает новое соединение. `session = requests.Session()` держит пул (по 10 соединений на хост) — создайте одну сессию на процесс и используйте её;
- **Django и PostgreSQL**: по умолчанию соединение с базой закрывается после каждого HTTP-запроса. `CONN_MAX_AGE = 60` держит его открытым 60 секунд, а с Django 5.1 есть настоящий пул (`"OPTIONS": {"pool": True}` с psycopg 3). На больших нагрузках ставят внешний пул **PgBouncer**;
- **Redis**: `redis-py` сам держит пул, но только если клиент создан один раз, а не в каждой функции.

У пула есть размер. Слишком маленький — запросы ждут свободного соединения. Слишком большой — база получает сотни соединений (у PostgreSQL каждое — отдельный процесс и мегабайты памяти).

```python static
import requests

session = requests.Session()        # один раз на процесс

def get_rates():
    r = session.get("https://api.partner.ru/rates", timeout=(3, 10))
    r.raise_for_status()
    return r.json()
```

```exercise
id: pool
type: code
title: Свой пул
prompt: |
  Напишите класс `Pool(factory, size)`:

  - `acquire()` — вернуть свободное соединение из пула, а если свободных нет — создать новое вызовом `factory()`. Если уже выдано `size` соединений и все заняты, бросить `RuntimeError("пул исчерпан")`;
  - `release(conn, broken=False)` — вернуть соединение. Сломанное (`broken=True`) не возвращается в пул, а забывается: его место освобождается для нового;
  - атрибут `created` — сколько раз вызывали `factory()`.

  Отдавайте последнее возвращённое соединение первым (оно «теплее»).
starter: |
  class Pool:
      def __init__(self, factory, size):
          self.factory = factory
          self.size = size
          self.created = 0
          ...

      def acquire(self):
          ...

      def release(self, conn, broken=False):
          ...
solution: |
  class Pool:
      def __init__(self, factory, size):
          self.factory = factory
          self.size = size
          self.created = 0
          self.idle = []
          self.in_use = 0

      def acquire(self):
          if self.idle:
              conn = self.idle.pop()
          elif self.in_use < self.size:
              conn = self.factory()
              self.created += 1
          else:
              raise RuntimeError("пул исчерпан")
          self.in_use += 1
          return conn

      def release(self, conn, broken=False):
          self.in_use -= 1
          if not broken:
              self.idle.append(conn)
check: |
  import itertools
  counter = itertools.count(1)
  p = Pool(lambda: f"conn{next(counter)}", size=2)
  a = p.acquire()
  p.release(a)
  b = p.acquire()
  assert b == a and p.created == 1, "Свободное соединение используется повторно"
  c = p.acquire()
  assert c == "conn2" and p.created == 2
  try:
      p.acquire()
  except RuntimeError:
      pass
  else:
      raise AssertionError("Оба соединения заняты, size=2 — нужен RuntimeError")
  p.release(b, broken=True)
  d = p.acquire()
  assert d == "conn3" and p.created == 3, "Сломанное соединение выбрасывается, на его место — новое"
  p.release(c)
  p.release(d)
  assert p.acquire() == "conn3", "Последнее возвращённое отдаётся первым"
  for _ in range(100):
      x = p.acquire()
      p.release(x)
  assert p.created == 3, "Сто запросов подряд не создают новых соединений"
hints:
  - "Держите список свободных `idle` и счётчик выданных `in_use`."
  - "`idle.pop()` берёт последнее добавленное — то, что вернули последним."
explain: |
  Настоящие пулы ещё проверяют соединение перед выдачей (не закрыл ли его сервер, пока оно лежало), закрывают давно простаивающие, ждут освобождения с таймаутом вместо мгновенной ошибки. Но главное то же: создавать соединение дорого, поэтому их переиспользуют. Посчитайте выигрыш: 100 запросов к API с RTT 50 мс без пула — 100 × 100 мс на рукопожатия, с пулом — 100 мс один раз.
```

## Итог
- Новое HTTPS-соединение — 2 RTT накладных; пул переиспользует открытые.
- Одна `requests.Session` на процесс, `CONN_MAX_AGE` или пул в Django, один клиент Redis.
- Размер пула ограничивает и параллельность, и нагрузку на базу.

# Обновления в реальном времени {#realtime}

## Зачем это
HTTP устроен как «вопрос — ответ»: сервер не может сам написать клиенту. А иногда нужно именно это: статус оплаты, уведомление, чат. Есть четыре способа, от простого к сложному, и выбор между ними — инженерное решение с понятной ценой.

## Как это устроено
| Способ | Как работает | Когда брать |
|---|---|---|
| **Опрос** (polling) | клиент спрашивает раз в N секунд | редкие обновления, проще всего: «оплата прошла?» раз в 2 секунды |
| **Длинный опрос** (long polling) | сервер держит запрос, пока не появится событие или таймаут | старые браузеры, простые уведомления |
| **SSE** (Server-Sent Events) | один долгий HTTP-ответ, сервер дописывает в него события | поток событий от сервера к клиенту: уведомления, прогресс |
| **WebSocket** | соединение «переключается» с HTTP на двусторонний канал сообщений | чаты, совместное редактирование, игры |

**WebSocket** начинается как обычный HTTP-запрос с просьбой сменить протокол:

```text
GET /ws/chat HTTP/1.1
Host: example.ru
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13

HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

После ответа **101** по тому же TCP-соединению идут уже не HTTP-сообщения, а кадры WebSocket в обе стороны. Поле `Sec-WebSocket-Accept` доказывает, что сервер действительно понимает WebSocket, а не случайно вернул 101.

Цена WebSocket: тысячи постоянно открытых соединений, а значит, асинхронный сервер (в Django — Channels и ASGI вместо WSGI), настройка прокси (nginx должен пропускать `Upgrade`) и переподключение при обрывах. Для статуса оплаты или уведомления раз в минуту обычного опроса или SSE почти всегда достаточно.

```exercise
id: ws-accept
type: code
title: Ключ WebSocket
prompt: |
  Сервер получает `Sec-WebSocket-Key` и должен вернуть `Sec-WebSocket-Accept`: склеить ключ со строкой `"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"` (она одна и та же для всех, записана в стандарте), взять SHA-1 от результата и закодировать **байты** хеша в base64.

  Напишите `accept(key)`. Пример из стандарта RFC 6455: ключ `dGhlIHNhbXBsZSBub25jZQ==` даёт `s3pPLMBiTxaQ9kYGzzhZRbK+xOo=`.
starter: |
  import base64, hashlib

  GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

  def accept(key):
      ...
solution: |
  import base64, hashlib

  GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

  def accept(key):
      digest = hashlib.sha1((key + GUID).encode()).digest()
      return base64.b64encode(digest).decode()
check: |
  assert accept("dGhlIHNhbXBsZSBub25jZQ==") == "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=", f"Получили {accept('dGhlIHNhbXBsZSBub25jZQ==')}"
  assert isinstance(accept("x3JJHMbDL1EzLkh9GBhXDw=="), str)
  assert accept("x3JJHMbDL1EzLkh9GBhXDw==") == "HSmrc0sMlYUkAGmm5OPpG2HaGWk=", "Второй пример: ключ из учебника по WebSocket"
hints:
  - "`hashlib.sha1(text.encode()).digest()` — байты хеша (не `hexdigest`)."
  - "`base64.b64encode(байты).decode()` — строка base64."
explain: |
  Частая ошибка — взять `hexdigest()` и закодировать в base64 шестнадцатеричную строку: получится длинная строка, которую браузер отвергнет. Сам ключ ничего не защищает: это не безопасность, а проверка, что обе стороны действительно говорят на WebSocket.
```

## Итог
- Опрос, длинный опрос, SSE, WebSocket — от простого к сложному.
- WebSocket начинается с HTTP-запроса `Upgrade` и ответа 101, дальше идут кадры в обе стороны.
- Постоянные соединения требуют асинхронного сервера и настройки прокси; для редких событий хватает опроса.

# Босс главы: надёжный клиент {#boss}

Соберите таймауты, повторы и пул в одном клиенте к нестабильному внешнему API. Такой клиент стоит между вашим кодом и любым партнёрским сервисом: платежами, почтой, СМС.

````exercise
id: boss
type: code
boss: true
title: Клиент к нестабильному API
prompt: |
  Транспорт `transport` уже есть, у него два метода:

  - `connect()` — открыть соединение, вернуть его;
  - `request(conn, path)` — отправить запрос по соединению; вернуть `(status, body)` или бросить `ConnectionError` (соединение оборвалось) или `TimeoutError` (нет ответа вовремя).

  Напишите класс `Client(transport, attempts=3, base=0.2, sleep=time.sleep)` с методом `get(path)`:

  1. **Пул.** Свободные соединения храните в списке; для запроса берите последнее свободное, а если их нет — открывайте новое через `connect()`. После ответа со статусом (любым) соединение возвращается в список свободных. После `ConnectionError` или `TimeoutError` соединение выбрасывается.
  2. **Результат.** Статус 2xx — вернуть `body`. Статусы 429, 502, 503, 504, а также `ConnectionError` и `TimeoutError` — временный сбой. Любой другой статус — сразу бросить `HTTPError(status)` без повторов (класс уже есть в заготовке).
  3. **Повторы.** При временном сбое — новая попытка, всего не больше `attempts`. Перед попыткой номер `i + 1` (после неудачной `i`, с 0) вызвать `sleep(base * 2**i)` (без случайности, чтобы проверка была точной). Если все попытки неудачны: для статуса — бросить `HTTPError(status)`, для исключения — пробросить его.
starter: |
  import time

  class HTTPError(Exception):
      def __init__(self, status):
          super().__init__(f"HTTP {status}")
          self.status = status

  class Client:
      def __init__(self, transport, attempts=3, base=0.2, sleep=time.sleep):
          ...

      def get(self, path):
          ...
solution: |
  import time

  class HTTPError(Exception):
      def __init__(self, status):
          super().__init__(f"HTTP {status}")
          self.status = status

  TRANSIENT = {429, 502, 503, 504}

  class Client:
      def __init__(self, transport, attempts=3, base=0.2, sleep=time.sleep):
          self.transport = transport
          self.attempts = attempts
          self.base = base
          self.sleep = sleep
          self.idle = []

      def get(self, path):
          for i in range(self.attempts):
              last = i == self.attempts - 1
              conn = self.idle.pop() if self.idle else self.transport.connect()
              try:
                  status, body = self.transport.request(conn, path)
              except (ConnectionError, TimeoutError):
                  if last:
                      raise
              else:
                  self.idle.append(conn)
                  if 200 <= status < 300:
                      return body
                  if status not in TRANSIENT or last:
                      raise HTTPError(status)
              self.sleep(self.base * 2 ** i)
check: |
  class FakeTransport:
      def __init__(self, script):
          self.script = list(script)
          self.connects = 0
          self.used = []
      def connect(self):
          self.connects += 1
          return f"c{self.connects}"
      def request(self, conn, path):
          self.used.append(conn)
          r = self.script.pop(0)
          if isinstance(r, BaseException):
              raise r
          return r

  # 1. Обычные ответы: одно соединение на всё
  t, sleeps = FakeTransport([(200, "a"), (200, "b"), (201, "c")]), []
  c = Client(t, sleep=sleeps.append)
  assert [c.get("/x"), c.get("/y"), c.get("/z")] == ["a", "b", "c"]
  assert t.connects == 1 and t.used == ["c1", "c1", "c1"], f"Соединение переиспользуется: {t.used}"
  assert sleeps == []

  # 2. Обрыв: соединение выбрасываем, повторяем по новому
  t, sleeps = FakeTransport([(200, "warm"), ConnectionError("reset"), (200, "ok")]), []
  c = Client(t, sleep=sleeps.append)
  c.get("/warm")
  assert c.get("/pay") == "ok"
  assert t.used == ["c1", "c1", "c2"], f"После обрыва нужно новое соединение: {t.used}"
  assert sleeps == [0.2]

  # 3. 503 дважды, потом успех: соединение живое, паузы растут
  t, sleeps = FakeTransport([(503, ""), (503, ""), (200, "done")]), []
  c = Client(t, sleep=sleeps.append)
  assert c.get("/r") == "done"
  assert t.connects == 1 and [round(s, 6) for s in sleeps] == [0.2, 0.4], f"Паузы 0.2 и 0.4: {sleeps}"

  # 4. 404 — сразу ошибка
  t, sleeps = FakeTransport([(404, "nope")]), []
  c = Client(t, sleep=sleeps.append)
  try:
      c.get("/missing")
  except HTTPError as e:
      assert e.status == 404 and sleeps == [], "Без повторов"
  else:
      raise AssertionError("404 должен давать HTTPError")
  assert c.idle == ["c1"], "После ответа с любым статусом соединение возвращается в пул"

  # 5. Все попытки — таймауты
  t, sleeps = FakeTransport([TimeoutError("1"), TimeoutError("2"), TimeoutError("3")]), []
  c = Client(t, attempts=3, base=0.5, sleep=sleeps.append)
  try:
      c.get("/slow")
  except TimeoutError as e:
      assert str(e) == "3", "Пробрасываем последнее исключение"
  else:
      raise AssertionError("Нужен TimeoutError")
  assert t.connects == 3 and sleeps == [0.5, 1.0], f"После последней попытки не ждём: {sleeps}"
  assert c.idle == [], "Соединения после таймаутов не возвращаются"

  # 6. Все попытки — 429
  t, sleeps = FakeTransport([(429, "")] * 2), []
  c = Client(t, attempts=2, sleep=sleeps.append)
  try:
      c.get("/rate")
  except HTTPError as e:
      assert e.status == 429 and sleeps == [0.2]
  else:
      raise AssertionError("После всех попыток с 429 — HTTPError(429)")
hints:
  - "Один цикл по попыткам. Внутри: взять соединение, `try` запрос, в `except` обработать обрыв, в `else` — статус."
  - "Флаг `last = i == attempts - 1` помогает решить: ждать и повторять или сдаваться."
  - "Соединение возвращается в пул в ветке `else` (был ответ), до проверки статуса."
explain: |
  Это ядро любого промышленного HTTP-клиента: `urllib3` (внутри requests) с `Retry`, `httpx` с транспортом и пулом. Осталось добавить таймауты на запрос (у транспорта), случайный разброс пауз, общий дедлайн и счётчики для мониторинга — и клиент готов к платёжному API. Про то, как такие клиенты ведут себя под большой нагрузкой и что такое circuit breaker, — в учебнике про высоконагруженные сервисы.
````
