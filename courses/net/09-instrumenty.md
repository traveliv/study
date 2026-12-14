---
id: net-tools
number: 9
title: Инструменты сетевика
summary: Ящик инструментов по уровням, где взять Linux-утилиты на Windows, кто слушает порты (ss, netstat), разговор с сервисами руками через nc, перехват пакетов tcpdump и Wireshark, потери и скорость (mtr, iperf3). Босс — разобрать запись трафика.
part: practice
---

В прошлых главах инструменты появлялись по одному. Здесь соберём их в один ящик и разберём те, что требуют сноровки: `ss`, `nc`, `tcpdump`, Wireshark, `mtr`, `iperf3`. Главная мысль главы: в сети ничего не надо угадывать. Почти на любой вопрос «что происходит?» есть инструмент, который покажет ответ.

# Ящик инструментов {#toolbox}

## Зачем это
Когда что-то не работает, хочется перебирать настройки наугад. Гораздо быстрее задать точный вопрос и подобрать к нему инструмент. Для этого нужна карта: какой инструмент на какой вопрос отвечает и на каком уровне.

## Как это устроено
| Уровень | Вопрос | Windows | Linux / netshoot |
|---|---|---|---|
| Канальный | Есть ли адрес, кто в сети? | `ipconfig /all`, `arp -a` | `ip a`, `ip neigh` |
| IP | Доходят ли пакеты, каким путём? | `ping`, `tracert`, `pathping`, `route print` | `ping`, `traceroute`, `mtr`, `ip route` |
| Транспорт | Открыт ли порт, кто слушает? | `Test-NetConnection -Port`, `netstat -ano` | `nc -zv`, `ss -tlnp` |
| DNS | Какой адрес у имени? | `nslookup`, `Resolve-DnsName` | `dig`, `host` |
| HTTP | Что ответил сервер? | `curl.exe -v`, DevTools → Network | `curl -v`, `httpie` |
| TLS | Какой сертификат? | браузер, `curl.exe -v` | `openssl s_client` |
| Всё сразу | Что на самом деле летает в сети? | Wireshark | `tcpdump`, `tshark` |
| Скорость | Какая полоса и потери? | `pathping` | `mtr`, `iperf3` |

### Linux-инструменты на Windows

Ставить ничего не нужно. Контейнер **`nicolaka/netshoot`** содержит всё из правой колонки. Его можно запустить в трёх режимах:

```powershell
# 1. Просто контейнер: смотреть интернет и ваш компьютер
docker run --rm -it nicolaka/netshoot

# 2. В сети проекта: видны имена backend, database, redis
docker run --rm -it --network project_default nicolaka/netshoot

# 3. В сетевом пространстве конкретного контейнера: те же интерфейсы и localhost, что у backend
docker run --rm -it --network container:project-backend-1 nicolaka/netshoot
```

Третий режим — суперсила: в образе backend может не быть ни `ss`, ни `tcpdump`, но netshoot «подсаживается» в его сеть и видит всё так, как видит сам backend.

```exercise
id: tool-pick
type: quiz
title: Какой инструмент
prompt: "Next.js в контейнере frontend получает ошибку при запросе к `http://backend:8000/api/`. Вы хотите проверить, слушает ли backend порт 8000 и на каком адресе, глазами самого контейнера backend. Что запустить?"
options:
  - "`ping backend` с вашего компьютера"
  - "`docker run --rm -it --network container:project-backend-1 nicolaka/netshoot`, а в нём `ss -tlnp`"
  - "`nslookup backend` в PowerShell"
  - "`tracert backend`"
answer: 1
explain: |
  Нужно увидеть слушающие сокеты внутри контейнера backend: это `ss -tlnp` в его сетевом пространстве. Если там `127.0.0.1:8000`, соседи по сети не достучатся (connection refused); если `0.0.0.0:8000` — порт открыт для всех. С вашего компьютера имя `backend` вообще не резолвится.
