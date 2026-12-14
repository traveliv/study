---
id: hl-limits
number: 9
title: Ограничение нагрузки
summary: Зачем и по какому ключу ограничивать запросы, ответ 429 и Retry-After, алгоритмы — фиксированное и скользящее окно, корзина токенов, GCRA. Лимиты в Redis без гонок, сброс нагрузки при перегрузке и обратное давление. Босс — лимитер запросов кода для входа по почте и по IP.
part: survive
---

Любой сервис имеет предел. Вопрос не в том, наступит ли перегрузка, а в том, что сервис будет делать, когда она наступит: обслуживать всех медленно и в итоге никого, или честно отказывать лишним и быстро обслуживать остальных. В этой главе — как ограничивать частоту запросов, как считать лимиты на нескольких серверах и как отказывать так, чтобы система осталась живой.

# Зачем ограничивать {#why}

## Зачем это
Лимиты защищают от трёх разных бед: от злоупотреблений (перебор паролей, рассылка писем на чужие адреса), от шумного соседа (один клиент съедает всё) и от перегрузки (запросов больше, чем сервер способен обработать). Плюс деньги: каждое письмо и каждое СМС стоят денег и репутации почтового домена.

## Как это устроено
Где ставят лимиты:

- **на входе**: nginx `limit_req`, CDN и защита от DDoS — грубые лимиты по IP, дешёвые, срабатывают до приложения;
- **в шлюзе API**: лимиты по ключу API и тарифу;
- **в приложении**: лимиты со смыслом — «не больше 10 кодов в час на почту»;
- **на исходящих вызовах**: не превышать лимиты чужого API (платёжная система, почтовый сервис).

По какому ключу считать:

| ключ | плюсы | подвохи |
|---|---|---|
| IP-адрес | работает до входа | за одним IP сидит офис или мобильный оператор (NAT); у атакующего много IP; за прокси `REMOTE_ADDR` — адрес прокси, настоящий берут из `X-Forwarded-For` от доверенного прокси |
| почта или аккаунт | точно и справедливо | атакующий перебирает разные почты |
| ключ API | удобно для тарифов | только для API с ключами |

Поэтому важные операции ограничивают сразу по нескольким ключам. Отказ по лимиту — ответ `429 Too Many Requests` с заголовком `Retry-After: <секунд>`, чтобы клиент знал, когда повторить.

Лимиты в нашем проекте (`config/settings.py` и `accounts/services.py`):

| что | лимит | как считается |
|---|---|---|
| код на почту | не чаще раза в 60 с, 10 в час, 30 в сутки | по записям кодов в базе |
| неверный пароль | 10 за 15 минут на почту | счётчик в Redis |
| вход в админку | 5 неудач за 15 минут на почту и на IP | счётчики в Redis |

Ответ 429 с `Retry-After` собирается в одном месте, в `config/api.py`.

```exercise
id: code-gap
type: quiz
title: Что остаётся открытым
prompt: Представьте сервис, где запрос кода для входа ограничен только по адресу почты — 60 секунд, 10 в час, 30 в сутки. Какую атаку эти лимиты не останавливают?
options:
  - Перебор шестизначного кода для одной почты
  - Запросы кодов с одного IP на тысячи разных адресов, то есть рассылка писем незнакомым людям от имени сайта
  - Повторную отправку кода одной маме каждые 10 секунд
  - Вход по чужому паролю
answer: 1
explain: |
  Каждый адрес по отдельности укладывается в лимит, а все вместе дают тысячи писем: деньги за отправку, жалобы на спам и риск, что почтовые сервисы начнут отправлять письма сайта в спам. Перебор кода закрыт другим лимитом (5 попыток на код, 20 неверных кодов в сутки), повторы для одной мамы — паузой в 60 секунд. Закрывают такую дыру лимитом по IP (с учётом прокси), а при массовой атаке — капчей. Такой лимитер вы напишете в боссе этой главы.
```

