---
id: net-dns
number: 6
title: DNS — имена и адреса
summary: Как имя сайта превращается в IP-адрес, кто такие корневые и авторитетные серверы, типы записей, кэш и TTL, инструменты nslookup и dig, и как Docker находит контейнеры по имени сервиса. Босс — свой рекурсивный резолвер.
part: web
---

Люди запоминают имена, а сеть работает с адресами. **DNS** (Domain Name System) — огромный распределённый справочник, который переводит `example.com` в `93.184.216.34`. С него начинается почти каждый запрос, и с ним связаны любимые фразы админов: «это DNS», «подождите, пока обновится», «у меня открывается, а у вас нет». В этой главе разберём, как он устроен, и научимся его допрашивать.

# Дерево имён {#hierarchy}

## Зачем это
Записей в DNS сотни миллионов, и меняются они каждую секунду. Ни один сервер не смог бы хранить их все. DNS решает это деревом: каждый уровень знает только, кому передать вопрос дальше. Понимая дерево, легко понять, что вы покупаете у регистратора и что настраиваете у хостинга.

## Как это устроено
Имя читается **справа налево**, от общего к частному:

```text
games.example.ru.
                ^  корень (точка в конце обычно не пишут)
             ^^    зона верхнего уровня (TLD) ru
     ^^^^^^^       домен example.ru — его вы покупаете
^^^^^              поддомен, его вы создаёте сами
```

Каждый уровень — это **зона** со своими серверами:

- **Корневые серверы.** 13 имён от `a.root-servers.net` до `m.root-servers.net`, за ними больше тысячи машин по всему миру (anycast из прошлой главы). Знают только, где серверы зон верхнего уровня: `.ru`, `.com`, `.org`…
- **Серверы TLD.** Серверы `.ru` знают, какие серверы отвечают за каждый домен в зоне `.ru`. Этот список заполняет **регистратор**, когда вы покупаете домен и указываете NS-серверы.
- **Авторитетные серверы домена.** Обычно у хостинга или DNS-провайдера (Cloudflare, Яндекс Облако, REG.RU). Здесь хранятся настоящие записи: какой IP у `example.ru`, куда идёт почта и так далее.

Передача ответственности вниз по дереву называется **делегированием**: сервер `.ru` не знает IP `example.ru`, но знает, кого спросить.

````exercise
id: dns-zones
type: code
title: Путь по дереву
prompt: |
  Напишите `zones(name)`: верните список зон, через которые идёт поиск имени, от корня до самого имени. Корень обозначьте `"."`, остальные зоны — с точкой в конце. Имя может прийти с точкой в конце или без неё, в любом регистре.

  ```python
  zones("games.example.ru")
  # ['.', 'ru.', 'example.ru.', 'games.example.ru.']
  ```
starter: |
  def zones(name):
      ...
solution: |
  def zones(name):
      labels = name.lower().rstrip(".").split(".")
      result = ["."]
      for i in range(len(labels) - 1, -1, -1):
          result.append(".".join(labels[i:]) + ".")
      return result
check: |
  assert zones("games.example.ru") == [".", "ru.", "example.ru.", "games.example.ru."], f"Получили {zones('games.example.ru')}"
  assert zones("Example.COM.") == [".", "com.", "example.com."], "Регистр не важен, точка в конце не важна"
  assert zones("ru") == [".", "ru."]
  assert zones("a.b.c.d") == [".", "d.", "c.d.", "b.c.d.", "a.b.c.d."]
hints:
  - "Разбейте имя по точкам: `['games', 'example', 'ru']`. Зоны — это хвосты этого списка."
  - "`'.'.join(labels[i:])` склеивает хвост с позиции i."
explain: |
  Регистр в DNS не важен: `Example.COM` и `example.com` — одно имя. А точка в конце означает «полное имя от корня». Обычно её не пишут, но в файлах зон и в выводе `dig` она есть, и её отсутствие в файле зоны — классическая ошибка: `www.example.ru` без точки превращается в `www.example.ru.example.ru.`.
````

## Итог
- Имена читаются справа налево: корень → TLD → домен → поддомен.
- Корень знает серверы TLD, TLD знает серверы доменов, авторитетные серверы домена знают записи.
- Регистратор прописывает в TLD, какие серверы отвечают за ваш домен (делегирование).

# Как резолвер находит адрес {#resolve}

## Зачем это
Ваш компьютер не ходит по дереву сам: это делает **рекурсивный резолвер** — у провайдера, роутера или публичный вроде `1.1.1.1` и `77.88.8.8` (Яндекс). Если понимать, кто кого спрашивает и где кэш, становится ясно, почему один и тот же сайт у вас открывается, а у коллеги нет.