```

## Итог
- Сначала вопрос, потом инструмент: у каждого уровня свои.
- `nicolaka/netshoot` даёт все Linux-утилиты без установки.
- `--network container:<имя>` позволяет смотреть на сеть глазами любого контейнера.

# Кто слушает порт {#sockets}

## Зачем это
«Порт занят», «connection refused», «из браузера работает, из соседнего контейнера нет» — всё это решается одним взглядом на список слушающих сокетов. Важно не только какой порт, но и **на каком адресе** он слушает.

## Как это устроено
В Linux — `ss` (замена старого `netstat`):

```shell
$ ss -tlnp
State   Recv-Q  Send-Q  Local Address:Port   Peer Address:Port  Process
LISTEN  0       128     0.0.0.0:8000         0.0.0.0:*          users:(("python",pid=1,fd=3))
LISTEN  0       511     127.0.0.1:6380       0.0.0.0:*          users:(("redis-server",pid=7,fd=6))
LISTEN  0       244     [::]:5432            [::]:*             users:(("postgres",pid=1,fd=7))
LISTEN  0       128     [::1]:9000           [::]:*             users:(("node",pid=12,fd=20))
```

Флаги: `-t` TCP, `-u` UDP, `-l` только слушающие, `-n` числа вместо имён, `-p` процесс. Без `-l` и с фильтром — все соединения: `ss -tn state established '( dport = :5432 )'`.

Как читать адрес:

| Адрес | Кто может подключиться |
|---|---|
| `0.0.0.0:8000`, `*:8000` | все по IPv4 |
| `[::]:8000` | все по IPv6 (и обычно по IPv4) |
| `127.0.0.1:6380`, `[::1]:9000` | **только** с этой же машины (этого же контейнера) |
| `172.18.0.4:8000` | только через этот конкретный интерфейс |

В Windows то же показывают `netstat -ano` (глава 5) и командлет `Get-NetTCPConnection -State Listen`.

```exercise
id: ss-exposed
type: code
title: Открыт наружу или нет
prompt: |
  Напишите `exposure(output)`: по выводу `ss -tlnp` верните словарь `{порт: доступ}`, где доступ — строка:

  - `"все"` — адрес `0.0.0.0`, `*` или `[::]`;
  - `"только локально"` — адрес `127.x.x.x` или `[::1]`;
  - `"интерфейс"` — любой другой конкретный адрес.

  Если один порт слушается на нескольких адресах, побеждает самый широкий доступ: `"все"` > `"интерфейс"` > `"только локально"`. Строку заголовка пропускайте. Порт — после последнего двоеточия в колонке Local Address:Port (четвёртая колонка).
starter: |
  def exposure(output):
      ...
solution: |
  RANK = {"только локально": 0, "интерфейс": 1, "все": 2}

  def kind(addr):
      if addr in ("0.0.0.0", "*", "[::]"):
          return "все"
      if addr.startswith("127.") or addr == "[::1]":
          return "только локально"
      return "интерфейс"

  def exposure(output):
      result = {}
      for line in output.splitlines():
          parts = line.split()
          if len(parts) < 4 or parts[0] != "LISTEN":
              continue
          addr, _, port = parts[3].rpartition(":")
          port = int(port)
          k = kind(addr)
          if port not in result or RANK[k] > RANK[result[port]]:
              result[port] = k
      return result
check: |
  out = """State   Recv-Q  Send-Q  Local Address:Port   Peer Address:Port  Process
  LISTEN  0       128     0.0.0.0:8000         0.0.0.0:*          users:(("python",pid=1,fd=3))
  LISTEN  0       511     127.0.0.1:6380       0.0.0.0:*          users:(("redis-server",pid=7,fd=6))
  LISTEN  0       244     [::]:5432            [::]:*             users:(("postgres",pid=1,fd=7))
  LISTEN  0       128     [::1]:9000           [::]:*             users:(("node",pid=12,fd=20))
  LISTEN  0       128     172.18.0.4:9100      0.0.0.0:*          users:(("exporter",pid=30,fd=3))
  LISTEN  0       128     127.0.0.1:3000       0.0.0.0:*
  LISTEN  0       128     *:3000               *:*
  """
  got = exposure(out)
  assert got == {8000: "все", 6380: "только локально", 5432: "все", 9000: "только локально", 9100: "интерфейс", 3000: "все"}, f"Получили {got}"
  assert exposure("State Recv-Q Send-Q Local Address:Port Peer Address:Port\n") == {}
hints:
  - "`'[::1]:9000'.rpartition(':')` даёт `('[::1]', ':', '9000')`."
  - "Заведите словарь рангов доступа и заменяйте значение порта, только если новый ранг выше."
explain: |
  Это первое, что стоит проверить при «connection refused» между контейнерами: сервис может прекрасно работать и отвечать на `localhost` внутри своего контейнера, но слушать только `127.0.0.1`. Для Redis, кстати, это часто сделано нарочно ради безопасности — и тогда из других контейнеров до него не достучаться.