````exercise
id: limits-lab
type: lab
title: Счётчик неудачных входов в Redis
prompt: |
  Запустите проект. Изобразим десять неудачных входов по паролю для несуществующей почты, вызвав функции сервиса напрямую:

  ```powershell
  docker compose exec backend python manage.py shell -c "from accounts import services as s; [s.register_password_failure('lab@example.com') for _ in range(10)]; s.check_password_throttle('lab@example.com')"
  ```

  Посмотрите, что лежит в Redis (кэш Django — база номер 1):

  ```powershell
  docker compose exec redis redis-cli -n 1 KEYS "*password-failures*"
  docker compose exec redis redis-cli -n 1 GET ":1:password-failures:lab@example.com"
  docker compose exec redis redis-cli -n 1 TTL ":1:password-failures:lab@example.com"
  docker compose exec redis redis-cli -n 1 DEL ":1:password-failures:lab@example.com"
  ```
explain: |
  Первая команда закончится ошибкой `AuthError` «Слишком много попыток» — это и есть лимит, сайт превратит её в ответ 429. В Redis лежит ключ `:1:password-failures:lab@example.com` (Django добавляет префикс и номер версии `:1:`) со значением 10 и сроком жизни меньше 900 секунд. Срок отсчитывается от **первой** неудачи: это фиксированное окно, которое начинается с первого события. Последняя команда удаляет ключ, чтобы не мешать.
````

## Итог
- Лимиты защищают от злоупотреблений, шумных соседей, перегрузки и лишних расходов.
- Важное ограничивают по нескольким ключам: аккаунт, IP, ключ API.
- Отказ — 429 с `Retry-After`.

# Алгоритмы лимитов {#algorithms}

## Зачем это
«Не больше 100 запросов в минуту» можно понимать по-разному. За любые 60 секунд? За календарную минуту? В среднем, но с разрешённым всплеском? От ответа зависят и честность лимита, и сколько памяти он стоит.

## Как это устроено
- **Фиксированное окно** (fixed window): счётчик на каждую календарную минуту. Один ключ и одно число. Подвох — **стык окон**: 100 запросов в 12:00:59 и ещё 100 в 12:01:00 — двести запросов за две секунды, и оба окна довольны.
- **Скользящий журнал** (sliding log): храним моменты всех принятых запросов, считаем те, что попали в последние 60 секунд. Точно, но памяти столько, сколько запросов в окне.
- **Скользящее окно со счётчиками** (sliding window counter): два счётчика — текущей и прошлой минуты — и оценка по ним. Почти точно и дёшево, о нём следующий урок.
- **Корзина токенов** (token bucket): в корзине до `capacity` токенов, они добавляются со скоростью `rate` в секунду, каждый запрос забирает токен. Разрешает всплеск до `capacity`, а в среднем — не больше `rate`. Это самый популярный алгоритм: его используют nginx, AWS, Stripe.
- **Дырявое ведро** (leaky bucket): запросы встают в очередь и вытекают с постоянной скоростью. Сглаживает поток, но добавляет ожидание.

```viz
widget: ratelimit
title: Три алгоритма на одном потоке
algorithm: fixed
algorithms: [fixed, sliding, token]
pattern: boundary
limit: 10
window: 1
seconds: 12
```

Выберите поток «на стыке окон» и сравните фиксированное окно со скользящим: у фиксированного в одну секунду проходит вдвое больше лимита. Потом включите корзину токенов и поток всплесков.

```exercise
id: boundary-burst
type: number
title: Стык окон
prompt: Лимит — 100 запросов в календарную минуту (фиксированное окно). Какое наибольшее число запросов может пройти за какие-нибудь 2 секунды подряд?
answer: 200
tolerance: 0
unit: запросов
verify: |
  window_end = [59.0 + i * 0.01 for i in range(100)]      # конец минуты
  window_start = [60.0 + i * 0.01 for i in range(100)]    # начало следующей
  passed = {}
  for t in window_end + window_start:
      w = int(t // 60)
      passed[w] = passed.get(w, 0) + 1
  print(sum(min(v, 100) for v in passed.values()))
explain: |
  Сто в последнюю секунду одной минуты и сто в первую секунду следующей. Для защиты от перебора пароля это неважно, а для защиты сервера от перегрузки — вдвое больше, чем вы рассчитывали. Скользящее окно и корзина токенов такого не допускают.
```