## Как это устроено
У запроса два вида:

- **рекурсивный** — «найди мне ответ целиком». Так спрашивает ваш компьютер у резолвера;
- **итеративный** — «скажи, что знаешь». Так резолвер спрашивает серверы дерева: каждый либо отвечает, либо отсылает ниже (referral).

Пройдите путь по шагам:

```viz
widget: sequence
title: Поиск адреса games.example.ru
actors: [Ноутбук, Резолвер 1.1.1.1, Корень, Серверы .ru, ns1.example.ru]
steps:
  - {over: Ноутбук, label: "кэш браузера и ОС пуст", note: "Сначала браузер и Windows проверяют свои кэши и файл `hosts`. Пусто — спрашиваем резолвер из настроек сети."}
  - {from: Ноутбук, to: "Резолвер 1.1.1.1", label: "games.example.ru? (рекурсивно)", note: "Один UDP-пакет на порт 53: «найди адрес целиком»."}
  - {from: "Резолвер 1.1.1.1", to: Корень, label: "games.example.ru?", note: "У резолвера тоже пусто в кэше. Адреса корневых серверов зашиты в его настройки."}
  - {from: Корень, to: "Резолвер 1.1.1.1", label: "иди в .ru", note: "Корень отвечает **referral**: список NS-серверов зоны `ru.` и их адреса. Этот ответ резолвер запомнит на двое суток."}
  - {from: "Резолвер 1.1.1.1", to: "Серверы .ru", label: "games.example.ru?", note: "Тот же вопрос, но уже серверам `.ru`."}
  - {from: "Серверы .ru", to: "Резолвер 1.1.1.1", label: "спроси ns1.example.ru", note: "Серверы `.ru` знают делегирование: за `example.ru` отвечает `ns1.example.ru` (так прописал регистратор)."}
  - {from: "Резолвер 1.1.1.1", to: ns1.example.ru, label: "games.example.ru?", note: "Наконец авторитетный сервер домена."}
  - {from: ns1.example.ru, to: "Резолвер 1.1.1.1", label: "A 93.184.216.34, TTL 300", note: "Окончательный ответ с **TTL**: его можно хранить в кэше 300 секунд."}
  - {from: "Резолвер 1.1.1.1", to: Ноутбук, label: "93.184.216.34", note: "Резолвер кэширует все ответы. Следующий вопрос про любой сайт в `.ru` пропустит корень, а повтор этого имени в ближайшие 5 минут обойдётся одним пакетом."}
```

Холодный поиск — 3–4 круга до разных серверов, 50–200 мс. Горячий из кэша резолвера — один круг, 5–20 мс. Из кэша ОС — ноль сети.

```exercise
id: resolve-order
type: order
title: Кто кого спрашивает
prompt: Расставьте по порядку шаги первого поиска имени `api.example.com`, когда все кэши пусты.
items:
  - Браузер проверяет свой кэш и кэш ОС
  - ОС отправляет вопрос резолверу из настроек сети
  - Резолвер спрашивает корневой сервер и получает адреса серверов .com
  - Резолвер спрашивает сервер .com и получает адреса серверов example.com
  - Резолвер спрашивает авторитетный сервер example.com и получает A-запись
  - Резолвер кэширует ответ на время TTL и отдаёт адрес ОС
explain: |
  Снизу вверх по кэшам, потом сверху вниз по дереву. Каждый ответ по пути кэшируется, поэтому полный путь проходят редко.
```

```callout tip
DNS ходит по UDP на порт 53 без шифрования: провайдер видит, какие сайты вы ищете, и может подменить ответ. Современные браузеры умеют **DNS over HTTPS** (DoH): тот же запрос, но внутри HTTPS на порт 443. В Windows 11 DoH включается в настройках сети для известных резолверов.
```

## Итог
- Компьютер задаёт рекурсивный вопрос резолверу, резолвер обходит дерево итеративно.
- Каждый уровень отвечает либо записью, либо ссылкой на серверы ниже.
- Кэши везде: в браузере, ОС и резолвере; холодный поиск в разы дольше горячего.

# Типы записей {#records}

## Зачем это
Настраивая домен для сайта и писем, вы будете добавлять записи руками: A для сайта, CNAME для поддоменов, MX и TXT для почты. Ошибка в TXT для почты — и письма с кодами входа уйдут в спам. Нужно понимать, что значит каждая запись.

## Как это устроено
Записи авторитетного сервера хранят в **файле зоны**. Каждая строка: имя, TTL, тип, значение.