```

## Итог
- `ss -tlnp` в Linux и `netstat -ano` в Windows показывают слушающие порты и процессы.
- `0.0.0.0`, `*`, `[::]` — открыт всем; `127.0.0.1`, `[::1]` — только своей машине или контейнеру.
- Порт слушается — ещё не значит, что до него можно достучаться: смотрите адрес.

# nc: поговорить с сервисом руками {#nc}

## Зачем это
Многие протоколы текстовые: HTTP, Redis, SMTP. С ними можно поговорить напрямую, без клиента и библиотеки, и увидеть сырой ответ. Это лучший способ отделить «сервис не отвечает» от «наш код что-то делает не так». Инструмент — `nc` (netcat): он просто открывает TCP-соединение и соединяет его с вашей клавиатурой.

## Как это устроено
```shell
$ nc -zv database 5432          # только проверить порт (-z), подробно (-v)
Connection to database (172.18.0.2) 5432 port [tcp/postgresql] succeeded!

$ nc redis 6379                 # открыть соединение и печатать руками
PING
+PONG
SET greeting hello
+OK
GET greeting
$5
hello

$ printf 'GET /admin/ HTTP/1.1\r\nHost: backend\r\nConnection: close\r\n\r\n' | nc backend 8000
HTTP/1.1 302 Found
Location: /admin/login/?next=/admin/
...
```

Ответы Redis выглядят странно (`+PONG`, `$5`), потому что это его протокол **RESP**: `+` — простая строка, `-` — ошибка, `:` — число, `$5` — строка из 5 байт на следующей строке, `*3` — массив из 3 элементов. Простые команды Redis понимает и «как текст», но клиенты на самом деле отправляют массивы.

````exercise
id: resp-encode
type: code
title: Протокол Redis
prompt: |
  Клиенты Redis отправляют команду как массив строк RESP. Например, `SET key value`:

  ```text
  *3\r\n$3\r\nSET\r\n$3\r\nkey\r\n$5\r\nvalue\r\n
  ```

  `*3` — массив из трёх элементов, каждый элемент — `$<длина в байтах>\r\n<байты>\r\n`.

  Напишите `encode(*args)`: верните байты команды. Аргументы — строки или числа (числа превращайте в строку). Длина — **в байтах UTF-8**, не в символах.

  Затем напишите `decode(data)` для ответов-простых типов: `+OK\r\n` → `"OK"`, `:42\r\n` → `42`, `$5\r\nhello\r\n` → `"hello"`, `$-1\r\n` → `None` (ключа нет), `-ERR ...\r\n` → бросить `RuntimeError` с текстом ошибки.
starter: |
  def encode(*args):
      ...

  def decode(data):
      ...
solution: |
  def encode(*args):
      out = b"*%d\r\n" % len(args)
      for a in args:
          b = str(a).encode()
          out += b"$%d\r\n" % len(b) + b + b"\r\n"
      return out

  def decode(data):
      kind, rest = data[:1], data[1:]
      line, _, tail = rest.partition(b"\r\n")
      if kind == b"+":
          return line.decode()
      if kind == b"-":
          raise RuntimeError(line.decode())
      if kind == b":":
          return int(line)
      if kind == b"$":
          n = int(line)
          if n == -1:
              return None
          return tail[:n].decode()
      raise ValueError(f"неизвестный тип {kind!r}")
check: |
  assert encode("SET", "key", "value") == b"*3\r\n$3\r\nSET\r\n$3\r\nkey\r\n$5\r\nvalue\r\n", f"Получили {encode('SET', 'key', 'value')!r}"
  assert encode("EXPIRE", "session:1", 3600) == b"*3\r\n$6\r\nEXPIRE\r\n$9\r\nsession:1\r\n$4\r\n3600\r\n", "Числа превращаются в строки"
  assert encode("SET", "имя", "Мила") == b"*3\r\n$3\r\nSET\r\n$6\r\n" + "имя".encode() + b"\r\n$8\r\n" + "Мила".encode() + b"\r\n", "Длина в байтах: «имя» — 6 байт"
  assert decode(b"+PONG\r\n") == "PONG"
  assert decode(b":42\r\n") == 42
  assert decode(b"$5\r\nhello\r\n") == "hello"
  assert decode(b"$-1\r\n") is None
  assert decode("$8\r\nМила\r\n".encode()) == "Мила"
  assert decode(b"$7\r\nhel\r\nlo\r\n") == "hel\r\nlo", "Строка RESP может содержать \\r\\n внутри: читайте ровно n байт"
  try:
      decode(b"-ERR unknown command 'FOO'\r\n")
  except RuntimeError as e:
      assert "unknown command" in str(e)
  else:
      raise AssertionError("Ответ с минусом — это ошибка")
hints:
  - "`b'$%d\\r\\n' % len(b)` — форматирование работает и для байтов."
  - "В `decode` для `$` читайте ровно n байт после первой строки, не ищите следующий `\\r\\n`: внутри строки он может встретиться."
explain: |
  Длина-префикс вместо разделителя — главная идея двоичных протоколов: не нужно экранировать данные, и читать можно за один проход. Так устроены Redis, HTTP/2, PostgreSQL и многое другое. Ошибка «длина в символах вместо байт» здесь ломает протокол так же, как `Content-Length` в HTTP.
````

````exercise
id: nc-lab
type: lab
title: Поговорить с сервисами проекта
prompt: |
  Запустите проект и подключите netshoot к его сети:
  ```powershell
  docker run --rm -it --network project_default nicolaka/netshoot
  ```
  1. Проверьте порты всех сервисов:
     ```shell
     nc -zv database 5432
     nc -zv redis 6379
     nc -zv backend 8000
     nc -zv frontend 3000
     ```
  2. Поговорите с Redis (выход — Ctrl+C):
     ```shell
     nc redis 6379
     PING
     INFO server
     DBSIZE
     ```
  3. Отправьте HTTP-запрос руками:
     ```shell
     printf 'GET /admin/ HTTP/1.1\r\nHost: backend\r\nConnection: close\r\n\r\n' | nc backend 8000
     ```
explain: |
  Все четыре порта ответят `succeeded`. Redis ответит `+PONG`, длинным текстом про версию и числом ключей (у Celery там будут его служебные ключи). Django ответит `302 Found` на `/admin/login/`. Если вместо этого `400 Bad Request` с текстом про DisallowedHost — значит, имени `backend` нет в `ALLOWED_HOSTS` Django. Если этот список пуст, Django в режиме `DEBUG=True` пускает только `localhost`, `127.0.0.1` и `[::1]`.
````

## Итог
- `nc -zv хост порт` — быстро проверить порт; `nc хост порт` — поговорить руками.
- HTTP и Redis текстовые: можно увидеть сырой обмен без библиотек.
- Протоколы с длиной-префиксом считают длину в байтах.

# tcpdump: увидеть пакеты {#tcpdump}

## Зачем это
Все инструменты выше спрашивают сеть с одной стороны. `tcpdump` показывает, что **на самом деле** приходит и уходит через интерфейс: был ли SYN, пришёл ли ответ, кто отправил RST, сколько раз повторяли сегмент. Когда остальные инструменты противоречат друг другу, решает запись пакетов.

## Как это устроено
```shell
$ tcpdump -i any -nn -S port 8000
12:00:00.000000 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [S], seq 1000, win 64240, length 0
12:00:00.000210 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [S.], seq 5000, ack 1001, win 65160, length 0
12:00:00.000300 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [.], ack 5001, win 502, length 0
12:00:00.000500 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [P.], seq 1001:1081, ack 5001, win 502, length 80
12:00:00.032000 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [P.], seq 5001:5421, ack 1081, win 509, length 420
```

Ключи: `-i any` — все интерфейсы, `-nn` — не превращать адреса и порты в имена, `-S` — абсолютные номера seq (иначе после рукопожатия покажет относительные, с единицы), `-w file.pcap` — записать в файл для Wireshark, `-A` — показать содержимое как текст.

Как читать строку: время, `IP`, отправитель `адрес.порт`, `>`, получатель, флаги, номера, длина данных. Флаги:

| Запись | Флаги | Что это |
|---|---|---|
| `[S]` | SYN | начало соединения |
| `[S.]` | SYN + ACK | ответ сервера на SYN |
| `[.]` | ACK | подтверждение без данных |
| `[P.]` | PUSH + ACK | данные |
| `[F.]` | FIN + ACK | закрытие |
| `[R]`, `[R.]` | RST | сброс: порт закрыт или соединение оборвано |

Полезные фильтры: `host 172.18.0.4`, `port 5432`, `tcp[tcpflags] & tcp-syn != 0` (только SYN), `udp port 53` (DNS), комбинации через `and`, `or`, `not`.

```exercise
id: unanswered-syn
type: code
title: SYN без ответа
prompt: |
  Напишите `unanswered(lines)`: по строкам `tcpdump` (формат как в уроке) найдите попытки соединения, оставшиеся без ответа. Верните отсортированный список пар `(клиент, сервер)` в виде строк `"ip:port"` для каждого SYN (флаги ровно `[S]`), на который в записи нет ответа `[S.]` в обратную сторону.

  Ответ `[R]` или `[R.]` на SYN — это тоже ответ (порт закрыт), такие попытки в список не входят. Повторные SYN от того же клиента к тому же серверу учитывайте один раз.

  Адрес в tcpdump записан как `172.18.0.5.51544`: порт — после **последней** точки.