````exercise
id: token-bucket
type: code
title: Корзина токенов
prompt: |
  Напишите класс `TokenBucket(rate, capacity)`:

  - в начале корзина полная: `capacity` токенов;
  - `allow(now)` сначала добавляет токены за время с прошлого вызова: `(now - last) * rate`, но не больше `capacity`; затем, если токенов не меньше 1, забирает один и возвращает `True`, иначе `False`.

  ```python
  b = TokenBucket(rate=2, capacity=5)
  [b.allow(0) for _ in range(7)]     # пять True, затем два False
  b.allow(0.5)                       # True: за полсекунды набежал один токен
  ```

  Токены не нужно добавлять по таймеру: достаточно пересчитывать их при каждом запросе.
starter: |
  class TokenBucket:
      def __init__(self, rate, capacity):
          self.rate = rate
          self.capacity = capacity
          self.tokens = capacity
          self.last = None

      def allow(self, now):
          if self.tokens >= 1:
              self.tokens -= 1
              return True
          return False
solution: |
  class TokenBucket:
      def __init__(self, rate, capacity):
          self.rate = rate
          self.capacity = capacity
          self.tokens = capacity
          self.last = None

      def allow(self, now):
          if self.last is not None:
              self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)
          self.last = now
          if self.tokens >= 1:
              self.tokens -= 1
              return True
          return False
check: |
  import random
  b = TokenBucket(rate=2, capacity=5)
  assert [b.allow(0) for _ in range(7)] == [True] * 5 + [False] * 2
  assert b.allow(0.5) is True and b.allow(0.5) is False, "За полсекунды при rate=2 набегает один токен"
  assert b.allow(100) is True and b.tokens <= 4 + 1e-9, "Токенов не может стать больше capacity"
  rnd = random.Random(2)
  b = TokenBucket(rate=10, capacity=20)
  t, times = 0.0, []
  while t < 60:
      t += rnd.expovariate(40)
      times.append(t)
  ok = [x for x in times if b.allow(x)]
  assert 600 <= len(ok) <= 621, f"За 60 секунд при rate=10 и capacity=20 пройдёт не больше 620 запросов: прошло {len(ok)}"
  j = 0
  for i, x in enumerate(ok):
      while ok[j] <= x - 1:
          j += 1
      assert i - j + 1 <= 30 + 1, "За любую секунду — не больше capacity + rate"
  print(f"пришло {len(times)}, пропущено {len(ok)}")
hints:
  - "Если `self.last` не `None`, добавьте `(now - self.last) * self.rate` токенов и обрежьте сверху: `min(self.capacity, ...)`."
  - "Не забудьте запомнить `self.last = now` до проверки токенов."
explain: |
  Корзина хранит два числа на клиента: токены и время последнего пересчёта. Поэтому её легко держать в Redis для миллионов ключей. Ёмкость отвечает за допустимый всплеск (открыть страницу, которая сразу делает десять запросов к API), скорость — за среднюю нагрузку. В nginx это `limit_req zone=… rate=10r/s burst=20 nodelay`: `rate` — скорость, `burst` — ёмкость.
````

## Итог
- Фиксированное окно просто, но на стыке окон пропускает вдвое больше лимита.
- Скользящий журнал точен, но хранит каждый запрос.
- Корзина токенов: средняя скорость плюс разрешённый всплеск, два числа на клиента.

# Скользящее окно и GCRA {#sliding}

## Зачем это
Скользящий журнал честен, но для API с тысячами запросов в минуту хранить каждый момент дорого. Есть два приёма, которые дают почти ту же точность за два числа на клиента: скользящее окно со счётчиками и алгоритм GCRA.

## Как это устроено
**Скользящее окно со счётчиками**: храним число запросов в текущем окне `cur` и в прошлом `prev`. Считаем, что прошлые запросы шли равномерно, и берём из прошлого окна ту долю, которая ещё попадает в последние 60 секунд:

```text
оценка = prev × (1 − прошло_от_начала_текущего_окна / окно) + cur
```

Если оценка уже достигла лимита — отказ. Так считает, например, Cloudflare.

**GCRA** (generic cell rate algorithm) — та же корзина токенов, но записанная через одно число: **теоретическое время прихода** `tat`. Запросы идут с интервалом `T = 1 / rate`, допустимый всплеск — `τ = (capacity − 1) × T`:

```text
tat = max(tat, now)
если now < tat − τ: отказ, повторить через tat − τ − now
иначе: принять, tat = tat + T
```

Смысл: `tat` — момент, когда корзина снова была бы полной, если бы запросов больше не было. Хранится одно число, а на отказ сразу известен `Retry-After`. GCRA используют модуль `redis-cell` и многие шлюзы API.

```python
T, tau = 30, (20 - 1) * 30         # раз в 30 с, всплеск до 20
tat = 0
for now in [0] * 22 + [30, 31]:
    tat = max(tat, now)
    if now < tat - tau:
        print(f"t={now}: отказ, повторить через {tat - tau - now} с")
    else:
        tat += T
print("tat =", tat)
```

````exercise
id: sliding-counter
type: code
title: Скользящее окно со счётчиками
prompt: |
  Напишите класс `SlidingCounter(limit, window)` с методом `allow(now)`:

  - начало текущего окна: `start = now // window * window`;
  - когда окно сменилось, текущий счётчик становится прошлым (`prev = cur`), но только если новое окно идёт **сразу** за старым; если прошло больше окна — `prev = 0`. Затем `cur = 0`;
  - оценка `prev * (1 - (now - start) / window) + cur`; если она не меньше `limit` — `False`, иначе `cur += 1` и `True`.

  ```python
  s = SlidingCounter(10, 60)
  sum(s.allow(50) for _ in range(12))    # 10
  sum(s.allow(70) for _ in range(12))    # 2: от прошлого окна ещё учитывается 10 × 5/6
  ```
starter: |
  class SlidingCounter:
      def __init__(self, limit, window):
          self.limit = limit
          self.window = window
          self.cur_start = 0
          self.cur = 0
          self.prev = 0

      def allow(self, now):
          start = now // self.window * self.window
          if start != self.cur_start:
              self.cur = 0
              self.cur_start = start
          if self.cur >= self.limit:
              return False
          self.cur += 1
          return True
solution: |
  class SlidingCounter:
      def __init__(self, limit, window):
          self.limit = limit
          self.window = window
          self.cur_start = 0
          self.cur = 0
          self.prev = 0

      def allow(self, now):
          start = now // self.window * self.window
          if start != self.cur_start:
              self.prev = self.cur if start - self.cur_start == self.window else 0
              self.cur = 0
              self.cur_start = start
          estimate = self.prev * (1 - (now - start) / self.window) + self.cur
          if estimate >= self.limit:
              return False
          self.cur += 1
          return True
check: |
  import random
  from collections import deque
  s = SlidingCounter(10, 60)
  assert sum(s.allow(50) for _ in range(12)) == 10
  assert sum(s.allow(70) for _ in range(12)) == 2, "От прошлого окна должна учитываться доля 5/6"
  assert sum(s.allow(200) for _ in range(12)) == 10, "Если прошло больше окна, прошлое не учитывается"
  s = SlidingCounter(100, 60)
  burst = [59.5 + i * 0.004 for i in range(100)] + [60.0 + i * 0.004 for i in range(100)]
  got = [s.allow(t) for t in burst]
  assert sum(got) <= 102, f"На стыке окон прошло {sum(got)} из 200: скользящее окно должно это остановить"

  def exact(times, limit, window):
      log, out = deque(), []
      for t in times:
          while log and log[0] <= t - window:
              log.popleft()
          if len(log) < limit:
              log.append(t)
              out.append(True)
          else:
              out.append(False)
      return out

  rnd = random.Random(0)
  times = sorted(rnd.uniform(0, 3600) for _ in range(20_000))
  s = SlidingCounter(100, 60)
  approx = [s.allow(t) for t in times]
  ok = [t for t, a in zip(times, approx) if a]
  j = peak = 0
  for i, t in enumerate(ok):
      while ok[j] <= t - 60:
          j += 1
      peak = max(peak, i - j + 1)
  print(f"пропущено {len(ok)}, точный журнал пропустил бы {sum(exact(times, 100, 60))}; больше всего за 60 с: {peak}")
  assert peak <= 110, "За любые 60 секунд — не намного больше лимита"