```text
; зона example.ru
example.ru.        3600  IN  A      93.184.216.34
example.ru.        3600  IN  AAAA   2606:2800:220:1::34
www.example.ru.    3600  IN  CNAME  example.ru.
api.example.ru.     300  IN  A      93.184.216.40
example.ru.        3600  IN  MX     10 mx.mail-provider.ru.
example.ru.        3600  IN  TXT    "v=spf1 include:_spf.mail-provider.ru ~all"
example.ru.       86400  IN  NS     ns1.dns-host.ru.
example.ru.       86400  IN  NS     ns2.dns-host.ru.
```

| Тип | Что значит | Пример использования |
|---|---|---|
| `A` | IPv4-адрес имени | сайт на сервере 93.184.216.34 |
| `AAAA` | IPv6-адрес | то же для IPv6 |
| `CNAME` | «это имя — псевдоним другого» | `www` → основной домен; поддомен → CDN |
| `MX` | почтовый сервер домена (с приоритетом) | куда доставлять письма на `@example.ru` |
| `TXT` | произвольный текст | SPF, DKIM, DMARC для почты; подтверждение владения доменом |
| `NS` | серверы, отвечающие за зону | делегирование |
| `PTR` | обратная запись: IP → имя | проверка почтовых серверов |
| `SRV` | сервис, порт и хост | SIP, XMPP, иногда базы данных |

Правила, на которых чаще всего ошибаются:

- у имени с `CNAME` **не может быть других записей**. Поэтому на «голый» домен `example.ru` CNAME поставить нельзя (там есть NS и SOA). DNS-провайдеры обходят это «плоскими» записями ALIAS/ANAME;
- `CNAME` указывает на имя, а не на IP;
- для почты с сайта нужны три записи в TXT: **SPF** (кто имеет право слать письма от домена), **DKIM** (открытый ключ подписи писем), **DMARC** (что делать с письмами, не прошедшими проверку). Без них письма с кодами входа уйдут в спам.

````exercise
id: cname-chain
type: code
title: Цепочка CNAME
prompt: |
  Записи зоны заданы списком кортежей `(имя, тип, значение)`. Напишите `lookup(records, name)`: найдите IPv4-адреса имени, следуя по CNAME. Верните пару `(адреса, цепочка)`:

  - `адреса` — отсортированный список значений A-записей конечного имени (пустой, если их нет);
  - `цепочка` — список имён, по которым прошли, начиная с исходного.

  Если цепочка зациклилась, бросьте `ValueError`.

  ```python
  records = [
      ("www.example.ru", "CNAME", "example.ru"),
      ("example.ru", "A", "93.184.216.34"),
      ("example.ru", "A", "93.184.216.35"),
  ]
  lookup(records, "www.example.ru")
  # (['93.184.216.34', '93.184.216.35'], ['www.example.ru', 'example.ru'])
  ```
starter: |
  def lookup(records, name):
      ...
solution: |
  def lookup(records, name):
      chain = [name]
      while True:
          cname = [v for n, t, v in records if n == name and t == "CNAME"]
          if not cname:
              break
          name = cname[0]
          if name in chain:
              raise ValueError("цикл CNAME: " + " → ".join(chain + [name]))
          chain.append(name)
      ips = sorted(v for n, t, v in records if n == name and t == "A")
      return ips, chain
check: |
  records = [
      ("www.example.ru", "CNAME", "example.ru"),
      ("example.ru", "A", "93.184.216.35"),
      ("example.ru", "A", "93.184.216.34"),
      ("static.example.ru", "CNAME", "example.cdn.net"),
      ("example.cdn.net", "CNAME", "edge.cdn.net"),
      ("edge.cdn.net", "A", "151.101.1.1"),
      ("mail.example.ru", "MX", "10 mx.example.ru"),
      ("a.loop", "CNAME", "b.loop"),
      ("b.loop", "CNAME", "a.loop"),
  ]
  assert lookup(records, "www.example.ru") == (["93.184.216.34", "93.184.216.35"], ["www.example.ru", "example.ru"]), f"Получили {lookup(records, 'www.example.ru')}"
  assert lookup(records, "static.example.ru") == (["151.101.1.1"], ["static.example.ru", "example.cdn.net", "edge.cdn.net"]), "Цепочка из двух CNAME"
  assert lookup(records, "example.ru")[1] == ["example.ru"]
  assert lookup(records, "mail.example.ru") == ([], ["mail.example.ru"]), "MX — не A-запись"
  assert lookup(records, "nope.ru") == ([], ["nope.ru"])
  try:
      lookup(records, "a.loop")
  except ValueError:
      pass
  else:
      raise AssertionError("Цикл a.loop → b.loop → a.loop должен давать ValueError")
hints:
  - "В цикле ищите CNAME для текущего имени; нашли — переходите к целевому имени."
  - "Цикл: целевое имя уже есть в цепочке."