starter: |
  import re

  def unanswered(lines):
      ...
solution: |
  import re

  LINE = re.compile(r"IP (\S+) > (\S+): Flags \[([^\]]*)\]")

  def addr(s):
      ip, _, port = s.rpartition(".")
      return f"{ip}:{port}"

  def unanswered(lines):
      syns, answered = set(), set()
      for line in lines:
          m = LINE.search(line)
          if not m:
              continue
          src, dst, flags = addr(m.group(1)), addr(m.group(2)), m.group(3)
          if flags == "S":
              syns.add((src, dst))
          elif flags in ("S.", "R", "R."):
              answered.add((dst, src))
      return sorted(syns - answered)
check: |
  lines = """12:00:00.000000 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [S], seq 1000, win 64240, length 0
  12:00:00.000210 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [S.], seq 5000, ack 1001, win 65160, length 0
  12:00:00.000300 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [.], ack 5001, win 502, length 0
  12:00:01.000000 IP 172.18.0.5.51600 > 10.0.0.9.5432: Flags [S], seq 77, win 64240, length 0
  12:00:02.000000 IP 172.18.0.5.51600 > 10.0.0.9.5432: Flags [S], seq 77, win 64240, length 0
  12:00:04.000000 IP 172.18.0.5.51600 > 10.0.0.9.5432: Flags [S], seq 77, win 64240, length 0
  12:00:05.000000 IP 172.18.0.5.51610 > 172.18.0.4.8001: Flags [S], seq 300, win 64240, length 0
  12:00:05.000100 IP 172.18.0.4.8001 > 172.18.0.5.51610: Flags [R.], seq 0, ack 301, win 0, length 0
  12:00:06.000000 IP 172.18.0.5.51620 > 93.184.216.34.443: Flags [S], seq 9, win 64240, length 0
  """.splitlines()
  got = unanswered(lines)
  assert got == [("172.18.0.5:51600", "10.0.0.9:5432"), ("172.18.0.5:51620", "93.184.216.34:443")], f"Получили {got}"
  assert unanswered([]) == []