hints:
  - "При смене окна: `self.prev = self.cur if start - self.cur_start == self.window else 0`, затем обнулите `cur` и запомните `cur_start`."
  - "Оценка: `self.prev * (1 - (now - start) / self.window) + self.cur`. Сравнивайте её с лимитом до того, как прибавить запрос."
explain: |
  За час под нагрузкой втрое выше лимита скользящее окно со счётчиками пропустило почти ровно столько же, сколько точный журнал, а в худшие 60 секунд вышло на несколько процентов больше лимита — против двукратного превышения у фиксированного окна. При этом на клиента хранятся два числа. Для лимитов «на защиту сервера» такой точности хватает с запасом.
````

## Итог
- Скользящее окно со счётчиками: два числа и оценка по доле прошлого окна.
- GCRA — корзина токенов через одно время `tat`; отказ сразу даёт `Retry-After`.
- Оба приёма дешёвые и почти точные.

# Лимиты на нескольких серверах {#redis}

## Зачем это
Счётчик в памяти процесса не работает, когда процессов много: у каждого экземпляра свой счётчик, и реальный лимит умножается на число экземпляров (а перезапуск его обнуляет). Общий счётчик держат в Redis — и тут появляются гонки.

## Как это устроено
Наивный лимит в Redis:

```text
n = INCR key
если n == 1: EXPIRE key 60
если n > limit: отказ
```

Подвох: процесс может упасть между `INCR` и `EXPIRE`. Тогда у ключа не будет срока жизни, и клиент окажется заблокирован навсегда. Варианты без гонки:

- сначала `SET key 0 EX 60 NX` (создать со сроком, только если ключа нет), потом `INCR` — `INCR` не сбрасывает срок жизни. В Django это `cache.add(key, 1, timeout)` и затем `cache.incr(key)` — именно так сделано в нашем проекте (`register_password_failure`). Если ключ успел истечь между `add` и `incr`, `incr` бросит `ValueError`, и код кладёт ключ заново;
- **Lua-скрипт** (`EVAL`): Redis выполняет его целиком, без вмешательства других команд. Так пишут корзину токенов и GCRA: прочитать, посчитать, записать — атомарно;
- `MULTI`/`EXEC` для простых последовательностей.

Ещё приёмы:

- **локальный лимит + общий**: каждый экземпляр сначала отсекает явный перебор у себя в памяти, а в Redis идёт только то, что прошло; Redis не становится узким местом;
- **лимит недоступен — что делать?** Если Redis упал, лимит либо пропускает всё (fail open: сайт работает, защиты нет), либо отказывает всем (fail closed: защита есть, сайта нет). Для входа по паролю разумно закрываться, для просмотра игр — открываться.

```exercise
id: incr-race
type: quiz
title: Заблокирован навсегда
prompt: |
  Лимит написан так: `n = r.incr(key)`, затем `if n == 1: r.expire(key, 60)`. Мама жалуется, что её не пускает уже третий день, хотя лимит «10 в минуту». Что, скорее всего, произошло?
options:
  - Redis потерял данные при перезапуске
  - Процесс упал или получил ошибку между INCR и EXPIRE, и ключ остался без срока жизни
  - У мамы неправильно настроены часы
  - INCR сбрасывает срок жизни ключа при каждом вызове
answer: 1
explain: |
  Ключ без срока живёт вечно и продолжает расти. `TTL key` вернёт −1 — так это и находят. `INCR`, наоборот, срок жизни сохраняет. Исправление — создавать ключ сразу со сроком (`SET … EX … NX` или `cache.add`) или делать всё одним Lua-скриптом.
```

## Итог
- Лимит в памяти процесса умножается на число экземпляров; общий счётчик — в Redis.
- `INCR` + `EXPIRE` отдельными командами — гонка; создавайте ключ со сроком или пишите Lua.
- Решите заранее, что делает лимит, когда Redis недоступен: пропускает или отказывает.

# Сброс нагрузки и обратное давление {#shedding}

## Зачем это
Лимиты по клиентам не спасают, когда честных запросов просто больше, чем сервер может обработать: вечер после рассылки, упоминание в большом блоге. Тогда важно не пытаться обслужить всех. Сервер, который принимает всё, отвечает всем с опозданием, клиенты уходят по таймауту, а сервер продолжает работать на тех, кто уже ушёл. Полезная работа падает до нуля, хотя загрузка процессора — сто процентов.