explain: |
  Каждый CNAME в цепочке — потенциально ещё один запрос к другому серверу, поэтому длинные цепочки (сайт → CDN → балансировщик CDN) добавляют задержку при холодном кэше. Резолверы тоже защищаются от циклов: обычно не больше 8–16 шагов.
````

```exercise
id: mail-records
type: quiz
title: Письма уходят в спам
prompt: Сайт отправляет письма с кодами входа от `noreply@example.ru` через почтовый сервис. Gmail и Яндекс кладут их в спам. Какие записи проверить первыми?
options:
  - A и AAAA домена example.ru
  - TXT-записи SPF, DKIM и DMARC
  - NS-записи у регистратора
  - CNAME для www
answer: 1
explain: |
  Почтовые сервисы проверяют, имеет ли отправитель право слать письма от домена (SPF), подписано ли письмо ключом домена (DKIM) и что говорит политика домена (DMARC). Почтовый сервис даст точные значения записей, их нужно добавить в DNS как TXT. Проверить: `nslookup -type=TXT example.ru`.
```

## Итог
- A и AAAA — адреса, CNAME — псевдоним, MX — почта, TXT — текст (SPF, DKIM, DMARC), NS — делегирование.
- У имени с CNAME не бывает других записей; на голый домен CNAME не ставят.
- Для писем с сайта обязательны SPF, DKIM и DMARC.

# Кэш и TTL {#ttl}

## Зачем это
«Поменяли IP, а у половины пользователей открывается старый сервер» — это TTL. Каждый ответ DNS хранится в кэшах столько секунд, сколько указано в записи. Чтобы переезд сервера прошёл гладко, TTL планируют заранее.

## Как это устроено
**TTL** (time to live) — число секунд в каждой записи. Резолвер, получив ответ, хранит его TTL секунд, и всё это время отвечает из кэша, не спрашивая авторитетный сервер. Отрицательный ответ «такого имени нет» (NXDOMAIN) тоже кэшируется — на время из записи SOA.

Отсюда план переезда сервера:

1. За сутки-двое (не меньше старого TTL) снизить TTL записи, например с 86400 до 300.
2. Дождаться, пока истечёт старый TTL: теперь все кэши держат запись максимум 5 минут.
3. Поменять IP. Через 5 минут почти все пользователи на новом сервере.
4. Старый сервер держать включённым ещё какое-то время: некоторые клиенты кэшируют дольше, чем велит TTL.
5. Вернуть TTL обратно.

Посмотреть свой кэш и очистить его в Windows:

```powershell
ipconfig /displaydns     # что сейчас в кэше ОС
ipconfig /flushdns       # очистить
```

```exercise
id: dns-cache
type: code
title: Кэш резолвера
prompt: |
  Напишите класс `DnsCache` с методами:

  - `put(name, value, ttl, now)` — сохранить ответ, полученный в момент `now` (в секундах) со сроком `ttl`;
  - `get(name, now)` — вернуть значение, если оно ещё живо, иначе `None`. Запись живёт, пока `now < время_получения + ttl`. Устаревшие записи удаляйте.
  - `remaining(name, now)` — сколько секунд осталось жить записи (целое, 0 если записи нет). Именно это число резолвер покажет клиенту в поле TTL.

  Время передаётся параметром, чтобы кэш было легко проверять.
starter: |
  class DnsCache:
      def __init__(self):
          self.data = {}

      def put(self, name, value, ttl, now):
          ...

      def get(self, name, now):
          ...

      def remaining(self, name, now):
          ...
solution: |
  class DnsCache:
      def __init__(self):
          self.data = {}

      def put(self, name, value, ttl, now):
          self.data[name.lower()] = (value, now + ttl)

      def get(self, name, now):
          item = self.data.get(name.lower())
          if item is None:
              return None
          value, expires = item
          if now >= expires:
              del self.data[name.lower()]
              return None
          return value

      def remaining(self, name, now):
          if self.get(name, now) is None:
              return 0
          return int(self.data[name.lower()][1] - now)
check: |
  c = DnsCache()
  c.put("example.ru", "93.184.216.34", 300, now=1000)
  assert c.get("example.ru", now=1000) == "93.184.216.34"
  assert c.get("example.ru", now=1299) == "93.184.216.34", "На 299-й секунде запись ещё жива"
  assert c.remaining("example.ru", now=1100) == 200, f"Осталось 200 секунд: {c.remaining('example.ru', now=1100)}"
  assert c.get("example.ru", now=1300) is None, "На 300-й секунде запись истекла"
  assert c.remaining("example.ru", now=1300) == 0
  assert "example.ru" not in c.data, "Устаревшую запись нужно удалить"
  c.put("api.example.ru", "10.0.0.5", 60, now=0)
  c.put("api.example.ru", "10.0.0.6", 60, now=30)
  assert c.get("api.example.ru", now=80) == "10.0.0.6", "Новый ответ заменяет старый"
  assert c.get("nope.ru", now=0) is None
hints:
  - "Храните пару (значение, момент истечения) = (value, now + ttl)."
  - "В `get` сравните `now` с моментом истечения; если истекло — удалите запись."
explain: |
  Поле TTL в ответе резолвера уменьшается: спросите одно имя дважды с паузой, и `nslookup -debug` или `dig` покажут разные TTL. По нему видно, из кэша ли ответ и когда он обновится. Заметили, что ключи переводятся в нижний регистр? В DNS `Example.RU` и `example.ru` — одно имя.
```