hints:
  - "Регулярное выражение `IP (\\S+) > (\\S+): Flags \\[([^\\]]*)\\]` достанет отправителя, получателя и флаги."
  - "Соберите два множества: SYN как (клиент, сервер) и ответы, развёрнутые в ту же сторону: (получатель, отправитель)."
explain: |
  SYN, который повторяется через 1, 2, 4 секунды без ответа, — подпись таймаута из главы 5: пакеты теряются по дороге (файрвол, неверный адрес, сервер выключен). А мгновенный `[R.]` — это connection refused. В записи их видно с первого взгляда, без догадок.
```

## Итог
- `tcpdump -i any -nn -S` с фильтром показывает реальные пакеты; `-w` пишет файл для Wireshark.
- Флаги: `[S]` SYN, `[S.]` ответ, `[.]` ACK, `[P.]` данные, `[F.]` закрытие, `[R]` сброс.
- Повторы SYN без ответа — таймаут; RST в ответ — порт закрыт.

# Wireshark {#wireshark}

## Зачем это
`tcpdump` удобен на сервере, но разбирать сотни строк глазами тяжело. **Wireshark** — графический анализатор: раскладывает каждый пакет по уровням, как схема из первой главы, собирает TCP-потоки в читаемый диалог и сам подсвечивает проблемы: повторы, потери, нулевое окно.

## Как это устроено
Wireshark ставится на Windows с [wireshark.org](https://www.wireshark.org) и умеет записывать трафик прямо с вашего Wi-Fi. Записи с сервера или из контейнера делают `tcpdump -w capture.pcap` и открывают в Wireshark.

Окно делится на три части: список пакетов, **дерево уровней** выбранного пакета (Ethernet → IP → TCP → HTTP) и сырые байты. Щелчок по полю в дереве подсвечивает его байты.

Самое полезное — **фильтры отображения** (строка сверху):

| Фильтр | Что покажет |
|---|---|
| `dns` | только DNS |
| `tcp.port == 8000` | всё на порт 8000 |
| `http.request` | только HTTP-запросы |
| `tcp.flags.syn == 1 && tcp.flags.ack == 0` | только SYN |
| `tcp.analysis.retransmission` | повторные отправки |
| `tcp.analysis.flags` | все проблемы TCP, которые нашёл Wireshark |
| `tls.handshake.type == 1` | ClientHello — видно SNI, имя сайта |
| `ip.addr == 93.184.216.34` | всё с этим адресом |

Ещё два приёма:

- правый щелчок по пакету → **Follow → TCP Stream**: весь диалог одного соединения как текст, запросы и ответы разным цветом;
- **Statistics → Conversations** — кто с кем сколько обменялся; **Statistics → I/O Graphs** — график трафика во времени.

HTTPS в Wireshark зашифрован, видно только рукопожатие. Но браузер можно попросить записывать ключи сессий: переменная окружения `SSLKEYLOGFILE=C:\keys.log` и путь к этому файлу в настройках Wireshark (Preferences → Protocols → TLS). Тогда свой собственный HTTPS-трафик Wireshark расшифрует.

```exercise
id: ws-filter
type: quiz
title: Найти повторы
prompt: Загрузка файла с сервера идёт рывками. Вы записали трафик в Wireshark. Какой фильтр сразу покажет, теряются ли пакеты?
options:
  - "`http.request`"
  - "`tcp.analysis.retransmission`"
  - "`dns`"
  - "`tls.handshake.type == 1`"