## Как это устроено
**Сброс нагрузки** (load shedding): отказывать сразу и дёшево (503 или 429), как только видно, что запрос не успеет:

- по длине очереди или по времени ожидания в ней: «если запрос ждал дольше 500 мс, отбросить»;
- по приоритету: при перегрузке сначала отказываем фоновым и второстепенным запросам (рекомендации, счётчики), платежи и вход обслуживаем до последнего;
- по дедлайну клиента: если клиент передал «мне нужен ответ за 2 секунды», а очередь — 3 секунды, работать бессмысленно.

**Обратное давление** (backpressure): очередь между частями системы должна быть **ограниченной**. Когда она заполнена, производитель замедляется или получает отказ, а не складывает задачи до исчерпания памяти. У Celery с Redis очередь по умолчанию не ограничена: при медленных воркерах она растёт в памяти Redis, пока Redis не начнёт отказывать всем, включая кэш и лимиты.

```viz
widget: queue
title: Когда поток больше мощности
rate: 12
service: 100
workers: 1
seconds: 30
maxRate: 20
```

Поставьте поток выше 10 запросов в секунду: очередь растёт без предела, и время ответа растёт вместе с ней.

````exercise
id: goodput
type: code
title: Полезная работа под перегрузкой
prompt: |
  Один сервер обслуживает запросы по очереди, каждый за `service` секунд. Клиент ждёт ответа не дольше `timeout`: ответ, пришедший позже, бесполезен. Напишите `goodput(arrivals, service, timeout, shed)` — пару `(полезных, обслуженных)`:

  - запрос начинают обслуживать в `max(приход, момент освобождения сервера)`;
  - при `shed=True`: если запрос уже не успеет (`начало + service − приход > timeout`), сервер отказывает сразу и время на него не тратит;
  - полезный — обслуженный запрос, для которого `конец − приход ≤ timeout`.
starter: |
  def goodput(arrivals, service, timeout, shed):
      free = 0.0
      useful = served = 0
      for t in arrivals:
          ...
      return useful, served
solution: |
  def goodput(arrivals, service, timeout, shed):
      free = 0.0
      useful = served = 0
      for t in arrivals:
          start = max(t, free)
          if shed and start + service - t > timeout:
              continue
          free = start + service
          served += 1
          if free - t <= timeout:
              useful += 1
      return useful, served
check: |
  import random
  assert goodput([0, 0, 0], 1.0, 1.5, False) == (1, 3)
  assert goodput([0, 0, 0], 1.0, 1.5, True) == (1, 1)
  assert goodput([0, 1, 2], 1.0, 1.0, False) == (3, 3)
  rnd = random.Random(1)

  def stream(rate, seconds=60):
      out, t = [], 0.0
      while True:
          t += rnd.expovariate(rate)
          if t >= seconds:
              return out
          out.append(t)

  normal = stream(80)
  assert goodput(normal, 0.01, 2.0, False) == goodput(normal, 0.01, 2.0, True), "Без перегрузки сброс ничего не меняет"
  peak = stream(120)
  u1, s1 = goodput(peak, 0.01, 2.0, False)
  u2, s2 = goodput(peak, 0.01, 2.0, True)
  print(f"поток 120/с при мощности 100/с: без сброса полезных {u1} из {s1} обслуженных, со сбросом {u2} из {s2}")
  assert u1 < 2000 and u2 > 5500 and u2 == s2
hints:
  - "Начало: `start = max(t, free)`. При `shed` и `start + service - t > timeout` — `continue`."
  - "Иначе сервер занят до `free = start + service`, `served += 1`; полезен, если `free - t <= timeout`."
explain: |
  Поток всего на 20 % выше мощности. Без сброса очередь растёт на 20 запросов в секунду, через 10 секунд ожидание превышает таймаут, и дальше сервер, загруженный на сто процентов, делает только бесполезную работу: из 7 200 ответов полезна примерно шестая часть. Со сбросом сервер отказывает лишним сразу и всё время работает на тех, кто ещё ждёт: полезных ответов в пять с лишним раз больше. Это главный аргумент за ограниченные очереди и ранний отказ.
````