```exercise
id: ttl-migration
type: number
title: Когда все увидят новый адрес
prompt: У записи сайта TTL 86400 секунд. В 12:00 вы поменяли IP-адрес, не снижая TTL заранее. Через сколько часов, в худшем случае, все резолверы, которые соблюдают TTL, начнут отдавать новый адрес?
answer: 24
tolerance: 0
unit: ч
verify: |
  print(86400 // 3600)
hints:
  - Худший случай — резолвер получил старый ответ в 11:59:59.
explain: |
  86400 секунд — сутки. Резолвер, который получил ответ за секунду до смены, будет отдавать старый IP до завтрашнего полудня. Поэтому TTL снижают заранее: за время старого TTL до переезда.
```

## Итог
- Каждый ответ живёт в кэшах TTL секунд; отрицательные ответы тоже кэшируются.
- Перед переездом снижайте TTL заранее, не меньше чем за старый TTL.
- `ipconfig /displaydns` и `/flushdns` показывают и чистят кэш Windows.

# nslookup, dig и файл hosts {#dig}

## Зачем это
«Это DNS?» — проверяется за десять секунд, если знать инструменты. Можно спросить конкретный сервер, конкретный тип записи и увидеть TTL. А файл `hosts` позволяет подменить адрес имени на своём компьютере, не трогая настоящий DNS.

## Как это устроено
В Windows есть `nslookup` и командлет PowerShell `Resolve-DnsName`. В Linux и в контейнере `nicolaka/netshoot` — `dig`, самый подробный.

```powershell
nslookup example.ru                  # спросить резолвер из настроек
nslookup example.ru 1.1.1.1          # спросить конкретный сервер
nslookup -type=MX example.ru         # конкретный тип записи
Resolve-DnsName example.ru -Type A   # то же из PowerShell
```

```shell
$ dig example.ru

;; QUESTION SECTION:
;example.ru.                    IN      A

;; ANSWER SECTION:
example.ru.             287     IN      A       93.184.216.34

;; Query time: 4 msec
;; SERVER: 1.1.1.1#53(1.1.1.1) (UDP)
```

Что смотреть:

- `ANSWER SECTION` — ответ: имя, оставшийся TTL, класс, тип, значение;
- `Query time` — 0–5 мс значит ответ из кэша резолвера, 50+ мс — полный поиск;
- `status: NXDOMAIN` — имени не существует; `SERVFAIL` — резолвер не смог найти ответ (часто — сломанное делегирование);
- `dig +trace example.ru` — пройти дерево самому, от корня, как в схеме выше;
- `dig @ns1.dns-host.ru example.ru` — спросить авторитетный сервер напрямую, в обход кэшей.

**Файл hosts** (`C:\Windows\System32\drivers\etc\hosts`, в Linux `/etc/hosts`) проверяется раньше DNS. Строка `127.0.0.1 my-site.local` заставит `my-site.local` открываться на вашем компьютере. Удобно для разработки и проверки сайта на новом сервере до переключения DNS.