answer: 1
explain: |
  Wireshark сам отслеживает номера TCP и помечает сегменты, которые отправили повторно. Много повторов — пакеты теряются, и TCP сбрасывает окно перегрузки (глава 5), отсюда рывки. Если повторов нет, ищите в другом месте: медленный сервер или маленькое окно получателя (`tcp.analysis.zero_window`).
```

````exercise
id: ws-lab
type: lab
title: Записать и рассмотреть трафик
prompt: |
  1. Установите Wireshark, запустите запись на Wi-Fi или Ethernet-интерфейсе.
  2. В PowerShell выполните:
     ```powershell
     ipconfig /flushdns
     curl.exe -s http://example.com/ -o NUL
     curl.exe -s https://ya.ru/ -o NUL
     ```
  3. Остановите запись. Примените фильтры по очереди: `dns`, `tcp.port == 80`, `tls.handshake.type == 1`.
  4. На пакете HTTP-запроса к example.com: правый щелчок → Follow → TCP Stream.
  5. Запишите трафик внутри проекта и откройте его в Wireshark:
     ```powershell
     docker run --rm -it --network container:project-backend-1 -v ${PWD}:/cap nicolaka/netshoot tcpdump -i any -nn -w /cap/backend.pcap port 8000
     ```
     Пока идёт запись, откройте `http://localhost:8000/admin/` в браузере. Остановите запись Ctrl+C и откройте `backend.pcap` в Wireshark.
explain: |
  В `dns` видны запрос и ответ с адресами example.com и ya.ru. В `tcp.port == 80` — рукопожатие, запрос, ответ и закрытие, а Follow TCP Stream покажет HTTP открытым текстом. В ClientHello к ya.ru в разделе `Server Name Indication` видно имя сайта, а всё остальное зашифровано. В записи из контейнера backend — HTTP между Docker и Django открытым текстом: внутри одной машины TLS обычно не используют.
````

## Итог
- Wireshark раскладывает пакеты по уровням и собирает TCP-потоки в диалоги.
- Фильтры `dns`, `tcp.port == N`, `tcp.analysis.retransmission`, `tls.handshake.type == 1` — самые полезные.
- Записи с серверов делают через `tcpdump -w` и открывают в Wireshark.

# Потери и скорость {#perf}

## Зачем это
«Интернет тормозит» бывает трёх видов: большая задержка, потери пакетов и узкая полоса. Лечатся они по-разному, поэтому сначала надо измерить. `mtr` (или `pathping` в Windows) находит, на каком участке пути теряются пакеты, а `iperf3` меряет реальную полосу между двумя точками.

## Как это устроено
`mtr` — это `traceroute`, который не останавливается: он долго пингует каждый шаг и копит статистику.

```shell
$ mtr -rwc 100 example.com
HOST                          Loss%   Snt   Last   Avg  Best  Wrst StDev
  1. 192.168.1.1               0.0%   100    1.2   1.4   0.9   4.1   0.5
  2. 100.64.0.1                0.0%   100    5.8   6.1   5.2   9.9   0.8
  3. msk-ix.provider.net      40.0%   100    9.1   8.9   8.1  12.0   0.7
  4. ams-core.transit.net      0.0%   100   48.1  48.3  47.6  51.2   0.6
  5. 93.184.216.34             0.0%   100   48.9  49.0  48.2  52.3   0.7
```

Ловушка: потери на шаге 3 при нуле на шагах 4–5 — **не настоящие**. Роутер 3 просто экономит силы и отвечает не на все служебные пакеты, а транзитный трафик пропускает исправно. Настоящая потеря видна так: начиная с какого-то шага процент потерь **не падает до нуля** до самого конца.

`iperf3` меряет полосу: на одной стороне сервер, на другой клиент.

```shell
# в одном контейнере
$ iperf3 -s
# в другом
$ iperf3 -c 172.18.0.10
[ ID] Interval           Transfer     Bitrate
[  5]   0.00-10.00  sec  21.4 GBytes  18.4 Gbits/sec    sender
```