## Итог
- Под перегрузкой сервер, принимающий всё, делает бесполезную работу для ушедших клиентов.
- Сброс нагрузки: отказывать рано и дёшево — по длине очереди, времени ожидания, приоритету, дедлайну.
- Очереди между частями системы должны быть ограничены: это обратное давление.

# Босс главы: лимитер кодов для входа {#boss}

Напишем лимитер для сервиса из первого урока: лимиты по почте плюс лимит по IP, честный `Retry-After` и никаких лишних списаний.

````exercise
id: boss
type: code
boss: true
title: Лимитер запросов кода
prompt: |
  Напишите класс `CodeLimiter(cooldown=60, per_hour=10, ip_capacity=20, ip_interval=30)` с методом `request(email, ip, now)`, который возвращает `(разрешено, причина, retry_after)`. Проверки по порядку, первая сработавшая даёт ответ:

  1. `"cooldown"`: последний **принятый** запрос этой почты был меньше `cooldown` секунд назад. `retry_after = ceil(последний + cooldown − now)`.
  2. `"hour"`: принятых запросов этой почты за последний час (моменты `t`, для которых `now − t < 3600`) уже `per_hour`. `retry_after = ceil(самый_старый_из_них + 3600 − now)`.
  3. `"ip"`: лимит IP по GCRA с `T = ip_interval` и `τ = (ip_capacity − 1) × T`. Для нового IP `tat = now`. Если `now < max(tat, now) − τ` — отказ, `retry_after = ceil(max(tat, now) − τ − now)`.

  Если все проверки прошли: запомните момент для почты, сдвиньте `tat` IP на `max(tat, now) + T` и верните `(True, None, 0)`. **Отказ ничего не списывает**: ни момент почты, ни лимит IP.

  Храните моменты почты так, чтобы старые (за пределами часа) выбрасывались: при атаке адресов будут миллионы.
starter: |
  import math
  from collections import deque

  class CodeLimiter:
      def __init__(self, cooldown=60, per_hour=10, ip_capacity=20, ip_interval=30):
          self.cooldown = cooldown
          self.per_hour = per_hour
          self.interval = ip_interval
          self.tau = (ip_capacity - 1) * ip_interval
          self.sent = {}     # почта -> deque моментов принятых запросов
          self.tat = {}      # ip -> теоретическое время прихода

      def request(self, email, ip, now):
          return True, None, 0
solution: |
  import math
  from collections import deque

  class CodeLimiter:
      def __init__(self, cooldown=60, per_hour=10, ip_capacity=20, ip_interval=30):
          self.cooldown = cooldown
          self.per_hour = per_hour
          self.interval = ip_interval
          self.tau = (ip_capacity - 1) * ip_interval
          self.sent = {}
          self.tat = {}

      def request(self, email, ip, now):
          log = self.sent.setdefault(email, deque())
          while log and now - log[0] >= 3600:
              log.popleft()
          if log and now - log[-1] < self.cooldown:
              return False, "cooldown", math.ceil(log[-1] + self.cooldown - now)
          if len(log) >= self.per_hour:
              return False, "hour", math.ceil(log[0] + 3600 - now)
          tat = max(self.tat.get(ip, now), now)
          if now < tat - self.tau:
              return False, "ip", math.ceil(tat - self.tau - now)
          self.tat[ip] = tat + self.interval
          log.append(now)
          return True, None, 0