```exercise
id: parse-dig
type: code
title: Разобрать ответ dig
prompt: |
  Напишите `answers(output)`: по выводу `dig` верните список записей из секции `ANSWER SECTION` в виде кортежей `(имя, ttl, тип, значение)`. Имя — без точки в конце, TTL — число, значение — всё, что после типа (у MX это `"10 mx.example.ru."`). Если секции ответа нет, верните пустой список.

  Секция начинается строкой `;; ANSWER SECTION:` и кончается пустой строкой.
starter: |
  def answers(output):
      ...
solution: |
  def answers(output):
      result = []
      inside = False
      for line in output.splitlines():
          if line.startswith(";; ANSWER SECTION:"):
              inside = True
              continue
          if inside:
              if not line.strip():
                  break
              name, ttl, _cls, rtype, value = line.split(None, 4)
              result.append((name.rstrip("."), int(ttl), rtype, value.strip()))
      return result
check: |
  out = """
  ; <<>> DiG 9.18 <<>> www.example.ru
  ;; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 4242

  ;; QUESTION SECTION:
  ;www.example.ru.                IN      A

  ;; ANSWER SECTION:
  www.example.ru.         3600    IN      CNAME   example.ru.
  example.ru.             287     IN      A       93.184.216.34
  example.ru.             287     IN      A       93.184.216.35

  ;; Query time: 4 msec
  ;; SERVER: 1.1.1.1#53(1.1.1.1) (UDP)
  """
  out = "\n".join(line.strip() for line in out.splitlines())
  got = answers(out)
  assert got == [("www.example.ru", 3600, "CNAME", "example.ru."), ("example.ru", 287, "A", "93.184.216.34"), ("example.ru", 287, "A", "93.184.216.35")], f"Получили {got}"
  mx = "\n;; ANSWER SECTION:\nexample.ru.\t\t3600\tIN\tMX\t10 mx.example.ru.\n\n;; Query time: 30 msec\n"
  assert answers(mx) == [("example.ru", 3600, "MX", "10 mx.example.ru.")], f"Значение MX — вместе с приоритетом: {answers(mx)}"
  nx = ";; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 1\n\n;; QUESTION SECTION:\n;nope.ru. IN A\n"
  assert answers(nx) == []
hints:
  - "Флажок `inside`: включаем на строке `;; ANSWER SECTION:`, выходим на пустой строке."
  - "`line.split(None, 4)` разобьёт по любым пробелам не больше чем на 5 частей: всё после типа останется значением целиком."
explain: |
  `dig` создан для людей и для скриптов: `dig +short example.ru` выводит только значения, а `dig +noall +answer example.ru` — только секцию ответа. Разбирать полный вывод приходится, когда нужны TTL и типы, например в мониторинге: «предупредить, если A-запись поменялась».
```

````exercise
id: dns-lab
type: lab
title: Допросить DNS
prompt: |
  1. В PowerShell сравните ответы разных резолверов и посмотрите типы записей:
     ```powershell
     nslookup ya.ru
     nslookup ya.ru 1.1.1.1
     nslookup -type=MX ya.ru
     nslookup -type=TXT ya.ru
     ```
  2. Запустите `dig` в контейнере и пройдите дерево сами:
     ```powershell
     docker run --rm -it nicolaka/netshoot
     dig ya.ru
     dig ya.ru            # ещё раз: сравните TTL и Query time
     dig +trace ya.ru
     exit
     ```
  3. Посмотрите кэш Windows: `ipconfig /displaydns | more`.
explain: |
  В TXT у ya.ru видна запись `v=spf1 ...`: так Яндекс разрешает почтовым серверам слать письма от своего домена. Во втором запросе `dig` TTL меньше, а Query time близко к нулю: ответ из кэша. `+trace` показывает ровно схему из урока: корень → серверы `ru.` → серверы `ya.ru.` → ответ.
````

## Итог
- `nslookup` и `Resolve-DnsName` в Windows, `dig` в Linux; можно спросить конкретный сервер и тип записи.
- `NXDOMAIN` — нет имени, `SERVFAIL` — сломан поиск, маленький Query time — ответ из кэша.
- Файл `hosts` проверяется раньше DNS и годится для локальных подмен.

# DNS внутри Docker {#docker}

## Зачем это
В вашем проекте Django подключается к базе по адресу `database`, а Next.js ходит в API по `http://backend:8000`. Это работает благодаря встроенному DNS Docker. Если понимать, как он устроен, перестаёшь путаться, где писать `localhost`, где имя сервиса, а где `host.docker.internal`.

## Как это устроено
Docker Compose создаёт для проекта отдельную сеть (у вас она называется `project_default`). В каждой такой сети работает **встроенный DNS-сервер Docker** по адресу `127.0.0.11`. Он знает имена всех сервисов этой сети:

```text
database  → 172.18.0.2
redis     → 172.18.0.3
backend   → 172.18.0.4
frontend  → 172.18.0.5
```

Адреса выдаются при запуске и могут меняться после пересоздания контейнера, а имена остаются. Поэтому в настройках пишут имена. Всё, что не имя сервиса, встроенный DNS пересылает дальше, на резолвер вашего компьютера.

Три адреса, которые путают постоянно:

| Откуда | `localhost` значит | Как достучаться до backend |
|---|---|---|
| Браузер на вашем компьютере | ваш компьютер | `http://localhost:8000` (через проброс порта) |
| Контейнер frontend | **сам контейнер frontend** | `http://backend:8000` (имя сервиса) |
| Контейнер, которому нужен сервис на компьютере | сам контейнер | `http://host.docker.internal:8000` |