Между контейнерами на одной машине полоса огромная: пакеты никуда не уходят, это копирование в памяти. Между сервером в Москве и Амстердамом всё решат канал, RTT и окно TCP.

````exercise
id: real-loss
type: code
title: Где настоящая потеря
prompt: |
  Напишите `loss_start(hops)`: `hops` — список процентов потерь по шагам пути (как колонка Loss% у mtr), от первого шага к последнему. Верните **номер шага** (с 1), с которого начинается настоящая потеря: начиная с него и до конца каждый шаг теряет больше 0%. Если последний шаг без потерь, настоящей потери нет — верните `None`.

  ```python
  loss_start([0, 0, 40, 0, 0])      # None: потери на 3 не доходят до конца
  loss_start([0, 0, 5, 30, 6, 7])   # 3: с третьего шага и до конца есть потери
  ```
starter: |
  def loss_start(hops):
      ...
solution: |
  def loss_start(hops):
      if not hops or hops[-1] == 0:
          return None
      start = len(hops)
      while start > 1 and hops[start - 2] > 0:
          start -= 1
      return start
check: |
  assert loss_start([0, 0, 40, 0, 0]) is None
  assert loss_start([0, 0, 5, 30, 6, 7]) == 3, f"Получили {loss_start([0, 0, 5, 30, 6, 7])}"
  assert loss_start([0, 50, 0, 2, 2]) == 4, "Потери на шаге 2 не настоящие: на шаге 3 их нет"
  assert loss_start([3, 3, 3]) == 1
  assert loss_start([0, 0, 0, 12]) == 4, "Теряет только сам сервер (или он ограничивает ответы)"
  assert loss_start([]) is None
hints:
  - "Если последний шаг без потерь — сразу `None`."
  - "Идите от конца к началу, пока потери больше нуля: первый шаг этой непрерывной серии и есть ответ."
explain: |
  Потеря, которая началась на шаге N и тянется до конца, означает проблему на участке между N−1 и N или сразу за N. Именно этот участок и показывают провайдеру (вместе с отчётом `mtr`). А потери только на последнем шаге часто значат, что сервер ограничивает ответы на ping: тогда проверьте настоящий трафик, например загрузку через `curl`.
````

## Итог
- `mtr` и `pathping` копят статистику потерь и задержки по шагам.
- Настоящая потеря тянется до последнего шага; потери в середине пути часто мнимые.
- `iperf3` меряет реальную полосу между двумя точками.

# Босс главы: разбор записи трафика {#boss}

Вы записали одно соединение через `tcpdump -nn -S`. Напишите анализатор, который делает то же, что Wireshark в Statistics и Expert Info: кто клиент, сколько заняло рукопожатие, сколько данных передано, были ли повторы и как закончилось соединение.

````exercise
id: boss
type: code
boss: true
title: Анализатор соединения
prompt: |
  Строки — вывод `tcpdump -nn -S` для **одного** TCP-соединения, формат как в уроке:

  ```text
  12:00:00.000000 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [S], seq 1000, win 64240, length 0
  12:00:00.000210 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [S.], seq 5000, ack 1001, win 65160, length 0
  12:00:00.000500 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [P.], seq 1001:1081, ack 5001, win 502, length 80
  ```

  Напишите `analyze(lines)`, верните словарь:

  - `"client"`, `"server"` — `"ip:port"`; клиент — тот, кто отправил первый `[S]`;
  - `"handshake_ms"` — время от первого `[S]` до первого `[S.]` в миллисекундах, округлённое до 3 знаков (`None`, если `[S.]` не было);
  - `"sent"`, `"received"` — сколько **уникальных** байт данных отправил клиент и сервер (сумма `length` без повторов);
  - `"retransmits"` — сколько сегментов с данными повторяли уже отправленный в эту же сторону диапазон `seq` (сегмент с тем же началом seq);
  - `"closed"` — `"FIN"`, если в записи есть флаг F, `"RST"`, если есть R (RST важнее, если были оба), иначе `None`.

  Время — `ЧЧ:ММ:СС.микросекунды`. Строки, которые не разбираются, пропускайте.
starter: |
  import re

  def analyze(lines):
      ...