check: |
  import math
  import random
  from collections import deque

  lim = CodeLimiter()
  assert lim.request("a@x.ru", "1.1.1.1", 0) == (True, None, 0)
  assert lim.request("a@x.ru", "1.1.1.1", 15) == (False, "cooldown", 45), "Повтор через 15 секунд: ждать ещё 45"
  assert lim.request("a@x.ru", "1.1.1.1", 60) == (True, None, 0), "Через 60 секунд можно"

  lim = CodeLimiter()
  for i in range(10):
      assert lim.request("m@x.ru", f"10.0.0.{i}", i * 61)[0]
  assert lim.request("m@x.ru", "10.0.1.1", 610) == (False, "hour", 2990), "Одиннадцатый за час: ждать, пока первый выйдет из часа"
  assert lim.request("m@x.ru", "10.0.1.1", 3600) == (True, None, 0), "Через час от первого запроса — снова можно"

  lim = CodeLimiter()
  res = [lim.request(f"u{i}@x.ru", "6.6.6.6", 0) for i in range(25)]
  assert sum(r[0] for r in res) == 20, f"С одного IP разом — не больше 20, прошло {sum(r[0] for r in res)}"
  assert res[20] == (False, "ip", 30)
  assert lim.request("v@x.ru", "6.6.6.6", 29) == (False, "ip", 1)
  assert lim.request("v@x.ru", "6.6.6.6", 30) == (True, None, 0), "Через 30 секунд у IP появляется ещё одна попытка"
  assert lim.request("w@x.ru", "6.6.6.6", 31) == (False, "ip", 29)

  lim = CodeLimiter()
  lim.request("a@x.ru", "1.1.1.1", 0)
  for k in range(30):
      lim.request("a@x.ru", "1.1.1.1", 1 + k)
  assert lim.request("b@x.ru", "1.1.1.1", 31) == (True, None, 0), "Отказы по cooldown не должны тратить лимит IP"
  assert lim.request("a@x.ru", "2.2.2.2", 59)[1] == "cooldown", "Отказ не должен записывать момент для почты"
  assert lim.request("a@x.ru", "2.2.2.2", 60)[0]

  class Ref:
      def __init__(self):
          self.sent, self.tat = {}, {}
      def request(self, email, ip, now):
          log = [t for t in self.sent.get(email, []) if now - t < 3600]
          self.sent[email] = log
          if log and now - log[-1] < 60:
              return False, "cooldown", math.ceil(log[-1] + 60 - now)
          if len(log) >= 10:
              return False, "hour", math.ceil(log[0] + 3600 - now)
          tat = max(self.tat.get(ip, now), now)
          if now < tat - 570:
              return False, "ip", math.ceil(tat - 570 - now)
          self.tat[ip] = tat + 30
          log.append(now)
          return True, None, 0

  rnd = random.Random(8)
  lim, ref = CodeLimiter(), Ref()
  now = 0
  for step in range(6000):
      now += rnd.choice([0, 0, 1, 2, 5, 13, 40])
      email = f"m{rnd.randint(0, 40)}@x.ru" if rnd.random() < 0.7 else f"bot{step}@x.ru"
      ip = rnd.choice(["1.1.1.1", "2.2.2.2", "6.6.6.6", "6.6.6.6", f"10.0.{rnd.randint(0, 9)}.1"])
      got, want = lim.request(email, ip, now), ref.request(email, ip, now)
      assert got == want, f"Шаг {step}: request({email!r}, {ip!r}, {now}) вернул {got}, ожидалось {want}"
  long = sum(len(v) for v in lim.sent.values())
  assert long <= sum(len(v) for v in ref.sent.values()) + 200, "Старые моменты почты нужно выбрасывать"
  print("6000 запросов совпали с эталоном")
hints:
  - "Для почты держите `deque` моментов. Сначала выбросьте слева всё, для чего `now - log[0] >= 3600`; тогда `log[-1]` — последний принятый, `log[0]` — самый старый в часе, `len(log)` — сколько за час."
  - "IP по GCRA: `tat = max(self.tat.get(ip, now), now)`; отказ, если `now < tat - self.tau`. Ничего не записывайте, пока не прошли все три проверки."
  - "При успехе: `self.tat[ip] = tat + self.interval` и `log.append(now)`."
explain: |
  Теперь с одного IP можно запросить 20 кодов разом и дальше не чаще раза в 30 секунд — около трёх тысяч писем в сутки вместо неограниченного числа. Мама из офиса с общим IP этого лимита не заметит. Важная деталь — порядок: отказ по почте не тратит лимит IP, иначе атакующий мог бы «выжечь» лимит общего IP чужими запросами.

  В настоящем сервисе состояние лежит в Redis: моменты почты — в базе, как сейчас в проекте, или в отсортированном множестве Redis (`ZADD`, `ZREMRANGEBYSCORE`, `ZCARD`), а `tat` для IP — одно число с `EXPIRE`, которое обновляется Lua-скриптом. IP берут из `X-Forwarded-For`, который выставил ваш собственный прокси, а не клиент.
````