```exercise
id: docker-names
type: quiz
title: Два адреса одного API
prompt: "В проекте у Next.js две настройки адреса API: для браузера `http://localhost:8000`, а для запросов с сервера Next.js `API_INTERNAL_URL=http://backend:8000`. Почему нельзя обойтись одной?"
options:
  - "Это ошибка, достаточно `http://localhost:8000` для обоих"
  - "Браузер работает на компьютере и не знает имени `backend`, а внутри контейнера frontend `localhost` — это сам frontend"
  - "`backend` работает быстрее, чем `localhost`"
  - "Браузеру запрещено ходить на порт 8000 по имени"
answer: 1
explain: |
  Имя `backend` знает только встроенный DNS Docker внутри сети проекта, браузер о нём не слышал. А сервер Next.js живёт в контейнере, где `localhost:8000` — пустой порт самого frontend: будет `connection refused`. Отсюда две настройки: одна для мира снаружи, другая для соседей по сети Docker.
```

````exercise
id: docker-dns-lab
type: lab
title: DNS в сети проекта
prompt: |
  Запустите проект и откройте PowerShell в папке проекта.

  1. Спросите имя базы изнутри контейнера backend:
     ```powershell
     docker compose exec backend python -c "import socket; print(socket.gethostbyname('database'))"
     ```
  2. Посмотрите, какой DNS-сервер у контейнера:
     ```powershell
     docker compose exec backend cat /etc/resolv.conf
     ```
  3. Подключите `netshoot` к сети проекта и спросите встроенный DNS:
     ```powershell
     docker run --rm -it --network project_default nicolaka/netshoot
     dig backend
     dig database +short
     dig ya.ru +short
     exit
     ```
explain: |
  В `resolv.conf` будет `nameserver 127.0.0.11` — встроенный DNS Docker. `dig backend` вернёт адрес вида `172.18.0.x` с маленьким TTL (600 секунд). А `ya.ru` разрешается тоже: встроенный DNS переслал вопрос наружу. Если сеть называется иначе, посмотрите её имя командой `docker network ls`.
````

## Итог
- В каждой сети Compose есть DNS `127.0.0.11`, который знает имена сервисов.
- Между контейнерами обращаются по имени сервиса, из браузера — через `localhost` и проброшенный порт.
- `localhost` в контейнере — это сам контейнер; к компьютеру — `host.docker.internal`.

# Босс главы: свой резолвер {#boss}

Соберите поиск по дереву, ссылки на серверы ниже и CNAME в рекурсивный резолвер. Именно это делают `1.1.1.1` и резолвер вашего провайдера миллионы раз в секунду.

````exercise
id: boss
type: code
boss: true
title: Рекурсивный резолвер
prompt: |
  Серверы DNS заданы словарём `servers`: имя сервера → список записей `(имя, тип, значение)`. Имена без точки в конце; корневая зона — пустая строка `""`.

  Сервер отвечает на вопрос об имени `name` так (проверяйте по порядку):

  1. есть A-записи для `name` — ответ: адреса;
  2. есть CNAME для `name` — ответ: новое имя;
  3. есть NS-записи для зоны, которая **содержит** `name` (`name == зона` или `name` кончается на `"." + зона`, а корень `""` содержит всё) — ссылка: берите NS самой длинной такой зоны, значение NS — имя следующего сервера;
  4. иначе — имени нет (NXDOMAIN).

  Напишите `resolve(name, servers, root="root", limit=20)`. Начните с сервера `root`. Получили CNAME — начинайте поиск нового имени снова с корня. Верните пару `(адрес, путь)`: `адрес` — **наименьший** из адресов A-записей (как строка) или `None`, если имени нет; `путь` — список серверов в порядке опроса. Если опросов стало больше `limit` (цикл или слишком длинная цепочка), верните `(None, путь)`.

  ```python
  servers = {
      "root": [("ru", "NS", "ru-ns"), ("com", "NS", "com-ns")],
      "ru-ns": [("example.ru", "NS", "ns1.example.ru")],
      "ns1.example.ru": [
          ("example.ru", "A", "93.184.216.34"),
          ("www.example.ru", "CNAME", "example.ru"),
      ],
      "com-ns": [],
  }
  resolve("example.ru", servers)
  # ('93.184.216.34', ['root', 'ru-ns', 'ns1.example.ru'])
  resolve("www.example.ru", servers)
  # ('93.184.216.34', ['root', 'ru-ns', 'ns1.example.ru', 'root', 'ru-ns', 'ns1.example.ru'])
  ```
starter: |
  def resolve(name, servers, root="root", limit=20):
      ...
solution: |
  import ipaddress

  def contains(zone, name):
      return zone == "" or name == zone or name.endswith("." + zone)

  def ask(records, name):
      a = [v for n, t, v in records if n == name and t == "A"]
      if a:
          return "A", min(a, key=ipaddress.ip_address)
      cname = [v for n, t, v in records if n == name and t == "CNAME"]
      if cname:
          return "CNAME", cname[0]
      ns = [(n, v) for n, t, v in records if t == "NS" and contains(n, name)]
      if ns:
          return "NS", max(ns, key=lambda z: len(z[0]))[1]
      return "NX", None

  def resolve(name, servers, root="root", limit=20):
      path = []
      server = root
      while len(path) < limit:
          path.append(server)
          kind, value = ask(servers.get(server, []), name)
          if kind == "A":
              return value, path
          if kind == "CNAME":
              name, server = value, root
          elif kind == "NS":
              server = value
          else:
              return None, path
      return None, path
check: |
  servers = {
      "root": [("ru", "NS", "ru-ns"), ("com", "NS", "com-ns")],
      "ru-ns": [("example.ru", "NS", "ns1.example.ru"), ("shop.ru", "NS", "ns.shop.ru")],
      "ns1.example.ru": [
          ("example.ru", "A", "93.184.216.34"),
          ("www.example.ru", "CNAME", "example.ru"),
          ("api.example.ru", "A", "93.184.216.40"),
          ("api.example.ru", "A", "93.184.216.9"),
          ("static.example.ru", "CNAME", "example.cdn.com"),
          ("eu.example.ru", "NS", "ns-eu.example.ru"),
          ("loop.example.ru", "CNAME", "loop.example.ru"),
      ],
      "ns-eu.example.ru": [("app.eu.example.ru", "A", "10.1.2.3")],
      "com-ns": [("cdn.com", "NS", "ns.cdn.com")],
      "ns.cdn.com": [("example.cdn.com", "A", "151.101.1.1")],
      "ns.shop.ru": [],
  }
  assert resolve("example.ru", servers) == ("93.184.216.34", ["root", "ru-ns", "ns1.example.ru"]), f"Получили {resolve('example.ru', servers)}"
  assert resolve("www.example.ru", servers) == ("93.184.216.34", ["root", "ru-ns", "ns1.example.ru", "root", "ru-ns", "ns1.example.ru"]), "CNAME: заново с корня"
  ip, path = resolve("api.example.ru", servers)
  assert ip == "93.184.216.9", f"Наименьший адрес: 93.184.216.9 меньше 93.184.216.40 как адрес, а не как строка. Получили {ip}"
  assert resolve("static.example.ru", servers) == ("151.101.1.1", ["root", "ru-ns", "ns1.example.ru", "root", "com-ns", "ns.cdn.com"]), f"CNAME в другую зону: {resolve('static.example.ru', servers)}"
  assert resolve("app.eu.example.ru", servers) == ("10.1.2.3", ["root", "ru-ns", "ns1.example.ru", "ns-eu.example.ru"]), "Делегирование поддомена на свой сервер"
  assert resolve("nope.shop.ru", servers) == (None, ["root", "ru-ns", "ns.shop.ru"]), "NXDOMAIN от авторитетного сервера"
  assert resolve("example.org", servers) == (None, ["root"]), "Зоны org нет даже в корне"
  ip, path = resolve("loop.example.ru", servers, limit=10)
  assert ip is None and len(path) == 10, f"Цикл CNAME: остановиться после 10 опросов, получили {len(path)}"
  assert resolve("notexample.ru", {"root": [("example.ru", "NS", "x")], "x": [("notexample.ru", "A", "1.1.1.1")]}) == (None, ["root"]), "notexample.ru не входит в зону example.ru: проверяйте точку"
hints:
  - "Разбейте задачу: `ask(records, name)` возвращает вид ответа (A, CNAME, NS, NX) и значение; `resolve` крутит цикл."
  - "Зона содержит имя, если `zone == ''`, или `name == zone`, или `name.endswith('.' + zone)`. Без точки `notexample.ru` случайно попадёт в `example.ru`."
  - "Наименьший адрес: `min(addresses, key=ipaddress.ip_address)` — сравнение как чисел, а не строк."
explain: |
  Настоящий резолвер делает то же самое и ещё кэширует каждый ответ, включая ссылки: после первого запроса к `.ru` он больше не спрашивает корень двое суток. Добавьте в свою версию `DnsCache` из урока про TTL — и получится почти настоящий кэширующий резолвер. А сравнение адресов как чисел — та же ловушка, что с сортировкой версий: как строки `"93.184.216.40" < "93.184.216.9"`.
````