solution: |
  import re

  LINE = re.compile(r"^(\d+):(\d+):([\d.]+) IP (\S+) > (\S+): Flags \[([^\]]*)\](.*)$")

  def addr(s):
      ip, _, port = s.rpartition(".")
      return f"{ip}:{port}"

  def analyze(lines):
      client = server = None
      t_syn = t_synack = None
      seen = {}
      sent = received = retransmits = 0
      fin = rst = False
      for line in lines:
          m = LINE.match(line.strip())
          if not m:
              continue
          h, mi, s, src, dst, flags, rest = m.groups()
          t = int(h) * 3600 + int(mi) * 60 + float(s)
          src, dst = addr(src), addr(dst)
          if flags == "S" and client is None:
              client, server, t_syn = src, dst, t
          if flags == "S." and t_synack is None:
              t_synack = t
          fin = fin or "F" in flags
          rst = rst or "R" in flags
          length = re.search(r"length (\d+)", rest)
          seq = re.search(r"seq (\d+)", rest)
          n = int(length.group(1)) if length else 0
          if n == 0 or not seq:
              continue
          key = (src, int(seq.group(1)))
          if key in seen:
              retransmits += 1
              continue
          seen[key] = n
          if src == client:
              sent += n
          else:
              received += n
      hs = None if t_syn is None or t_synack is None else round((t_synack - t_syn) * 1000, 3)
      return {
          "client": client,
          "server": server,
          "handshake_ms": hs,
          "sent": sent,
          "received": received,
          "retransmits": retransmits,
          "closed": "RST" if rst else "FIN" if fin else None,
      }
check: |
  cap = """12:00:00.000000 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [S], seq 1000, win 64240, length 0
  12:00:00.000210 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [S.], seq 5000, ack 1001, win 65160, length 0
  12:00:00.000300 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [.], ack 5001, win 502, length 0
  12:00:00.000500 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [P.], seq 1001:1081, ack 5001, win 502, length 80
  12:00:00.032000 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [.], seq 5001:6449, ack 1081, win 509, length 1448
  12:00:00.032100 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [P.], seq 6449:7000, ack 1081, win 509, length 551
  12:00:00.240000 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [.], seq 5001:6449, ack 1081, win 509, length 1448
  12:00:00.240300 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [.], ack 7000, win 501, length 0
  12:00:00.250000 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [F.], seq 1081, ack 7000, win 501, length 0
  12:00:00.250200 IP 172.18.0.4.8000 > 172.18.0.5.51544: Flags [F.], seq 7000, ack 1082, win 509, length 0
  12:00:00.250300 IP 172.18.0.5.51544 > 172.18.0.4.8000: Flags [.], ack 7001, win 501, length 0
  """.splitlines()
  got = analyze(cap)
  want = {"client": "172.18.0.5:51544", "server": "172.18.0.4:8000", "handshake_ms": 0.21, "sent": 80, "received": 1999, "retransmits": 1, "closed": "FIN"}
  assert got == want, f"\nждали    {want}\nполучили {got}"

  refused = [
      "09:59:59.999000 IP 10.0.0.2.40000 > 10.0.0.3.5432: Flags [S], seq 1, win 64240, length 0",
      "10:00:00.000500 IP 10.0.0.3.5432 > 10.0.0.2.40000: Flags [R.], seq 0, ack 2, win 0, length 0",
  ]
  got = analyze(refused)
  assert got["handshake_ms"] is None and got["closed"] == "RST" and got["client"] == "10.0.0.2:40000", f"Отказ в соединении: {got}"

  midnight = [
      "23:59:59.990000 IP 1.1.1.1.5000 > 2.2.2.2.443: Flags [S], seq 1, win 1, length 0",
      "garbage line",
      "23:59:59.998500 IP 2.2.2.2.443 > 1.1.1.1.5000: Flags [S.], seq 9, ack 2, win 1, length 0",
      "23:59:59.999000 IP 2.2.2.2.443 > 1.1.1.1.5000: Flags [R], seq 10, win 0, length 0",
      "23:59:59.999100 IP 1.1.1.1.5000 > 2.2.2.2.443: Flags [F.], seq 2, ack 10, win 1, length 0",
  ]
  got = analyze(midnight)
  assert got["handshake_ms"] == 8.5 and got["closed"] == "RST", f"RST важнее FIN, мусорные строки пропускаем: {got}"
hints:
  - "Одно регулярное выражение на строку: время, отправитель, получатель, флаги, остаток. Номера и длину достаньте из остатка отдельными `re.search`."
  - "Повтор — это (отправитель, начало seq), которые уже встречались среди сегментов с данными."
  - "Время в секунды: `ч * 3600 + м * 60 + float(с)`; разница × 1000 — миллисекунды."
explain: |
  В записи из проверки сервер отправил первый сегмент ответа, а через 208 мс повторил его: подтверждение не пришло вовремя. Без записи это выглядело бы просто как «иногда страница грузится на 200 мс дольше». Так и работают анализаторы вроде Wireshark: всё, что они показывают, вычисляется из тех же полей заголовков, которые вы сейчас разобрали.
````
